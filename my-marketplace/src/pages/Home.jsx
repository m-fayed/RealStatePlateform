import { cityLabel } from '../i18n/language';
import { formatNumber } from '../utils/formatters';
import { useLanguage } from '../hooks/useLanguage';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { listingParams, readListingFilters } from '../../server/src/lib/publicSearch';
import { listingsService } from '../services';
import ListingCard from '../components/ListingCard';
import FilterPanel from '../components/FilterPanel';
import { CITIES } from '../constants/api';

const QUICK_TYPES = (translate) => ([
  { value: '', label: translate('all'), icon: '🏘️' },
  { value: 'apartment', label: translate('apartment'), icon: '🏢' },
  { value: 'villa', label: translate('villa'), icon: '🏡' },
  { value: 'duplex', label: translate('duplex'), icon: '🏠' },
  { value: 'shop', label: translate('shop'), icon: '🛍️' },
  { value: 'office', label: translate('office'), icon: '🏬' },
  { value: 'warehouse', label: translate('warehouse'), icon: '🏭' },
  { value: 'studio', label: translate('studio'), icon: '🛋️' },
  { value: 'penthouse', label: translate('penthouse'), icon: '🌇' },
  { value: 'clinic', label: translate('clinic'), icon: '🏥' },
  { value: 'land', label: translate('land'), icon: '🏞️' }
]);

const TRUST_ITEMS = (translate) => ([
  { icon: '🛡️', label: translate('brokerAccountsReviewed'), value: translate('teamReview') },
  { icon: '✅', label: translate('listingsReviewedBeforePublication'), value: translate('teamReview') },
  { icon: '⚡', label: translate('directContact'), value: translate('instant') },
  { icon: '🇪🇬', label: translate('coverage'), value: translate('allOfEgypt') }
]);

function CardSkeleton() {

  return (
    <div className="card overflow-hidden">
      <div className="skeleton aspect-[4/3] rounded-none" />
      <div className="space-y-3 p-5">
        <div className="skeleton h-4 w-3/4" />
        <div className="skeleton h-3 w-1/2" />
        <div className="flex gap-2 pt-1">
          <div className="skeleton h-3 w-12" />
          <div className="skeleton h-3 w-12" />
          <div className="skeleton h-3 w-12" />
        </div>
        <div className="skeleton h-5 w-1/3" />
      </div>
    </div>
  );
}

