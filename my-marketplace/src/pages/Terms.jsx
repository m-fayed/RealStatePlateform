import { useLanguage } from '../hooks/useLanguage';
export default function Terms() {
  const { t: translate } = useLanguage();
  return (
    <div className="page-container page-section">
      <article className="card mx-auto max-w-3xl p-6 sm:p-10">
        <h1 className="heading-page">{translate('termsOfUse')}</h1>
        <p className="mt-4 text-meta">{translate('theseTermsExplainHowToUseAqari')}</p>

        <div className="mt-8 space-y-6 text-sm leading-8 text-slate-700 dark:text-slate-200">
          <section>
            <h2 className="heading-section">{translate('accountsAndBrokerReviews')}</h2>
            <p className="mt-2">{translate('seekersCanCreateAccountsToDiscussProperties')}</p>
          </section>
          <section>
            <h2 className="heading-section">{translate('listings')}</h2>
            <p className="mt-2">{translate('brokersMustProvideAccurateCurrentPropertyPrice')}</p>
          </section>
          <section>
            <h2 className="heading-section">{translate('creditsAndPayments')}</h2>
            <p className="mt-2">{translate('brokersUseListingCreditsToPublishOr')}</p>
          </section>
          <section>
            <h2 className="heading-section">{translate('prohibitedContentAndConduct')}</h2>
            <p className="mt-2">{translate('falseOrImpersonatedInformationUnlawfulContentData')}</p>
          </section>
          <section>
            <h2 className="heading-section">{translate('thePlatformsRole')}</h2>
            <p className="mt-2">{translate('aqariIsAnIntermediaryForDisplayingListings')}</p>
          </section>
        </div>
      </article>
    </div>
  );
}
