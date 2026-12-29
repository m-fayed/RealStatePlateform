// Shared by Home and the public API. Keep this module free of server dependencies.
export const PROPERTY_TYPES = [
  'apartment', 'villa', 'duplex', 'penthouse', 'studio',
  'shop', 'office', 'clinic', 'warehouse', 'land',
];
export const OFFER_TYPES = ['sale', 'rent'];

export function readListingFilters(params, cities) {
  function value(key, alias) {
    const values = params.getAll(key);
    if (alias) values.push(...params.getAll(alias));
    if (values.length !== 1 || /[\p{Cc}\ufffd]/u.test(values[0])) return '';
    return values[0];
  }
  function price(key) {
    const raw = value(key);
    return /^\d+(?:\.\d+)?$/.test(raw) && Number.isFinite(Number(raw)) ? raw : '';
  }
  const city = value('city');
  const property = value('property_type');
  const offer = value('offer_type');
  const rooms = value('rooms', 'min_rooms');
  const area = value('area', 'neighborhood');
  const sort = value('sort');
  const min = price('min_price');
  const max = price('max_price');
  const reversed = min && max && Number(min) > Number(max);
  return {
    city: !cities || cities.includes(city) ? city : '',
    property_type: PROPERTY_TYPES.includes(property) ? property : '',
    offer_type: OFFER_TYPES.includes(offer) ? offer : '',
    area: area.length <= 200 ? area.trim() : '',
    rooms: /^\d+$/.test(rooms) && Number(rooms) > 0 && Number(rooms) <= 2147483647 ? String(Number(rooms)) : '',
    min_price: reversed ? '' : min,
    max_price: reversed ? '' : max,
    sort: ['price_asc', 'price_desc', 'oldest'].includes(sort) ? sort : 'newest',
    q: value('q').trim(),
  };
}

export function listingParams(filters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value && !(key === 'sort' && value === 'newest')) params.set(key, value);
  }
  return params;
}
