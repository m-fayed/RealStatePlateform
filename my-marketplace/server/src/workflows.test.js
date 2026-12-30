import assert from 'node:assert/strict';
import { test } from 'node:test';
import process from 'node:process';
import { createTestDatabase } from '../test/database.js';
import jwt from 'jsonwebtoken';
import { serializeBrokerPublic } from './lib/serializers.js';
import { listingParams, readListingFilters } from './lib/publicSearch.js';

test('listing ownership, moderation, suspension and paginated read receipts', async (t) => {
  const previous = { JWT_SECRET: process.env.JWT_SECRET };
  let prisma;
  let database;
  let server;
  try {
    database = await createTestDatabase();
    prisma = database.prisma;
    process.env.JWT_SECRET = 'test-workflows-secret';
    const user = (name, role, status = 'active') => prisma.user.create({ data: { name, phone: name, password: 'unused', role, status, listingCredits: 5, adLicense: 'TEST' } });
    const broker = await user('Broker', 'broker');
    const buyer = await user('Buyer', 'seeker');
    const other = await user('Other Broker', 'broker');
    const admin = await user('Admin', 'admin');
    const pending = await user('Pending Broker', 'broker', 'pending');
    const token = (account) => jwt.sign({ sub: account.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const app = (await import('./app.js')).default;
    server = await new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const request = async (method, route, account, body, language = 'en') => {
      const response = await fetch(`${base}${route}`, { method, headers: {
        'Accept-Language': language,
        'Content-Type': 'application/json', ...(account ? { Authorization: `Bearer ${token(account)}` } : {}),
      }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: await response.json() };
    };
    const moderate = (id, action) => request('PATCH', `/admin/listings/${id}/moderation`, admin, { action, reason: 'Reviewed' });
    await t.test('public broker payload exposes only a boolean approval flag', async () => {
      const response = await request('GET', `/brokers/${broker.id}`);
      assert.equal(response.status, 200);
      assert.equal(response.body.broker.is_approved, true);
      assert.equal('status' in response.body.broker, false);
      assert.equal(serializeBrokerPublic(pending).is_approved, false);
      assert.equal('status' in serializeBrokerPublic(pending), false);
    });
    let listing;
    await t.test('create/edit/status preserve ownership, photos and moderation', async () => {
      const before = (await request('GET', '/auth/me', broker)).body.user.listingCredits;
      assert.equal(before, 8); // Five fixture credits plus the one-time welcome grant.
      const created = await request('POST', '/listings', broker, { title: 'Test property', property_type: 'apartment', offer_type: 'sale', city: 'Cairo', price: 100, images: ['https://example.com/property.png'] });
      assert.equal(created.status, 201);
      listing = created.body.listing;
      assert.equal(listing.moderation_status, 'pending');
      assert.equal((await request('GET', `/listings/${listing.id}`)).status, 404);
      assert.equal((await request('GET', '/listings/mine', broker)).body.listings.length, 1);
      assert.equal((await request('GET', '/listings/mine', buyer)).status, 403);
      assert.equal((await request('PUT', `/listings/${listing.id}`, other, { title: 'Stolen' })).status, 403);
      assert.equal((await request('PUT', `/listings/${listing.id}`, buyer, { title: 'Stolen' })).status, 403);
      assert.equal((await moderate(listing.id, 'approve')).status, 200);
      assert.equal((await request('GET', '/listings')).body.listings.length, 1);
      const edited = await request('PUT', `/listings/${listing.id}`, broker, { title: 'Updated property', floor: 0 });
      assert.equal(edited.status, 200);
      assert.deepEqual(edited.body.listing.images, listing.images);
      assert.equal(edited.body.listing.floor, 0);
      assert.equal(edited.body.listing.moderation_status, 'pending');
      assert.equal((await request('GET', '/auth/me', broker)).body.user.listingCredits, before - 1);
      assert.equal((await request('PATCH', `/listings/${listing.id}/status`, other, { status: 'sold' })).status, 403);
      assert.equal((await request('PATCH', `/listings/${listing.id}/status`, broker, { status: 'rented' })).status, 400);
      assert.equal((await request('PATCH', `/listings/${listing.id}/status`, broker, { status: 'sold' })).status, 200);
      await moderate(listing.id, 'approve');
      assert.equal((await request('GET', '/listings')).body.listings.length, 0);
      assert.equal((await request('GET', '/listings/mine', broker)).body.listings[0].status, 'sold');
      await request('PUT', `/listings/${listing.id}`, broker, { offer_type: 'rent' });
      assert.equal((await request('PATCH', `/listings/${listing.id}/status`, broker, { status: 'rented' })).status, 200);
      await request('PATCH', `/listings/${listing.id}/status`, broker, { status: 'active' });
    });
    await t.test('moderation and suspension are admin-only and control public visibility', async () => {
      assert.equal((await request('GET', '/admin/brokers', broker)).status, 403);
      assert.equal((await request('PATCH', `/admin/brokers/${broker.id}/suspension`, buyer, { suspended: true })).status, 403);
      assert.equal((await request('PATCH', `/admin/listings/${listing.id}/moderation`, broker, { action: 'approve' })).status, 403);
      assert.ok((await request('GET', '/admin/brokers', admin)).body.brokers.some((row) => row.id === broker.id));
      assert.equal((await request('GET', '/admin/listings', admin)).body.listings.length, 1);
      await moderate(listing.id, 'reject');
      assert.equal((await request('GET', `/listings/${listing.id}`)).status, 404);
      await moderate(listing.id, 'hide');
      await request('PATCH', `/listings/${listing.id}/status`, broker, { status: 'active' });
      const edited = await request('PUT', `/listings/${listing.id}`, broker, { title: 'Cannot bypass hide' });
      assert.equal(edited.body.listing.moderation_status, 'hidden');
      assert.equal((await request('GET', '/listings')).body.listings.length, 0);
      await moderate(listing.id, 'approve');
      assert.equal((await request('GET', `/listings/${listing.id}`)).status, 200);
      assert.equal((await request('PATCH', `/admin/brokers/${broker.id}/suspension`, admin, { suspended: true })).status, 200);
      assert.equal((await request('GET', '/auth/me', broker)).status, 403);
      assert.equal((await request('GET', '/listings/mine', broker)).status, 403);
      const balance = async () => (await prisma.user.findUniqueOrThrow({ where: { id: broker.id } })).listingCredits;
      const before = await balance();
      for (const language of ['en', 'ar']) {
        const boost = await request('POST', `/listings/${listing.id}/boost`, broker, { type: 'badge' }, language);
        assert.equal(boost.status, 409);
        assert.equal(boost.body.code, 'BOOST_NOT_ELIGIBLE');
        assert.match(boost.body.message, language === 'ar' ? /الترقية/ : /Boost/);
        assert.equal(await balance(), before);
      }
      assert.equal((await request('GET', '/listings')).body.listings.length, 0);
      assert.equal((await request('GET', `/brokers/${broker.id}`)).status, 404);
      assert.equal((await request('GET', `/listings/${listing.id}`)).status, 404);
      assert.equal((await request('POST', '/conversations', buyer, { listing_id: listing.id })).status, 404);
      assert.equal((await request('PATCH', `/admin/brokers/${pending.id}/suspension`, admin, { suspended: false })).status, 409);
      assert.equal((await request('PATCH', `/admin/brokers/${broker.id}/suspension`, admin, { suspended: false })).status, 200);
      assert.equal((await request('GET', '/listings')).body.listings.length, 1);
    });
    const privateFields = { email: 'broker@example.invalid', licenseImageUrl: 'https://example.invalid/license' };
    await prisma.user.update({ where: { id: broker.id }, data: privateFields });
    for (const [viewer, credential, showPhone] of [
      ['guest', null, false],
      ['invalid token', 'not-a-token', false],
      ['expired token', jwt.sign({ sub: buyer.id }, process.env.JWT_SECRET, { expiresIn: -60 }), false],
      ['inactive account', token(pending), false],
      ['missing account', token({ id: 'missing' }), false],
      ['active seeker', token(buyer), true],
      ['broker owner', token(broker), true],
      ['admin', token(admin), true],
    ]) {
      await t.test(`public broker privacy for ${viewer}`, async () => {
        const forbidden = ['email', 'broker_email', 'license_image_url', 'licenseImageUrl', 'moderation_reason', 'moderationReason'];
        if (!showPhone) forbidden.push('phone', 'broker_phone');
        function checkFields(value) {
          if (!value || typeof value !== 'object') return;
          for (const [key, child] of Object.entries(value)) {
            assert.ok(!forbidden.includes(key), `Unexpected public field: ${key}`);
            checkFields(child);
          }
        }
        async function read(route) {
          const response = await fetch(`${base}${route}`, {
            headers: credential ? { Authorization: `Bearer ${credential}` } : {},
          });
          assert.equal(response.status, 200);
          assert.equal(response.headers.get('cache-control'), 'private, no-store');
          assert.match(response.headers.get('vary'), /\bAuthorization\b/i);
          const data = await response.json();
          checkFields(data);
          return data;
        }
        const { listings } = await read('/listings');
        const detail = await read(`/listings/${listing.id}`);
        const profile = (await read(`/brokers/${broker.id}`)).broker;
        assert.equal(profile.ad_license_no, broker.adLicense);
        if (showPhone) assert.equal(profile.phone, broker.phone);
        for (const row of [listings[0], detail.listing, profile.listings[0]]) {
          assert.equal(row.id, listing.id);
          assert.equal(row.ad_license_no, listing.ad_license_no);
          if (showPhone) assert.equal(row.broker_phone, broker.phone);
        }
      });
    }
    await t.test('own profile and protected admin responses retain broker contact fields', async () => {
      const own = (await request('GET', '/auth/me', broker)).body.user;
      assert.equal(own.phone, broker.phone);
      assert.equal(own.email, privateFields.email);
      assert.equal(own.licenseImageUrl, privateFields.licenseImageUrl);
      const brokers = (await request('GET', '/admin/brokers', admin)).body.brokers;
      const managed = brokers.find((row) => row.id === broker.id);
      assert.equal(managed.phone, broker.phone);
      assert.equal(managed.email, privateFields.email);
      const applicant = await prisma.user.update({
        where: { id: pending.id }, data: { ...privateFields, email: 'pending@example.invalid' },
      });
      const registrations = (await request('GET', '/admin/registrations', admin)).body.registrations;
      const registration = registrations.find((row) => row.id === pending.id);
      assert.equal(registration.phone, applicant.phone);
      assert.equal(registration.email, applicant.email);
      assert.equal(registration.license_image_url, applicant.licenseImageUrl);
      assert.equal((await request('GET', '/listings/mine', broker)).body.listings[0].broker_phone, broker.phone);
      assert.equal((await request('GET', '/admin/listings', admin)).body.listings[0].broker_phone, broker.phone);
    });
    await t.test('new listing counts follow approval time and public visibility', async () => {
      const route = '/listings/new-count';
      const since = new Date(Date.now() - 60_000);
      const countSince = (date) => request('GET', route + '?since=' + encodeURIComponent(date.toISOString()));
      assert.equal((await request('GET', route)).status, 400);
      assert.equal((await request('GET', route + '?since=2026-02-30T00:00:00Z')).status, 400);

      await prisma.listing.update({ where: { id: listing.id }, data: { createdAt: new Date(since.getTime() - 60_000) } });
      assert.equal((await moderate(listing.id, 'approve')).status, 200);
      assert.deepEqual(await countSince(since), { status: 200, body: { success: true, count: 1 } });
      const { approvedAt } = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
      assert.equal((await countSince(approvedAt)).body.count, 0);

      assert.equal((await request('PATCH', '/listings/' + listing.id + '/status', broker, { status: 'rented' })).status, 200);
      assert.equal((await countSince(since)).body.count, 0);
      assert.equal((await request('PATCH', '/listings/' + listing.id + '/status', broker, { status: 'active' })).status, 200);
      assert.equal((await request('PATCH', '/admin/brokers/' + broker.id + '/suspension', admin, { suspended: true })).status, 200);
      assert.equal((await countSince(since)).body.count, 0);
      assert.equal((await request('PATCH', '/admin/brokers/' + broker.id + '/suspension', admin, { suspended: false })).status, 200);

      for (const action of ['reject', 'hide']) {
        assert.equal((await moderate(listing.id, action)).status, 200);
        assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).approvedAt, null);
        assert.equal((await countSince(since)).body.count, 0);
        assert.equal((await moderate(listing.id, 'approve')).status, 200);
      }
    });
    await t.test('public search filters on approved listings', async (t) => {
      const search = async (params) => {
        const response = await request('GET', `/listings?${new URLSearchParams(params)}`);
        assert.equal(response.status, 200);
        return response.body.listings.map((row) => row.property_type);
      };
      for (const [type, rooms, area, price] of [
        ['studio', 1, 'مدينة نصر', 100], ['penthouse', 4, 'Nasr City West', 200],
        ['clinic', 3, 'حي آمنة ٦', 300], ['land', null, null, 400],
      ]) {
        await t.test(`create, approve and find ${type}`, async () => {
          const created = await request('POST', '/listings', broker, {
            title: `Filter test ${type}`, property_type: type, offer_type: 'rent',
            city: 'القاهرة', rooms, area, price,
          });
          assert.equal(created.status, 201);
          assert.deepEqual(await search({ property_type: type }), []);
          assert.equal((await moderate(created.body.listing.id, 'approve')).status, 200);
          assert.deepEqual(await search({ property_type: type }), [type]);
        });
      }
      await t.test('rooms is inclusive and excludes unknowns', async () => {
        assert.deepEqual(await search({ rooms: 3, sort: 'price_asc' }), ['penthouse', 'clinic']);
        assert.deepEqual(await search({ min_rooms: 4 }), ['penthouse']);
        assert.deepEqual(await search({ rooms: 5 }), []);
      });
      await t.test('area uses bilingual aliases, normalization and literal substrings', async () => {
        for (const area of ['مدينه نصر', 'NASR CITY']) {
          assert.deepEqual(await search({ area, sort: 'price_desc' }), ['penthouse', 'studio']);
        }
        assert.deepEqual(await search({ neighborhood: 'حى إمنة 6' }), ['clinic']);
        assert.deepEqual(await search({ area: 'west' }), ['penthouse']);
        assert.deepEqual(await search({ area: '%' }), []);
      });
      await t.test('combined filters survive a shared URL and keep the same results', async () => {
        const selected = { city: 'القاهرة', area: 'مدينة نصر', rooms: '3', q: 'filter test',
          property_type: 'penthouse', offer_type: 'rent', min_price: '150', max_price: '200', sort: 'price_desc' };
        const url = new URL(`https://example.invalid/?${listingParams(selected)}`);
        const restored = readListingFilters(new URL(url.href).searchParams, ['القاهرة']);
        assert.deepEqual(restored, selected);
        assert.deepEqual(await search(selected), ['penthouse']);
        assert.deepEqual(await search(restored), await search(selected));
        assert.deepEqual(await search({ rooms: 3, area: 'Nasr City' }), ['penthouse']);
        assert.deepEqual(await search({ ...selected, area: 'Maadi' }), []);
      });
      await t.test('malformed filters are ignored without losing valid fields', async () => {
        assert.deepEqual(await search('rooms=2.5&min_price=bad&max_price=Infinity&area=%00&property_type=bogus&q=clinic'), ['clinic']);
        assert.deepEqual(await search('rooms=1&rooms=5&min_price=200&max_price=1&q=studio'), ['studio']);
      });
    });
    await t.test('database boost ranking includes an old listing beyond the newest 100', async () => {
      const newest = new Date('2026-12-01T00:00:00.000Z');
      await prisma.listing.createMany({
        data: Array.from({ length: 100 }, (_, index) => ({
          id: `new-unboosted-${index}`,
          brokerId: broker.id,
          title: `New unboosted ${index}`,
          propertyType: 'apartment',
          offerType: 'sale',
          price: 200 + index,
          city: 'Cairo',
          adLicenseNo: 'TEST',
          moderationStatus: 'approved',
          createdAt: new Date(newest.getTime() + index * 1000),
        })),
      });
      const oldBoosted = await prisma.listing.create({ data: {
        id: 'old-active-boost',
        brokerId: broker.id,
        title: 'Old boosted listing',
        propertyType: 'apartment',
        offerType: 'sale',
        price: 100,
        city: 'Cairo',
        adLicenseNo: 'TEST',
        moderationStatus: 'approved',
        isFeatured: true,
        featureType: 'premium',
        featuredUntil: new Date('2099-01-01T00:00:00.000Z'),
        createdAt: new Date('2020-01-01T00:00:00.000Z'),
      } });

      const response = await request('GET', '/listings');
      assert.equal(response.status, 200);
      assert.equal(response.body.listings.length, 100);
      assert.equal(response.body.listings[0].id, oldBoosted.id);
      assert.ok(response.body.listings.some((row) => row.id === oldBoosted.id));
      assert.equal(response.body.listings[0].broker.is_approved, true);
    });
    await t.test('PostgreSQL search ignores case and expired boosts lose priority', async () => {
      const ids = ['search-title', 'search-description', 'search-area'];
      const now = Date.now();
      await prisma.listing.createMany({ data: ids.map((id, index) => ({
        id, brokerId: broker.id, title: index === 0 ? 'MiXeD Search Value' : 'Search fixture',
        description: index === 1 ? 'MiXeD Search Value' : null,
        area: index === 2 ? 'MiXeD Search Value' : null,
        propertyType: 'apartment', offerType: 'sale', price: 100, city: 'Cairo',
        adLicenseNo: 'TEST', moderationStatus: 'approved',
        createdAt: new Date(now - index * 1000),
        isFeatured: index !== 0, featureType: index === 1 ? 'premium' : index === 2 ? 'badge' : null,
        featuredUntil: index === 1 ? new Date(now - 60_000) : index === 2 ? new Date(now + 60_000) : null,
      })) });
      const response = await request('GET', '/listings?q=mixed%20SEARCH%20value');
      assert.equal(response.status, 200);
      assert.deepEqual(response.body.listings.map((row) => row.id), [ids[2], ids[0], ids[1]]);
    });
    await t.test('cursor pages are stable, isolated and mark only incoming returned messages read', async () => {
      const created = await request('POST', '/conversations', buyer, { listing_id: listing.id });
      assert.equal(created.status, 201);
      const id = created.body.conversation.id;
      const timestamp = new Date('2026-11-16T10:00:00Z');
      await prisma.message.createMany({ data: Array.from({ length: 123 }, (_, index) => ({
        id: `message-${String(index).padStart(3, '0')}`, conversationId: id, senderId: broker.id, body: `Message ${index}`, createdAt: timestamp,
      })) });
      const own = await prisma.message.create({ data: { id: 'message-000-own', conversationId: id, senderId: buyer.id, body: 'Own message', createdAt: timestamp } });
      const unread = async () => (await request('GET', '/conversations', buyer)).body.conversations.find((row) => row.id === id).unread_count;
      assert.equal(await unread(), 123);
      assert.equal((await request('GET', `/conversations/${id}/messages`, other)).status, 403);
      assert.equal((await request('GET', `/conversations/${id}/messages?limit=51`, buyer)).status, 400);
      const first = await request('GET', `/conversations/${id}/messages`, buyer);
      assert.equal(first.body.messages.length, 50);
      assert.equal(first.body.messages[0].id, 'message-122');
      assert.ok(first.body.messages.every((message) => message.read_at));
      assert.equal(await unread(), 73);
      // A newer message inserted between requests must not shift older pages.
      const newest = await prisma.message.create({ data: { conversationId: id, senderId: broker.id, body: 'New incoming', createdAt: new Date('2026-11-16T11:00:00Z') } });
      const second = await request('GET', `/conversations/${id}/messages?cursor=${first.body.next_cursor}`, buyer);
      const third = await request('GET', `/conversations/${id}/messages?cursor=${second.body.next_cursor}`, buyer);
      const all = [...first.body.messages, ...second.body.messages, ...third.body.messages];
      assert.equal(new Set(all.map((message) => message.id)).size, 124);
      assert.equal(all.length, 124);
      assert.equal(third.body.next_cursor, null);
      assert.equal(third.body.has_more, false);
      assert.equal(await unread(), 1);
      assert.equal((await prisma.message.findUnique({ where: { id: own.id } })).readAt, null);
      const latest = await request('GET', `/conversations/${id}/messages`, buyer);
      assert.equal(latest.body.messages[0].id, newest.id);
      assert.equal(await unread(), 0);
      assert.equal((await request('GET', '/conversations', broker)).body.conversations[0].unread_count, 1);
      // Reading as the sender never marks their own messages; receiver reads do.
      await request('GET', `/conversations/${id}/messages?cursor=message-001`, broker);
      assert.ok((await prisma.message.findUnique({ where: { id: own.id } })).readAt);
      const unrelated = await prisma.conversation.create({ data: { listingId: listing.id, buyerId: other.id, brokerId: broker.id } });
      const foreign = await prisma.message.create({ data: { conversationId: unrelated.id, senderId: other.id, body: 'Private' } });
      assert.equal((await request('GET', `/conversations/${id}/messages?cursor=${foreign.id}`, buyer)).status, 400);
      assert.equal((await request('GET', `/conversations/${id}/messages?cursor=missing`, buyer)).status, 400);
    });
    await t.test('only the owner and admin receive moderation reasons, even after a chat starts', async () => {
      const { id } = await prisma.listing.create({ data: {
        brokerId: broker.id, title: 'Privacy fixture', propertyType: 'apartment', offerType: 'sale',
        price: 100, city: 'TestCity', adLicenseNo: 'TEST', moderationStatus: 'approved',
        moderationReason: 'Reviewed', // Exercise a non-null reason even on public reads.
      } });
      function withoutReason({ status, body }, expected = 200) {
        assert.equal(status, expected);
        assert.doesNotMatch(JSON.stringify(body), /"moderation_reason"|"moderationReason"|"Reviewed"/);
        return body;
      }
      for (const route of ['/listings?city=TestCity', '/assistant/listings?city=TestCity']) {
        assert.equal(withoutReason(await request('GET', route)).listings[0].id, id);
      }
      assert.equal(withoutReason(await request('GET', `/listings/${id}`)).listing.id, id);
      const profile = withoutReason(await request('GET', `/brokers/${broker.id}`)).broker;
      assert.ok(profile.listings.some((row) => row.id === id));
      const chat = withoutReason(await request('POST', '/conversations', buyer, { listing_id: id }), 201).conversation;
      assert.equal(chat.listing.id, id);

      const rejected = await moderate(id, 'reject');
      assert.equal(rejected.status, 200);
      const mine = (await request('GET', '/listings/mine', broker)).body.listings;
      const managed = (await request('GET', '/admin/listings', admin)).body.listings;
      for (const row of [rejected.body.listing, mine.find((r) => r.id === id), managed.find((r) => r.id === id)]) {
        assert.equal(row.moderation_status, 'rejected');
        assert.equal(row.moderation_reason, 'Reviewed');
      }
      const inbox = withoutReason(await request('GET', '/conversations', buyer)).conversations;
      assert.equal(inbox.find((row) => row.id === chat.id).listing.id, id);
      const detail = withoutReason(await request('GET', `/conversations/${chat.id}`, buyer));
      assert.equal(detail.conversation.listing.id, id);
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
