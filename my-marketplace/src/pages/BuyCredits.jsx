import { useFeedbackState } from '../hooks/useFeedbackState';
import { formatNumber } from '../utils/formatters';
import { useLanguage } from '../hooks/useLanguage';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { creditsService } from '../services';
import { downloadPrivateDocument } from '../services/documents';
import { ReceiptUploadField } from '../components/UploadFields';
import { formatDate } from '../utils/formatters';
import { creditMethodLabels, visiblePaymentMethods } from '../utils/creditPayment';
import { creditHistory } from '../utils/listingCredit';

// Display mirror of server CREDIT_PACKAGES. The server is the source of truth
// and re-validates the price/credits, so these are presentation-only.
const PACKAGES = (translate) => ([
  { id: 'small', label: translate('smallPackage'), credits: 5, price: 50, tagline: translate('startSmall') },
  { id: 'medium', label: translate('mediumPackage'), credits: 10, price: 90, tagline: translate('mostPopular'), recommended: true },
  { id: 'large', label: translate('largePackage'), credits: 20, price: 150, tagline: translate('bestValueForActiveBrokers') },
]);

const PAYMENT_METHODS = (translate) => ([
  { id: 'vodafone_cash', label: translate('vodafoneCash'), desc: translate('manualTransferReviewedByOurTeam'), instant: false },
  { id: 'instapay', label: translate('instapay'), desc: translate('manualTransferReviewedByOurTeam'), instant: false },
  { id: 'demo', label: translate('instantDemoPayment'), desc: translate('demoPaymentAddsCreditsImmediately'), instant: true },
  { id: 'card', label: translate('bankCard'), desc: translate('sandboxInstantCredits'), instant: true },
  { id: 'fawry', label: translate('fawry'), desc: translate('sandboxInstantCredits'), instant: true },
]);

function CheckIcon() {

  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function StatusBadge({ status }) {
  const { t: translate } = useLanguage();
  if (status === 'completed') return <span className="badge-success">{translate('completed')}</span>;
  if (status === 'pending') return <span className="badge-warning">{translate('underReview')}</span>;
  if (status === 'rejected')
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 dark:bg-red-950 px-2.5 py-0.5 text-xs font-medium text-red-700 dark:text-red-300 ring-1 ring-inset ring-red-200 dark:ring-red-800"> {translate('rejected')} </span>
    );
  return <span className="badge-slate">{status}</span>;
}

