import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { build, createServer } from 'vite';
import { en, ar } from '../src/i18n/dictionaries.js';
import { creditHistory, deletionConfirmation } from '../src/utils/listingCredit.js';
import { listingParams, readListingFilters } from '../server/src/lib/publicSearch.js';

test('theme is resolved in the head before paint, with saved choices taking precedence', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(script && html.indexOf(script[0]) < html.indexOf('</head>'));
  for (const stored of [null, 'light', 'dark', 'invalid']) {
    for (const systemDark of [true, false]) {
      let dark;
      runInNewContext(script[1], {
        localStorage: { getItem: (key) => { assert.ok(['aqari-theme', 'aqari-lang'].includes(key)); return key === 'aqari-theme' ? stored : null; } },
        matchMedia: (query) => { assert.equal(query, '(prefers-color-scheme: dark)'); return { matches: systemDark }; },
        document: { documentElement: { classList: { toggle: (name, value) => { assert.equal(name, 'dark'); dark = value; } } } },
      });
      assert.equal(dark, stored === 'dark' || (stored !== 'light' && systemDark));
    }
  }
  for (const systemDark of [true, false]) {
    let dark;
    runInNewContext(script[1], {
      localStorage: { getItem: () => { throw new Error('Storage blocked'); } },
      matchMedia: () => ({ matches: systemDark }),
      document: { documentElement: { classList: { toggle: (_, value) => { dark = value; } } } },
    });
    assert.equal(dark, systemDark);
  }
});

test('frontend renders authentication, listing editing and protected content', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { renderScreen } = await server.ssrLoadModule('/tests/smoke-fixture.jsx');
    assert.match(renderScreen('auth'), /Log in/);
    const edit = renderScreen('edit');
    assert.match(edit, /Save changes/);
    assert.match(edit, /value="Smoke Test Apartment"/);
    assert.match(edit, /photo\.png/);
    assert.match(renderScreen('card'), /Smoke Test Apartment/);
    assert.doesNotMatch(renderScreen('protected'), /Protected broker content/);
    assert.doesNotMatch(renderScreen('protected', { isAuthenticated: true, user: { role: 'seeker' } }), /Protected broker content/);
    assert.match(renderScreen('protected', { isAuthenticated: true, user: { role: 'broker' } }), /Protected broker content/);
    assert.doesNotMatch(renderScreen('protected', { loading: true, isAuthenticated: true, user: { role: 'broker' } }), /Protected broker content/);
  } finally { await server.close(); }
});

test('only a server-confirmed refund gets a promise; pending explicitly warns about resubmission', () => {
  assert.equal(deletionConfirmation({ moderation_status: 'rejected', refund_eligible: true }), 'deleteWithRefund');
  for (const moderation_status of ['approved', 'hidden', 'rejected']) {
    assert.equal(deletionConfirmation({ moderation_status, refund_eligible: false }), 'deleteWithoutRefund');
    assert.equal(deletionConfirmation({ moderation_status }), 'deleteWithoutRefund');
  }
  const key = deletionConfirmation({ moderation_status: 'pending', refund_eligible: false });
  assert.equal(key, 'deletePending');
  assert.match(en[key], /under review.*not get a credit back.*previously rejected/);
  assert.match(ar[key], /تحت المراجعة.*مش هيرجعلك الكريدت.*اترفض/);
});

test('new listing policy and non-payment refund history render in both languages', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    const { renderScreen } = await server.ssrLoadModule('/tests/smoke-fixture.jsx');
    const transactions = [{ id: 'purchase', created_at: '2026-12-01T12:00:00Z' }];
    const refunds = [{ listing_id: 'fixture', credits: 1, refunded_at: '2026-12-02T12:00:00Z' }];
    const history = creditHistory({ transactions, refunds });
    assert.deepEqual(history.map((row) => row.id), ['refund:fixture', 'purchase']);
    assert.deepEqual(creditHistory({ transactions }), transactions);
    for (const [language, policy, label] of [
      ['en', 'For new listings: if yours is rejected before ever being approved, you can edit it for free, or delete it and get your credit back.', 'Credit refunded for deleting a rejected listing'],
      ['ar', 'للإعلانات الجديدة: لو إعلانك اترفض قبل أي موافقة عليه، تقدر تعدّله مجانًا أو تمسحه ويرجعلك الكريدت.', 'استرداد كريدت بعد حذف إعلان مرفوض'],
    ]) {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => language, setItem() {} } });
      assert.ok(renderScreen('create').split('<button type="submit"')[0].includes(policy));
      assert.ok(!renderScreen('edit').includes(policy));
      const refund = renderScreen('refund', {}, history[0]);
      assert.ok(refund.includes(label));
      assert.match(refund, /\+[1١]/);
      assert.doesNotMatch(refund, /EGP|ج\.م/);
    }
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else delete globalThis.localStorage;
    await server.close();
  }
});

