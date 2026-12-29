import { useFeedbackState } from '../hooks/useFeedbackState';
import { useLanguage } from '../hooks/useLanguage';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { authService } from '../services';
import { LicenseUploadField } from '../components/UploadFields';

const MODES = (translate) => ([
  { id: 'login', label: translate('logIn135') },
  { id: 'register-seeker', label: translate('seekerAccount') },
  { id: 'register-broker', label: translate('brokerAccount') }
]);

const VALUE_PROPS = (translate) => ([
  translate('everyBrokerOnThePlatformHoldsAn'),
  translate('everyListingIsLinkedToAListing'),
  translate('contactTheBrokerDirectlyOnWhatsapp'),
  translate('manualReviewByOurTeam')
]);

export default function Auth() {
  const { t: translate } = useLanguage();
  const navigate = useNavigate();
  const { state } = useLocation();
  const returnTo = typeof state?.returnTo === 'string' && /^\/(listings|brokers)\/[\w-]+\/?$/.test(state.returnTo)
    ? state.returnTo : '/';
  const { login } = useAuth();

  const [mode, setMode] = useState('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useFeedbackState();
  const [success, setSuccess] = useFeedbackState();

  const [formData, setFormData] = useState({
    phone: '',
    password: '',
    name: '',
    email: '',
    license_image_url: '',
    license_upload_token: '',
    ad_license_no: ''
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const fillDemoLogin = (phone) => {
    setFormData((prev) => ({ ...prev, phone, password: 'demo1234' }));
    setError('');
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await authService.login(formData.phone, formData.password);
      if (response.data.success) {
        login(response.data.user, response.data.token);
        navigate(returnTo);
      }
    } catch (err) {
      setError(err.response?.data?.message || translate('incorrectLoginDetails'));
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSeeker = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await authService.registerSeeker({
        phone: formData.phone,
        name: formData.name,
        password: formData.password,
        email: formData.email
      });
      if (response.data.success) {
        login(response.data.user, response.data.token);
        navigate(returnTo);
      }
    } catch (err) {
      setError(err.response?.data?.message || translate('couldNotCreateAccount'));
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterBroker = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const response = await authService.registerBroker({
        name: formData.name,
        phone: formData.phone,
        email: formData.email,
        password: formData.password,
        license_image_url: formData.license_image_url,
        license_upload_token: formData.license_upload_token,
        ad_license_no: formData.ad_license_no
      });
      if (response.data.success) {
        setSuccess(translate('yourRequestWasReceivedOurTeamWill'));
        setMode('login');
      }
    } catch (err) {
      setError(err.response?.data?.message || translate('couldNotCreateBrokerAccount'));
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (id) => {
    setMode(id);
    setError('');
    setSuccess('');
  };

  return (
    <div className="relative isolate min-h-0 overflow-hidden lg:min-h-[calc(100vh-4rem)]">
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-slate-50 dark:from-slate-950 via-white dark:via-slate-900 to-brand-50 dark:to-slate-950" />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 opacity-40"
        style={{
          backgroundImage:
            'radial-gradient(60% 40% at 80% 0%, rgba(37,99,235,0.18), transparent 70%), radial-gradient(40% 30% at 0% 100%, rgba(16,185,129,0.15), transparent 70%)'
        }}
      />

      <div className="page-container grid min-h-0 items-start gap-6 py-6 sm:gap-12 sm:py-12 lg:min-h-[calc(100vh-4rem)] lg:grid-cols-2 lg:items-center">
        {/* Marketing copy */}
        <div className="hidden lg:block">
          <Link to="/" className="inline-flex items-center gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 text-white shadow">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 10.5 12 3l9 7.5" />
                <path d="M5 9.5V21h14V9.5" />
                <path d="M10 21v-6h4v6" />
              </svg>
            </span>
            <span className="text-xl font-extrabold text-slate-900 dark:text-slate-100">{translate('aqari')}</span>
          </Link>

          <h1 className="mt-10 text-balance text-4xl font-extrabold leading-[1.15] text-slate-900 dark:text-slate-100 lg:text-[2.75rem]"> {translate('joinTheLargestNetworkOf')} <span className="text-brand-700 dark:text-brand-300"> {translate('propertyBrokers')} </span> {translate('inEgypt')} </h1>

          <p className="mt-5 max-w-md text-base text-slate-600 dark:text-slate-300"> {translate('brokerAccountReviewsListingsReviewedBeforePublication')} </p>

          <ul className="mt-8 space-y-3.5">
            {VALUE_PROPS(translate).map((line) => (
              <li key={line} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{line}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Form */}
        <div className="mx-auto w-full max-w-md">
          <div className="card p-4 sm:p-8">
            <div className="mb-4 sm:mb-6 lg:hidden">
              <Link to="/" className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 text-white">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 10.5 12 3l9 7.5" />
                    <path d="M5 9.5V21h14V9.5" />
                    <path d="M10 21v-6h4v6" />
                  </svg>
                </span>
                <span className="text-lg font-extrabold text-slate-900 dark:text-slate-100">{translate('aqari')}</span>
              </Link>
            </div>

            {/* Tabs */}
            <div className="segmented mb-6 grid-cols-3">
              {MODES(translate).map((m) => (
                <button
                  key={m.id}
                  onClick={() => switchMode(m.id)}
                  className={`segmented-item ${mode === m.id ? 'segmented-item-active' : ''}`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Heading */}
            <div className="mb-6">
              <h2 className="heading-page">
                {mode === 'login'
                  ? translate('welcomeBack')
                  : mode === 'register-seeker'
                  ? translate('createASeekerAccount')
                  : translate('createABrokerAccount')}
              </h2>
              <p className="mt-1.5 text-meta">
                {mode === 'login'
                  ? translate('logInToContinueAndViewYour')
                  : mode === 'register-seeker'
                  ? translate('signUpWithAFewDetailsAnd')
                  : translate('registerWithYourOfficialLicenseToStart')}
              </p>
            </div>

            {error && (
              <div className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 dark:bg-red-950 p-3 text-sm text-red-700 dark:text-red-300 ring-1 ring-inset ring-red-200 dark:ring-red-800">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="mb-4 flex items-start gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950 p-3 text-sm text-emerald-700 dark:text-emerald-300 ring-1 ring-inset ring-emerald-200 dark:ring-emerald-800">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>{success}</span>
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="label-base">{translate('mobileNumber')}</label>
                  <input type="tel" name="phone" value={formData.phone} onChange={handleChange} placeholder={translate('examplePhone')} required className="input-base" />
                </div>
                <div>
                  <label className="label-base">{translate('password')}</label>
                  <input type="password" name="password" value={formData.password} onChange={handleChange} placeholder={translate('examplePassword')} required className="input-base" />
                </div>
                <button type="submit" disabled={loading} className="btn-brand btn-lg w-full">
                  {loading ? translate('loggingIn') : translate('logIn135')}
                </button>
                <p className="text-center text-xs text-slate-500 dark:text-slate-400"> {translate('dontHaveAnAccount')}{' '}
                  <button type="button" onClick={() => switchMode('register-seeker')} className="font-semibold text-brand-700 dark:text-brand-300 hover:underline"> {translate('createANewAccount')} </button>
                </p>
              </form>
            )}

            {mode === 'login' && import.meta.env.VITE_DEMO_MODE === 'true' && (
              <section className="mt-5 rounded-xl bg-slate-50 dark:bg-slate-950 p-4 ring-1 ring-inset ring-slate-200 dark:ring-slate-700">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{translate('tryTheMarketplaceWithADemoAccount')}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300"> {translate('thisIsADemoAccountsYouRegister')} </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="btn-secondary" onClick={() => fillDemoLogin('+200000000002')}>{translate('trySeekerAccount')}</button>
                  <button type="button" className="btn-secondary" onClick={() => fillDemoLogin('+200000000000')}>{translate('tryBrokerAccount')}</button>
                </div>
              </section>
            )}

            {mode === 'register-seeker' && (
              <form onSubmit={handleRegisterSeeker} className="space-y-4">
                <div>
                  <label className="label-base">{translate('name')}</label>
                  <input type="text" name="name" value={formData.name} onChange={handleChange} placeholder={translate('ahmedMohamed')} required className="input-base" />
                </div>
                <div>
                  <label className="label-base">{translate('mobileNumber')}</label>
                  <input type="tel" name="phone" value={formData.phone} onChange={handleChange} placeholder={translate('examplePhone')} required className="input-base" />
                </div>
                <div>
                  <label className="label-base">{translate('email')} <span className="font-normal text-slate-400">{translate('optional')}</span></label>
                  <input type="email" name="email" value={formData.email} onChange={handleChange} placeholder={translate('exampleEmail')} className="input-base" />
                </div>
                <div>
                  <label className="label-base">{translate('password')}</label>
                  <input type="password" name="password" value={formData.password} onChange={handleChange} placeholder={translate('examplePassword')} minLength={8} maxLength={72} required className="input-base" />
                </div>
                <button type="submit" disabled={loading} className="btn-brand btn-lg w-full">
                  {loading ? translate('registering') : translate('createAccount275')}
                </button>
              </form>
            )}

            {mode === 'register-broker' && (
              <form onSubmit={handleRegisterBroker} className="space-y-4">
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950 p-3 text-xs text-amber-800 dark:text-amber-300 ring-1 ring-inset ring-amber-200 dark:ring-amber-800"> {translate('brokerAccountsRequireApprovalAfterRegistrationAnd')} </div>
                <div>
                  <label className="label-base">{translate('name')}</label>
                  <input type="text" name="name" value={formData.name} onChange={handleChange} placeholder={translate('mohamedAhmed')} required className="input-base" />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label-base">{translate('mobileNumber')}</label>
                    <input type="tel" name="phone" value={formData.phone} onChange={handleChange} placeholder={translate('examplePhone')} required className="input-base" />
                  </div>
                  <div>
                    <label className="label-base">{translate('email')}</label>
                    <input type="email" name="email" value={formData.email} onChange={handleChange} placeholder={translate('exampleBrokerEmail')} required className="input-base" />
                  </div>
                </div>
                <div>
                  <label className="label-base">{translate('password')}</label>
                  <input type="password" name="password" value={formData.password} onChange={handleChange} placeholder={translate('examplePassword')} minLength={8} maxLength={72} required className="input-base" />
                </div>
                <LicenseUploadField
                  value={formData.license_image_url}
                  onChange={(url) => setFormData((prev) => ({ ...prev, license_image_url: url }))}
                  onTokenChange={(token) => setFormData((prev) => ({ ...prev, license_upload_token: token }))}
                />
                <div>
                  <label className="label-base">{translate('listingLicenseNumber')}</label>
                  <input type="text" name="ad_license_no" value={formData.ad_license_no} onChange={handleChange} placeholder={translate('exampleLicense')} required className="input-base" />
                </div>
                <button type="submit" disabled={loading} className="btn-brand btn-lg w-full">
                  {loading ? translate('registering') : translate('submitRequest')}
                </button>
              </form>
            )}
          </div>

          <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400"> {translate('byCreatingAnAccountYouAgreeTo')} </p>
        </div>
      </div>
    </div>
  );
}
