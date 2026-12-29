import { formatNumber } from '../utils/formatters';
import { cityLabel } from '../i18n/language';
import { useLanguage } from '../hooks/useLanguage';
import { CITIES } from '../constants/api';
import { PROPERTY_TYPES } from '../../server/src/lib/publicSearch';
import { useEffect, useState } from 'react';

// Preserve partial input while typing and group each edit into one history entry.
function FilterInput({ value, onChange, ...props }) {
  const [draft, setDraft] = useState(null);
  useEffect(() => {
    const restore = () => setDraft(null);
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  return (
    <input
      {...props}
      value={draft?.text ?? value}
      onChange={(e) => {
        const text = e.target.value;
        const applied = onChange(text, draft?.applied);
        setDraft({ text, applied: applied || draft?.applied });
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
}

const OFFER_TYPES = (translate) => ([
  { value: '', label: translate('all') },
  { value: 'sale', label: translate('forSale') },
  { value: 'rent', label: translate('forRent') }
]);

export default function FilterPanel({ filters, onChange, onReset }) {
  const { t: translate } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);
  const roomOptions = ['1', '2', '3', '4', '5', '6'];
  if (filters.rooms && !roomOptions.includes(filters.rooms)) roomOptions.push(filters.rooms);

  const activeCount = [
    filters.city,
    filters.area,
    filters.rooms,
    filters.property_type,
    filters.offer_type,
    filters.min_price,
    filters.max_price,
    filters.q
  ].filter(Boolean).length;

  return (
    <div className="card-padded sticky-top p-3 sm:p-5 lg:p-6">
      <button
        type="button"
        aria-expanded={mobileOpen}
        aria-controls="listing-filter-fields"
        onClick={() => setMobileOpen((open) => !open)}
        className="btn-secondary min-h-10 w-full justify-between px-3 py-2 lg:hidden"
      >
        <span className="inline-flex items-center gap-2">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 7h16M7 12h10m-7 5h4" />
          </svg>
          {translate('filters')}
          {activeCount > 0 && <span className="badge-brand">{formatNumber(activeCount)}</span>}
        </span>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${mobileOpen ? 'rotate-180' : ''}`}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      <div id="listing-filter-fields" className={`${mobileOpen ? 'mt-4 block' : 'hidden'} lg:mt-0 lg:block`}>
      <div className="mb-3 hidden items-center justify-between lg:mb-5 lg:flex">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{translate('filters')}</h2>
        {activeCount > 0 && (
          <span className="badge-brand">{formatNumber(activeCount)} {translate('active')}</span>
        )}
      </div>

      {/* Offer type — segmented control */}
      <div className="mb-3 lg:mb-5">
        <label className="label-base">{translate('offerType75')}</label>
        <div className="segmented grid-cols-3">
          {OFFER_TYPES(translate).map((o) => {
            const active = filters.offer_type === o.value;
            return (
              <button
                key={o.value || 'all'}
                onClick={() => onChange('offer_type', o.value)}
                className={`segmented-item ${active ? 'segmented-item-active' : ''}`}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mb-3 lg:mb-5">
        <label className="label-base">{translate('city76')}</label>
        <select
          value={filters.city}
          onChange={(e) => onChange('city', e.target.value)}
          className="input-base"
        >
          <option value="">{translate('allCities')}</option>
          {CITIES.map((city) => (
            <option key={city} value={city}>{cityLabel(city)}</option>
          ))}
        </select>
      </div>

      <div className="mb-3 lg:mb-5">
        <label htmlFor="search-area" className="label-base">{translate('neighborhood')}</label>
        <FilterInput
          id="search-area"
          type="text"
          maxLength={200}
          value={filters.area}
          onChange={(value, replace) => onChange('area', value, replace)}
          className="input-base"
        />
      </div>

      <div className="mb-3 lg:mb-5">
        <label htmlFor="search-rooms" className="label-base">{translate('minimumRooms')}</label>
        <select id="search-rooms" value={filters.rooms} onChange={(e) => onChange('rooms', e.target.value)} className="input-base">
          <option value="">{translate('all')}</option>
          {roomOptions.map((count) => <option key={count} value={count} dir="ltr">{count}+</option>)}
        </select>
      </div>

      <div className="mb-3 lg:mb-5">
        <label className="label-base">{translate('propertyType78')}</label>
        <select
          value={filters.property_type}
          onChange={(e) => onChange('property_type', e.target.value)}
          className="input-base"
        >
          <option value="">{translate('all')}</option>
          {PROPERTY_TYPES.map((type) => (
            <option key={type} value={type}>{translate(type)}</option>
          ))}
        </select>
      </div>

      <div className="mb-3 lg:mb-5">
        <label className="label-base">{translate('priceRange')} <span className="font-normal text-slate-400">{translate('egp')}</span></label>
        <div className="grid grid-cols-2 gap-2">
          <FilterInput
            type="number"
            min="0"
            inputMode="numeric"
            placeholder={translate('from')}
            value={filters.min_price}
            onChange={(value, replace) => onChange('min_price', value, replace)}
            className="input-base"
          />
          <FilterInput
            type="number"
            min="0"
            inputMode="numeric"
            placeholder={translate('to')}
            value={filters.max_price}
            onChange={(value, replace) => onChange('max_price', value, replace)}
            className="input-base"
          />
        </div>
      </div>

      <div className="mb-4 lg:mb-6">
        <label className="label-base">{translate('sortBy')}</label>
        <select
          value={filters.sort}
          onChange={(e) => onChange('sort', e.target.value)}
          className="input-base"
        >
          <option value="newest">{translate('newestFirst')}</option>
          <option value="oldest">{translate('oldestFirst')}</option>
          <option value="price_asc">{translate('priceLowToHigh')}</option>
          <option value="price_desc">{translate('priceHighToLow')}</option>
        </select>
      </div>

      <button onClick={onReset} className="btn-secondary w-full"> {translate('reset')} </button>
      </div>
    </div>
  );
}