// ---------------------------------------------------------------------------
// Checkout modal — pick a payment method for the chosen package.
// ---------------------------------------------------------------------------
export function CheckoutModal({ pkg, availableMethods, demoMode, wallet, instapayAccount, onClose, onCompleted, onPending }) {
  const { t: translate } = useLanguage();
  const methods = visiblePaymentMethods(availableMethods, demoMode);
  const [selectedMethod, setSelectedMethod] = useState(methods[0] || '');
  const method = methods.includes(selectedMethod) ? selectedMethod : '';
  const [senderNumber, setSenderNumber] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useFeedbackState();
  const [copied, setCopied] = useState(false);
  const submissionStarted = useRef(false);

  const isManual = ['vodafone_cash', 'instapay'].includes(method);
  const transferTarget = method === 'vodafone_cash' ? wallet : instapayAccount;
  const methodName = creditMethodLabels(translate)[method] || '';

  const copyTarget = async () => {
    try {
      await navigator.clipboard.writeText(transferTarget);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable — the number is visible anyway */
    }
  };

  const submit = async () => {
    if (submissionStarted.current || submitting) return;
    setError('');
    if (!method) {
      setError(translate('noPaymentMethodIsCurrentlyAvailable'));
      return;
    }
    if (isManual && senderNumber.trim().length < 6) {
      setError(translate('pleaseEnterTheAccountIdentifierYouTransferred'));
      return;
    }

    const payload = { package: pkg.id, method };
    if (isManual) {
      payload.sender_number = senderNumber.trim();
      if (receiptUrl) payload.receipt_url = receiptUrl;
    }

    try {
      submissionStarted.current = true;
      setSubmitting(true);
      const res = await creditsService.purchase(payload);
      if (res.data.success) {
        if (res.data.status === 'completed') onCompleted(res.data);
        else onPending(res.data);
      }
    } catch (err) {
      setError(err.response?.data?.message || translate('couldNotCompleteThePurchasePleaseTry'));
    } finally {
      submissionStarted.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="card max-h-[92vh] w-full max-w-lg overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 dark:border-slate-700/70 bg-slate-50/60 dark:bg-slate-950/60 px-6 py-5">
          <div>
            <h2 className="heading-section">{translate('completePurchase')}</h2>
            <p className="mt-1 text-meta">
              {PACKAGES(translate).find((item) => item.id === pkg.id)?.label} — <span className="font-semibold text-slate-900 dark:text-slate-100">{formatNumber(pkg.price)} {translate('egp224')}</span> {translate('for')} {formatNumber(pkg.credits)} {translate('credits')} </p>
          </div>
          <button onClick={onClose} className="btn-ghost btn-sm" aria-label={translate('close')}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="p-6">
          {/* Method picker */}
          <p className="label-base">{translate('selectPaymentMethod')}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {PAYMENT_METHODS(translate).filter((m) => methods.includes(m.id)).map((m) => {
              const active = method === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMethod(m.id)}
                  className={`rounded-xl border p-3 text-start transition ${
                    active
                      ? 'border-brand-500 bg-brand-50 dark:bg-brand-950 ring-1 ring-brand-200 dark:ring-brand-800'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <span className="block text-sm font-bold text-slate-900 dark:text-slate-100">{m.label}</span>
                  <span className="mt-0.5 block text-[11px] leading-tight text-slate-500 dark:text-slate-400">{m.desc}</span>
                </button>
              );
            })}
          </div>

          {error && (
            <div className="mt-4 rounded-xl bg-red-50 dark:bg-red-950 p-3 text-sm text-red-700 dark:text-red-300 ring-1 ring-inset ring-red-200 dark:ring-red-800">
              {error}
            </div>
          )}

          {/* Manual transfer: instructions + sender identifier + optional receipt */}
          {isManual ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50/60 dark:bg-brand-950/60 p-4">
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200"> {translate('pleaseTransfer')} <span className="font-bold text-slate-900 dark:text-slate-100">{formatNumber(pkg.price)} {translate('egp224')}</span> {translate('via')} {methodName} {translate('toThisAccount')} </p>
                <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-white dark:bg-slate-900 p-3 ring-1 ring-brand-200 dark:ring-brand-800">
                  <span className="font-mono text-lg font-extrabold tracking-wider text-brand-800 dark:text-brand-300" dir="ltr">
                    {transferTarget}
                  </span>
                  <button type="button" onClick={copyTarget} className="btn-ghost btn-sm !px-3">
                    {copied ? translate('copied') : translate('copy')}
                  </button>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300"> {translate('afterTransferringEnterTheAccountIdentifierYou')} </p>
              </div>

              <div>
                <label className="label-base">{translate('senderAccountIdentifier')}</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  dir="ltr"
                  value={senderNumber}
                  onChange={(e) => setSenderNumber(e.target.value)}
                  placeholder={translate('phoneNumberOrAccountIdentifier')}
                  className="input-base"
                  style={{ textAlign: 'match-parent' }}
                />
              </div>

              <ReceiptUploadField value={receiptUrl} onChange={setReceiptUrl} />
            </div>
          ) : method ? (
            <div className="mt-5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 p-4 text-sm leading-relaxed text-amber-800 dark:text-amber-300"> {method === 'demo' ? translate('demoPaymentAddsCreditsImmediately') : <>{translate('sandboxNoRealPaymentIsMadeVia')} {creditMethodLabels(translate)[method]}{translate('confirmingAddsCreditsToYourAccountImmediately')}</>} </div>
          ) : (
            <div className="mt-5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 p-4 text-sm text-amber-800 dark:text-amber-300"> {demoMode ? translate('demoPaymentAddsCreditsImmediately') : translate('noPaymentMethodIsCurrentlyAvailablePlease')} </div>
          )}

          {/* Actions */}
          <div className="mt-6 flex flex-col gap-2 sm:flex-row-reverse">
            <button onClick={submit} disabled={submitting || !method} className="btn-brand flex-1">
              {submitting
                ? translate('processing')
                : !method
                ? translate('noPaymentMethodIsCurrentlyAvailable')
                : isManual
                ? translate('confirmPaymentRequest')
                : method === 'demo'
                ? translate('instantDemoPayment')
                : translate('testPaymentCountEgp', { p0: pkg.price })}
            </button>
            <button onClick={onClose} disabled={submitting} className="btn-secondary flex-1"> {translate('cancel')} </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export function ListingRefund({ entry }) {
  const { t } = useLanguage();
  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
      <div>
        <p className="font-bold">{t('listingRefund')}</p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{formatDate(entry.created_at)}</p>
      </div>
      <strong dir="ltr" className="text-emerald-700 dark:text-emerald-300">+{formatNumber(entry.credits)}</strong>
    </div>
  );
}

export default function BuyCredits() {
  const { t: translate } = useLanguage();
  const navigate = useNavigate();
  const { isAuthenticated, user, refreshUser } = useAuth();
  const [error, setError] = useFeedbackState();
  const [success, setSuccess] = useFeedbackState();
  const [checkoutPkg, setCheckoutPkg] = useState(null);
  const [history, setHistory] = useState([]);
  const [loadingTx, setLoadingTx] = useState(true);
  const [mockPaymentsEnabled, setMockPaymentsEnabled] = useState(false);
  const [availableMethods, setAvailableMethods] = useState([]);
  const demoMode = import.meta.env.VITE_DEMO_MODE === 'true' && availableMethods.includes('demo');
  const [wallet, setWallet] = useState('');
  const [instapayAccount, setInstapayAccount] = useState('');
  const [paymentConfigLoaded, setPaymentConfigLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    creditsService.getPackages().then((res) => {
      if (!cancelled) {
        setMockPaymentsEnabled(res.data.mock_payments_enabled === true);
        const methods = res.data.methods || [];
        setAvailableMethods(visiblePaymentMethods(methods, import.meta.env.VITE_DEMO_MODE === 'true'));
        setWallet(res.data.vodafone_cash_wallet || '');
        setInstapayAccount(res.data.instapay_account || '');
        setPaymentConfigLoaded(true);
      }
    }).catch(() => {
      // Fail closed when payment configuration is unavailable.
    });
    return () => { cancelled = true; };
  }, []);

  const isBroker = isAuthenticated && user?.role === 'broker';
  const credits = isBroker ? (user.listingCredits ?? 0) : 0;

  const loadTransactions = useCallback(async () => {
    if (!isBroker) return;
    try {
      const res = await creditsService.myTransactions();
      if (res.data.success) setHistory(creditHistory(res.data));
    } catch {
      /* non-blocking — history is a convenience panel */
    } finally {
      setLoadingTx(false);
    }
  }, [isBroker]);

  useEffect(() => {
    let cancelled = false;
    creditsService.myTransactions().then((response) => {
      if (!cancelled) setHistory(creditHistory(response.data));
    }).catch(() => { /* Purchase controls remain usable if history is unavailable. */ })
      .finally(() => { if (!cancelled) setLoadingTx(false); });
    return () => { cancelled = true; };
  }, []);

  const startPurchase = (pkg) => {
    setError('');
    setSuccess('');
    if (!isAuthenticated) {
      navigate('/auth');
      return;
    }
    if (user?.role !== 'broker') {
      setError(translate('onlyBrokersCanBuyCredits'));
      return;
    }
    if (!paymentConfigLoaded) {
      setError(translate('couldNotLoadPaymentMethodsPleaseTry'));
      return;
    }
    setCheckoutPkg(pkg);
  };

  const handleCompleted = (data) => {
    void refreshUser();
    setSuccess(
      translate('addedCountListingCreditsSuccessfullyYourCurrent', { p0: data.credits_added, p1: data.user?.listingCredits ?? '' })
    );
    setCheckoutPkg(null);
    loadTransactions();
  };

  const handlePending = () => {
    setSuccess(translate('paymentRequestReceivedCreditsWillBeAdded'));
    setCheckoutPkg(null);
    loadTransactions();
  };

  return (
    <div className="page-container py-6 sm:py-12">
      {/* Heading */}
      <div className="mx-auto max-w-2xl text-center">
        <span className="badge-brand">{translate('buyListingCredits')}</span>
        <h1 className="heading-page mt-4">{translate('topUpYourCreditsAndPublishListings')}</h1>
        <p className="mt-3 text-meta"> {translate('eachListingCostsOneCreditChooseA')} {demoMode && translate('youCanAlsoTryADemoPayment')}
        </p>
      </div>

      {paymentConfigLoaded && !availableMethods.some((method) => ['vodafone_cash', 'instapay'].includes(method)) && (
        <div className="mx-auto mt-6 max-w-2xl rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 p-3 text-center text-sm text-amber-800 dark:text-amber-300"> {demoMode ? translate('demoPaymentAvailableMessage') : translate('manualPaymentIsCurrentlyUnavailablePleaseTry')} </div>
      )}

      {/* Current credits */}
      {isBroker && (
        <div className="mx-auto mt-5 flex max-w-md items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:mt-8 sm:p-5">
          <div>
            <p className="eyebrow">{translate('yourCurrentCredits')}</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {formatNumber(credits)} {credits === 1 ? translate('listing') : translate('listings350')} {translate('remaining')} </p>
          </div>
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="6" width="20" height="12" rx="2" />
              <path d="M2 10h20" />
            </svg>
          </span>
        </div>
      )}

      {/* Status messages */}
      {(error || success) && (
        <div className="mx-auto mt-6 max-w-2xl">
          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950 p-3 text-sm text-red-700 dark:text-red-300 ring-1 ring-inset ring-red-200 dark:ring-red-800">
              {error}
            </div>
          )}
          {success && (
            <div className="flex items-start gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950 p-3 text-sm text-emerald-700 dark:text-emerald-300 ring-1 ring-inset ring-emerald-200 dark:ring-emerald-800">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>{success}</span>
            </div>
          )}
        </div>
      )}

      {/* Package cards */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-10 sm:gap-6 md:grid-cols-3">
        {PACKAGES(translate).map((pkg) => (
          <div
            key={pkg.id}
            className={`card relative flex flex-col overflow-hidden p-6 sm:p-8 ${
              pkg.recommended ? 'ring-2 ring-brand-600' : ''
            }`}
          >
            {pkg.recommended && (
              <span className="absolute left-1/2 top-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-600 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white"> {translate('mostPopular352')} </span>
            )}

            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">{pkg.label}</h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{pkg.tagline}</p>
            </div>

            <div className="mt-5 flex items-end gap-1.5">
              <span className="text-4xl font-extrabold text-slate-900 dark:text-slate-100">{formatNumber(pkg.price)}</span>
              <span className="pb-1.5 text-sm text-slate-500 dark:text-slate-400">{translate('egp224')}</span>
            </div>

            <ul className="mt-6 space-y-3">
              <li className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300">
                  <CheckIcon />
                </span>
                <span>+{formatNumber(pkg.credits)} {translate('listingCredits353')}</span>
              </li>
              <li className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300">
                  <CheckIcon />
                </span>
                <span>{translate('creditsDoNotExpireAtTheEnd')}</span>
              </li>
              <li className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300">
                  <CheckIcon />
                </span>
                <span>{translate('creditsAreUsedOnlyWhenYouPublish')}</span>
              </li>
            </ul>

            <button
              onClick={() => startPurchase(pkg)}
              className={`mt-8 w-full rounded-xl px-4 py-3 text-sm font-semibold transition ${
                pkg.recommended
                  ? 'bg-brand-600 text-white hover:bg-brand-700'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {!isAuthenticated
                ? translate('registerAsABroker')
                : user?.role !== 'broker'
                ? translate('availableToBrokersOnly')
                : translate('buyCountCredits', { p0: pkg.credits })}
            </button>
          </div>
        ))}
      </div>

      {/* Credit history */}
      {isBroker && (
        <div className="mx-auto mt-8 max-w-3xl sm:mt-14">
          <header className="mb-4 flex items-end justify-between gap-4">
            <h2 className="heading-section">{translate('creditHistory')}</h2>
            {history.length > 0 && (
              <span className="text-meta">{formatNumber(history.length)} {translate('historyEntries')}</span>
            )}
          </header>

          {loadingTx ? (
            <div className="space-y-3">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="skeleton h-20 rounded-2xl" />
              ))}
            </div>
          ) : history.length > 0 ? (
            <div className="space-y-3">
              {history.map((tx) => tx.isRefund ? <ListingRefund key={tx.id} entry={tx} /> : (
                <div key={tx.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100">{formatNumber(tx.amount)} {translate('egp224')}</span>
                      <span className="text-sm text-slate-500 dark:text-slate-400">— {formatNumber(tx.credits)} {translate('credits')}</span>
                      <StatusBadge status={tx.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {creditMethodLabels(translate)[tx.method] || tx.method} • {formatDate(tx.created_at)}
                      {tx.sender_number && (
                        <>
                          {' '}{translate('from360')} <span dir="ltr">{tx.sender_number}</span>
                        </>
                      )}
                    </p>
                    {tx.status === 'rejected' && tx.rejection_reason && (
                      <p className="mt-1 text-xs text-red-600 dark:text-red-300">{translate('rejectionReason230')} {tx.rejection_reason}</p>
                    )}
                  </div>
                  {tx.receipt_url && (
                    <a
                      href={tx.receipt_url}
                      onClick={(event) => { event.preventDefault(); downloadPrivateDocument(tx.receipt_url); }}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm font-semibold text-brand-700 dark:text-brand-300 hover:underline"
                    > {translate('viewReceipt')} </a>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <p className="text-meta">{translate('noCreditPurchasesYetChooseAPackage')}</p>
            </div>
          )}
        </div>
      )}

      {/* Footnotes */}
      <div className="mx-auto mt-10 max-w-2xl text-center">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {demoMode && !availableMethods.some((method) => ['vodafone_cash', 'instapay'].includes(method))
            ? translate('demoPaymentAvailableMessage')
            : availableMethods.some((method) => ['vodafone_cash', 'instapay'].includes(method))
            ? translate('manualVodafoneCashOrInstapayTransfersAre')
            : translate('manualPaymentIsCurrentlyUnavailable')}
          {mockPaymentsEnabled && translate('cardfawryOptionsAreCurrentlyForTestingAnd')}
        </p>
        {!isAuthenticated && (
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300"> {translate('areYouAPropertyBroker')}{' '}
            <Link to="/auth" className="font-semibold text-brand-700 dark:text-brand-300 hover:underline"> {translate('registerYourAccountNow')} </Link>
          </p>
        )}
      </div>

      {checkoutPkg && (
        <CheckoutModal
          pkg={checkoutPkg}
          availableMethods={availableMethods}
          demoMode={demoMode}
          wallet={wallet}
          instapayAccount={instapayAccount}
          onClose={() => setCheckoutPkg(null)}
          onCompleted={handleCompleted}
          onPending={handlePending}
        />
      )}
    </div>
  );
}
