import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';
import { readFile } from 'node:fs/promises';
import { parseMessage } from '../src/chatbot/index.js';
import { translate } from '../src/i18n/language.js';
import {
  applyUserMessage,
  classifySearchError,
  createSearchState,
  mergeSearchState,
  normalizeSearchResponse,
  safeListing,
  scrubUserMessage,
  totalResultsLabel,
} from '../src/chatbot/conversation.js';

test('conversation keeps follow-ups, pending price, and non-search FAQs separate', () => {
  const first = parseMessage('عايز شقة في المعادي بمليون وثلث');
  const pendingOffer = mergeSearchState(first, parseMessage('للبيع'));
  assert.deepEqual(pendingOffer.missing, ['price']);
  assert.equal(pendingOffer.intent, 'clarify');

  const completed = mergeSearchState(pendingOffer, parseMessage('مليون'));
  assert.equal(completed.intent, 'search');
  assert.equal(completed.filters.max_price, 1000000);

  const faqState = applyUserMessage(completed, 'الكريدت بكام؟');
  assert.deepEqual(faqState.searchState, completed);
  assert.equal(faqState.parsed.faqId, 'credits');
});

test('new city and neighborhood values replace the opposite location filter', () => {
  const cityState = mergeSearchState(createSearchState(), parseMessage('للبيع في القاهرة'));
  const neighborhoodState = mergeSearchState(cityState, parseMessage('في المعادي'));
  assert.equal(neighborhoodState.filters.city, undefined);
  assert.equal(neighborhoodState.filters.neighborhood, 'المعادي');

  const replacedCity = mergeSearchState(neighborhoodState, parseMessage('في الجيزة'));
  assert.equal(replacedCity.filters.neighborhood, undefined);
  assert.equal(replacedCity.filters.city, 'الجيزة');
});

test('pending price is removed when a later amount is unreadable', () => {
  const previous = parseMessage('عايز شقة للبيع في القاهرة ب 2 مليون');
  const next = mergeSearchState(previous, parseMessage('مليون وثلث'));
  assert.equal(next.intent, 'clarify');
  assert.deepEqual(next.missing, ['price']);
  assert.equal(next.filters.max_price, undefined);
});

test('search response and errors are normalized without exposing extra fields', () => {
  const listing = safeListing({ id: '1', title: 'hidden', phone: 'hidden', price: 100, city: 'القاهرة' });
  assert.deepEqual(Object.keys(listing).sort(), ['area', 'city', 'id', 'image_url', 'offer_type', 'price', 'property_type', 'rooms', 'size_sqm']);
  assert.equal(normalizeSearchResponse({ data: { listings: [listing], total: 1 } }).total, 1);
  assert.equal(classifySearchError({ response: { status: 429 } }), 'rate');
  assert.equal(classifySearchError(new Error('offline')), 'network');
  assert.deepEqual(normalizeSearchResponse({ data: { listings: [], total: 0 } }), { listings: [], total: 0 });
});

test('phone text is scrubbed before it is displayed', () => {
  assert.deepEqual(scrubUserMessage('رقمي ٠١٠١٢٣٤٥٦٧٨ كلمني'), { text: 'رقمي  كلمني', removedPhone: true });
});

test('result counts use the localized singular only for one', () => {
  const label = (count, language) => totalResultsLabel(count, (key, values) => translate(key, values, language));
  assert.equal(label(1, 'en'), '1 result');
  assert.equal(label(1, 'ar'), 'نتيجة واحدة');
  assert.equal(label(0, 'en'), '0 results');
  assert.equal(label(2, 'en'), '2 results');
});

test('the sheet stays below sm and clears the navbar with a scrollable message region', async () => {
  const css = await readFile(new URL('../src/index.css', import.meta.url), 'utf8');
  const mobile = css.split('@media (width < 40rem) {')[1];
  assert.ok(mobile);
  assert.match(mobile, /\.assistant-widget-open\s*\{[^}]*z-index: 45;[^}]*inset: 0;[^}]*height: 100dvh;/);
  assert.match(mobile, /\.assistant-panel\s*\{[^}]*safe-area-inset-top[^}]*safe-area-inset-bottom/);
  assert.match(mobile, /\.assistant-messages\s*\{[^}]*overflow-y: auto;/);
  assert.match(mobile, /\.assistant-widget-open \.assistant-launcher\s*\{\s*display: none;/);
});

test('assistant launcher and open panel render with accessible attributes', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { default: AssistantWidget } = await server.ssrLoadModule('/src/components/AssistantWidget.jsx');
    const { LanguageProvider } = await server.ssrLoadModule('/src/context/LanguageContext.jsx');
    const markup = renderToStaticMarkup(
      React.createElement(LanguageProvider, null,
        React.createElement(MemoryRouter, null,
          React.createElement(AssistantWidget, { initialOpen: true }),
        ),
      ),
    );
    assert.match(markup, /aria-expanded="true"/);
    assert.match(markup, /id="assistant-panel"/);
    assert.match(markup, /aria-live="polite"/);
    assert.match(markup, /Search for a property/);
    assert.match(markup, /assistant-widget-open/);
    assert.match(markup, /assistant-header.*?assistant-icon-button.*?assistant-messages.*?assistant-actions.*?assistant-form/s);
    const closed = renderToStaticMarkup(React.createElement(LanguageProvider, null,
      React.createElement(MemoryRouter, null, React.createElement(AssistantWidget))));
    assert.match(closed, /aria-expanded="false"/);
    assert.doesNotMatch(closed, /assistant-widget-open|id="assistant-panel"/);
  } finally {
    await server.close();
  }
});
