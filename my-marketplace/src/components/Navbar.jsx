import { useState, useEffect, useEffectEvent, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import ThemeToggle from './ThemeToggle';
import { adminService, chatService, listingsService } from '../services';

const LISTINGS_PATH = '/';
const LISTINGS_LAST_SEEN_KEY = 'aqari_listings_last_seen';

async function loadNewListingsCount(onListingsPage) {
  const since = window.localStorage.getItem(LISTINGS_LAST_SEEN_KEY);
  if (onListingsPage || !since || Number.isNaN(Date.parse(since))) {
    window.localStorage.setItem(LISTINGS_LAST_SEEN_KEY, new Date().toISOString());
    return 0;
  }

  const { data } = await listingsService.getNewCount(since);
  return data.count;
}

function sumCounts(counts) {
  return counts.reduce((total, count) => Number.isFinite(count) ? total + count : total, 0);
}

function NavbarLinkLabel({ label, count, countLabel }) {
  return (
    <span className="relative inline-block">
      {label}
      {count > 0 && (
        <span
          role="img"
          aria-label={countLabel}
          className="absolute -top-1 start-full ms-0.5 text-xs font-bold leading-none text-red-600 dark:text-red-300"
        >
          <bdi dir="ltr">{count > 99 ? '99+' : count}</bdi>
        </span>
      )}
    </span>
  );
}

export default function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, user, logout } = useAuth();
  const isAdmin = user?.role === 'admin';
  const userId = user?.id;
  const shouldRefreshBadges = isAuthenticated || isAdmin;
  const [pendingAdminRequests, setPendingAdminRequests] = useState(null);
  const [unreadMessages, setUnreadMessages] = useState(null);
  const badgeRequest = useRef(0);
  const [newListingsCount, setNewListingsCount] = useState(0);
  const newListingsRequest = useRef(0);
  const onListingsPage = location.pathname === LISTINGS_PATH;
  const logoutDialog = useRef(null);
  const cancelLogoutButton = useRef(null);
  const [mobileMenuLocationKey, setMobileMenuLocationKey] = useState(null);
  const mobileOpen = mobileMenuLocationKey === location.key;
  const setMobileOpen = (open) => setMobileMenuLocationKey((current) => {
    const next = typeof open === 'function' ? open(current === location.key) : open;
    return next ? location.key : null;
  });
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const refreshBadgeCounts = useEffectEvent(() => {
    if (!shouldRefreshBadges) return;
    const request = ++badgeRequest.current;

    if (isAdmin) {
      adminService.getStatistics()
        .then(({ data }) => {
          if (request !== badgeRequest.current) return;
          const { pending_registrations, pending_transactions, pending_listings } = data ?? {};
          const count = sumCounts([pending_registrations, pending_transactions, pending_listings]);
          setPendingAdminRequests({ userId, count });
        })
        .catch(() => {
          // Keep the last successful count if a refresh fails.
        });
    }

    if (isAuthenticated) {
      chatService.listConversations()
        .then(({ data }) => {
          if (request !== badgeRequest.current || !Array.isArray(data?.conversations)) return;
          const count = sumCounts(data.conversations.map((conversation) => conversation?.unread_count));
          setUnreadMessages({ userId, count });
        })
        .catch(() => {
          // Keep the last successful count if a refresh fails.
        });
    }
  });

  useEffect(() => {
    if (!shouldRefreshBadges) return;
    refreshBadgeCounts();
    return () => { badgeRequest.current += 1; };
  }, [shouldRefreshBadges, isAuthenticated, isAdmin, userId, location]);

  useEffect(() => {
    if (!shouldRefreshBadges) return;
    const interval = window.setInterval(() => refreshBadgeCounts(), 30_000);
    return () => window.clearInterval(interval);
  }, [shouldRefreshBadges]);

  const refreshNewListingsCount = useEffectEvent(() => {
    const request = ++newListingsRequest.current;
    loadNewListingsCount(onListingsPage)
      .then((count) => {
        if (request === newListingsRequest.current && Number.isFinite(count)) setNewListingsCount(count);
      })
      .catch(() => {
        // Keep the last successful count if storage or the request is unavailable.
      });
  });

  useEffect(() => {
    refreshNewListingsCount();
    return () => { newListingsRequest.current += 1; };
  }, [location]);

  useEffect(() => {
    if (onListingsPage) return;
    const interval = window.setInterval(() => refreshNewListingsCount(), 30_000);
    return () => window.clearInterval(interval);
  }, [onListingsPage]);

  const pendingCount = pendingAdminRequests?.userId === userId ? (pendingAdminRequests?.count ?? 0) : 0;
  const unreadCount = unreadMessages?.userId === userId ? (unreadMessages?.count ?? 0) : 0;
  const adminLinkLabel = (
    <NavbarLinkLabel label="الإدارة" count={pendingCount} countLabel={`يوجد ${pendingCount} طلب إداري معلّق`} />
  );
  const inboxLinkLabel = (
    <NavbarLinkLabel label="محادثاتي" count={unreadCount} countLabel={`عدد الرسائل غير المقروءة: ${unreadCount}`} />
  );
  const listingsLinkLabel = (
    <NavbarLinkLabel label="الإعلانات" count={onListingsPage ? 0 : newListingsCount} countLabel={`عدد الإعلانات الجديدة: ${newListingsCount}`} />
  );

  const openLogoutDialog = () => {
    logoutDialog.current.showModal();
    cancelLogoutButton.current.focus();
  };

  const closeLogoutDialog = () => logoutDialog.current.close();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const roleLabel = (role) =>
    role === 'broker' ? 'مسوق عقاري' : role === 'admin' ? 'إدارة' : 'باحث';

  const initials = (name) =>
    (name || '؟')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase();

  const navLinkClass = (path) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition ${
      location.pathname === path
        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-950 hover:text-slate-900 dark:hover:text-slate-100'
    }`;

  return (
    <header
      className={`sticky top-0 z-40 w-full transition-all ${
        scrolled
          ? 'border-b border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900/85 shadow-sm backdrop-blur-md'
          : 'border-b border-transparent bg-white dark:bg-slate-900'
      }`}
    >
      <div className="page-container flex h-16 items-center justify-between gap-4">
        {/* Logo */}
        <Link to="/" className="flex shrink-0 items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 text-white shadow-sm">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 10.5 12 3l9 7.5" />
              <path d="M5 9.5V21h14V9.5" />
              <path d="M10 21v-6h4v6" />
            </svg>
          </span>
          <span className="text-lg font-extrabold text-slate-900 dark:text-slate-100">عقاري</span>
        </Link>

        {/* Desktop nav links */}
        <nav className="hidden items-center gap-1 md:flex">
          <Link to={LISTINGS_PATH} className={navLinkClass(LISTINGS_PATH)}>{listingsLinkLabel}</Link>
          {isAuthenticated && (
            <Link to="/inbox" className={navLinkClass('/inbox')}>{inboxLinkLabel}</Link>
          )}
          {user?.role === 'broker' && (
            <>
              <Link to="/dashboard" className={navLinkClass('/dashboard')}>لوحة التحكم</Link>
              <Link to="/credits" className={navLinkClass('/credits')}>شراء رصيد</Link>
            </>
          )}
          {isAdmin && (
            <Link to="/admin" className={`relative ${navLinkClass('/admin')}`}>{adminLinkLabel}</Link>
          )}
        </nav>

        {/* Right cluster */}
        <div className="flex items-center gap-2">
          <ThemeToggle theme={theme} onToggle={toggleTheme} className="hidden md:inline-flex" />
          {isAuthenticated ? (
            <div className="hidden items-center gap-3 md:flex">
              {user?.role === 'broker' && (
                <Link to="/dashboard" className="btn-brand btn-sm">
                  + إعلان جديد
                </Link>
              )}
              <div className="flex items-center gap-3 rounded-xl bg-slate-50 dark:bg-slate-950 px-3 py-1.5 ring-1 ring-slate-200 dark:ring-slate-700">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-bold text-white">
                  {initials(user?.name)}
                </div>
                <div className="hidden text-right leading-tight lg:block">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{user?.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{roleLabel(user?.role)}</p>
                </div>
              </div>
              <button onClick={openLogoutDialog} className="btn-ghost btn-sm" title="تسجيل الخروج">
                خروج
              </button>
            </div>
          ) : (
            <div className="hidden items-center gap-2 md:flex">
              <Link to="/auth" className="btn-ghost btn-sm">دخول</Link>
              <Link to="/auth" className="btn-primary btn-sm">إنشاء حساب</Link>
            </div>
          )}

          {/* Mobile toggle */}
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 md:hidden"
            aria-label="القائمة"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {mobileOpen ? (
                <>
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </>
              ) : (
                <>
                  <line x1="4" y1="6" x2="20" y2="6" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="18" x2="20" y2="18" />
                </>
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 md:hidden">
          <div className="page-container space-y-1 py-3">
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <Link to={LISTINGS_PATH} className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-950">
              {listingsLinkLabel}
            </Link>
            {isAuthenticated && (
              <Link to="/inbox" className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-950">
                {inboxLinkLabel}
              </Link>
            )}
            {user?.role === 'broker' && (
              <Link to="/credits" className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-950">
                شراء رصيد
              </Link>
            )}
            {isAuthenticated ? (
              <>
                {user?.role === 'broker' && (
                  <Link to="/dashboard" className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-950">
                    لوحة التحكم
                  </Link>
                )}
                {isAdmin && (
                  <Link to="/admin" className="relative block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-950">
                    {adminLinkLabel}
                  </Link>
                )}
                <div className="my-2 flex items-center gap-3 rounded-xl bg-slate-50 dark:bg-slate-950 px-3 py-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-bold text-white">
                    {initials(user?.name)}
                  </div>
                  <div className="text-right leading-tight">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{user?.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{roleLabel(user?.role)}</p>
                  </div>
                </div>
                <button onClick={openLogoutDialog} className="btn-secondary w-full">
                  تسجيل الخروج
                </button>
              </>
            ) : (
              <div className="flex flex-col gap-2 pt-2">
                <Link to="/auth" className="btn-secondary w-full">تسجيل الدخول</Link>
                <Link to="/auth" className="btn-primary w-full">إنشاء حساب</Link>
              </div>
            )}
          </div>
        </div>
      )}

      {isAuthenticated && (
        <dialog
          ref={logoutDialog}
          role="dialog"
          aria-modal="true"
          aria-labelledby="navbar-logout-title"
          aria-describedby="navbar-logout-description"
          className="fixed inset-0 z-50 m-0 h-full max-h-none w-full max-w-none items-center justify-center border-0 bg-slate-900/60 p-4 backdrop-blur-sm open:flex backdrop:bg-transparent"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeLogoutDialog();
          }}
        >
          <div className="card w-full max-w-sm p-6">
            <h2 id="navbar-logout-title" className="heading-section">تسجيل الخروج</h2>
            <p id="navbar-logout-description" className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              هل أنت متأكد أنك تريد تسجيل الخروج؟
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button ref={cancelLogoutButton} type="button" onClick={closeLogoutDialog} className="btn-secondary">
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  closeLogoutDialog();
                  handleLogout();
                }}
                className="btn-danger"
              >
                تسجيل الخروج
              </button>
            </div>
          </div>
        </dialog>
      )}
    </header>
  );
}
