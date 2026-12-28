import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTestDatabase } from '../test/database.js';

test('read-only assistant listing search', async (t) => {
  const { prisma, cleanup } = await createTestDatabase({ inject: false });
  t.after(cleanup);
  // Simulate a moderation change between ranking and the final read, without a timing race.
  let afterRanking;
  const client = prisma.$extends({ query: {
    async $queryRaw({ args, query }) {
      const result = await query(args);
      if (afterRanking) {
        const change = afterRanking;
        afterRanking = undefined;
        await change();
      }
      return result;
    },
  } });
  t.mock.module(new URL('./lib/prisma.js', import.meta.url).href, { defaultExport: client });
  const app = (await import('./app.js')).default;
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let requests = 0;
  async function request(params = {}, expected = 200) {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${base}/assistant/listings${query ? `?${query}` : ''}`);
    requests++;
    assert.equal(res.status, expected);
    return res.json();
  }
  async function check(params, expected, total = expected.length) {
    const body = await request(params);
    assert.equal(body.total, total);
    assert.deepEqual(body.listings.map((row) => row.id), expected);
    return body;
  }

  await prisma.user.createMany({ data: ['active', 'pending', 'rejected', 'suspended'].map((status) => ({
    id: status, role: 'broker', status, name: 'Fixture', phone: `fixture-${status}`, password: 'unused',
  })) });
  async function seed(rows) {
    await prisma.listing.deleteMany();
    await prisma.listing.createMany({ data: rows.map((row, index) => ({
      id: String(index), brokerId: 'active', title: 'Fixture', description: 'Not public here',
      adLicenseNo: 'fixture', propertyType: 'apartment', offerType: 'rent', price: 100,
      city: 'القاهرة', area: 'الزمالك', rooms: 2, sizeSqm: 90, moderationStatus: 'approved',
      createdAt: new Date(Date.UTC(2020, 0, index + 1)), ...row,
    })) });
  }

  await t.test('individual filters, exact rooms and inclusive prices', async () => {
    await seed([{}, { rooms: 3, offerType: 'sale', price: 150.5 },
      { rooms: 0, city: 'Cairo', propertyType: 'villa', price: 200 }, { rooms: null, area: null }]);
    await check({ offer_type: 'sale' }, ['1']);
    await check({ property_type: 'villa' }, ['2']);
    await check({ city: 'القاهرة' }, ['3', '1', '0']);
    await check({ city: 'cairo' }, []);
    await check({ rooms: 2 }, ['0']);
    await check({ rooms: 0 }, ['2']);
    await check({ min_price: 150.5 }, ['2', '1']);
    await check({ max_price: 150.5 }, ['3', '1', '0']);
    const filters = { offer_type: 'sale', property_type: 'apartment', city: 'القاهرة',
      neighborhood: 'Zamalek', rooms: 3, min_price: 150.5, max_price: 150.5, limit: 1 };
    assert.deepEqual((await check(filters, ['1'])).filters, filters);
  });

  await t.test('neighborhood aliases work in both directions, including mixed case and digits', async () => {
    const pairs = [
      ['التجمع', 'Tagamoa'], ['التجمع الخامس', 'Fifth Settlement'], ['الزمالك', 'ZaMaLeK'],
      ['مدينه نصر', 'Nasr City'], ['المعادى', 'Maadi'], ['مصر الجديده', 'Heliopolis'],
      ['الشيخ زايد', 'Sheikh Zayed'], ['٦ أكتوبر', '6th of October'],
    ];
    for (const [ar, en] of pairs) {
      await seed([{ area: `شرق ${ar}` }, { area: `${en.toUpperCase()} West` }, { area: null }]);
      await check({ neighborhood: ar }, ['1', '0']);
      await check({ neighborhood: en }, ['1', '0']);
    }
  });

  await t.test('normalizes both sides before counting, ranking and limiting; literal substring only', async () => {
    await seed([{ area: 'حي آمنة ٦' }, { area: 'حى أمنه 6' }, { area: 'حي امنه ٦' },
      { area: 'elsewhere', isFeatured: true, featureType: 'premium' }, ...Array(8).fill({})]);
    await check({ neighborhood: 'حى إمنة ٦', limit: 1 }, ['2'], 3);
    await check({ neighborhood: 'امنه 6' }, ['2', '1', '0']);
    await check({ neighborhood: '%' }, []);
    await seed([{ area: 'Zone_A' }, { area: 'ZoneXA' }]);
    await check({ neighborhood: '_' }, ['0']);
    await seed([{ area: '٦ أكتوبر' }, { area: '6 اكتوبر' }]);
    await check({ neighborhood: '6 أكتوبر' }, ['1', '0']);
  });

  await t.test('every nonpublic state is excluded before the count and limit', async () => {
    await seed([{}, ...['sold', 'rented', 'deleted'].map((status) => ({ status })),
      ...['pending', 'rejected', 'hidden'].map((moderationStatus) => ({ moderationStatus })),
      ...['pending', 'rejected', 'suspended'].map((brokerId) => ({ brokerId }))]);
    await check({ neighborhood: 'Zamalek', limit: 1 }, ['0']);
    await check({ limit: 10 }, ['0']);
  });

  await t.test('a newly hidden listing is dropped on the final read', async () => {
    await seed([{}, {}]);
    afterRanking = () => prisma.listing.update({ where: { id: '1' }, data: { moderationStatus: 'hidden' } });
    const body = await request();
    assert.deepEqual(body.listings.map(({ id }) => id), ['0']);
  });

  await t.test('only nine public fields, first image or null, no view increment', async () => {
    const first = 'https://example.invalid/first.png';
    await seed([{}, { images: 'malformed' }, { images: JSON.stringify([first, 'https://example.invalid/second.png']) }]);
    const { listings } = await request();
    assert.deepEqual(listings[0], { id: '2', property_type: 'apartment', offer_type: 'rent', price: 100,
      city: 'القاهرة', area: 'الزمالك', rooms: 2, size_sqm: 90, image_url: first });
    assert.deepEqual(listings.map((row) => row.image_url), [first, null, null]);
    for (const row of listings) {
      for (const key of ['title', 'description', 'broker', 'broker_id', 'broker_name', 'broker_phone', 'email',
        'phone', 'license_image_url', 'ad_license_no', 'moderation_status', 'moderation_reason', 'views_count', 'images']) {
        assert.equal(Object.hasOwn(row, key), false, key);
      }
    }
    assert.equal(await prisma.listing.count({ where: { viewsCount: { not: 0 } } }), 0);
  });

  await t.test('boost tiers precede newest, expired boosts lose priority, limits do not change total', async () => {
    await seed([...[ 'badge', 'top', 'premium' ].map((featureType) => ({ isFeatured: true, featureType })),
      { isFeatured: true, featureType: 'premium', featuredUntil: new Date(0) }, ...Array(8).fill({})]);
    const order = ['2', '1', '0', '11', '10', '9', '8', '7', '6', '5'];
    assert.deepEqual((await check({}, order.slice(0, 5), 12)).filters, { limit: 5 });
    await check({ limit: 10 }, order, 12);
  });

  await t.test('rejects invalid, unknown, reversed and repeated filters without results', async () => {
    for (const params of [{ offer_type: 'buy' }, { property_type: 'other' }, { city: ' ' }, { neighborhood: '' },
      { rooms: -1 }, { rooms: 1.2 }, { rooms: '2abc' }, { rooms: 2147483648 }, { min_price: -1 },
      { max_price: 'Infinity' }, { min_price: '' }, { limit: 0 }, { limit: 11 }, { limit: 2.5 },
      { sort: 'price_asc' }, { 'city[]': 'test' }, { min_price: 2, max_price: 1 }, 'city=a&city=b', 'limit=1&limit=1']) {
      const body = await request(params, 400);
      assert.match(body.code, /^(INVALID_FILTER|INVALID_PRICE_RANGE|UNKNOWN_FILTER|REPEATED_FILTER)$/);
      assert.equal(Object.hasOwn(body, 'listings'), false);
    }
  });

  await t.test('per-IP assistant quota blocks request 61 for 15 minutes, not regular listing search', async (t) => {
    const originalVercel = process.env.VERCEL;
    t.after(() => {
      if (originalVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = originalVercel;
    });
    async function checkStatus(headers, expected) {
      const res = await fetch(`${base}/assistant/listings`, { headers });
      await res.text();
      assert.equal(res.status, expected);
    }

    while (requests < 60) await request();
    assert.equal(requests, 60);
    const blocked = await fetch(`${base}/assistant/listings`);
    assert.equal(blocked.status, 429);
    const retry = Number(blocked.headers.get('retry-after'));
    assert.ok(retry > 0 && retry <= 900);
    assert.equal((await fetch(`${base}/listings`)).status, 200);

    // The loopback quota is full, so any request falling back to req.ip must be blocked.
    await t.test('outside Vercel, forwarded headers cannot change the quota', async () => {
      process.env.VERCEL = '0';
      await checkStatus({ 'x-real-ip': '192.0.2.1', 'x-forwarded-for': '192.0.2.2' }, 429);
    });

    await t.test('Vercel falls back to req.ip for missing or invalid x-real-ip', async () => {
      process.env.VERCEL = '1';
      await checkStatus({ 'x-forwarded-for': '192.0.2.3' }, 429);
      await checkStatus({ 'x-real-ip': '999.0.0.1' }, 429);
      await checkStatus({ 'x-real-ip': '192.0.2.1, 192.0.2.2' }, 429);
    });

    await t.test('Vercel visitors with distinct IPv4 and IPv6 addresses have separate quotas', async () => {
      process.env.VERCEL = '1';
      const first = { 'x-real-ip': '192.0.2.1' };
      for (let i = 0; i < 60; i++) await checkStatus(first, 200);
      await checkStatus(first, 429);
      await checkStatus({ 'x-real-ip': '2001:db8::1' }, 200);
    });
  });
});
