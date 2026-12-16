import { useLanguage } from '../hooks/useLanguage';
const contactEmail = import.meta.env.VITE_CONTACT_EMAIL?.trim() || 'support@example.com';

export default function Contact() {
  const { t: translate } = useLanguage();
  return (
    <div className="page-container page-section">
      <article className="card mx-auto max-w-3xl p-6 sm:p-10">
        <h1 className="heading-page">{translate('contactUs')}</h1>
        <p className="mt-4 text-meta">{translate('forQuestionsOrHelpUsingTheMarketplace')}</p>
        <p className="mt-6 text-lg font-semibold text-slate-900 dark:text-slate-100" dir="ltr">
          <a className="text-brand-700 dark:text-brand-300 hover:underline" href={`mailto:${contactEmail}`}>{contactEmail}</a>
        </p>
        <p className="mt-4 text-sm leading-7 text-slate-600 dark:text-slate-300">{translate('theMarketplaceOwnerMustSetVitecontactemailIn')}</p>
      </article>
    </div>
  );
}
