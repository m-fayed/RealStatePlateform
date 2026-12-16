import { useLanguage } from '../hooks/useLanguage';
export default function Privacy() {
  const { t: translate } = useLanguage();
  return (
    <div className="page-container page-section">
      <article className="card mx-auto max-w-3xl p-6 sm:p-10">
        <h1 className="heading-page">{translate('privacyPolicy')}</h1>
        <p className="mt-4 text-meta">{translate('thisPolicyExplainsWhatDataAqariUses')}</p>

        <div className="mt-8 space-y-6 text-sm leading-8 text-slate-700 dark:text-slate-200">
          <section>
            <h2 className="heading-section">{translate('dataWeCollect')}</h2>
            <p className="mt-2">{translate('weMayCollectYourNamePhoneNumber')}</p>
          </section>
          <section>
            <h2 className="heading-section">{translate('howWeUseData')}</h2>
            <p className="mt-2">{translate('weUseDataToCreateAccountsEnable')}</p>
          </section>
          <section>
            <h2 className="heading-section">{translate('documentsAndPrivacy')}</h2>
            <p className="mt-2">{translate('licenseImagesAndReceiptsArePrivateFiles')}</p>
          </section>
          <section>
            <h2 className="heading-section">{translate('dataSharing')}</h2>
            <p className="mt-2">{translate('weDoNotSellPersonalDataWe')}</p>
          </section>
        </div>
      </article>
    </div>
  );
}
