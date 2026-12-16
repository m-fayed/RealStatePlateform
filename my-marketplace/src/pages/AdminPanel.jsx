import { useFeedbackState } from '../hooks/useFeedbackState';
import { formatNumber } from '../utils/formatters';
import { useLanguage } from '../hooks/useLanguage';
import { useState, useEffect } from 'react';
import { adminService } from '../services';
import { downloadPrivateDocument } from '../services/documents';
import { formatDate } from '../utils/formatters';
import ModerationPanel from '../components/ModerationPanel';

const METHOD_LABELS = (translate) => ({
  vodafone_cash: translate('vodafoneCash'),
  instapay: translate('instapay'),
  card: translate('bankCardDemo'),
  fawry: translate('fawryDemo'),
});

function StatTile({ label, value, color }) {

  return (
    <div className="card p-5">
      <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-2 text-3xl font-extrabold ${color}`}>{formatNumber(value)}</p>
    </div>
  );
}

function TxStatusBadge({ status }) {
  const { t: translate } = useLanguage();
  if (status === 'completed') return <span className="badge-success">{translate('completed')}</span>;
  if (status === 'pending') return <span className="badge-warning">{translate('underReview')}</span>;
  if (status === 'rejected')
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 dark:bg-red-950 px-2.5 py-0.5 text-xs font-medium text-red-700 dark:text-red-300 ring-1 ring-inset ring-red-200 dark:ring-red-800"> {translate('rejected')} </span>
    );
  return <span className="badge-slate">{status}</span>;
}

export default function AdminPanel() {
  const { t: translate } = useLanguage();
  const [tab, setTab] = useState('pending');
  const [pendingRegistrations, setPendingRegistrations] = useState([]);
  const [pendingListings, setPendingListings] = useState(0);
  const [statistics, setStatistics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [rejectReason, setRejectReason] = useState({});

  // Credit-purchase requests.
  const [transactions, setTransactions] = useState([]);
  const [loadingTx, setLoadingTx] = useState(true);
  const [txFilter, setTxFilter] = useState('pending'); // 'pending' | 'all'
  const [txRejectReason, setTxRejectReason] = useState({});
  const [txBusy, setTxBusy] = useState(null);

  const [loadError, setLoadError] = useFeedbackState();
  useEffect(() => {
    let cancelled = false;
    let request = 0;
    const refreshPendingListings = () => {
      const currentRequest = ++request;
      adminService.getStatistics().then((response) => {
        if (cancelled || currentRequest !== request) return;
        const count = response.data.pending_listings;
        setPendingListings(Number.isFinite(count) ? count : 0);
      }).catch(() => {});
    };

    refreshPendingListings();
    const interval = window.setInterval(refreshPendingListings, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    adminService.getTransactions().then((response) => {
      if (!cancelled) setTransactions(response.data.transactions);
    }).catch(() => { if (!cancelled) setLoadError(translate('couldNotLoadCreditRequests')); })
      .finally(() => { if (!cancelled) setLoadingTx(false); });
    return () => { cancelled = true; };
  }, [tab, translate, setLoadError]);
  useEffect(() => {
    if (!['pending', 'statistics'].includes(tab)) return;
    let cancelled = false;
    const request = tab === 'pending' ? adminService.getRegistrations() : adminService.getStatistics();
    request.then((response) => {
      if (cancelled) return;
      if (tab === 'pending') setPendingRegistrations(response.data.registrations);
      else setStatistics(response.data);
    }).catch(() => { if (!cancelled) setLoadError(translate('couldNotLoadAdminData')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [tab, translate, setLoadError]);

  const handleApprove = async (id) => {
    try {
      await adminService.approveRegistration(id);
      setPendingRegistrations(pendingRegistrations.filter((r) => r.id !== id));
    } catch {
      alert(translate('couldNotApproveRegistration'));
    }
  };

  const handleReject = async (id) => {
    const reason = rejectReason[id] || translate('noReasonProvided');
    try {
      await adminService.rejectRegistration(id, reason);
      setPendingRegistrations(pendingRegistrations.filter((r) => r.id !== id));
      setRejectReason((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch {
      alert(translate('couldNotRejectRegistration'));
    }
  };

  const handleApproveTx = async (id) => {
    try {
      setTxBusy(id);
      const res = await adminService.approveTransaction(id);
      if (res.data.success) {
        setTransactions((list) => list.map((t) => (t.id === id ? res.data.transaction : t)));
      }
    } catch (error) {
      alert(error.response?.data?.message || translate('couldNotApproveRequest'));
    } finally {
      setTxBusy(null);
    }
  };

  const handleRejectTx = async (id) => {
    const reason = txRejectReason[id] || '';
    try {
      setTxBusy(id);
      const res = await adminService.rejectTransaction(id, reason);
      if (res.data.success) {
        setTransactions((list) => list.map((t) => (t.id === id ? res.data.transaction : t)));
        setTxRejectReason((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    } catch (error) {
      alert(error.response?.data?.message || translate('couldNotRejectRequest'));
    } finally {
      setTxBusy(null);
    }
  };

  const pendingTxCount = transactions.filter((t) => t.status === 'pending').length;
  const visibleTx = txFilter === 'pending' ? transactions.filter((t) => t.status === 'pending') : transactions;

  return (
    <div className="page-container page-section">
      {loadError && <p role="alert" className="text-red-700 dark:text-red-300">{loadError}</p>}
      {/* Header */}
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
          </svg>
        </span>
        <div>
          <h1 className="heading-page">{translate('adminPanel')}</h1>
          <p className="text-meta">{translate('reviewAndManageMarketplaceActivity')}</p>
        </div>
      </div>

      {/* Tabs */}
      <button onClick={() => setTab('moderation')} className={`btn-secondary mt-6 ${tab === 'moderation' ? 'ring-2 ring-brand-600' : ''}`}> {translate('brokersAndListingReviews')} {pendingListings > 0 && tab !== 'moderation' && (
          <span className="ms-2 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">
            {pendingListings}
          </span>
        )}
      </button>
      <div className="segmented mt-6 inline-grid w-full grid-cols-3 sm:w-auto sm:grid-flow-col sm:grid-cols-none">
        <button
          onClick={() => setTab('pending')}
          className={`segmented-item !px-4 ${tab === 'pending' ? 'segmented-item-active' : ''}`}
        > {translate('registrationRequests')} {pendingRegistrations.length > 0 && tab !== 'pending' && (
            <span className="ms-2 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">
              {formatNumber(pendingRegistrations.length)}
            </span>
          )}
        </button>
        <button
          onClick={() => setTab('transactions')}
          className={`segmented-item !px-4 ${tab === 'transactions' ? 'segmented-item-active' : ''}`}
        > {translate('creditRequests')} {pendingTxCount > 0 && tab !== 'transactions' && (
            <span className="ms-2 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">
              {formatNumber(pendingTxCount)}
            </span>
          )}
        </button>
        <button
          onClick={() => setTab('statistics')}
          className={`segmented-item !px-4 ${tab === 'statistics' ? 'segmented-item-active' : ''}`}
        > {translate('statistics')} </button>
      </div>

      {/* Content */}
      <div className="mt-8">
        {tab === 'moderation' ? <ModerationPanel /> : tab === 'pending' ? (
          loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="skeleton h-32 rounded-2xl" />
              ))}
            </div>
          ) : (
            <div>
              <header className="mb-5 flex items-end justify-between gap-4">
                <h2 className="heading-section">{translate('pendingRegistrationRequests')}</h2>
                <span className="text-meta">
                  {formatNumber(pendingRegistrations.length)} {pendingRegistrations.length === 1 ? translate('request') : translate('requests')}
                </span>
              </header>

              {pendingRegistrations.length > 0 ? (
                <div className="space-y-4">
                  {pendingRegistrations.map((registration) => (
                    <div key={registration.id} className="card overflow-hidden">
                      <div className="border-s-4 border-amber-500 p-6">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-4">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-base font-bold text-white">
                              {(registration.name || translate('unknownInitial'))[0]}
                            </div>
                            <div>
                              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">{registration.name}</h3>
                              <p className="text-meta">
                                {registration.phone}
                                {registration.email && ` • ${registration.email}`}
                              </p>
                            </div>
                          </div>
                          <span className="badge-warning">{translate('pending')}</span>
                        </div>

                        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                            <p className="eyebrow">{translate('listingLicenseNumber')}</p>
                            <p className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {registration.ad_license_no || '—'}
                            </p>
                          </div>
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                            <p className="eyebrow">{translate('licenseImage')}</p>
                            {registration.license_image_url ? (
                              <button
                                onClick={() => downloadPrivateDocument(registration.license_image_url)}
                                className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 dark:text-brand-300 hover:underline"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M15 3h6v6" />
                                  <path d="M10 14 21 3" />
                                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                                </svg> {translate('openImage')} </button>
                            ) : (
                              <p className="mt-1 text-sm text-slate-400">{translate('notAvailable')}</p>
                            )}
                          </div>
                        </div>

                        <div className="mt-5">
                          <label className="label-base">{translate('rejectionReason')} <span className="font-normal text-slate-400">{translate('optional')}</span></label>
                          <textarea
                            placeholder={translate('explainTheReasonToSendToThe')}
                            value={rejectReason[registration.id] || ''}
                            onChange={(e) =>
                              setRejectReason((prev) => ({
                                ...prev,
                                [registration.id]: e.target.value
                              }))
                            }
                            className="input-base resize-none"
                            rows="2"
                          />
                        </div>

                        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                          <button onClick={() => handleApprove(registration.id)} className="btn-success flex-1">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="20 6 9 17 4 12" />
                            </svg> {translate('approve')} </button>
                          <button onClick={() => handleReject(registration.id)} className="btn-danger flex-1">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <line x1="18" y1="6" x2="6" y2="18" />
                              <line x1="6" y1="6" x2="18" y2="18" />
                            </svg> {translate('reject')} </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950 text-3xl">✅</div>
                  <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100"> {translate('noPendingRequests')} </h3>
                  <p className="mt-1 text-meta">{translate('youHaveReviewedAllCurrentRequestsGreat')}</p>
                </div>
              )}
            </div>
          )
        ) : tab === 'transactions' ? (
          <div>
            <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
              <h2 className="heading-section">{translate('creditPurchaseRequests')}</h2>
              <div className="segmented grid-flow-col">
                <button
                  onClick={() => setTxFilter('pending')}
                  className={`segmented-item !px-4 ${txFilter === 'pending' ? 'segmented-item-active' : ''}`}
                > {translate('underReview')}{pendingTxCount > 0 ? ` (${formatNumber(pendingTxCount)})` : ''}
                </button>
                <button
                  onClick={() => setTxFilter('all')}
                  className={`segmented-item !px-4 ${txFilter === 'all' ? 'segmented-item-active' : ''}`}
                > {translate('all')} </button>
              </div>
            </header>

            {loadingTx ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="skeleton h-32 rounded-2xl" />
                ))}
              </div>
            ) : visibleTx.length > 0 ? (
              <div className="space-y-4">
                {visibleTx.map((tx) => {
                  const isPending = tx.status === 'pending';
                  const borderColor =
                    tx.status === 'pending'
                      ? 'border-amber-500'
                      : tx.status === 'completed'
                      ? 'border-emerald-500'
                      : 'border-red-400';
                  return (
                    <div key={tx.id} className="card overflow-hidden">
                      <div className={`border-s-4 ${borderColor} p-6`}>
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                              {tx.broker_name || translate('broker')}
                            </h3>
                            <p className="text-meta">
                              <bdi dir="ltr">{tx.broker_phone || ''}</bdi>
                            </p>
                          </div>
                          <TxStatusBadge status={tx.status} />
                        </div>

                        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                            <p className="eyebrow">{translate('amount')}</p>
                            <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">{formatNumber(tx.amount)} {translate('egp224')}</p>
                          </div>
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                            <p className="eyebrow">{translate('credits225')}</p>
                            <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">+{formatNumber(tx.credits)}</p>
                          </div>
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                            <p className="eyebrow">{translate('method')}</p>
                            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {METHOD_LABELS(translate)[tx.method] || tx.method}
                            </p>
                          </div>
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                            <p className="eyebrow">{translate('date')}</p>
                            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{formatDate(tx.created_at)}</p>
                          </div>
                        </div>

                        {(tx.sender_number || tx.receipt_url) && (
                          <div className="mt-3 flex flex-wrap items-center gap-4">
                            {tx.sender_number && (
                              <p className="text-sm text-slate-600 dark:text-slate-300"> {translate('transferredFrom')} <span className="font-mono font-semibold text-slate-900 dark:text-slate-100" dir="ltr">{tx.sender_number}</span>
                              </p>
                            )}
                            {tx.receipt_url && (
                              <a
                                href={tx.receipt_url}
                                onClick={(event) => { event.preventDefault(); downloadPrivateDocument(tx.receipt_url); }}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 dark:text-brand-300 hover:underline"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M15 3h6v6" />
                                  <path d="M10 14 21 3" />
                                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                                </svg> {translate('viewReceipt')} </a>
                            )}
                          </div>
                        )}

                        {tx.status === 'rejected' && tx.rejection_reason && (
                          <p className="mt-3 text-sm text-red-600 dark:text-red-300">{translate('rejectionReason230')} {tx.rejection_reason}</p>
                        )}

                        {isPending && (
                          <>
                            <div className="mt-5">
                              <label className="label-base">{translate('rejectionReason')} <span className="font-normal text-slate-400">{translate('optional')}</span></label>
                              <textarea
                                placeholder={translate('reasonForRejectingTheRequestShownTo')}
                                value={txRejectReason[tx.id] || ''}
                                onChange={(e) =>
                                  setTxRejectReason((prev) => ({ ...prev, [tx.id]: e.target.value }))
                                }
                                className="input-base resize-none"
                                rows="2"
                              />
                            </div>

                            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                              <button
                                onClick={() => handleApproveTx(tx.id)}
                                disabled={txBusy === tx.id}
                                className="btn-success flex-1"
                              >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                                {txBusy === tx.id ? translate('working232') : translate('approveAndAddCountCredits', { p0: tx.credits })}
                              </button>
                              <button
                                onClick={() => handleRejectTx(tx.id)}
                                disabled={txBusy === tx.id}
                                className="btn-danger flex-1"
                              >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <line x1="18" y1="6" x2="6" y2="18" />
                                  <line x1="6" y1="6" x2="18" y2="18" />
                                </svg> {translate('reject')} </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty-state">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950 text-3xl">💳</div>
                <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {txFilter === 'pending' ? translate('noPendingCreditRequests') : translate('noCreditRequests')}
                </h3>
                <p className="mt-1 text-meta">{translate('creditPurchaseRequestsFromBrokersWillAppear')}</p>
              </div>
            )}
          </div>
        ) : (
          <div>
            <h2 className="heading-section mb-5">{translate('marketplaceStatistics')}</h2>
            {loading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="skeleton h-28 rounded-2xl" />
                ))}
              </div>
            ) : statistics ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatTile label={translate('activeBrokers')} value={statistics.active_brokers ?? 0} color="text-brand-700 dark:text-brand-300" />
                <StatTile label={translate('propertySeekers')} value={statistics.seekers ?? 0} color="text-emerald-600 dark:text-emerald-300" />
                <StatTile label={translate('totalListings')} value={statistics.total_listings ?? 0} color="text-amber-600 dark:text-amber-300" />
                <StatTile label={translate('pendingRegistrations')} value={statistics.pending_registrations ?? 0} color="text-red-600 dark:text-red-300" />
                <StatTile label={translate('pendingCreditPurchases')} value={statistics.pending_transactions ?? 0} color="text-amber-600 dark:text-amber-300" />
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
