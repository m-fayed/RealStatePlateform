const words = new Map();
const units = [
  'zero صفر', 'one واحد واحده', 'two اثنين اثنان اتنين اتنان', 'three ثلاث ثلاثه تلات تلاته',
  'four اربع اربعه', 'five خمس خمسه', 'six ست سته', 'seven سبع سبعه', 'eight ثمان ثمانيه تمان تمانيه',
  'nine تسع تسعه', 'ten عشر عشره', 'eleven حداشر', 'twelve اتناشر', 'thirteen تلتاشر',
  'fourteen اربعتاشر', 'fifteen خمستاشر', 'sixteen ستاشر', 'seventeen سبعتاشر',
  'eighteen تمنتاشر', 'nineteen تسعتاشر', 'twenty عشرين',
];
units.forEach((aliases, n) => {
  for (const word of aliases.split(' ')) words.set(word, n);
});

const scales = new Map([
  ['الف', 1000], ['الاف', 1000], ['لاف', 1000], ['thousand', 1000],
  ['مليون', 1e6], ['ملايين', 1e6], ['million', 1e6],
]);
const dual = new Map([['الفين', 2000], ['مليونين', 2e6]]);
const fractionValues = new Map([
  ['نص', 0.5], ['نصف', 0.5], ['half', 0.5],
  ['ربع', 0.25], ['quarter', 0.25],
]);
const number = `(?:\\d+(?:\\.\\d+)?|${[...words.keys()].join('|')})`;
const scale = `(?:${[...dual.keys(), ...scales.keys()].join('|')})`;
const fraction = `(?:${[...fractionValues.keys()].join('|')})`;
const room = '(?:bedrooms?|beds?|rooms?|غرفه?|اوضه?|حجره?)';
const amount = `(?:${number} *${scale}(?: *(?:و|and) *${fraction})?|${scale}(?: *(?:و|and) *${fraction})?|${fraction} *(?:a *)?${scale}|one +and +a +half +million|${number})`;
const end = `(?! +(?:${room}|متر|اكتوبر|6th|th of october)(?= |$))(?! +(?:و|and) +${fraction}(?= |$))(?= |$)`;
const range = new RegExp(`(?:^| )(?:بين|من|from|between) +(${amount}) *(?:الي|ل|و|to|and) *(${amount})${end}`);
const single = new RegExp(`(?:^| )(?:(لحد|اقل من|حتي|up to|under|below|اكتر من|اكثر من|فوق|over|from|من|ميزانيتي|ميزانيه|budget(?: is)?|ب) +)?(${amount})${end}`, 'g');
const priceCue = /(?:^| )(?:لحد|اقل من|حتي|up to|under|below|اكتر من|اكثر من|فوق|over|from|من|ميزانيتي|ميزانيه|budget(?: is)?|ب)(?= |$)/;
const scaleSignal = new RegExp(`(?:^| )(?:${scale})(?= |$)`);
const fractionSignal = new RegExp(`(?:^| )(?:${fraction})(?= |$)`);
const incompleteAmount = new RegExp(`(?:${number} +)?${scale} +(?:و|and) *(?!${fraction}(?= |$))\\p{L}+`, 'u');

function valueOf(word) {
  return words.get(word) ?? Number(word);
}

function readAmount(raw) {
  const text = raw.trim();
  const halfEnglish = text.match(/^one +and +a +half +million$/);
  if (halfEnglish) return { value: 1.5e6, scaled: true };

  const parts = text.split(' ').filter(Boolean);
  const fractionWord = parts.find((part) => fractionValues.has(part));
  const fractionValue = fractionWord ? fractionValues.get(fractionWord) : 0;
  const scaleWord = parts.find((part) => scales.has(part) || dual.has(part));
  if (scaleWord) {
    const factor = dual.get(scaleWord) ?? scales.get(scaleWord);
    const baseWord = parts.filter((part) => part !== scaleWord && !fractionValues.has(part) && part !== 'a' && part !== 'and' && part !== 'و')[0];
    const fractionIndex = parts.findIndex((part) => fractionValues.has(part));
    const scaleIndex = parts.indexOf(scaleWord);
    const base = baseWord === undefined ? (fractionIndex >= 0 && fractionIndex < scaleIndex ? 0 : 1) : valueOf(baseWord);
    if (!Number.isFinite(base)) return { value: NaN, scaled: true };
    return { value: base * factor + fractionValue * (dual.has(scaleWord) ? 1e6 : factor), scaled: true, factor };
  }
  return { value: valueOf(text) };
}

function hasUnparsedPrice(text, parsedPrice) {
  if (incompleteAmount.test(text)) return true;
  if (parsedPrice) return false;
  if (scaleSignal.test(text) || fractionSignal.test(text)) return true;
  if (!priceCue.test(text)) return false;
  return !/(?:^| )(?:من +المالك|from +the +owner)(?= |$)/.test(text);
}

export function numericFilters(text) {
  const filters = {};
  const count = text.match(new RegExp(`(?:^| )(${number}) +${room}(?= |$)`))?.[1];
  if (count && Number.isSafeInteger(valueOf(count))) filters.rooms = valueOf(count);
  else if (/(?:^| )(?:غرفتين|اوضتين|حجرتين)(?= |$)/.test(text)) filters.rooms = 2;

  const prepared = text
    .replace(/(^| )ب(?=(?:\d|الف|الاف|لاف|الفين|مليون|مليونين|ملايين|thousand|million)(?= |$))/g, '$1ب ')
    .replace(/(^| )و(?=(?:نص|نصف|ربع)(?= |$))/g, '$1و ');
  const bounds = prepared.match(range);
  if (bounds) {
    const low = readAmount(bounds[1]);
    const high = readAmount(bounds[2]);
    // In "from 2 to 3 million" the trailing unit applies to both amounts.
    if (!low.scaled && high.factor && low.value < high.factor) low.value *= high.factor;
    if (Number.isFinite(low.value) && Number.isFinite(high.value) && low.value <= high.value) {
      filters.min_price = low.value;
      filters.max_price = high.value;
      return { filters, priceMissing: false };
    }
    return { filters, priceMissing: true };
  }

  let parsedPrice = false;
  for (const [, cue, raw] of prepared.matchAll(single)) {
    const result = readAmount(raw);
    if (!Number.isFinite(result.value) || (!cue && !result.scaled && result.value < 1000)) continue;
    const minimum = /^(اكتر من|اكثر من|فوق|over|from|من)$/.test(cue);
    filters[minimum ? 'min_price' : 'max_price'] = result.value;
    parsedPrice = true;
  }
  const priceMissing = hasUnparsedPrice(prepared, parsedPrice);
  if (priceMissing) delete filters.min_price;
  if (priceMissing) delete filters.max_price;
  return { filters, priceMissing };
}