test('broker dashboard enables Boost only for public listings and explains why in both languages', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    const { renderScreen } = await server.ssrLoadModule('/tests/smoke-fixture.jsx');
    const listing = { moderation_status: 'approved', status: 'active', broker: { is_approved: true } };
    for (const [language, dictionary] of [['en', en], ['ar', ar]]) {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => language, setItem() {} } });
      const enabled = renderScreen('boost', {}, listing);
      assert.doesNotMatch(enabled, /<button[^>]* disabled=/);
      assert.ok(!enabled.includes(dictionary.boostPublicOnly));
      for (const state of [{ moderation_status: 'pending' }, { status: 'sold' }, { broker: { is_approved: false } }]) {
        const disabled = renderScreen('boost', {}, { ...listing, ...state });
        assert.match(disabled, /<button[^>]* disabled=/);
        assert.ok(disabled.includes(dictionary.boostPublicOnly));
      }
    }
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else delete globalThis.localStorage;
    await server.close();
  }
});

test('broker contact requires both a session and a returned phone, with bilingual sign-in links', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    const { renderScreen } = await server.ssrLoadModule('/tests/smoke-fixture.jsx');
    const session = { isAuthenticated: true };
    const contact = { phone: 'fixture' };
    for (const [language, prompt] of [['en', 'Sign in to contact'], ['ar', 'سجّل الدخول للتواصل']]) {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => language, setItem() {} } });
      for (const [auth, data] of [[{}, {}], [session, {}], [{}, contact]]) {
        const guest = renderScreen('contact', auth, data);
        assert.match(guest, /href="\/auth"/);
        assert.ok(guest.includes(prompt));
        assert.doesNotMatch(guest, /Contact details/);
      }
      assert.equal(renderScreen('contact', session, contact), 'Contact details');
    }
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else delete globalThis.localStorage;
    await server.close();
  }
});

test('invalid search URLs ignore individual bad values and keep valid fields', () => {
  const defaults = readListingFilters(new URLSearchParams());
  for (const invalid of ['rooms=-1', 'rooms=3.5', 'rooms=2147483648', 'rooms=2&rooms=4',
    'city=unknown', 'property_type=unknown', 'offer_type=other', 'min_price=NaN', 'max_price=-2',
    'min_price=20&max_price=10', 'sort=other', 'area=%00', 'area=%E0%A4', 'extra=ignored']) {
    const restored = readListingFilters(new URLSearchParams(invalid + '&q=valid'), [ar.cairo]);
    assert.deepEqual(restored, { ...defaults, q: 'valid' });
    assert.equal(listingParams(restored).toString(), 'q=valid');
  }
});

test('Home restores bilingual search controls and quick types from a shared URL', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    const { renderScreen } = await server.ssrLoadModule('/tests/smoke-fixture.jsx');
    const selected = { city: ar.cairo, area: 'Nasr City', rooms: '3', property_type: 'clinic',
      offer_type: 'rent', min_price: '50', max_price: '500', q: 'مكتب + office', sort: 'price_desc' };
    const route = '/?' + listingParams(selected);
    for (const [language, dictionary] of [['en', en], ['ar', ar]]) {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => language, setItem() {} } });
      const page = renderScreen('filters', {}, { route });
      assert.ok(page.includes(language === 'ar' ? 'الحد الأدنى للغرف' : 'Minimum rooms'));
      assert.ok(page.includes(language === 'ar' ? 'الحي' : 'Neighborhood'));
      assert.ok(page.includes('selected="">3+</option>'));
      for (const value of [selected.city, 'clinic', 'price_desc']) assert.ok(page.includes(`value="${value}" selected=""`));
      for (const value of [selected.q, selected.area, '50', '500']) assert.ok(page.includes(`value="${value}"`));
      for (const type of ['apartment', 'villa', 'duplex', 'shop', 'office', 'warehouse', 'studio', 'penthouse', 'clinic', 'land']) {
        assert.ok(page.includes(`>${dictionary[type]}</option>`));
        assert.ok(page.split('<aside>')[0].includes(dictionary[type]));
      }
    }
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else delete globalThis.localStorage;
    await server.close();
  }
});

