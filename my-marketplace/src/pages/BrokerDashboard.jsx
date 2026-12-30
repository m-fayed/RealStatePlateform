import { useFeedbackState } from '../hooks/useFeedbackState';
import { formatNumber } from '../utils/formatters';
import { deletionConfirmation } from '../utils/listingCredit';
import { useLanguage } from '../hooks/useLanguage';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { listingsService } from '../services';
import ListingCard from '../components/ListingCard';
import CreateListingForm from '../components/CreateListingForm';
import BoostModal from '../components/BoostModal';

function StatCard({ icon, label, value, accent }) {

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${accent}`}>
          {icon}
        </span>
      </div>
      <p className="mt-3 text-3xl font-extrabold text-slate-900 dark:text-slate-100">{formatNumber(value)}</p>
    </div>
  );
}

export function BoostButton({ listing, busy, onBoost }) {
  const { t } = useLanguage();
  const eligible = listing.moderation_status === 'approved' && listing.status === 'active' && listing.broker?.is_approved === true;
  const reasonId = `boost-reason-${listing.id}`;
  return (
    <>
      <button
        disabled={!eligible || busy}
        aria-describedby={eligible ? undefined : reasonId}
        onClick={(e) => {
          e.stopPropagation();
          onBoost(listing);
        }}
        className="rounded-lg bg-amber-500/95 px-3 py-1.5 text-xs font-semibold text-white shadow-md backdrop-blur enabled:hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
      > {t('boost')} </button>
      {!eligible && <p id={reasonId} className="order-last w-full text-xs text-slate-600 dark:text-slate-300">{t('boostPublicOnly')}</p>}
    </>
  );
}

export default function BrokerDashboard() {
  const { t: translate } = useLanguage();
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [boostingListing, setBoostingListing] = useState(null);
  const [editingListing, setEditingListing] = useState(null);
  const [error, setError] = useFeedbackState();
  const [busy, setBusy] = useState(null);

  const credits = user?.listingCredits ?? 0;

  const handleBoosted = (response) => {
    if (response?.listing) {
      setListings((prev) => prev.map((l) => (l.id === response.listing.id ? response.listing : l)));
    }
    void refreshUser();
    setBoostingListing(null);
  };

  const fetchMyListings = useCallback(async () => {
    try {
      const response = await listingsService.getMine();
      if (response.data.success) {
        setListings(response.data.listings);
      }
    } catch (error) {
      setError(error.response?.data?.message || translate('couldNotLoadListings'));
    } finally {
      setLoading(false);
    }
  }, [translate, setError]);

  useEffect(() => {
    let cancelled = false;
    listingsService.getMine().then((response) => {
      if (!cancelled) setListings(response.data.listings);
    }).catch(() => { if (!cancelled) setError(translate('couldNotLoadListings')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [translate, setError]);

  const handleDelete = async (listing) => {
    const prompt = deletionConfirmation(listing);
    if (!window.confirm(translate(prompt))) return;
    setBusy(listing.id);
    setError('');
    try {
      await listingsService.delete(listing.id, prompt === 'deleteWithRefund');
      setListings((previous) => previous.filter((l) => l.id !== listing.id));
      if (editingListing?.id === listing.id) setEditingListing(null);
    } catch (error) {
      await fetchMyListings();
      setError(error.response?.status === 409 ? translate('refundChanged') : translate('couldNotDeleteListing'));
    } finally {
      setBusy(null);
    }
  };

  const handleListingCreated = () => {
    setShowCreateForm(false);
    setEditingListing(null);
    fetchMyListings();
    void refreshUser();
  };

  const changeStatus = async (listing, status) => {
    setBusy(listing.id);
    setError('');
    try {
      await listingsService.setStatus(listing.id, status);
      await fetchMyListings();
    } catch (error) { setError(error.response?.data?.message || translate('couldNotChangeStatus')); }
    finally { setBusy(null); }
  };

  const totalViews = listings.reduce((sum, l) => sum + (l.views_count || 0), 0);
  const activeCount = listings.filter((l) => l.is_active !== false).length;

  return (
    <div className="page-container py-6 sm:py-12">
      {error && <p role="alert" className="mb-4 text-red-700 dark:text-red-300">{error}</p>}
      {/* Header */}
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="heading-page">{translate('dashboard')}</h1>
          <p className="mt-1.5 text-meta"> {translate('hello')} <span className="font-semibold text-slate-700 dark:text-slate-200">{user.name}</span> {translate('manageYourListingsInOnePlace')} </p>
        </div>
        {!showCreateForm && (
          <button onClick={() => { setEditingListing(null); setShowCreateForm(true); }} className="btn-brand w-full sm:w-auto">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg> {translate('addANewListing')} </button>
        )}
      </div>

      {/* Listing credits */}
      <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:mt-6 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="6" width="20" height="12" rx="2" />
              <path d="M2 10h20" />
            </svg>
          </span>
          <div>
            <p className="eyebrow">{translate('listingCredits')}</p>
            <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100">
              {formatNumber(credits)} {credits === 1 ? translate('listingAvailable') : translate('listingsAvailable')}
            </p>
          </div>
        </div>
        <button
          onClick={() => navigate('/credits')}
          className="btn-brand btn-sm"
        > {translate('buyCredits')} </button>
      </div>

      {/* Stats */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:mt-8 sm:grid-cols-3 sm:gap-4">
        <StatCard
          label={translate('totalListings')}
          value={listings.length}
          accent="bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300"
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
          }
        />
        <StatCard
          label={translate('totalViews')}
          value={totalViews}
          accent="bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          }
        />
        <StatCard
          label={translate('activeListings')}
          value={activeCount}
          accent="bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300"
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
          }
        />
      </div>

      {(showCreateForm || editingListing) && (
        <div className="mt-5 sm:mt-8">
          <CreateListingForm
            key={editingListing?.id || 'new'}
            listing={editingListing}
            onCancel={() => { setShowCreateForm(false); setEditingListing(null); }}
            onSuccess={handleListingCreated}
          />
        </div>
      )}

      {/* Listings */}
      <section className="mt-6 sm:mt-10">
        <header className="mb-5 flex items-end justify-between gap-4">
          <h2 className="heading-section">{translate('myListings')}</h2>
          {listings.length > 0 && <span className="text-meta">{formatNumber(listings.length)} {translate('listing')}</span>}
        </header>

        {loading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="skeleton h-80 rounded-2xl" />
            ))}
          </div>
        ) : listings.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {listings.map((listing) => (
              <div key={listing.id} className="group relative grid grid-cols-1 grid-rows-[1fr_auto]">
                <ListingCard
                  listing={listing}
                  showReviewBadge={false}
                  onClick={() => listing.moderation_status === 'approved' ? navigate(`/listings/${listing.id}`) : setEditingListing(listing)}
                />
                <div className="flex flex-wrap items-center gap-2 rounded-b-xl bg-white dark:bg-slate-900 p-3">
                  <div className="w-full">
                    {listing.moderation_status === 'pending' && <span className="badge-warning">{translate('underReview')}</span>}
                    {listing.moderation_status === 'approved' && <span className="badge-success">{translate('approved')}</span>}
                    {listing.moderation_status === 'hidden' && <span className="badge-slate">{translate('hidden')}</span>}
                    {listing.moderation_status === 'rejected' && <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800 dark:bg-red-950 dark:text-red-200">{translate('rejected')}</span>}
                    {listing.moderation_reason && ['rejected', 'hidden'].includes(listing.moderation_status) && (
                      <p className="mt-1 wrap-anywhere text-sm text-red-700 dark:text-red-300">
                        {listing.moderation_status === 'rejected' && <strong>{translate('rejectionReason230')} </strong>}
                        <bdi>{listing.moderation_reason}</bdi>
                      </p>
                    )}
                  </div>
                  <button className="btn-secondary btn-sm" onClick={() => { setShowCreateForm(false); setEditingListing(listing); }}>{translate('edit')}</button>
                  <select aria-label={translate('listingStatus')} value={listing.status} disabled={busy === listing.id} onChange={(event) => changeStatus(listing, event.target.value)} className="rounded border p-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                    <option value="active">{translate('available')}</option>
                    {listing.offer_type === 'sale' ? <option value="sold">{translate('sold')}</option> : <option value="rented">{translate('rented')}</option>}
                  </select>
                  <BoostButton listing={listing} busy={busy === listing.id} onBoost={setBoostingListing} />
                  <button
                    disabled={busy === listing.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(listing);
                    }}
                    className="rounded-lg bg-red-600/95 px-3 py-1.5 text-xs font-semibold text-white shadow-md backdrop-blur hover:bg-red-700"
                  > {translate('delete')} </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-3xl">📋</div>
            <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100"> {translate('youHaventAddedAnyListingsYet')} </h3>
            <p className="mt-1 text-meta"> {translate('addYourFirstPropertyListingToReach')} </p>
            <button onClick={() => { setEditingListing(null); setShowCreateForm(true); }} className="btn-brand mt-6"> {translate('addAListingNow')} </button>
          </div>
        )}
      </section>

      {boostingListing && (
        <BoostModal
          listing={boostingListing}
          credits={credits}
          onClose={() => setBoostingListing(null)}
          onBoosted={handleBoosted}
        />
      )}
    </div>
  );
}
