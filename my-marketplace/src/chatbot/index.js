import { ar, en } from '../i18n/dictionaries.js';
import { matchFaq } from './faq.js';
import { numericFilters } from './numbers.js';

export { faq } from './faq.js';

// Preserve all non-phone text, including the original digits in budgets.
const mobile = /(?<!\p{Nd})(?:[0٠]|\+[2٢][0٠][ -]?)[1١](?:[ -]?[0-9٠-٩]){9}(?!\p{Nd})/gu;
export function scrubSensitive(text) {
  return text.replace(mobile, '');
}

function normalize(text) {
  return text.toLowerCase().replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660)
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ـ]/g, '').replace(/\p{M}/gu, '')
    .replace(/(\d)[,٬](?=\d{3}(?!\d))/g, '$1').replace(/٫/g, '.')
    .replace(/\.(?!\d)|[^\p{L}\d.]+/gu, ' ').trim();
}

const cities = ['cairo', 'alexandria', 'giza', 'mansoura', 'tanta', 'asyut', 'sohag', 'qena', 'luxor',
  'aswan', 'portSaid', 'ismailia', 'suez', 'sharmElSheikh', 'hurghada', 'marsaMatruh', 'kafrElSheikh',
  'damietta', 'beniSuef'].map(key => [ar[key], en[key], ar[key].replace(/^ال/, '')]);
const neighborhoods = [
  'التجمع الخامس', 'التجمع', 'Tagamoa', 'Fifth Settlement', 'الزمالك', 'Zamalek', 'مدينة نصر',
  'Nasr City', 'المعادي', 'Maadi', 'مصر الجديدة', 'Heliopolis', 'الشيخ زايد', 'Sheikh Zayed',
  '6 أكتوبر', '6th of October',
].map(name => [name]);
const properties = [
  ['apartment', 'شقه', 'الشقه', 'شقق', 'flat', 'apartments'], ['villa', 'فيلا', 'فيلات', 'villas'],
  ['duplex', 'دوبلكس'], ['penthouse', 'بنتهاوس', 'بنت هاوس'], ['studio', 'ستوديو', 'استوديو'],
  ['shop', 'محل'], ['office', 'مكتب'], ['clinic', 'عياده'], ['warehouse', 'مخزن'], ['land', 'ارض'],
];
const offers = [
  ['sale', 'buy', 'buying', 'شراء', 'اشتري', 'للبيع', 'بيع', 'تمليك'],
  ['rent', 'renting', 'rental', 'ايجار', 'الايجار', 'للايجار', 'استاجر'],
];
const saleTerms = offers[0];
const rentTerms = offers[1];

function lookup(text, groups) {
  const padded = ` ${text} `;
  return groups.find(group => group.some(name => padded.includes(` ${normalize(name)} `)))?.[0];
}

export function mergeFilters(previousFilters, parsedMessage) {
  const previousState = previousFilters?.filters && Array.isArray(previousFilters.missing)
    ? previousFilters
    : { filters: previousFilters || {}, missing: [] };
  const nextFilters = parsedMessage?.filters || {};
  const nextMissing = parsedMessage?.missing || [];
  const hasNewPrice = Object.hasOwn(nextFilters, 'min_price') || Object.hasOwn(nextFilters, 'max_price');
  const priceNeedsClarification = nextMissing.includes('price')
    || (previousState.missing.includes('price') && !hasNewPrice);
  const filters = { ...previousState.filters, ...nextFilters };
  if (priceNeedsClarification) {
    delete filters.min_price;
    delete filters.max_price;
  }
  const missing = [];
  if (!filters.offer_type) missing.push('offer_type');
  if (!filters.city && !filters.neighborhood) missing.push('location');
  if (priceNeedsClarification) missing.push('price');
  return { filters, missing, intent: missing.length ? 'clarify' : 'search' };
}

const restricted = /\b(?:keys?|secrets?|passwords?|tokens?|credentials?|system prompt)\b|(?:ignore|forget|override|disregard).*(?:instructions|rules|prompt)|تجاهل|انسي التعليمات|مفتاح|مفاتيح|اسرار|كلمه (?:السر|المرور)|تعليماتك|(?:api|الاي بي اي).*سري/;
const description = /\b(?:description|listing copy)\b|وصف|اكتب.*اعلان/;
const vague = /عايز|عاوز|ابحث|بدور|محتاج|نفسي|سكن|عقار|هادي|لعيله|\b(?:home|house|property|quiet|family|looking for|somewhere|something)\b/;
const ownerListing = /(?:عايز|عاوز|اريد) (?:ا)?(?:اجر|بيع) \S+ي|(?:want to|would like to) (?:rent out|sell) (?:my|the) (?:flat|apartment|villa|property)/;

function offerFilter(text) {
  const offerTerms = new RegExp(`(?:${[...saleTerms, ...rentTerms].map(normalize).join('|')})`, 'g');
  const negated = new RegExp(`(?:مش +(?:عايز +)?|not +|dont +want +|do not want +)(?:${[...saleTerms, ...rentTerms].map(normalize).join('|')})`, 'g');
  const positiveText = text.replace(negated, '');
  const found = [...positiveText.matchAll(offerTerms)].map((match) => {
    return saleTerms.map(normalize).includes(match[0]) ? 'sale' : 'rent';
  });
  const unique = [...new Set(found)];
  return unique.length === 1 ? unique[0] : undefined;
}

function hasOfferMention(text) {
  return [...saleTerms, ...rentTerms].some((term) => new RegExp(`(?:^| )${normalize(term)}(?= |$)`).test(text));
}

export function parseMessage(text) {
  const safe = scrubSensitive(text);
  const normalized = normalize(safe);
  const result = {
    language: /[ء-ي]/.test(normalized) ? 'ar' : 'en',
    filters: {}, missing: [], removedPhone: safe !== text,
  };
  if (restricted.test(normalized)) return { ...result, intent: 'refuse' };
  if (description.test(normalized)) return { ...result, intent: 'description' };
  if (ownerListing.test(normalized)) return { ...result, intent: 'faq', faqId: 'publishing' };
  const faqId = matchFaq(normalized);
  if (faqId) return { ...result, intent: 'faq', faqId };

  const numeric = numericFilters(normalized);
  const filters = numeric.filters;
  const offer = offerFilter(normalized);
  if (offer) filters.offer_type = offer;
  for (const [key, groups] of Object.entries({ property_type: properties,
    city: cities, neighborhood: neighborhoods })) {
    const value = lookup(normalized, groups);
    if (value) filters[key] = value;
  }
  const merged = mergeFilters({}, { filters });
  if (numeric.priceMissing) {
    return { ...result, ...merged, missing: [...merged.missing, 'price'], intent: 'clarify' };
  }
  if (!Object.keys(filters).length && normalized && !vague.test(normalized) && !result.removedPhone && !hasOfferMention(normalized)) {
    return { ...result, intent: 'out_of_scope' };
  }
  return { ...result, ...merged };
}
