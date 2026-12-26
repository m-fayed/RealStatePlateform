import assert from 'node:assert/strict';
import { test } from 'node:test';
import process from 'node:process';
import { createTestDatabase } from '../test/database.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

test('HTTP auth, payment lifecycle and chat authorization', async (t) => {
  const previous = Object.fromEntries(['JWT_SECRET', 'NODE_ENV', 'ENABLE_MOCK_PAYMENTS', 'DEMO_MODE', 'VODAFONE_CASH_WALLET', 'INSTAPAY_ACCOUNT'].map((key) => [key, process.env[key]]));
  let prisma;
  let database;
  let server;
  try {
    database = await createTestDatabase();
    prisma = database.prisma;
    process.env.JWT_SECRET = 'isolated-api-test-secret';
    process.env.NODE_ENV = 'production';
    delete process.env.DEMO_MODE;
    process.env.ENABLE_MOCK_PAYMENTS = 'true';
    process.env.VODAFONE_CASH_WALLET = 'test-vodafone-wallet';
    process.env.INSTAPAY_ACCOUNT = 'test-instapay-account';
    const password = await bcrypt.hash('BrokerPass9!', 4);
    const account = (name, role, status = 'active') => prisma.user.create({ data: { name, phone: name, password, role, status, adLicense: 'TEST' } });
    const broker = await account('BrokerPhone', 'broker');
    const otherBroker = await account('OtherBrokerPhone', 'broker');
    const admin = await account('AdminPhone', 'admin');
    const seeker = await account('SeekerPhone', 'seeker');
    const pending = await account('PendingPhone', 'broker', 'pending');
    const bearer = (user) => jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const app = (await import('./app.js')).default;
    server = await new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const request = async (method, route, token, body) => {
      const response = await fetch(`${base}${route}`, { method, headers: {
        'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}),
      }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: await response.json() };
    };
    await t.test('health endpoint confirms database connectivity', async () => {
      const response = await request('GET', '/health');
      assert.equal(response.status, 200);
      assert.deepEqual(response.body, {
        status: 'ok', message: 'Server is running', database: 'ok',
      });
    });
    const balance = async () => (await prisma.user.findUniqueOrThrow({ where: { id: broker.id } })).listingCredits;
    await t.test('login hashes, status checks, JWT validity and role enforcement', async () => {
      const loggedIn = await request('POST', '/auth/login', null, { phone: broker.phone, password: 'BrokerPass9!' });
      assert.equal(loggedIn.status, 200);
      assert.equal(loggedIn.body.user.listingCredits, 3);
      assert.equal(loggedIn.body.user.password, undefined);
      const payload = jwt.verify(loggedIn.body.token, process.env.JWT_SECRET);
      assert.equal(payload.exp - payload.iat, 604800);
      assert.equal((await request('GET', '/auth/me', loggedIn.body.token)).body.user.id, broker.id);
      assert.equal((await request('GET', '/auth/me')).status, 401);
      assert.equal((await request('GET', '/auth/me', 'invalid')).status, 401);
      const expired = jwt.sign({ sub: broker.id }, process.env.JWT_SECRET, { expiresIn: -1 });
      assert.equal((await request('GET', '/auth/me', expired)).status, 401);
      assert.equal((await request('POST', '/auth/login', null, { phone: pending.phone, password: 'BrokerPass9!' })).status, 403);
      assert.equal((await request('GET', '/admin/statistics', bearer(seeker))).status, 403);
      assert.equal((await request('GET', '/credits/packages', bearer(seeker))).status, 403);
      const registration = { name: 'New Seeker', phone: 'NewSeekerPhone', password: 'SeekerPass9!' };
      assert.equal((await request('POST', '/auth/register/seeker', null, registration)).status, 201);
      assert.equal((await request('POST', '/auth/register/seeker', null, registration)).status, 409);
      const stored = await prisma.user.findUniqueOrThrow({ where: { phone: registration.phone } });
      assert.notEqual(stored.password, registration.password);
      assert.ok(await bcrypt.compare(registration.password, stored.password));
    });
    await t.test('login backfills one welcome grant and repeated account reads keep it', async () => {
      const history = await request('GET', '/credits/transactions', bearer(broker));
      assert.equal(history.body.transactions.length, 1);
      const [grant] = history.body.transactions;
      assert.equal(grant.method, 'free_grant');
      assert.equal(grant.package, 'broker_welcome');
      assert.equal(grant.amount, 0);
      assert.equal(grant.credits, 3);
      assert.equal(grant.status, 'completed');
      assert.equal((await request('GET', '/auth/me', bearer(broker))).body.user.listingCredits, 3);
      assert.equal(await balance(), 3);
      assert.equal(await prisma.transaction.count(), 1);
    });
    const welcomeBalance = await balance();
    const initialTransactions = await prisma.transaction.count();
    await t.test('production rejects mock payments with no transactions or credits', async () => {
      const pricing = await request('GET', '/credits/packages', bearer(broker));
      assert.deepEqual(pricing.body.methods, ['vodafone_cash', 'instapay']);
      assert.equal(pricing.body.vodafone_cash_wallet, 'test-vodafone-wallet');
      assert.equal(pricing.body.instapay_account, 'test-instapay-account');
      for (const method of ['card', 'fawry']) {
        const response = await request('POST', '/credits/purchase', bearer(broker), { package: 'large', method });
        assert.equal(response.status, 403);
        assert.equal(response.body.code, 'MOCK_PAYMENTS_DISABLED');
        assert.equal(response.body.credits_added, 0);
      }
      assert.equal(await balance(), welcomeBalance);
      assert.equal(await prisma.transaction.count(), initialTransactions);
    });
    await t.test('manual methods are hidden and rejected when their accounts are unconfigured', async () => {
      delete process.env.VODAFONE_CASH_WALLET;
      delete process.env.INSTAPAY_ACCOUNT;
      const pricing = await request('GET', '/credits/packages', bearer(broker));
      assert.deepEqual(pricing.body.methods, []);
      assert.equal('vodafone_cash_wallet' in pricing.body, false);
      assert.equal('instapay_account' in pricing.body, false);
      for (const method of ['vodafone_cash', 'instapay']) {
        const response = await request('POST', '/credits/purchase', bearer(broker), {
          package: 'small', method,
        });
        assert.equal(response.status, 400);
        assert.equal(response.body.code, 'PAYMENT_METHOD_UNAVAILABLE');
      }
      assert.equal(await prisma.transaction.count(), initialTransactions);

      process.env.VODAFONE_CASH_WALLET = 'test-vodafone-wallet';
      const vodafoneOnly = await request('GET', '/credits/packages', bearer(broker));
      assert.deepEqual(vodafoneOnly.body.methods, ['vodafone_cash']);
      assert.equal(vodafoneOnly.body.vodafone_cash_wallet, 'test-vodafone-wallet');
      assert.equal('instapay_account' in vodafoneOnly.body, false);
      const unavailableInstaPay = await request('POST', '/credits/purchase', bearer(broker), {
        package: 'small', method: 'instapay',
      });
      assert.equal(unavailableInstaPay.status, 400);
      assert.equal(unavailableInstaPay.body.code, 'PAYMENT_METHOD_UNAVAILABLE');

      delete process.env.VODAFONE_CASH_WALLET;
      process.env.INSTAPAY_ACCOUNT = 'test-instapay-account';
      const instapayOnly = await request('GET', '/credits/packages', bearer(broker));
      assert.deepEqual(instapayOnly.body.methods, ['instapay']);
      assert.equal(instapayOnly.body.instapay_account, 'test-instapay-account');
      assert.equal('vodafone_cash_wallet' in instapayOnly.body, false);
      const unavailableVodafone = await request('POST', '/credits/purchase', bearer(broker), {
        package: 'small', method: 'vodafone_cash',
      });
      assert.equal(unavailableVodafone.status, 400);
      assert.equal(unavailableVodafone.body.code, 'PAYMENT_METHOD_UNAVAILABLE');
      assert.equal(await prisma.transaction.count(), initialTransactions);

      process.env.VODAFONE_CASH_WALLET = 'test-vodafone-wallet';
      process.env.INSTAPAY_ACCOUNT = 'test-instapay-account';
    });
    await t.test('manual approval grants once; rejection grants nothing; history stays private', async () => {
      assert.equal((await request('POST', '/credits/purchase', bearer(broker), { package: 'small', method: 'vodafone_cash' })).status, 400);
      const purchase = await request('POST', '/credits/purchase', bearer(broker), { package: 'small', method: 'vodafone_cash', sender_number: '01012345678', amount: 1, credits: 999 });
      assert.equal(purchase.status, 201);
      const tx = purchase.body.transaction;
      assert.equal(tx.status, 'pending');
      assert.equal(tx.amount, 50);
      assert.equal(tx.credits, 5);
      assert.equal(await balance(), welcomeBalance);
      assert.equal((await request('PATCH', `/admin/transactions/${tx.id}/approve`, bearer(broker))).status, 403);
      assert.equal((await request('PATCH', `/admin/transactions/${tx.id}/approve`, bearer(admin))).status, 200);
      assert.equal(await balance(), welcomeBalance + 5);
      assert.equal((await request('PATCH', `/admin/transactions/${tx.id}/approve`, bearer(admin))).status, 400);
      assert.equal(await balance(), welcomeBalance + 5);
      const rejected = await request('POST', '/credits/purchase', bearer(broker), { package: 'medium', method: 'vodafone_cash', sender_number: '01012345678' });
      assert.equal((await request('PATCH', `/admin/transactions/${rejected.body.transaction.id}/reject`, bearer(admin), { reason: 'Not received' })).status, 200);
      assert.equal(await balance(), welcomeBalance + 5);
      assert.equal((await request('GET', '/credits/transactions', bearer(otherBroker))).body.transactions.length, 0);
      assert.equal((await request('GET', '/credits/transactions', bearer(broker))).body.transactions.length, initialTransactions + 2);
    });
    await t.test('InstaPay stays pending until approval; rejection grants no credits', async () => {
      const purchase = await request('POST', '/credits/purchase', bearer(broker), {
        package: 'small', method: 'instapay', sender_number: 'test-sender-account',
      });
      assert.equal(purchase.status, 201);
      assert.equal(purchase.body.status, 'pending');
      assert.equal(purchase.body.transaction.method, 'instapay');
      assert.equal(await balance(), welcomeBalance + 5);
      assert.equal((await request('PATCH', `/admin/transactions/${purchase.body.transaction.id}/approve`, bearer(admin))).status, 200);
      assert.equal(await balance(), welcomeBalance + 10);

      const rejected = await request('POST', '/credits/purchase', bearer(broker), {
        package: 'medium', method: 'instapay', sender_number: 'test-sender-account',
      });
      assert.equal(rejected.status, 201);
      assert.equal((await request('PATCH', `/admin/transactions/${rejected.body.transaction.id}/reject`, bearer(admin), { reason: 'Not received' })).status, 200);
      assert.equal(await balance(), welcomeBalance + 10);
    });
    await t.test('explicit development mocks still work without affecting production guard', async () => {
      process.env.NODE_ENV = 'development';
      for (const method of ['card', 'fawry']) {
        assert.equal((await request('POST', '/credits/purchase', bearer(broker), { package: 'small', method })).status, 201);
      }
      assert.equal(await balance(), welcomeBalance + 20);
      process.env.NODE_ENV = 'production';
    });
    await t.test('demo purchases require explicit server opt-in even with development mocks enabled', async () => {
      const before = await balance();
      const count = await prisma.transaction.count();
      for (const environment of ['production', 'development']) {
        process.env.NODE_ENV = environment;
        for (const flag of [undefined, 'false', 'TRUE']) {
          if (flag === undefined) delete process.env.DEMO_MODE;
          else process.env.DEMO_MODE = flag;
          const pricing = await request('GET', '/credits/packages', bearer(broker));
          assert.equal(pricing.body.methods.includes('demo'), false);
          const denied = await request('POST', '/credits/purchase', bearer(broker), { package: 'small', method: 'demo' });
          assert.equal(denied.status, 403);
          assert.equal(denied.body.code, 'DEMO_PAYMENTS_DISABLED');
          assert.equal(denied.body.credits_added, 0);
          assert.equal(await balance(), before);
          assert.equal(await prisma.transaction.count(), count);
        }
      }
      process.env.NODE_ENV = 'production';
      delete process.env.DEMO_MODE;
    });
    await t.test('production demo grants Small once to an active broker without manual accounts', async () => {
      process.env.DEMO_MODE = 'true';
      delete process.env.VODAFONE_CASH_WALLET;
      delete process.env.INSTAPAY_ACCOUNT;
      try {
        const buyer = await account('DemoBuyerPhone', 'broker');
        assert.equal((await request('GET', '/auth/me', bearer(buyer))).body.user.listingCredits, 3);
        const count = await prisma.transaction.count();
        const pricing = await request('GET', '/credits/packages', bearer(buyer));
        assert.deepEqual(pricing.body.methods, ['demo']);
        assert.equal(pricing.body.mock_payments_enabled, false);
        const body = { package: 'small', method: 'demo', amount: 1, credits: 999 };
        assert.equal((await request('POST', '/credits/purchase', null, body)).status, 401);
        for (const user of [seeker, admin, pending]) {
          assert.equal((await request('POST', '/credits/purchase', bearer(user), body)).status, 403);
        }
        const buy = (payload) => request('POST', '/credits/purchase', bearer(buyer), payload);
        assert.equal((await buy({ ...body, package: 'unknown' })).status, 400);
        assert.equal((await buy({ ...body, method: 'card' })).status, 403);
        assert.equal((await buy({ ...body, method: 'instapay' })).status, 400);
        assert.equal(await prisma.transaction.count(), count);
        const purchase = await buy(body);
        assert.equal(purchase.status, 201);
        assert.equal(purchase.body.status, 'completed');
        assert.equal(purchase.body.credits_added, 5);
        assert.equal(purchase.body.user.listingCredits, 8);
        assert.equal(await prisma.transaction.count(), count + 1);
        const history = await request('GET', '/credits/transactions', bearer(buyer));
        const tx = history.body.transactions.find((row) => row.method === 'demo');
        assert.equal(tx.id, purchase.body.transaction.id);
        assert.equal(tx.status, 'completed');
        assert.equal(tx.package, 'small');
        assert.equal(tx.credits, 5);
        assert.equal(tx.amount, 50);
        assert.equal((await request('GET', '/auth/me', bearer(buyer))).body.user.listingCredits, 8);
      } finally {
        delete process.env.DEMO_MODE;
        process.env.VODAFONE_CASH_WALLET = 'test-vodafone-wallet';
        process.env.INSTAPAY_ACCOUNT = 'test-instapay-account';
      }
    });
    await t.test('concurrent balance reads backfill once and spending down to zero does not renew the grant', async () => {
      const read = () => request('GET', '/auth/me', bearer(otherBroker));
      const results = await Promise.all(Array.from({ length: 8 }, read));
      for (const result of results) {
        assert.equal(result.status, 200);
        assert.equal(result.body.user.listingCredits, 3);
      }
      const where = { id: otherBroker.id };
      assert.equal((await prisma.user.findUniqueOrThrow({ where })).listingCredits, 3);
      await prisma.user.update({ where, data: { listingCredits: { decrement: 3 } } });
      assert.equal((await read()).body.user.listingCredits, 0);
      assert.equal(await prisma.transaction.count({ where: { brokerId: otherBroker.id, method: 'free_grant' } }), 1);
    });
    await t.test('a previously approved broker keeps purchased credits and receives three only once', async () => {
      const buyer = await account('PaidBrokerPhone', 'broker');
      const purchase = await request('POST', '/credits/purchase', bearer(buyer), {
        package: 'small', method: 'vodafone_cash', sender_number: '01012345678',
      });
      assert.equal(purchase.status, 201);
      assert.equal((await request('PATCH', `/admin/transactions/${purchase.body.transaction.id}/approve`, bearer(admin))).status, 200);
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: buyer.id } })).listingCredits, 5);
      for (let i = 0; i < 2; i++) {
        assert.equal((await request('GET', '/auth/me', bearer(buyer))).body.user.listingCredits, 8);
      }
      const history = await request('GET', '/credits/transactions', bearer(buyer));
      assert.deepEqual(history.body.transactions.map((row) => row.method).sort(), ['free_grant', 'vodafone_cash']);
    });
    await t.test('rejected brokers receive no grant and cannot be approved again', async () => {
      const route = `/admin/registrations/${pending.id}`;
      assert.equal((await request('POST', route + '/reject', bearer(admin), {})).status, 200);
      assert.equal((await request('POST', route + '/approve', bearer(admin), {})).status, 400);
      assert.equal((await request('GET', '/auth/me', bearer(pending))).status, 403);
      const rejected = await prisma.user.findUniqueOrThrow({ where: { id: pending.id } });
      assert.equal(rejected.status, 'rejected');
      assert.equal(rejected.listingCredits, 0);
      assert.equal(await prisma.transaction.count({ where: { brokerId: pending.id } }), 0);
    });
    await t.test('concurrent registration decisions keep approval and the grant together', async () => {
      const applicant = await account('RaceBrokerPhone', 'broker', 'pending');
      const results = await Promise.all(['approve', 'reject'].map((action) =>
        request('POST', `/admin/registrations/${applicant.id}/${action}`, bearer(admin), {})));
      assert.equal(results.filter((result) => result.status === 200).length, 1);
      assert.ok(results.every((result) => [200, 400, 409].includes(result.status)));
      const approved = results[0].status === 200;
      const row = await prisma.user.findUniqueOrThrow({ where: { id: applicant.id } });
      assert.equal(row.status, approved ? 'active' : 'rejected');
      assert.equal(row.listingCredits, approved ? 3 : 0);
      assert.equal(await prisma.transaction.count({ where: { brokerId: applicant.id } }), approved ? 1 : 0);
    });
    await t.test('nonparticipants cannot inspect, send, or mark private messages read', async () => {
      const listing = await prisma.listing.create({ data: { brokerId: broker.id, title: 'Chat property', propertyType: 'apartment', offerType: 'sale', price: 100, city: 'Cairo', adLicenseNo: 'TEST', moderationStatus: 'approved' } });
      const created = await request('POST', '/conversations', bearer(seeker), { listing_id: listing.id });
      assert.equal(created.status, 201);
      const id = created.body.conversation.id;
      const sent = await request('POST', `/conversations/${id}/messages`, bearer(broker), { body: 'Private message' });
      assert.equal(sent.status, 201);
      for (const route of [`/conversations/${id}`, `/conversations/${id}/messages`]) {
        assert.equal((await request('GET', route)).status, 401);
        assert.equal((await request('GET', route, bearer(otherBroker))).status, 403);
      }
      assert.equal((await request('POST', `/conversations/${id}/messages`, bearer(otherBroker), { body: 'Intrusion' })).status, 403);
      assert.equal((await request('GET', '/conversations', bearer(otherBroker))).body.conversations.length, 0);
      assert.equal((await prisma.message.findUniqueOrThrow({ where: { id: sent.body.message.id } })).readAt, null);
      assert.equal((await request('GET', `/conversations/${id}/messages`, bearer(seeker))).status, 200);
      assert.ok((await prisma.message.findUniqueOrThrow({ where: { id: sent.body.message.id } })).readAt);
      assert.equal((await request('POST', `/conversations/${id}/messages`, bearer(seeker), { body: ' ' })).status, 400);
    });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (database) await database.cleanup();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
