import assert from 'node:assert/strict';
import { test } from 'node:test';
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, rm, readFile, readdir, utimes } from 'node:fs/promises';
import jwt from 'jsonwebtoken';
import { createTestDatabase } from '../test/database.js';

test('optional Cloudinary storage separates public photos and authenticated documents', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'marketplace-cloudinary-'));
  const keys = ['UPLOADS_DIR', 'JWT_SECRET', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  previous.VODAFONE_CASH_WALLET = process.env.VODAFONE_CASH_WALLET;
  const database = await createTestDatabase();
  let server;
  try {
    process.env.UPLOADS_DIR = directory;
    process.env.VODAFONE_CASH_WALLET = 'test-wallet';
    process.env.JWT_SECRET = 'test-only-secret';
    const configure = () => {
      process.env.CLOUDINARY_CLOUD_NAME = 'test-only-cloud';
      process.env.CLOUDINARY_API_KEY = 'test-only-key';
      process.env.CLOUDINARY_API_SECRET = 'test-only-signing-value';
    };
    const uploads = await import('./lib/uploads.js');
    await uploads.initializeUploads();
    const prisma = database.prisma;
    const owner = await prisma.user.create({ data: { name: 'Owner', phone: '01000000001', password: 'unused', role: 'broker', status: 'active', listingCredits: 3, adLicense: 'TEST' } });
    const other = await prisma.user.create({ data: { name: 'Other', phone: '01000000002', password: 'unused', role: 'broker', status: 'active' } });
    const admin = await prisma.user.create({ data: { name: 'Admin', phone: '01000000003', password: 'unused', role: 'admin' } });
    const seeker = await prisma.user.create({ data: { name: 'Seeker', phone: '01000000004', password: crypto.randomUUID(), role: 'seeker' } });
    const app = (await import('./app.js')).default;
    server = await new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const headers = (user = owner) => ({ Authorization: `Bearer ${jwt.sign({ sub: user.id }, process.env.JWT_SECRET)}` });
    const realFetch = globalThis.fetch;
    const calls = [];
    const documents = new Map();
    let failDocument = false;
    let existingDocument = false;
    let failUpload = 0;
    let uploadCount = 0;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      if (String(url).startsWith(base + '/')) return realFetch(url, options);
      const endpoint = new URL(url);
      const cloud = process.env.CLOUDINARY_CLOUD_NAME;
      const api = `https://api.cloudinary.com/v1_1/${cloud}/`;
      if (endpoint.origin === 'https://res.cloudinary.com') {
        const [, name, resource, type, signature, ...parts] = endpoint.pathname.split('/');
        const id = parts.join('/');
        assert.deepEqual([name, resource, type], [cloud, 'raw', 'authenticated']);
        const expected = crypto.createHash('sha256').update(id + process.env.CLOUDINARY_API_SECRET).digest('base64url').slice(0, 8);
        assert.ok(signature === `s--${expected}--`);
        assert.equal(options.redirect, 'error');
        const asset = documents.get(id);
        return asset ? new Response(asset.data) : new Response(null, { status: 404 });
      }
      assert.ok(String(url).startsWith(api));
      if (String(url).startsWith(api + 'resources/raw/authenticated/')) {
        const id = decodeURIComponent(endpoint.pathname.split('/').at(-1));
        assert.ok(options.headers.Authorization === 'Basic ' + Buffer.from(`${process.env.CLOUDINARY_API_KEY}:${process.env.CLOUDINARY_API_SECRET}`).toString('base64'));
        assert.equal(endpoint.searchParams.get('context'), 'true');
        const asset = documents.get(id);
        return asset ? Response.json(asset.metadata) : new Response(null, { status: 404 });
      }
      const body = options.body;
      const action = String(url).split('/').at(-1);
      const publicId = body.get('public_id');
      calls.push({ action, publicId });
      const signed = [...body.entries()].filter(([key]) => !['file', 'api_key', 'signature'].includes(key)).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('&');
      assert.ok(body.get('signature') === crypto.createHash('sha256').update(signed + process.env.CLOUDINARY_API_SECRET).digest('hex'));
      if (String(url).startsWith(api + 'raw/')) {
        assert.equal(body.get('type'), 'authenticated');
        assert.ok(publicId.startsWith('marketplace/documents/'));
        if (action === 'destroy') {
          documents.delete(publicId);
          return Response.json({ result: 'ok' });
        }
        assert.equal(action, 'upload');
        assert.equal(body.get('overwrite'), 'false');
        const data = Buffer.from(await body.get('file').arrayBuffer());
        const custom = Object.fromEntries([body.get('context').split('=')]);
        const metadata = { public_id: publicId, type: 'authenticated', resource_type: 'raw', bytes: data.length, context: { custom } };
        if (existingDocument) return Response.json({ ...metadata, existing: true });
        documents.set(publicId, { data, metadata });
        if (failDocument) throw new Error('simulated lost upload response');
        return Response.json(metadata);
      }
      assert.ok(String(url).startsWith(api + 'image/'));
      assert.equal(body.get('type'), 'upload');
      if (action === 'destroy') return Response.json({ result: 'ok' });
      uploadCount++;
      if (uploadCount === failUpload) throw new Error('simulated provider failure');
      return Response.json({ public_id: publicId, secure_url: `https://res.cloudinary.com/test-only-cloud/image/upload/v1/${publicId}.png` });
    });
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    const upload = (kind = 'images', files = [['photo.png', png]]) => {
      const body = new FormData();
      for (const [name, content] of files) body.append(kind === 'images' ? 'images' : kind, new Blob([content]), name);
      return fetch(`${base}/api/uploads/${kind}`, { method: 'POST', headers: kind === 'license' ? {} : headers(), body });
    };
    const post = (route, data, user) => fetch(base + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(user ? headers(user) : {}) }, body: JSON.stringify(data),
    });
    const register = (license, phone) => post('/api/auth/register/broker', {
      name: 'New Broker', phone, email: `${phone}@example.com`, password: crypto.randomUUID(),
      license_image_url: license.url, license_upload_token: license.upload_token, ad_license_no: 'TEST',
    });
    const purchase = (receipt, user) => post('/api/credits/purchase', {
      package: 'small', method: 'vodafone_cash', sender_number: user.phone, receipt_url: receipt.url,
    }, user);
    await t.test('missing any credential retains the existing local URL and bytes', async () => {
      for (const missing of ['all', ...keys.slice(2)]) {
        configure();
        for (const key of missing === 'all' ? keys.slice(2) : [missing]) delete process.env[key];
        const result = await upload();
        assert.equal(result.status, 201);
        const url = (await result.json()).urls[0];
        assert.ok(url.startsWith(`${base}/uploads/`));
        assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), png);
      }
      assert.equal(calls.length, 0);
    });
    let photo;
    await t.test('complete configuration returns secure_url and listing creation stores it unchanged', async () => {
      configure();
      const result = await upload();
      assert.equal(result.status, 201);
      photo = (await result.json()).urls[0];
      assert.equal(photo, `https://res.cloudinary.com/test-only-cloud/image/upload/v1/${calls.at(-1).publicId}.png`);
      const resultListing = await fetch(`${base}/api/listings`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Cloud photo', property_type: 'apartment', offer_type: 'sale', city: 'Cairo', price: 100, images: [photo] }) });
      assert.equal(resultListing.status, 201);
      const listing = await prisma.listing.findFirst({ where: { brokerId: owner.id } });
      assert.deepEqual(JSON.parse(listing.images), [photo]);
    });
    await t.test('every signature, extension, size and count is validated before remote upload', async () => {
      const before = calls.length;
      for (const files of [
        [['valid.png', png], ['invalid.png', 'bad']],
        [['wrong.pdf', png]],
        [['large.png', Buffer.alloc(uploads.IMAGE_MAX_BYTES + 1)]],
        Array.from({ length: 11 }, () => ['photo.png', png]),
      ]) assert.equal((await upload('images', files)).status, 400);
      assert.equal(calls.length, before);
    });
    await t.test('authenticated documents survive a fresh filesystem and enforce claim, purchase and download ownership', async () => {
      const receiptBytes = Buffer.concat([png, Buffer.from([255, 0, 123])]);
      const receiptResponse = await upload('receipt', [['receipt.png', receiptBytes]]);
      assert.equal(receiptResponse.status, 201);
      const receipt = await receiptResponse.json();
      const licenseResponse = await upload('license', [['license.png', png]]);
      assert.equal(licenseResponse.status, 201);
      const license = await licenseResponse.json();
      assert.ok(license.upload_token);
      assert.equal(documents.size, 2);
      for (const doc of [license, receipt]) {
        assert.ok(doc.url.startsWith(`${base}/api/uploads/documents/`));
        assert.ok(!JSON.stringify(doc).includes('cloudinary.com'));
        assert.ok(documents.has('marketplace/documents/' + uploads.uploadFilename(doc.url)));
      }
      assert.deepEqual(await readdir(uploads.PRIVATE_UPLOADS_DIR), []);
      // Remove even the directory so that a local claim lock cannot be created.
      await rm(uploads.PRIVATE_UPLOADS_DIR, { recursive: true });
      assert.equal((await fetch(license.url, { headers: headers(owner) })).status, 403);
      assert.equal((await fetch(receipt.url, { headers: headers(owner) })).status, 200);
      assert.equal((await register({ ...license, upload_token: crypto.randomUUID() }, '01000000005')).status, 400);
      const registrations = await Promise.all(['01000000005', '01000000006'].map((phone) => register(license, phone)));
      assert.deepEqual(registrations.map((r) => r.status).sort(), [201, 400]);
      assert.equal((await register(license, '01000000007')).status, 400);
      const broker = await prisma.user.findFirstOrThrow({ where: { licenseImageUrl: license.url } });
      assert.equal(await prisma.user.count({ where: { licenseImageUrl: license.url } }), 1);
      assert.equal((await fetch(license.url, { headers: headers(broker) })).status, 403);
      assert.equal((await post(`/api/admin/registrations/${broker.id}/approve`, {}, admin)).status, 200);
      await uploads.validateReceiptOwner(receipt.url, owner.id);
      await assert.rejects(uploads.validateReceiptOwner(receipt.url, other.id), { status: 400 });
      assert.equal((await purchase(receipt, other)).status, 400);
      assert.equal((await purchase(receipt, owner)).status, 201);
      assert.equal(await prisma.transaction.count({ where: { receiptUrl: receipt.url, brokerId: owner.id } }), 1);
      for (const [doc, uploader, bytes] of [[license, broker, png], [receipt, owner, receiptBytes]]) {
        assert.equal((await fetch(doc.url)).status, 401);
        assert.equal((await fetch(`${base}/uploads/private/${uploads.uploadFilename(doc.url)}`)).status, 404);
        for (const user of [other, seeker]) assert.equal((await fetch(doc.url, { headers: headers(user) })).status, 403);
        for (const user of [uploader, admin]) {
          const response = await fetch(doc.url, { headers: headers(user) });
          assert.equal(response.status, 200);
          assert.equal(response.headers.get('cache-control'), 'private, no-store');
          assert.match(response.headers.get('content-disposition'), /^attachment/);
          assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
        }
      }
      await uploads.initializeUploads();
      await uploads.cleanupOrphanUploads();
      assert.equal(documents.size, 2);
      assert.deepEqual(await readdir(uploads.PRIVATE_UPLOADS_DIR), []);
    });
    await t.test('local license and receipt records still download after Cloudinary is enabled', async () => {
      delete process.env.CLOUDINARY_CLOUD_NAME;
      const license = await (await upload('license', [['license.png', png]])).json();
      const receipt = await (await upload('receipt', [['receipt.pdf', '%PDF-1.4']])).json();
      assert.equal((await register(license, '01000000008')).status, 201);
      assert.equal((await purchase(receipt, owner)).status, 201);
      configure();
      const before = calls.length;
      for (const [doc, bytes] of [[license, png], [receipt, Buffer.from('%PDF-1.4')]]) {
        const response = await fetch(doc.url, { headers: headers(admin) });
        assert.equal(response.status, 200);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
      }
      assert.equal(calls.length, before);
    });
    await t.test('failed private uploads destroy partial assets and cannot be registered or purchased', async () => {
      const users = await prisma.user.count();
      const transactions = await prisma.transaction.count();
      const before = documents.size;
      failDocument = true;
      for (const kind of ['receipt', 'license']) {
        const result = await upload(kind, [[kind + '.png', png]]);
        assert.equal(result.status, 502);
        const body = await result.json();
        assert.equal(body.success, false);
        assert.equal(body.url, undefined);
        assert.match(body.message, /upload failed/);
        const [sent, removed] = calls.slice(-2);
        assert.equal(removed.action, 'destroy');
        assert.equal(removed.publicId, sent.publicId);
        const doc = { url: `${base}/api/uploads/documents/${path.basename(sent.publicId)}`, upload_token: crypto.randomUUID() };
        const attempt = kind === 'license' ? await register(doc, '01000000009') : await purchase(doc, owner);
        assert.equal(attempt.status, 400);
      }
      failDocument = false;
      assert.equal(documents.size, before);
      assert.equal(await prisma.user.count(), users);
      assert.equal(await prisma.transaction.count(), transactions);
    });
    await t.test('a private asset collision neither reuses nor deletes the existing document', async () => {
      const before = calls.length;
      existingDocument = true;
      const response = await upload('license', [['license.png', png]]);
      existingDocument = false;
      assert.equal(response.status, 502);
      assert.equal((await response.json()).url, undefined);
      assert.deepEqual(calls.slice(before).map(({ action }) => action), ['upload']);
    });
    await t.test('failed batches delete completed and uncertain remote uploads', async () => {
      const before = calls.length;
      failUpload = uploadCount + 2;
      const req = { files: ['one.png', 'two.png'].map((originalname) => ({ originalname, buffer: png })) };
      const error = await new Promise((resolve) => uploads.storeUploads('images')(req, {}, resolve));
      assert.equal(error.message, 'Cloudinary storage request failed');
      const batch = calls.slice(before);
      assert.deepEqual(batch.map(({ action }) => action), ['upload', 'upload', 'destroy', 'destroy']);
      assert.deepEqual(new Set(batch.filter(({ action }) => action === 'destroy').map(({ publicId }) => publicId)), new Set(batch.filter(({ action }) => action === 'upload').map(({ publicId }) => publicId)));
    });
    await t.test('cleanup keeps referenced and recent photos and removes old remote orphans', async () => {
      await upload();
      const journals = await readdir(uploads.CLOUDINARY_UPLOADS_DIR);
      const old = new Date(Date.now() - uploads.ORPHAN_MAX_AGE_MS - 1000);
      for (const name of journals) await utimes(path.join(uploads.CLOUDINARY_UPLOADS_DIR, name), old, old);
      await upload(); // Recent unreferenced photo is protected by the grace period.
      const before = calls.length;
      await uploads.cleanupOrphanUploads();
      assert.equal(calls.length - before, 1);
      assert.equal(calls.at(-1).action, 'destroy');
      const remaining = await readdir(uploads.CLOUDINARY_UPLOADS_DIR);
      assert.equal(remaining.length, 2);
      const records = await Promise.all(remaining.map(async (name) => JSON.parse(await readFile(path.join(uploads.CLOUDINARY_UPLOADS_DIR, name), 'utf8'))));
      assert.ok(records.some(({ url }) => url === photo));
    });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    t.mock.restoreAll();
    await database.cleanup();
    await rm(directory, { recursive: true, force: true });
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