test('mobile filters render collapsed with an active-filter count', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    const { renderScreen } = await server.ssrLoadModule('/tests/smoke-fixture.jsx');
    for (const [language, label] of [['en', 'Filters'], ['ar', 'الفلاتر']]) {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => language, setItem() {} } });
      const collapsed = renderScreen('filters');
      assert.match(collapsed, /aria-expanded="false"/);
      assert.match(collapsed, /id="listing-filter-fields" class="hidden lg:mt-0 lg:block"/);
      assert.ok(collapsed.includes(label));

      const active = renderScreen('activeFilters');
      assert.match(active, /aria-expanded="false"/);
      assert.match(active, /aria-controls="listing-filter-fields"[\s\S]*?<span class="badge-brand">[^<]+<\/span>/);
    }
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else delete globalThis.localStorage;
    await server.close();
  }
});

test('demo login buttons are visible only with the frontend demo flag enabled', async () => {
  for (const flag of ['true', 'false']) {
    const server = await createServer({
      define: { 'import.meta.env.VITE_DEMO_MODE': JSON.stringify(flag) },
      server: { middlewareMode: true, hmr: false },
      appType: 'custom',
    });
    try {
      const { renderScreen } = await server.ssrLoadModule('/tests/smoke-fixture.jsx');
      const login = renderScreen('auth');
      for (const label of ['Try seeker account', 'Try broker account']) {
        assert.equal(login.includes(label), flag === 'true');
      }
    } finally { await server.close(); }
  }
});

test('demo payment visibility and history labels follow the frontend flag in both languages', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { visiblePaymentMethods, creditMethodLabels } = await server.ssrLoadModule('/src/utils/creditPayment.js');
    assert.deepEqual(visiblePaymentMethods(['vodafone_cash', 'demo'], false), ['vodafone_cash']);
    assert.deepEqual(visiblePaymentMethods(['vodafone_cash', 'demo'], true), ['vodafone_cash', 'demo']);
    for (const dictionary of [en, ar]) {
      const labels = creditMethodLabels((key) => dictionary[key]);
      assert.equal(labels.demo, dictionary.instantDemoPayment);
      assert.equal(labels.free_grant, dictionary.freeWelcomeCredits);
    }
    assert.equal(en.demoPaymentAvailableMessage, 'Demo payment is available. Package credits are added instantly; no real payment is made.');
    assert.equal(ar.demoPaymentAvailableMessage, 'الدفع التجريبي متاح. يُضاف رصيد الحزمة فوراً دون دفع حقيقي.');
  } finally { await server.close(); }
});

test('checkout reserves the instant demo button for an offered, selected demo method in both languages', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    const { renderScreen } = await server.ssrLoadModule('/tests/smoke-fixture.jsx');
    const checkout = (availableMethods, demoMode) => renderScreen('checkout', {}, { availableMethods, demoMode });
    for (const [language, dictionary] of [['en', en], ['ar', ar]]) {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => language, setItem() {} } });
      for (const html of [checkout([], false), checkout(['demo'], false)]) {
        assert.ok(!html.includes(dictionary.instantDemoPayment));
        assert.match(html, /<button[^>]* disabled=/);
        assert.ok(html.includes(`>${dictionary.noPaymentMethodIsCurrentlyAvailable}</button>`));
      }
      const demo = checkout(['demo'], true);
      assert.doesNotMatch(demo, /<button[^>]* disabled=/);
      assert.ok(demo.includes(`>${dictionary.instantDemoPayment}</button>`));
      for (const manual of ['vodafone_cash', 'instapay']) {
        assert.ok(checkout([manual, 'demo'], true).includes(`>${dictionary.confirmPaymentRequest}</button>`));
      }
      for (const sandbox of ['card', 'fawry']) {
        assert.ok(!checkout([sandbox], false).includes(dictionary.instantDemoPayment));
      }
    }
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else delete globalThis.localStorage;
    await server.close();
  }
});

test('production frontend bundles successfully with English LTR entry point', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'marketplace-smoke-build-'));
  try {
    await build({ logLevel: 'warn', build: { outDir: directory, emptyOutDir: true } });
    const html = await readFile(path.join(directory, 'index.html'), 'utf8');
    assert.match(html, /lang="en" dir="ltr"/);
    assert.match(html, /assets\/index-.*\.js/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
