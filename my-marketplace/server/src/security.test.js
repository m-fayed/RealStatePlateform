import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, writeFile, utimes, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../test/database.js';
import { withWelcomeCredits } from './lib/credits.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { validateAdminConfig, validateStartupConfig, createRateLimit } from './lib/security.js';
import express from 'express';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

test('admin credentials must be explicit and strong', () => {
  for (const env of [{}, { ADMIN_EMAIL: 'bad', ADMIN_PASSWORD: 'Something9!Long' }, { ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'admin123' }]) {
    assert.throws(() => validateAdminConfig(env));
    assert.throws(() => validateStartupConfig({ ...env, NODE_ENV: 'production' }));
  }
  assert.doesNotThrow(() => validateStartupConfig({ NODE_ENV: 'development' }));
  assert.doesNotThrow(() => validateAdminConfig({ ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'Unique9!StrongValue' }));
});

test('production startup and seed reject missing credentials before DB access', async () => {
  for (const entry of ['index.js', '../prisma/seed.js']) {
    await assert.rejects(promisify(execFile)(process.execPath, ['--experimental-test-module-mocks', 'test/run-entry.js', entry === 'index.js' ? '../src/index.js' : '../prisma/seed.js'], {
      env: { ...process.env, NODE_ENV: 'production', ADMIN_EMAIL: '', ADMIN_PASSWORD: '' },
    }), (error) => error.code === 1 && /ADMIN_EMAIL/.test(error.stderr));
  }
});


test('shared demo logins require demo mode and survive reseeding', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'marketplace-demo-logins-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const dotenvPath = path.join(directory, 'empty.env');
  await writeFile(dotenvPath, '');
  const id = (suffix) => '00000000-0000-4000-8000-' + String(suffix).padStart(12, '0');

  for (const demoEnabled of [true, false]) {
    await t.test(demoEnabled ? 'DEMO_MODE=true' : 'DEMO_MODE unset', async () => {
      const database = await createTestDatabase({ inject: false });
      const prisma = database.prisma;
      try {
        const env = {
          ...process.env,
          DOTENV_CONFIG_PATH: dotenvPath,
          TEST_DATABASE_URL: database.url,
          ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'Unique9!StrongValue', ADMIN_PHONE: '+201000000000',
        };
        if (demoEnabled) env.DEMO_MODE = 'true';
        else delete env.DEMO_MODE;
        const seed = () => promisify(execFile)(process.execPath, ['--experimental-test-module-mocks', 'test/run-entry.js', '../prisma/seed.js'], {
          cwd: new URL('../', import.meta.url), env,
        });
        await seed();

        if (!demoEnabled) {
          assert.deepEqual(await prisma.user.findMany({ select: { role: true, listingCredits: true } }), [
            { role: 'admin', listingCredits: 0 },
          ]);
          for (const model of ['listing', 'listingCredit', 'transaction', 'conversation', 'message']) {
            assert.equal(await prisma[model].count(), 0, model);
          }
          return;
        }

        const rows = (model) => prisma[model].findMany({ orderBy: { id: 'asc' } });
        const broker = await prisma.user.findUniqueOrThrow({ where: { phone: '+200000000000' } });
        assert.equal(broker.id, id(2));
        assert.equal(broker.listingCredits, 10);
        assert.ok(await bcrypt.compare('demo1234', broker.password));
        const seekers = (await rows('user')).filter((user) => user.role === 'seeker');
        const conversations = await rows('conversation');
        const messages = await rows('message');

        assert.equal(seekers.length, 1);
        const [seeker] = seekers;
        assert.equal(seeker.id, id(8));
        assert.equal(seeker.phone, '+200000000002');
        assert.equal(seeker.status, 'active');
        assert.ok(await bcrypt.compare('demo1234', seeker.password));
        assert.deepEqual(conversations.map((row) => [row.id, row.listingId, row.buyerId, row.brokerId]), [
          [id(9), id(3), seeker.id, broker.id],
        ]);
        assert.deepEqual(messages.map((row) => [row.id, row.conversationId, row.senderId, row.readAt]), [
          [id(10), id(9), seeker.id, null], [id(11), id(9), broker.id, null],
        ]);
        assert.ok(messages[0].createdAt < messages[1].createdAt);
        const snapshot = () => Promise.all(['user', 'listing', 'conversation', 'message', 'transaction'].map(rows));
        const firstRun = await snapshot();
        await seed();
        assert.deepEqual(await snapshot(), firstRun);
        const credited = await withWelcomeCredits(prisma, broker);
        assert.equal(credited.listingCredits, 13);
        assert.equal((await withWelcomeCredits(prisma, credited)).listingCredits, 13);
        assert.equal(await prisma.transaction.count({ where: { brokerId: broker.id, method: 'free_grant' } }), 1);
      } finally { await database.cleanup(); }
    });
  }
});

