import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { createServer } from 'vite';
import { en, ar } from '../src/i18n/dictionaries.js';
import { applyLanguage, readLanguage, getLanguage, translate, cityLabel, localizeFeedback } from '../src/i18n/language.js';
import { formatCurrency, formatDate, formatNumber, formatTime } from '../src/utils/formatters.js';

const storage = (value) => ({ getItem: (key) => { assert.equal(key, 'aqari-lang'); return value; } });

test('new visitors default to English', () => {
  assert.equal(readLanguage(storage(null)), 'en');
});

test('saved language choices are restored', () => {
  for (const language of ['ar', 'en']) assert.equal(readLanguage(storage(language)), language);
});

test('invalid saved values fall back to English', () => {
  for (const invalid of ['fr', 'AR', '', 'rtl', 'undefined']) assert.equal(readLanguage(storage(invalid)), 'en');
});

test('blocked storage keeps English usable', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(readLanguage(blocked), 'en');
  const root = {};
  assert.equal(applyLanguage('ar', root, blocked), 'ar');
  assert.equal(root.dir, 'rtl');
  applyLanguage('en', {}, blocked);
});

test('English and Arabic have identical keys and interpolation placeholders', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ar).sort());
  for (const key of Object.keys(en)) {
    assert.ok(en[key].length && ar[key].length, key);
    assert.deepEqual(en[key].match(/\{\w+\}/g)?.sort(), ar[key].match(/\{\w+\}/g)?.sort(), key);
  }
});

test('switching language persists the choice and flips document language and direction immediately', () => {
  const root = {};
  const saved = [];
  const targetStorage = { setItem: (key, value) => saved.push([key, value]) };
  for (const [language, dir] of [['ar', 'rtl'], ['en', 'ltr']]) {
    applyLanguage(language, root, targetStorage);
    assert.deepEqual(root, { lang: language, dir });
    assert.equal(getLanguage(), language);
    assert.deepEqual(saved.at(-1), ['aqari-lang', language]);
  }
});

test('language and theme resolve together before first paint for saved and invalid choices', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const language of [null, 'en', 'ar', 'invalid']) {
    for (const theme of [null, 'light', 'dark', 'invalid']) {
      for (const systemDark of [true, false]) {
        let dark;
        const root = { classList: { toggle: (_, value) => { dark = value; } } };
        runInNewContext(script, {
          localStorage: { getItem: (key) => key === 'aqari-lang' ? language : theme },
          matchMedia: () => ({ matches: systemDark }), document: { documentElement: root },
        });
        assert.equal(root.lang, language === 'ar' ? 'ar' : 'en');
        assert.equal(root.dir, language === 'ar' ? 'rtl' : 'ltr');
        assert.equal(dark, theme === 'dark' || (theme !== 'light' && systemDark));
      }
    }
  }
});

test('numbers, currency, dates and times use the active locale', () => {
  const date = '2026-12-16T12:30:00Z';
  for (const [language, locale] of [['en', 'en-US'], ['ar', 'ar-EG']]) {
    applyLanguage(language, {}, { setItem() {} });
    assert.equal(formatNumber(12345), new Intl.NumberFormat(locale).format(12345));
    assert.equal(formatCurrency(12345), new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP' }).format(12345));
    assert.equal(formatDate(date), new Intl.DateTimeFormat(locale).format(new Date(date)));
    assert.equal(formatTime(date), new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(date)));
  }
  applyLanguage('en', {}, { setItem() {} });
});

test('city labels translate without changing city identifiers or unknown user content', () => {
  assert.equal(cityLabel(ar.cairo, 'en'), en.cairo);
  assert.equal(cityLabel(ar.cairo, 'ar'), ar.cairo);
  assert.equal(cityLabel('My custom city', 'ar'), 'My custom city');
  assert.equal(translate('photoCount', { p0: 12 }, 'ar'), ar.photoCount.replace('{p0}', new Intl.NumberFormat('ar-EG').format(12)));
});

test('signup rate-limit feedback follows the selected language in both directions', () => {
  const english = 'Too many registration attempts. Please try again later.';
  const arabic = 'تجاوزت الحد المسموح لمحاولات التسجيل. يرجى المحاولة لاحقاً.';
  assert.equal(localizeFeedback(english, 'ar'), arabic);
  assert.equal(localizeFeedback(arabic, 'en'), english);
});

test('visible feedback switches language and preserves interpolated user content', () => {
  const message = translate('fileIsTooLargeCountMaximumSize', { p0: '6 MB' }, 'en');
  assert.equal(localizeFeedback(message, 'ar'), translate('fileIsTooLargeCountMaximumSize', { p0: '6 MB' }, 'ar'));
  assert.equal(localizeFeedback('Phone already registered', 'ar'), ar['Phone already registered']);
  assert.equal(localizeFeedback('تم رفض الحساب: Custom reason', 'en'), 'Account was rejected: Custom reason');
});

