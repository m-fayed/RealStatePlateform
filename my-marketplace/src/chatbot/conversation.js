import { faq, mergeFilters, parseMessage, scrubSensitive } from './index.js';

const SEARCH_INTENTS = new Set(['search', 'clarify']);

export function createSearchState() {
  return { filters: {}, missing: [], intent: 'clarify', language: 'en' };
}

export function mergeSearchState(previousState, parsedMessage) {
  const previous = previousState || createSearchState();
  const next = parsedMessage?.filters || {};
  const merged = mergeFilters(previous, parsedMessage);
  if (Object.hasOwn(next, 'city') && !Object.hasOwn(next, 'neighborhood')) {
    delete merged.filters.neighborhood;
  }
  if (Object.hasOwn(next, 'neighborhood') && !Object.hasOwn(next, 'city')) {
    delete merged.filters.city;
  }
  return merged;
}

export function applyUserMessage(previousState, text) {
  const parsed = parseMessage(text);
  return {
    parsed,
    searchState: SEARCH_INTENTS.has(parsed.intent)
      ? mergeSearchState(previousState, parsed)
      : previousState || createSearchState(),
  };
}

export function getFaqAnswer(parsed, fallbackLanguage = 'en') {
  const language = parsed?.language === 'ar' || parsed?.language === 'en'
    ? parsed.language
    : fallbackLanguage;
  return parsed?.faqId && faq[parsed.faqId] ? faq[parsed.faqId][language] : '';
}

export function removePrice(searchState) {
  const filters = { ...(searchState?.filters || {}) };
  delete filters.min_price;
  delete filters.max_price;
  const missing = (searchState?.missing || []).filter((item) => item !== 'price');
  return {
    ...searchState,
    filters,
    missing,
    intent: missing.length ? 'clarify' : 'search',
  };
}

export function safeListing(listing = {}) {
  return {
    id: listing.id,
    property_type: listing.property_type,
    offer_type: listing.offer_type,
    price: listing.price,
    city: listing.city,
    area: listing.area,
    rooms: listing.rooms,
    size_sqm: listing.size_sqm,
    image_url: listing.image_url ?? null,
  };
}

export function scrubUserMessage(text) {
  const scrubbed = scrubSensitive(text);
  return { text: scrubbed || '[phone number removed]', removedPhone: scrubbed !== text };
}

export function appliedFilterEntries(filters = {}) {
  return Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== '');
}

export function classifySearchError(error) {
  return error?.response?.status === 429 ? 'rate' : 'network';
}

export function normalizeSearchResponse(response) {
  return {
    listings: (response?.data?.listings || []).map(safeListing),
    total: Number(response?.data?.total || 0),
  };
}

export function totalResultsLabel(total, translate) {
  if (total === 1) return translate('assistantTotalResultOne');
  return translate('assistantTotalResults', { p0: total });
}