test('production requires a strong JWT secret before database access', async () => {
  const env = { NODE_ENV: 'production', ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'Unique9!StrongValue' };
  for (const JWT_SECRET of [undefined, '', 'a'.repeat(64), 'abcD123!'.repeat(4), 'replace-with-a-long-random-string', 'abcdefghijklmnopqrstuvwxyz012345', 'f8b2c9a4e7d1 ' + '0'.repeat(32), 'f8b2c9a4e7d10365']) {
    assert.throws(() => validateStartupConfig({ ...env, JWT_SECRET }), /JWT_SECRET/);
  }
  assert.doesNotThrow(() => validateStartupConfig({ ...env, JWT_SECRET: 'f8b2c9a4e7d10365b0a9d6e2c5f18473' }));
  assert.doesNotThrow(() => validateStartupConfig({ NODE_ENV: 'development' }));
  await assert.rejects(promisify(execFile)(process.execPath, ['--experimental-test-module-mocks', 'test/run-entry.js', '../src/index.js'], {
    env: { ...process.env, ...env, JWT_SECRET: '' },
  }), (error) => error.code === 1 && /JWT_SECRET/.test(error.stderr));
});

test('failed-login slots expire after fifteen minutes and successes do not count', async () => {
  let now = 0;
  const limiter = createRateLimit({ limit: 5, windowMs: 900000, failedOnly: true, now: () => now });
  const app = express();
  app.get('/', limiter, (req, res) => res.sendStatus(req.query.fail ? 401 : 200));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const url = `http://127.0.0.1:${server.address().port}/`;
  try {
    for (let i = 0; i < 6; i++) assert.equal((await fetch(url)).status, 200);
    for (let i = 0; i < 5; i++) assert.equal((await fetch(`${url}?fail=1`)).status, 401);
    const blocked = await fetch(url);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get('retry-after'), '900');
    now = 900000;
    assert.equal((await fetch(url)).status, 200);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('auth, private documents, file signatures, upload limits and cleanup', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'marketplace-security-'));
  const previous = {
    VERCEL: process.env.VERCEL,
    UPLOADS_DIR: process.env.UPLOADS_DIR,
    CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
    JWT_SECRET: process.env.JWT_SECRET,
    VODAFONE_CASH_WALLET: process.env.VODAFONE_CASH_WALLET,
    INSTAPAY_ACCOUNT: process.env.INSTAPAY_ACCOUNT,
  };
  let prisma;
  let database;
  let server;
  try {
    database = await createTestDatabase();
    prisma = database.prisma;
    process.env.UPLOADS_DIR = path.join(directory, 'uploads');
    delete process.env.CLOUDINARY_CLOUD_NAME; // Exercise local storage even on a configured host.
    process.env.JWT_SECRET = 'test-only-secret';
    process.env.VODAFONE_CASH_WALLET = 'test-vodafone-wallet';
    process.env.INSTAPAY_ACCOUNT = 'test-instapay-account';
    const uploads = await import('./lib/uploads.js');
    await uploads.initializeUploads();
    const password = await bcrypt.hash('TestPass9!', 4);
    const owner = await prisma.user.create({ data: { name: 'Owner', phone: '01000000001', password, role: 'broker', adLicense: 'TEST' } });
    const other = await prisma.user.create({ data: { name: 'Other', phone: '01000000002', password, role: 'broker' } });
    const admin = await prisma.user.create({ data: { name: 'Admin', phone: '01000000003', password, role: 'admin' } });
    const token = (user) => jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const ownerToken = token(owner);
    const app = (await import('./app.js')).default;
    server = await new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = (route, body, bearer) => fetch(`${base}${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) }, body: JSON.stringify(body) });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
    const upload = (route, field, name, content, bearer, type = 'image/png') => {
      const form = new FormData();
      form.append(field, new Blob([content], { type }), name);
      return fetch(`${base}/api/uploads/${route}`, { method: 'POST', headers: bearer ? { Authorization: `Bearer ${bearer}` } : {}, body: form });
    };
    await t.test('password minimum, JWT expiration and failed-login throttle', async () => {
      const registration = { name: 'Seeker', phone: '01000000004', password: '1234567' };
      assert.equal((await post('/api/auth/register/seeker', registration)).status, 400);
      const created = await post('/api/auth/register/seeker', { ...registration, password: '12345678' });
      assert.equal(created.status, 201);
      const payload = jwt.verify((await created.json()).token, process.env.JWT_SECRET);
      assert.equal(payload.exp - payload.iat, 7 * 24 * 60 * 60);
      for (let i = 0; i < 5; i++) assert.equal((await post('/api/auth/login', { phone: owner.phone, password: 'wrong' })).status, 401);
      assert.equal((await post('/api/auth/login', { phone: owner.phone, password: 'TestPass9!' })).status, 429);
    });
    const failedLogin = (headers) => fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ phone: owner.phone, password: 'incorrect' }),
    });
    // The preceding login test filled the loopback quota.
    await t.test('login ignores forwarded headers outside Vercel', async () => {
      process.env.VERCEL = '0';
      const response = await failedLogin({ 'x-real-ip': '192.0.2.1', 'x-forwarded-for': '192.0.2.2' });
      assert.equal(response.status, 429);
    });
    await t.test('Vercel login falls back to req.ip for invalid x-real-ip', async () => {
      process.env.VERCEL = '1';
      assert.equal((await failedLogin({ 'x-real-ip': '999.0.0.1' })).status, 429);
    });
    await t.test('Vercel visitors have separate failed-login quotas', async () => {
      process.env.VERCEL = '1';
      const first = { 'x-real-ip': '192.0.2.1' };
      for (let i = 0; i < 5; i++) assert.equal((await failedLogin(first)).status, 401);
      assert.equal((await failedLogin(first)).status, 429);
      assert.equal((await failedLogin({ 'x-real-ip': '2001:db8::1' })).status, 401);
    });
    await t.test('seeker and broker share ten registration attempts per IP without blocking login', async () => {
      process.env.VERCEL = '1';
      const firstIp = '192.0.2.70';
      const submit = (route, body, ip = firstIp, language = 'en') => fetch(`${base}/api/auth/${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': ip, 'Accept-Language': language },
        body: JSON.stringify(body),
      });
      const seeker = { name: 'Rate limit fixture', phone: 'fixture-one', password: randomUUID() };
      const newSeeker = { ...seeker, phone: 'fixture-two' };
      for (let i = 0; i < 5; i++) {
        assert.equal((await submit('register/seeker', seeker)).status, i === 0 ? 201 : 409);
        assert.equal((await submit('register/broker', {})).status, 400);
      }

      const before = await prisma.user.count();
      const blocked = await submit('register/seeker', newSeeker);
      assert.equal(blocked.status, 429);
      const retryAfter = Number(blocked.headers.get('retry-after'));
      assert.ok(retryAfter > 0 && retryAfter <= 900);
      assert.deepEqual(await blocked.json(), {
        success: false, code: 'REGISTRATION_RATE_LIMITED',
        message: 'Too many registration attempts. Please try again later.',
      });
      const broker = await submit('register/broker', {}, firstIp, 'ar');
      assert.equal(broker.status, 429);
      const error = await broker.json();
      assert.equal(error.code, 'REGISTRATION_RATE_LIMITED');
      assert.match(error.message, /محاولات التسجيل/);
      assert.equal(await prisma.user.count(), before);
      assert.equal((await submit('login', seeker)).status, 200);
      assert.equal((await submit('register/seeker', newSeeker, '192.0.2.71')).status, 201);
    });
    await t.test('spoofed content and mismatched extensions are rejected', async () => {
      assert.equal((await upload('images', 'images', 'fake.png', 'not an image', ownerToken)).status, 400);
      assert.equal((await upload('images', 'images', 'fake.pdf', png, ownerToken)).status, 400);
      assert.equal((await upload('images', 'images', 'fake.png', '%PDF-1.4\n', ownerToken)).status, 400);
    });
    let license;
    let receipt;
    let photo;
    await t.test('license claim is one-time and all document reads require owner/admin', async (t) => {
      const response = await upload('license', 'license', 'license.png', png);
      assert.equal(response.status, 201);
      license = await response.json();
      const form = { name: 'New Broker', phone: '01000000005', email: 'broker@example.com', password: 'TestPass9!', license_image_url: license.url, ad_license_no: 'TEST' };
      assert.equal((await post('/api/auth/register/broker', { ...form, license_upload_token: 'wrong' })).status, 400);
      const registered = await post('/api/auth/register/broker', { ...form, license_upload_token: license.upload_token });
      assert.equal(registered.status, 201);
      const user = (await registered.json()).user;
      await t.test('registration starts at zero and concurrent approvals grant three credits exactly once', async () => {
        const where = { brokerId: user.id };
        assert.equal(user.status, 'pending');
        assert.equal(user.listingCredits, 0);
        assert.equal(await prisma.transaction.count({ where }), 0);
        const approve = () => post(`/api/admin/registrations/${user.id}/approve`, {}, token(admin));
        const results = await Promise.all([approve(), approve()]);
        assert.equal(results.filter((r) => r.status === 200).length, 1);
        assert.ok(results.every((r) => [200, 400, 409].includes(r.status)));
        assert.equal((await approve()).status, 400);
        const active = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
        assert.equal(active.status, 'active');
        assert.equal(active.listingCredits, 3);
        assert.deepEqual(await prisma.transaction.findMany({
          where, select: { method: true, packageId: true, amount: true, credits: true, status: true },
        }), [{ method: 'free_grant', packageId: 'broker_welcome', amount: 0, credits: 3, status: 'completed' }]);
      });
      assert.equal((await post('/api/auth/register/broker', { ...form, phone: '01000000006', license_upload_token: license.upload_token })).status, 400);
      assert.equal((await fetch(license.url)).status, 401);
      assert.equal((await fetch(license.url, { headers: { Authorization: `Bearer ${token(other)}` } })).status, 403);
      for (const authorized of [user, admin]) {
        const downloaded = await fetch(license.url, { headers: { Authorization: `Bearer ${token(authorized)}` } });
        assert.equal(downloaded.status, 200);
        assert.equal(downloaded.headers.get('cache-control'), 'private, no-store');
        assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), png);
      }
      const filename = uploads.uploadFilename(license.url);
      assert.equal((await fetch(`${base}/uploads/${filename}`)).status, 401);
      assert.equal((await fetch(`${base}/uploads/private/${filename}`)).status, 404);
      receipt = await (await upload('receipt', 'receipt', 'receipt.pdf', '%PDF-1.4\n%%EOF', ownerToken, 'application/pdf')).json();
      assert.equal((await fetch(receipt.url, { headers: { Authorization: `Bearer ${ownerToken}` } })).status, 200);
      assert.equal((await fetch(receipt.url, { headers: { Authorization: `Bearer ${token(other)}` } })).status, 403);
      assert.equal((await post('/api/credits/purchase', { package: 'small', method: 'vodafone_cash', sender_number: '01000000002', receipt_url: receipt.url }, token(other))).status, 400);
      const purchase = await post('/api/credits/purchase', { package: 'small', method: 'vodafone_cash', sender_number: owner.phone, receipt_url: receipt.url }, ownerToken);
      assert.equal(purchase.status, 201);
      assert.equal((await purchase.json()).status, 'pending');
    });
    await t.test('listing photos alone are public; cleanup preserves references and recent uploads', async () => {
      const response = await upload('images', 'images', 'photo.png', png, ownerToken, 'application/octet-stream');
      assert.equal(response.status, 201);
      photo = (await response.json()).urls[0];
      assert.equal((await fetch(photo)).status, 200);
      await prisma.listing.create({ data: { brokerId: owner.id, title: 'Photo', propertyType: 'apartment', offerType: 'sale', city: 'Cairo', price: 100, adLicenseNo: 'TEST', images: JSON.stringify([photo]) } });
      const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
      for (const [url, root] of [[photo, uploads.PUBLIC_UPLOADS_DIR], [license.url, uploads.PRIVATE_UPLOADS_DIR], [receipt.url, uploads.PRIVATE_UPLOADS_DIR]]) {
        await utimes(path.join(root, uploads.uploadFilename(url)), old, old);
      }
      const orphan = path.join(uploads.PUBLIC_UPLOADS_DIR, 'orphan.png');
      const privateOrphan = path.join(uploads.PRIVATE_UPLOADS_DIR, 'orphan.pdf');
      const recent = path.join(uploads.PUBLIC_UPLOADS_DIR, 'recent.png');
      await writeFile(orphan, png);
      await writeFile(privateOrphan, '%PDF-1.4\n%%EOF');
      await writeFile(`${privateOrphan}.json`, '{}');
      await writeFile(recent, png);
      await utimes(orphan, old, old);
      await utimes(privateOrphan, old, old);
      await uploads.cleanupOrphanUploads();
      await assert.rejects(access(orphan));
      await assert.rejects(access(privateOrphan));
      await assert.rejects(access(`${privateOrphan}.json`));
      await access(recent);
      for (const [url, root] of [[photo, uploads.PUBLIC_UPLOADS_DIR], [license.url, uploads.PRIVATE_UPLOADS_DIR], [receipt.url, uploads.PRIVATE_UPLOADS_DIR]]) await access(path.join(root, uploads.uploadFilename(url)));
      // Legacy files are segregated and their existing URLs retain access checks.
      const legacy = 'legacy-license.pdf';
      await writeFile(path.join(uploads.UPLOADS_DIR, legacy), '%PDF-1.4\n%%EOF');
      await prisma.user.update({ where: { id: owner.id }, data: { licenseImageUrl: `${base}/uploads/${legacy}` } });
      await uploads.initializeUploads();
      await access(path.join(uploads.PRIVATE_UPLOADS_DIR, legacy));
      assert.equal((await fetch(`${base}/uploads/${legacy}`)).status, 401);
      assert.equal((await fetch(`${base}/uploads/${legacy}`, { headers: { Authorization: `Bearer ${ownerToken}` } })).status, 200);
    });
    await t.test('upload rate limit blocks excess requests', async () => {
      let response;
      for (let i = 0; i < 21; i++) response = await upload('license', 'license', 'fake.png', 'invalid');
      assert.equal(response.status, 429);
      assert.ok(response.headers.get('retry-after'));
    });
    await t.test('Vercel visitors have separate upload quotas', async () => {
      process.env.VERCEL = '1';
      // Empty uploads reach the handler (400) without writing any files.
      const attempt = (ip) => fetch(`${base}/api/uploads/license`, {
        method: 'POST', headers: { 'x-real-ip': ip },
      });
      for (let i = 0; i < 20; i++) assert.equal((await attempt('192.0.2.1')).status, 400);
      assert.equal((await attempt('192.0.2.1')).status, 429);
      assert.equal((await attempt('2001:db8::1')).status, 400);
    });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (database) await database.cleanup();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});
