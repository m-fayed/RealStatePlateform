export const visiblePaymentMethods = (methods, demoEnabled) =>
  methods.filter((method) => method !== 'demo' || demoEnabled);

export const creditMethodLabels = (translate) => ({
  vodafone_cash: translate('vodafoneCash'),
  instapay: translate('instapay'),
  demo: translate('instantDemoPayment'),
  card: translate('bankCardDemo'),
  fawry: translate('fawryDemo'),
  free_grant: translate('freeWelcomeCredits'),
});
