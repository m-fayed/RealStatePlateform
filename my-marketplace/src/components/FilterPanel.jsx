import { formatNumber } from '../utils/formatters';
import { cityLabel } from '../i18n/language';
import { useLanguage } from '../hooks/useLanguage';
import { CITIES } from '../constants/api';
import { useState } from 'react';

const PROPERTY_TYPES = (translate) => ([
  { value: '', label: translate('all') },
  { value: 'apartment', label: translate('apartment') },
  { value: 'villa', label: translate('villa') },
  { value: 'duplex', label: translate('duplex') },
  { value: 'shop', label: translate('shop') },
  { value: 'office', label: translate('office') },
  { value: 'warehouse', label: translate('warehouse') }
]);

const OFFER_TYPES = (translate) => ([
  { value: '', label: translate('all') },
  { value: 'sale', label: translate('forSale') },
  { value: 'rent', label: translate('forRent') }
]);

export default function FilterPanel({ filters, setFilters }) {
  const { t: translate } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);
  const handleFilterChange = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleReset = () => {
    setFilters({
      city: '',
      property_type: '',
      offer_type: '',
      min_price: '',
      max_price: '',
      sort: 'newest',
      q: ''
    });
  };

  const activeCount = [
    filters.city,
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
                onClick={() => handleFilterChange('offer_type', o.value)}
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
          onChange={(e) => handleFilterChange('city', e.target.value)}
          className="input-base"
        >
          <option value="">{translate('allCities')}</option>
          {CITIES.map((city) => (
            <option key={city} value={city}>{cityLabel(city)}</option>
          ))}
        </select>
      </div>

      <div className="mb-3 lg:mb-5">
        <label className="label-base">{translate('propertyType78')}</label>
        <select
          value={filters.property_type}
          onChange={(e) => handleFilterChange('property_type', e.target.value)}
          className="input-base"
        >
          {PROPERTY_TYPES(translate).map((t) => (
            <option key={t.value || 'all'} value={t.value}>{t.label}</option>
          ))}
        </select>
      </div>

      <div className="mb-3 lg:mb-5">
        <label className="label-base">{translate('priceRange')} <span className="font-normal text-slate-400">{translate('egp')}</span></label>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            inputMode="numeric"
            placeholder={translate('from')}
            value={filters.min_price}
            onChange={(e) => handleFilterChange('min_price', e.target.value)}
            className="input-base"
          />
          <input
            type="number"
            inputMode="numeric"
            placeholder={translate('to')}
            value={filters.max_price}
            onChange={(e) => handleFilterChange('max_price', e.target.value)}
            className="input-base"
          />
        </div>
      </div>

      <div className="mb-4 lg:mb-6">
        <label className="label-base">{translate('sortBy')}</label>
        <select
          value={filters.sort}
          onChange={(e) => handleFilterChange('sort', e.target.value)}
          className="input-base"
        >
          <option value="newest">{translate('newestFirst')}</option>
          <option value="price_asc">{translate('priceLowToHigh')}</option>
          <option value="price_desc">{translate('priceHighToLow')}</option>
        </select>
      </div>

      <button onClick={handleReset} className="btn-secondary w-full"> {translate('reset')} </button>
      </div>
    </div>
  );
}
