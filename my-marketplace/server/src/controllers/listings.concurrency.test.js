import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTestDatabase } from '../../test/database.js';
import express from 'express';

test('parallel creates and boosts cannot overspend, and failed writes refund the debit', async (t) => {
  let prisma;
  let database;
  let server;
  try {
    database = await createTestDatabase();
    prisma = database.prisma;
    await prisma.$executeRawUnsafe('CREATE FUNCTION prevent_negative_credits() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."listingCredits" < 0 THEN RAISE EXCEPTION \'negative balance\'; END IF; RETURN NEW; END $$');
    await prisma.$executeRawUnsafe('CREATE TRIGGER prevent_negative_credits BEFORE UPDATE OF "listingCredits" ON "User" FOR EACH ROW EXECUTE FUNCTION prevent_negative_credits()');
    const { createListing, boostListing } = await import('./listings.controller.js');
    const broker = await prisma.user.create({ data: {
      name: 'Test Broker', phone: 'test-broker', password: 'unused', role: 'broker',
      adLicense: 'TEST-LICENSE', listingCredits: 1,
    } });
    const app = express();
    app.use(express.json());
    // Deliberately stale snapshot shared by both requests reproduces the original race.
    app.use((req, _res, next) => { req.user = broker; next(); });
    app.post('/listings', createListing);
    app.post('/listings/:id/boost', boostListing);
    app.use((error, _req, res, next) => {
      if (res.headersSent) return next(error);
      res.status(500).json({ message: error.message });
    });
    server = await new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const payload = { title: 'Test property', property_type: 'apartment', offer_type: 'sale', price: 100, city: 'Cairo' };
    const post = async (route, body) => {
      const response = await fetch(`${baseUrl}${route}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    };
    const balance = async () => (await prisma.user.findUniqueOrThrow({ where: { id: broker.id } })).listingCredits;
    const checkRace = async (requests, expectedBalance) => {
      const results = await Promise.all(requests);
      assert.equal(results.filter((result) => result.status < 300).length, 1, JSON.stringify(results));
      const rejected = results.find((result) => result.status === 402);
      assert.equal(rejected?.body.code, 'INSUFFICIENT_CREDITS', JSON.stringify(results));
      assert.equal(results.find((result) => result.status < 300).body.credits_remaining, expectedBalance);
      assert.equal(await balance(), expectedBalance);
    };
    await t.test('two creates with one credit', async () => {
      await checkRace([post('/listings', payload), post('/listings', payload)], 0);
      assert.equal(await prisma.listing.count(), 1);
    });
    const first = await prisma.listing.findFirstOrThrow();
    await prisma.listing.update({ where: { id: first.id }, data: { moderationStatus: 'approved' } });
    const second = await prisma.listing.create({ data: {
      brokerId: broker.id, title: 'Second property', propertyType: 'apartment', offerType: 'sale',
      price: 100, city: 'Cairo', adLicenseNo: 'TEST-LICENSE', moderationStatus: 'approved',
    } });
    const boost = () => post(`/listings/${first.id}/boost`, { type: 'badge' });
    const setListing = (data) => prisma.listing.update({ where: { id: first.id }, data });
    const available = { moderationStatus: 'approved', status: 'active' };
    await prisma.user.update({ where: { id: broker.id }, data: { listingCredits: 60 } });
    for (const state of ['pending', 'rejected', 'hidden', 'sold', 'rented', 'deleted']) {
      await t.test(`boost rejects ${state} without spending credits`, async () => {
        const field = ['pending', 'rejected', 'hidden'].includes(state) ? 'moderationStatus' : 'status';
        await setListing({ ...available, [field]: state });
        const before = await balance();
        const response = await boost();
        if (state === 'deleted') {
          assert.ok(response.status >= 400 && response.status < 500);
        } else {
          assert.equal(response.status, 409);
          assert.equal(response.body.code, 'BOOST_NOT_ELIGIBLE');
        }
        assert.equal(await balance(), before);
      });
    }
    await setListing(available);
    await t.test('boost rechecks broker status after authentication', async () => {
      await prisma.user.update({ where: { id: broker.id }, data: { status: 'suspended' } });
      const before = await balance();
      assert.equal((await boost()).status, 409);
      assert.equal(await balance(), before);
      await prisma.user.update({ where: { id: broker.id }, data: { status: 'active' } });
    });
    await t.test('a concurrent hide commits while the boost waits, without charging', async () => {
      const before = await balance();
      let pendingBoost;
      await prisma.$transaction(async (tx) => {
        await tx.listing.update({ where: { id: first.id }, data: { moderationStatus: 'hidden' } });
        pendingBoost = boost();
        // Commit only after PostgreSQL confirms the request is blocked by this transaction.
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline) {
          const [row] = await tx.$queryRaw`
            SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted
              AND pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS waiting`;
          if (row.waiting) return;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        assert.fail('Boost did not wait for the listing update');
      });
      assert.equal((await pendingBoost).status, 409);
      assert.equal(await balance(), before);
      await setListing(available);
    });
    await t.test('approved active listing is charged once per boost and re-boost replaces the tier', async () => {
      const before = await balance();
      const badge = await boost();
      assert.equal(badge.status, 200);
      assert.equal(badge.body.listing.feature_type, 'badge');
      assert.equal(await balance(), before - 20);
      const top = await post(`/listings/${first.id}/boost`, { type: 'top', duration_days: 3 });
      assert.equal(top.status, 200);
      assert.equal(top.body.listing.feature_type, 'top');
      assert.ok(Date.parse(top.body.listing.featured_until) < Date.parse(badge.body.listing.featured_until));
      assert.equal(await balance(), before - 50);
      await setListing({ isFeatured: false, featureType: null, featuredUntil: null });
    });
    await t.test('two boosts with credits for one badge', async () => {
      await prisma.user.update({ where: { id: broker.id }, data: { listingCredits: 20 } });
      await checkRace([post(`/listings/${first.id}/boost`, { type: 'badge' }), post(`/listings/${second.id}/boost`, { type: 'badge' })], 0);
      assert.equal(await prisma.listing.count({ where: { isFeatured: true } }), 1);
    });
    await t.test('create competes with boost for the same balance', async () => {
      await prisma.user.update({ where: { id: broker.id }, data: { listingCredits: 20 } });
      await prisma.listing.updateMany({ data: { isFeatured: false, featureType: null, featuredUntil: null } });
      const results = await Promise.all([post('/listings', payload), post(`/listings/${first.id}/boost`, { type: 'badge' })]);
      assert.equal(results.filter((result) => result.status < 300).length, 1, JSON.stringify(results));
      assert.equal(results.find((result) => result.status === 402)?.body.code, 'INSUFFICIENT_CREDITS');
      const created = results[0].status === 201;
      assert.equal(await balance(), created ? 19 : 0);
      assert.equal(results.find((result) => result.status < 300).body.credits_remaining, await balance());
      assert.equal(await prisma.listing.count(), created ? 3 : 2);
      assert.equal(await prisma.listing.count({ where: { isFeatured: true } }), created ? 0 : 1);
    });
    await t.test('listing write failure rolls back deducted credits', async () => {
      await prisma.user.update({ where: { id: broker.id }, data: { listingCredits: 1 } });
      await prisma.$executeRawUnsafe("CREATE FUNCTION reject_test_listing() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'simulated write failure'; END $$");
      await prisma.$executeRawUnsafe('CREATE TRIGGER reject_test_listing BEFORE INSERT ON "Listing" FOR EACH ROW EXECUTE FUNCTION reject_test_listing()');
      const count = await prisma.listing.count();
      assert.equal((await post('/listings', payload)).status, 500);
      assert.equal(await balance(), 1);
      assert.equal(await prisma.listing.count(), count);
    });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (database) await database.cleanup();
  }
});
