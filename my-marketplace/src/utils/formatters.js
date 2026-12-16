import { getLanguage, localeFor, translate } from '../i18n/language.js';

export const formatNumber = (value) => Number.isFinite(Number(value)) ? new Intl.NumberFormat(localeFor(getLanguage())).format(value) : value;

export const formatDate = (date) => new Intl.DateTimeFormat(localeFor(getLanguage())).format(new Date(date));

export const formatTime = (date) => new Intl.DateTimeFormat(localeFor(getLanguage()), {
  hour: '2-digit', minute: '2-digit',
}).format(new Date(date));

export const formatCurrency = (amount) => new Intl.NumberFormat(localeFor(getLanguage()), {
  style: 'currency', currency: 'EGP',
}).format(amount);

export const timeAgo = (date) => {
  const seconds = Math.floor((new Date() - new Date(date)) / 1000);
  for (const [unit, size] of [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (seconds / size > 1) return new Intl.RelativeTimeFormat(localeFor(getLanguage())).format(-Math.floor(seconds / size), unit);
  }
  return translate('justNow');
};