export default function Home() {
  const { t: translate } = useLanguage();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(false);
  const searchInput = useRef(null);
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readListingFilters(params, CITIES), [params]);

  useEffect(() => {
    const restore = () => { searchInput.current.value = searchInput.current.defaultValue; };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  const changeFilter = (key, value, replace = false) => {
    const next = { ...filters, [key]: value };
    // Keep the other bound while a multi-digit price is still being typed.
    if (next.min_price && next.max_price && Number(next.min_price) > Number(next.max_price)) return;
    setParams(listingParams(next), { replace });
    return true;
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const response = await listingsService.getAll(filters);
        if (!cancelled && response.data.success) setListings(response.data.listings);
      } catch (error) {
        if (!cancelled) { console.error('Error fetching listings:', error); setListings([]); }
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [filters, isAuthenticated]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    changeFilter('q', searchInput.current.value.trim());
  };

  const resetFilters = () => {
    searchInput.current.value = '';
    setParams({});
  };

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-brand-900 to-brand-800">
        <div
          aria-hidden
          className="absolute inset-0 hidden opacity-[0.07] sm:block"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, white 1px, transparent 1px), radial-gradient(circle at 80% 60%, white 1px, transparent 1px)',
            backgroundSize: '40px 40px, 60px 60px'
          }}
        />
        <div className="page-container relative py-8 sm:py-20 lg:py-24">
          <div className="max-w-3xl">
            <span className="hidden items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/90 ring-1 ring-inset ring-white/20 backdrop-blur sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> {translate('brokerAccountsReviewedListingsReviewedBeforePublication')} </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-white/90 ring-1 ring-inset ring-white/20 sm:hidden">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> {translate('reviewedMarketplace')}
            </span>

            <h1 className="heading-hero mt-3 text-3xl leading-tight text-balance text-white sm:mt-5 sm:text-5xl sm:leading-[1.1] lg:text-6xl"> {translate('yourNewProperty')} <br />
              <span className="bg-gradient-to-l from-brand-200 to-white bg-clip-text text-transparent"> {translate('isAClickAway')} </span>
            </h1>

            <p className="mt-3 max-w-xl text-sm text-white/80 sm:mt-5 sm:text-lg"> {translate('aPropertyMarketplaceThatReviewsBrokerAccounts')} </p>

            {/* Search bar */}
            <form
              onSubmit={handleSearchSubmit}
              className="mt-4 flex flex-col gap-2 rounded-2xl bg-white dark:bg-slate-900 p-2 shadow-2xl ring-1 ring-white/20 sm:mt-8 sm:flex-row sm:items-center"
            >
              <div className="flex flex-1 items-center gap-2 rounded-xl px-3 sm:py-1">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-slate-400">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="text"
                  key={filters.q}
                  ref={searchInput}
                  defaultValue={filters.q}
                  placeholder={translate('searchPropertiesNeighborhoodsOrDescriptions')}
                  className="w-full bg-transparent py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <div className="hidden h-8 w-px bg-slate-200 dark:bg-slate-700 sm:block" />
              <select
                value={filters.city}
                onChange={(e) => changeFilter('city', e.target.value)}
                className="rounded-xl bg-transparent px-3 py-2.5 text-sm text-slate-700 dark:text-slate-200 focus:outline-none"
              >
                <option value="">{translate('allCities')}</option>
                {CITIES.map((c) => (
                  <option key={c} value={c}>{cityLabel(c)}</option>
                ))}
              </select>
              <button type="submit" className="btn-brand btn-lg sm:!py-2.5"> {translate('search')} </button>
            </form>

            {/* Quick property type chips */}
            <div className="mt-3 -mb-2 flex gap-2 overflow-x-auto pb-2 scrollbar-hide sm:mt-6">
              {QUICK_TYPES(translate).map((t) => {
                const active = filters.property_type === t.value;
                return (
                  <button
                    key={t.value || 'all'}
                    onClick={() => changeFilter('property_type', t.value)}
                    className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow'
                        : 'bg-white/10 text-white ring-1 ring-inset ring-white/20 hover:bg-white/20'
                    }`}
                  >
                    <span>{t.icon}</span>
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <section className="hidden border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 sm:block">
        <div className="page-container grid grid-cols-2 gap-4 py-6 sm:grid-cols-4">
          {TRUST_ITEMS(translate).map((s) => (
            <div key={s.label} className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-lg">
                {s.icon}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{s.value}</p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{s.label}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Listings */}
      <section className="page-container py-6 sm:py-12">
        <div className="grid grid-cols-1 gap-4 sm:gap-8 lg:grid-cols-[280px_1fr]">
          {/* Filters */}
          <aside>
            <FilterPanel filters={filters} onChange={changeFilter} onReset={resetFilters} />
          </aside>

          {/* Listings grid */}
          <div>
            <header className="mb-5 flex items-end justify-between gap-4">
              <div>
                <h2 className="heading-section">{translate('latestListings')}</h2>
                <p className="mt-1 text-meta">
                  {loading
                    ? translate('searching')
                    : `${formatNumber(listings.length)} ${listings.length === 1 ? translate('propertyAvailable') : translate('propertiesAvailable')}`}
                </p>
              </div>
            </header>

            {loading ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <CardSkeleton key={i} />
                ))}
              </div>
            ) : listings.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
                {listings.map((listing) => (
                  <ListingCard
                    key={listing.id}
                    listing={listing}
                    onClick={() => navigate(`/listings/${listing.id}`, { state: { search: params.toString() } })}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-3xl">
                  🏠
                </div>
                <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100"> {translate('noListingsMatchYourSearch')} </h3>
                <p className="mt-1 text-meta"> {translate('tryChangingOrResettingTheFiltersTo')} </p>
                <button onClick={resetFilters} className="btn-secondary mt-6"> {translate('resetFilters')} </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
