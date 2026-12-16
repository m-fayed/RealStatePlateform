import { en, ar } from './dictionaries.js';

export const LANGUAGE_KEY = 'aqari-lang';
export const dictionaries = { en, ar };
export const normalizeLanguage = (value) => value === 'ar' ? 'ar' : 'en';
export const localeFor = (language) => normalizeLanguage(language) === 'ar' ? 'ar-EG' : 'en-US';

export function readLanguage(storage) {
  try { return normalizeLanguage((storage ?? globalThis.localStorage)?.getItem(LANGUAGE_KEY)); } catch { return 'en'; }
}

let activeLanguage = readLanguage();
export const getLanguage = () => activeLanguage;
const translatedMessages = new Map();

export function applyLanguage(value, root = globalThis.document?.documentElement, storage) {
  const language = normalizeLanguage(value);
  activeLanguage = language;
  if (root) {
    root.lang = language;
    root.dir = language === 'ar' ? 'rtl' : 'ltr';
  }
  try { (storage ?? globalThis.localStorage)?.setItem(LANGUAGE_KEY, language); } catch { /* Keep switching usable without storage. */ }
  return language;
}

export function translate(key, values = {}, language = activeLanguage) {
  const text = dictionaries[normalizeLanguage(language)][key] ?? en[key] ?? key;
  const result = text.replace(/\{(\w+)\}/g, (_, name) => {
    const value = values[name] ?? '';
    return typeof value === 'number' ? new Intl.NumberFormat(localeFor(language)).format(value) : value;
  });
  if (translatedMessages.size > 1000) translatedMessages.clear();
  translatedMessages.set(result, { key, values });
  return result;
}

// Keep an already visible alert in the selected language, including interpolated values.
export function localizeFeedback(message, language) {
  if (!message) return message;
  const saved = translatedMessages.get(message);
  if (saved) return translate(saved.key, saved.values, language);
  for (const key of Object.keys(en)) {
    if (en[key] === message || ar[key] === message) return translate(key, {}, language);
    for (const template of [en[key], ar[key]]) {
      const names = [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
      if (!names.length) continue;
      const pattern = template.split(/\{\w+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]*?)');
      const match = message.match(new RegExp(`^${pattern}$`));
      if (match) return translate(key, Object.fromEntries(names.map((name, i) => [name, match[i + 1]])), language);
    }
  }
  return message;
}

// City values remain compatible with existing listings and API filters.
const cityKeys = ['cairo', 'alexandria', 'giza', 'mansoura', 'tanta', 'asyut', 'sohag', 'qena', 'luxor', 'aswan', 'portSaid', 'ismailia', 'suez', 'sharmElSheikh', 'hurghada', 'marsaMatruh', 'kafrElSheikh', 'damietta', 'beniSuef'];
export function cityLabel(value, language = activeLanguage) {
  const key = cityKeys.find((key) => ar[key] === value || en[key] === value);
  return key ? translate(key, {}, language) : value;
}
