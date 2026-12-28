import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CITIES } from '../constants/api';
import { cityLabel } from '../i18n/language';
import { useLanguage } from '../hooks/useLanguage';
import { faq, parseMessage } from '../chatbot/index.js';
import {
  appliedFilterEntries,
  classifySearchError,
  createSearchState,
  getFaqAnswer,
  mergeSearchState,
  normalizeSearchResponse,
  removePrice,
  scrubUserMessage,
  totalResultsLabel,
} from '../chatbot/conversation.js';
import { assistantService } from '../services';
import { formatCurrency, formatNumber } from '../utils/formatters';

const hiddenRoutes = ['/inbox', '/chat', '/auth', '/admin'];
const propertyKeys = new Set(['apartment', 'villa', 'duplex', 'penthouse', 'studio', 'shop', 'office', 'clinic', 'warehouse', 'land']);

function isHiddenPath(pathname) {
  return hiddenRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

function hasBlockingModal() {
  return [...document.querySelectorAll('[aria-modal="true"], [role="dialog"], dialog[open]')]
    .some((element) => !element.closest('[data-assistant-widget]'));
}

function formatFilterValue(key, value, translate) {
  if (key === 'property_type' && propertyKeys.has(value)) return translate(value);
  if (key === 'offer_type') return translate(value === 'sale' ? 'forSale' : 'forRent');
  if (['min_price', 'max_price'].includes(key)) return formatCurrency(value);
  if (key === 'rooms') return `${formatNumber(value)} ${translate('rooms')}`;
  return value;
}

function promptForMissing(missing, translate) {
  if (missing.includes('offer_type')) return translate('assistantOfferPrompt');
  if (missing.includes('location')) return translate('assistantLocationPrompt');
  if (missing.includes('price')) return translate('assistantPricePrompt');
  return '';
}

function AssistantMessage({ message, translate }) {
  if (message.kind === 'faq') return <p className="whitespace-pre-wrap">{message.text}</p>;
  if (message.kind === 'description') {
    return (
      <div className="space-y-2">
        <p>{translate('assistantDescriptionForm')}</p>
        <Link className="assistant-link" to="/dashboard">{translate('assistantOpenListingForm')}</Link>
      </div>
    );
  }
  return <p className="whitespace-pre-wrap">{message.text}</p>;
}

export default function AssistantWidget({ initialOpen = false }) {
  const { t: translate, language } = useLanguage();
  const location = useLocation();
  const launcherRef = useRef(null);
  const panelRef = useRef(null);
  const inputRef = useRef(null);
  const [open, setOpen] = useState(initialOpen);
  const [blocked, setBlocked] = useState(false);
  const [searchState, setSearchState] = useState(createSearchState);
  const [messages, setMessages] = useState(() => [{ role: 'assistant', text: translate('assistantWelcome') }]);
  const [input, setInput] = useState('');
  const [searchStatus, setSearchStatus] = useState('idle');
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0);
  const [errorKind, setErrorKind] = useState(null);
  const [lastSearch, setLastSearch] = useState(null);

  const hidden = isHiddenPath(location.pathname) || blocked;
  const missing = searchState.missing || [];
  const filterEntries = useMemo(() => appliedFilterEntries(searchState.filters), [searchState.filters]);

  useEffect(() => {
    const update = () => setBlocked(hasBlockingModal());
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { attributes: true, childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open || hidden) return undefined;
    const focusPanel = () => panelRef.current?.focus();
    focusPanel();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, hidden]);

  useEffect(() => {
    if (!open && launcherRef.current) launcherRef.current.focus();
  }, [open]);

  const addMessage = (role, text, extra = {}) => {
    setMessages((current) => [...current, { role, text, ...extra }]);
  };

  const runSearch = async (state = searchState) => {
    setSearchStatus('loading');
    setErrorKind(null);
    setResults([]);
    setLastSearch(state);
    try {
      const response = await assistantService.searchListings(state.filters);
      const normalized = normalizeSearchResponse(response);
      setResults(normalized.listings);
      setTotal(normalized.total);
      setSearchStatus('success');
    } catch (error) {
      setSearchStatus('error');
      setErrorKind(classifySearchError(error));
    }
  };

  const handleParsedMessage = async (text) => {
    const parsed = parseMessage(text);
    if (parsed.intent === 'search' || parsed.intent === 'clarify') {
      const nextState = mergeSearchState(searchState, parsed);
      setSearchState(nextState);
      setErrorKind(null);
      if (nextState.intent === 'search') {
        addMessage('assistant', translate('assistantSearching'), { kind: 'searching' });
        await runSearch(nextState);
      } else {
        addMessage('assistant', promptForMissing(nextState.missing, translate), { kind: 'clarify' });
      }
      return;
    }
    if (parsed.intent === 'faq') {
      addMessage('assistant', getFaqAnswer(parsed, language), { kind: 'faq' });
    } else if (parsed.intent === 'description') {
      addMessage('assistant', translate('assistantDescriptionForm'), { kind: 'description' });
    } else if (parsed.intent === 'refuse') {
      addMessage('assistant', translate('assistantOutOfScope'), { kind: 'refuse' });
    } else {
      addMessage('assistant', translate('assistantOutOfScope'), { kind: 'out_of_scope' });
    }
  };

  const sendText = async (value) => {
    const text = value.trim();
    if (!text) return;
    const scrubbed = scrubUserMessage(text);
    addMessage('user', scrubbed.text, { removedPhone: scrubbed.removedPhone });
    setInput('');
    if (scrubbed.removedPhone) addMessage('assistant', translate('assistantCannotCall'), { kind: 'phone' });
    await handleParsedMessage(text);
  };

  const chooseStart = (action) => {
    if (action === 'search') {
      setSearchState(createSearchState());
      setResults([]);
      setTotal(0);
      setSearchStatus('idle');
      setErrorKind(null);
      addMessage('user', translate('assistantSearchProperty'));
      addMessage('assistant', translate('assistantOfferPrompt'), { kind: 'clarify' });
      return;
    }
    const faqId = { publish: 'publishing', credits: 'credits', register: 'registration' }[action];
    addMessage('user', translate({ publish: 'assistantPublish', credits: 'assistantCredits', register: 'assistantRegister' }[action]));
    addMessage('assistant', faq[faqId][language], { kind: 'faq' });
  };

  const chooseOffer = (offer) => sendText(offer === 'sale' ? translate('forSale') : translate('forRent'));
  const chooseCity = (city) => sendText(city);
  const searchWithoutPrice = () => {
    const nextState = removePrice(searchState);
    setSearchState(nextState);
    if (nextState.intent === 'search') {
      addMessage('user', translate('assistantSearchWithoutPrice'));
      addMessage('assistant', translate('assistantSearching'), { kind: 'searching' });
      runSearch(nextState);
    } else {
      addMessage('assistant', promptForMissing(nextState.missing, translate), { kind: 'clarify' });
    }
  };

  const retry = () => lastSearch && runSearch(lastSearch);
  const startOver = () => {
    setSearchState(createSearchState());
    setMessages([{ role: 'assistant', text: translate('assistantWelcome') }]);
    setResults([]);
    setTotal(0);
    setSearchStatus('idle');
    setErrorKind(null);
    setInput('');
  };

  if (hidden) return null;

  return (
    <div className={`assistant-widget${open ? ' assistant-widget-open' : ''}`} data-assistant-widget>
      {open && (
        <section
          ref={panelRef}
          tabIndex="-1"
          className="assistant-panel"
          id="assistant-panel"
          aria-labelledby="assistant-title"
        >
          <header className="assistant-header">
            <div>
              <h2 id="assistant-title" className="text-sm font-bold text-slate-900 dark:text-slate-100">{translate('assistantTitle')}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{translate('assistantWelcome')}</p>
            </div>
            <button type="button" className="assistant-icon-button" onClick={() => setOpen(false)} aria-label={translate('assistantClose')}>
              <span aria-hidden="true">×</span>
            </button>
          </header>

          <div className="assistant-messages" aria-live="polite" aria-label={translate('assistantTitle')}>
            {messages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={`assistant-message ${message.role === 'user' ? 'assistant-message-user' : 'assistant-message-bot'}`}>
                {message.role === 'assistant' ? <AssistantMessage message={message} translate={translate} /> : <p className="whitespace-pre-wrap">{message.text}</p>}
              </div>
            ))}

            {filterEntries.length > 0 && (
              <div className="assistant-filter-summary">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{translate('assistantAppliedFilters')}</span>
                <div className="assistant-chips">
                  {filterEntries.map(([key, value]) => <span className="assistant-chip" key={key}>{formatFilterValue(key, value, translate)}</span>)}
                </div>
              </div>
            )}

            {missing.includes('offer_type') && (
              <div className="assistant-choice-row">
                <button type="button" className="assistant-choice" onClick={() => chooseOffer('sale')}>{translate('forSale')}</button>
                <button type="button" className="assistant-choice" onClick={() => chooseOffer('rent')}>{translate('forRent')}</button>
              </div>
            )}
            {missing.includes('location') && (
              <div className="assistant-city-grid">
                {CITIES.map((city) => <button type="button" className="assistant-choice" key={city} onClick={() => chooseCity(city)}>{cityLabel(city, language)}</button>)}
              </div>
            )}
            {missing.includes('price') && (
              <button type="button" className="assistant-choice assistant-choice-wide" onClick={searchWithoutPrice}>{translate('assistantSearchWithoutPrice')}</button>
            )}

            {searchStatus === 'loading' && <p className="assistant-status">{translate('assistantSearching')}</p>}
            {searchStatus === 'success' && (
              <div className="assistant-results">
                <p className="assistant-status">{totalResultsLabel(total, translate)}</p>
                {results.length === 0 ? (
                  <div className="assistant-status"><p>{translate('assistantNoResults')}</p><p>{translate('assistantChangeBudgetLocation')}</p></div>
                ) : results.map((listing) => (
                  <article className="assistant-result" key={listing.id}>
                    {listing.image_url && <img src={listing.image_url} alt="" loading="lazy" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <span>{propertyKeys.has(listing.property_type) ? translate(listing.property_type) : listing.property_type}</span>
                        <span>·</span>
                        <span>{translate(listing.offer_type === 'sale' ? 'forSale' : 'forRent')}</span>
                      </div>
                      <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">{formatCurrency(listing.price)}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{listing.area ? `${listing.area} · ` : ''}{listing.city}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{listing.rooms ? `${formatNumber(listing.rooms)} ${translate('rooms')} · ` : ''}{listing.size_sqm ? `${formatNumber(listing.size_sqm)} ${translate('m')}` : ''}</p>
                      <Link className="assistant-link mt-1 inline-block" to={`/listings/${listing.id}`}>{translate('assistantViewListing')}</Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {searchStatus === 'error' && (
              <div className="assistant-error">
                <p>{translate(errorKind === 'rate' ? 'assistantRateLimited' : 'assistantNetworkError')}</p>
                <button type="button" className="assistant-choice" onClick={retry}>{translate('assistantRetry')}</button>
              </div>
            )}
          </div>

          <div className="assistant-actions">
            <button type="button" className="assistant-start-over" onClick={startOver}>{translate('assistantStartOver')}</button>
            <div className="assistant-start-grid">
              <button type="button" className="assistant-choice" onClick={() => chooseStart('search')}>{translate('assistantSearchProperty')}</button>
              <button type="button" className="assistant-choice" onClick={() => chooseStart('publish')}>{translate('assistantPublish')}</button>
              <button type="button" className="assistant-choice" onClick={() => chooseStart('credits')}>{translate('assistantCredits')}</button>
              <button type="button" className="assistant-choice" onClick={() => chooseStart('register')}>{translate('assistantRegister')}</button>
            </div>
            <form className="assistant-form" onSubmit={(event) => { event.preventDefault(); sendText(input); }}>
              <input ref={inputRef} value={input} onChange={(event) => setInput(event.target.value)} className="assistant-input" placeholder={translate('assistantInputPlaceholder')} aria-label={translate('assistantInputPlaceholder')} />
              <button type="submit" className="assistant-send" aria-label={translate('assistantSend')} disabled={!input.trim()}>→</button>
            </form>
          </div>
        </section>
      )}
      <button
        ref={launcherRef}
        type="button"
        className="assistant-launcher"
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? translate('assistantClose') : translate('assistantOpen')}
        aria-expanded={open}
        aria-controls="assistant-panel"
      >
        <span aria-hidden="true">{open ? '×' : '？'}</span>
      </button>
    </div>
  );
}