test('shared API client sends the active language for JSON and multipart requests', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem() {} } });
    const { default: client } = await server.ssrLoadModule('/src/services/api.js');
    const { applyLanguage: switchLanguage } = await server.ssrLoadModule('/src/i18n/language.js');
    for (const language of ['en', 'ar', 'en']) {
      switchLanguage(language, {});
      for (const contentType of ['application/json', 'multipart/form-data']) {
        await client.get('/language-probe', {
          headers: { 'Content-Type': contentType },
          adapter: async (config) => {
            assert.equal(config.headers['Accept-Language'], language);
            return { data: { success: true }, status: 200, statusText: 'OK', headers: {}, config };
          },
        });
      }
    }
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else delete globalThis.localStorage;
    await server.close();
  }
});

test('private document downloads use the configured API', async (t) => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  const saved = new Map();
  function stub(name, value) {
    saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  t.after(async () => {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
    await server.close();
  });

  const origin = 'https://app.example.test';
  const session = crypto.randomUUID();
  const requests = [];
  const downloads = [];
  const alerts = [];
  stub('window', { location: new URL(origin) });
  stub('localStorage', { getItem: (key) => key === 'token' ? session : null });
  stub('alert', (message) => alerts.push(message));
  stub('document', {
    body: { appendChild() {} },
    createElement: () => ({ click() { downloads.push(this.download); }, remove() {} }),
  });
  const { default: client } = await server.ssrLoadModule('/src/services/api.js');
  const { downloadPrivateDocument } = await server.ssrLoadModule('/src/services/documents.js');
  client.defaults.adapter = async (config) => {
    requests.push({
      url: new URL(client.getUri(config), origin).href,
      authorized: config.headers.Authorization === `Bearer ${session}`,
      type: config.responseType,
    });
    return { data: new Blob(['document']), status: 200, headers: {}, config };
  };
  const timer = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn, delay, ...args) => delay === 60000 ? fn() : timer(fn, delay, ...args));
  const license = `cld-license-${'a'.repeat(32)}.png`;
  const receipt = `cld-receipt-${'b'.repeat(32)}.pdf`;
  for (const [name, base, input, filename] of [
    ['HTTP license on an HTTPS site', '/api', `http://app.example.test/api/uploads/documents/${license}`, license],
    ['foreign receipt origin is discarded', 'https://api.example.test/api/', `https://old.example.test/api/uploads/documents/${receipt}`, receipt],
    ['root-relative license', '/api', `/api/uploads/documents/${license}`, license],
    ['relative local receipt', 'http://localhost:5002/api', 'api/uploads/documents/123-abc.jpg', '123-abc.jpg'],
  ]) {
    await t.test(name, async () => {
      client.defaults.baseURL = base;
      await downloadPrivateDocument(input);
      const url = new URL(`${base.replace(/\/$/, '')}/uploads/documents/${filename}`, origin).href;
      assert.deepEqual(requests.splice(0), [{ url, authorized: true, type: 'blob' }]);
      assert.deepEqual(downloads.splice(0), [filename]);
      assert.equal(alerts.length, 0);
    });
  }

  await t.test('invalid routes, traversal and extra segments send no request', async () => {
    const route = '/api/uploads/documents/';
    const invalid = [
      '/uploads/photo.png', '/api/other/license.png', '/other' + route + license,
      route + '../license.png', route + 'extra/../license.png', route + '%2e%2e/license.png',
      route + 'subdir/license.png', route + 'subdir%2Flicense.png', route + 'subdir\\license.png',
      route + 'license.svg', route + 'license.png/extra', 'ftp://old.example.test' + route + license,
      'https://old.example.test:invalid' + route + license, 'https://old.example.test' + route + 'sub/%2e%2e/license.png',
      route + 'license.png?redirect=1', route + 'license.png#other', '//old.example.test' + route + license,
    ];
    for (const input of invalid) await downloadPrivateDocument(input);
    assert.equal(alerts.length, invalid.length);
    assert.deepEqual(requests, []);
    assert.deepEqual(downloads, []);
  });
});

test('screens render both languages and preserve listing data', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    const { renderScreen } = await server.ssrLoadModule('/tests/smoke-fixture.jsx');
    for (const [language, login, save] of [['en', 'Log in', 'Save changes'], ['ar', ar.logIn135, ar.saveChanges]]) {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage(language) });
      assert.ok(renderScreen('auth').includes(login));
      const edit = renderScreen('edit');
      assert.ok(edit.includes(save));
      assert.ok(edit.includes('Smoke Test Apartment'));
    }
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else delete globalThis.localStorage;
    await server.close();
  }
});
