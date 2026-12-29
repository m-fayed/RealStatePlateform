import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTestDatabase } from '../../test/database.js';

test('prospective listing credits', async (t) => {
  const { prisma, cleanup } = await createTestDatabase();
  t.after(cleanup);
  const { createListing, updateListing, changeListingStatus, deleteListing, listMyListings } = await import('./listings.controller.js');
  const { moderateListing, getStatistics, listTransactions } = await import('./admin.controller.js');
  const { listMyTransactions } = await import('./credits.controller.js');
  const broker = await prisma.user.create({ data: {
    name: 'Fixture', phone: 'credit-test', role: 'broker', password: 'unused', adLicense: 'TEST', listingCredits: 30,
  } });
  for (const status of ['completed', 'pending']) {
    await prisma.transaction.create({ data: {
      brokerId: broker.id, packageId: 'small', method: 'vodafone_cash', amount: 50, credits: 5, status,
    } });
  }

  async function call(handler, id, body, query = {}, user = broker) {
    const res = {
      code: 200,
      status(code) { this.code = code; return this; },
      json(payload) { this.body = payload; },
    };
    await handler({ user, params: { id }, body, query }, res, (error) => { throw error; });
    assert.ok(res.body);
    return res;
  }
  const create = async (offer_type = 'sale') => {
    const result = await call(createListing, null, { title: 'Fixture', city: 'Cairo', property_type: 'apartment', offer_type, price: 1 });
    assert.equal(result.code, 201);
    const id = result.body.listing.id;
    const charge = await readCharge(id);
    assert.equal(charge.brokerId, broker.id);
    assert.ok(charge.chargedAt instanceof Date);
    assert.equal(charge.firstApprovedAt, null);
    assert.equal(charge.refundedAt, null);
    return id;
  };
  const readCharge = (listingId) => prisma.listingCredit.findUnique({ where: { listingId } });
  const moderate = (id, action) => call(moderateListing, id, { action });
  const edit = (id) => call(updateListing, id, { title: 'Updated fixture' });
  const change = (id, status) => call(changeListingStatus, id, { status });
  const remove = (id, expected) => call(deleteListing, id, null, expected === undefined ? {} : { expected_refund: String(expected) });
  const eligible = async (id) => (await call(listMyListings)).body.listings.find((row) => row.id === id)?.refund_eligible;
  const balance = async () => (await prisma.user.findUniqueOrThrow({ where: { id: broker.id } })).listingCredits;
  const payments = async () => {
    const { transactions } = (await call(listTransactions)).body;
    return {
      ids: transactions.map((row) => row.id).sort(),
      revenue: transactions.filter((row) => row.status === 'completed').reduce((sum, row) => sum + row.amount, 0),
      pending: (await call(getStatistics)).body.pending_transactions,
      requests: (await call(listTransactions, null, null, { status: 'pending' })).body.transactions.length,
    };
  };
  const initial = await payments();
  assert.equal(initial.revenue, 50);
  assert.equal(initial.pending, 1);
  const returned = [];
  async function check(expectedBalance) {
    assert.equal(await balance(), expectedBalance);
    const { transactions, refunds } = (await call(listMyTransactions)).body;
    assert.deepEqual(transactions.map((row) => row.id).sort(), initial.ids);
    assert.deepEqual(refunds.map((row) => row.listing_id).sort(), [...returned].sort());
    for (const row of refunds) {
      assert.equal(row.credits, 1);
      assert.ok(row.refunded_at instanceof Date);
      assert.deepEqual(row.refunded_at, (await readCharge(row.listing_id)).refundedAt);
    }
    assert.deepEqual(await payments(), initial);
  }

  await t.test('rejection reserves the charge; concurrent and repeated deletes refund exactly once', async () => {
    const id = await create();
    await moderate(id, 'reject');
    assert.equal(await eligible(id), true);
    assert.equal((await remove(id, false)).code, 409);
    assert.equal((await call(deleteListing, id, null, {}, { id: 'other' })).code, 403);
    await check(29);
    const results = await Promise.all([remove(id, true), remove(id, true)]);
    assert.deepEqual(results.map((r) => r.code).sort(), [200, 404]);
    assert.deepEqual(results.find((r) => r.code === 200).body, { success: true, refund_issued: true, credits_remaining: 30 });
    returned.push(id);
    assert.equal((await remove(id)).code, 404);
    assert.equal((await edit(id)).code, 404);
    assert.equal((await change(id, 'active')).code, 404);
    assert.equal((await moderate(id, 'approve')).code, 404);
    assert.equal(await eligible(id), undefined);
    assert.deepEqual((await call(listMyTransactions, null, null, {}, { id: 'other' })).body.refunds, []);
    await check(30);
  });

  for (const state of ['pending', 'approved', 'hidden', 'sold', 'rented', 'reopened', 'approved then rejected', 'resubmitted', 'uncharged']) {
    await t.test(`no refund: ${state}`, async () => {
      const before = await balance();
      const legacy = state === 'uncharged';
      const id = legacy ? (await prisma.listing.create({ data: {
        brokerId: broker.id, title: 'Legacy', city: 'Cairo', propertyType: 'apartment', offerType: 'sale', price: 1, adLicenseNo: 'TEST',
      } })).id : await create(state === 'rented' ? 'rent' : 'sale');
      if (legacy) await moderate(id, 'reject');
      if (state === 'hidden') await moderate(id, 'hide');
      if (state === 'approved') await moderate(id, 'approve');
      if (state === 'approved then rejected') {
        await moderate(id, 'approve');
        const first = (await readCharge(id)).firstApprovedAt;
        assert.ok(first instanceof Date);
        await moderate(id, 'approve');
        await edit(id);
        await moderate(id, 'reject');
        assert.deepEqual((await readCharge(id)).firstApprovedAt, first);
      }
      if (['sold', 'rented', 'reopened'].includes(state)) {
        await moderate(id, 'reject');
        assert.equal((await change(id, state === 'reopened' ? 'sold' : state)).code, 200);
        if (state === 'reopened') await change(id, 'active');
        assert.ok((await readCharge(id)).firstApprovedAt instanceof Date);
      }
      if (state === 'resubmitted') {
        await moderate(id, 'reject');
        assert.equal(await eligible(id), true);
        assert.equal((await edit(id)).body.listing.moderation_status, 'pending');
        assert.equal((await remove(id, true)).code, 409);
      }
      assert.equal(await eligible(id), false);
      const expected = legacy ? before : before - 1;
      await check(expected);
      assert.deepEqual((await remove(id, false)).body, { success: true, refund_issued: false });
      if (legacy) assert.equal(await readCharge(id), null);
      else assert.equal((await readCharge(id)).refundedAt, null);
      await check(expected);
    });
  }

  await t.test('free resubmission followed by another rejection still allows one return', async () => {
    const before = await balance();
    const id = await create();
    await moderate(id, 'reject');
    await edit(id);
    await moderate(id, 'reject');
    await check(before - 1);
    assert.equal((await remove(id)).body.refund_issued, true);
    returned.push(id);
    await check(before);
  });

  for (const [name, transition] of [['approve', (id) => moderate(id, 'approve')], ['sell', (id) => change(id, 'sold')], ['edit', edit]]) {
    await t.test(`concurrent ${name} and delete have a single consistent outcome`, async () => {
      const before = await balance();
      const id = await create();
      await moderate(id, 'reject');
      const [changed, deleted] = await Promise.all([transition(id), remove(id)]);
      assert.equal(deleted.code, 200);
      assert.ok([200, 404].includes(changed.code));
      const refunded = changed.code === 404;
      assert.equal(deleted.body.refund_issued, refunded);
      assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id } })).status, 'deleted');
      assert.equal(Boolean((await readCharge(id)).firstApprovedAt), !refunded && name !== 'edit');
      if (refunded) returned.push(id);
      await check(refunded ? before : before - 1);
    });
  }

  await t.test('failed charge and first-approval writes roll back the associated listing and balance changes', async () => {
    const before = await balance();
    const id = await create();
    await moderate(id, 'reject');
    const count = await prisma.listing.count();
    await prisma.$executeRaw`CREATE FUNCTION fail_charge() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture'; END $$`;
    await prisma.$executeRaw`CREATE TRIGGER fail_charge BEFORE INSERT OR UPDATE ON "ListingCredit" FOR EACH ROW EXECUTE FUNCTION fail_charge()`;
    try {
      await assert.rejects(create(), /fixture/);
      assert.equal(await prisma.listing.count(), count);
      await assert.rejects(moderate(id, 'approve'), /fixture/);
      await assert.rejects(change(id, 'sold'), /fixture/);
      assert.equal(await eligible(id), true);
      await check(before - 1);
    } finally {
      await prisma.$executeRaw`DROP TRIGGER fail_charge ON "ListingCredit"`;
    }
  });

  await t.test('a failed balance increment rolls back deletion and the refund marker', async () => {
    const before = await balance();
    const id = await create();
    await moderate(id, 'reject');
    await prisma.$executeRaw`CREATE FUNCTION fail_refund() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture'; END $$`;
    await prisma.$executeRaw`CREATE TRIGGER fail_refund BEFORE UPDATE OF "listingCredits" ON "User" FOR EACH ROW EXECUTE FUNCTION fail_refund()`;
    await assert.rejects(remove(id), /fixture/);
    assert.equal(await eligible(id), true);
    assert.equal((await readCharge(id)).refundedAt, null);
    await check(before - 1);
  });
});
