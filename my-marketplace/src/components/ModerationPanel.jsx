import { cityLabel } from '../i18n/language';
import { formatNumber } from '../utils/formatters';
import { useLanguage } from '../hooks/useLanguage';
import { useFeedbackState } from '../hooks/useFeedbackState';
import { useEffect, useState } from 'react';
import { adminService } from '../services';

const LABELS = (translate) => ({ pending: translate('underReview'), approved: translate('approved'), rejected: translate('rejected'), hidden: translate('hidden'), active: translate('active'), suspended: translate('suspended') });

export default function ModerationPanel() {
  const { t: translate } = useLanguage();
  const [brokers, setBrokers] = useState([]);
  const [listings, setListings] = useState([]);
  const [reasons, setReasons] = useState({});
  const [error, setError] = useFeedbackState();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [brokers, listings] = await Promise.all([adminService.getBrokers(), adminService.getListings()]);
        if (!cancelled) {
          setBrokers(brokers.data.brokers);
          setListings(listings.data.listings);
        }
      } catch (error) { if (!cancelled) setError(error.response?.data?.message || translate('couldNotLoadReviewQueue')); }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [revision, translate, setError]);

  const perform = async (id, operation) => {
    setBusy(id);
    setError('');
    try { await operation(); setRevision((value) => value + 1); }
    catch (error) { setError(error.response?.data?.message || translate('couldNotCompleteAction')); }
    finally { setBusy(null); }
  };
  return <div className="space-y-8">
    {error && <p role="alert" className="text-red-700 dark:text-red-300">{error}</p>}
    <button className="btn-secondary" onClick={() => setRevision((value) => value + 1)}>{translate('refresh')}</button>
    {loading ? <p>{translate('loading')}</p> : <>
      <section><h2 className="heading-section mb-4">{translate('manageBrokers')}</h2>
        {!brokers.length && <p>{translate('noBrokers')}</p>}
        <div className="space-y-3">{brokers.map((broker) => <div key={broker.id} className="card flex flex-wrap items-center gap-4 p-4">
          <span>{broker.name} — {broker.phone}</span><span>{LABELS(translate)[broker.status] || broker.status}</span>
          {['active', 'suspended'].includes(broker.status) && <button disabled={busy !== null} className="btn-secondary" onClick={() => perform(broker.id, () => adminService.setSuspension(broker.id, broker.status === 'active'))}>
            {broker.status === 'active' ? translate('suspendBroker') : translate('unsuspendBroker')}
          </button>}
        </div>)}</div>
      </section>
      <section><h2 className="heading-section mb-4">{translate('reviewListings')}</h2>
        {!listings.length && <p>{translate('noListings')}</p>}
        <div className="space-y-4">{listings.map((listing) => <article key={listing.id} className="card space-y-3 p-5">
          <h3 className="font-bold">{listing.title} — {listing.broker_name}</h3>
          <p>{cityLabel(listing.city)} / {listing.area} — {formatNumber(listing.price)} {translate('egp112')} {translate(listing.status === 'active' ? 'available' : listing.status)}</p>
          <p className="whitespace-pre-wrap">{listing.description}</p>
          <p>{translate('listingLicense')} {listing.ad_license_no}</p>
          <div className="flex flex-wrap gap-2">{listing.images.map((url) => <img key={url} src={url} alt={listing.title} className="h-24 w-32 rounded object-cover" />)}</div>
          <p>{LABELS(translate)[listing.moderation_status]} {listing.moderation_reason && `— ${listing.moderation_reason}`}</p>
          <input aria-label={translate('decisionReasonCount', { p0: listing.title })} className="input-base" placeholder={translate('reasonForRejectionOrHiding')} value={reasons[listing.id] || ''} onChange={(event) => setReasons((current) => ({ ...current, [listing.id]: event.target.value }))} />
          <div className="flex gap-2">{[['approve', translate('approve')], ['reject', translate('reject')], ['hide', translate('hide')]].map(([action, label]) => <button key={action} disabled={busy !== null} className="btn-secondary" onClick={() => perform(listing.id, () => adminService.moderateListing(listing.id, action, reasons[listing.id]))}>{label}</button>)}</div>
        </article>)}</div>
      </section>
    </>}
  </div>;
}
