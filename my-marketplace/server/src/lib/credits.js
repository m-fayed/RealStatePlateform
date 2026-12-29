// Credit packages a broker can buy. Each listing costs 1 credit.
// Prices are in EGP. These are the single source of truth the purchase
// endpoint validates against — the frontend mirrors them for display only.

import process from 'node:process';

const WELCOME_CREDITS = 3;
const welcomeGrantId = (brokerId) => `broker-welcome:${brokerId}`;

// The transaction primary key is the one-time marker. Only the request that
// inserts it may increment the balance, in the same database transaction.
export async function grantWelcomeCredits(tx, brokerId) {
  const grant = await tx.transaction.createMany({
    data: [{
      id: welcomeGrantId(brokerId), brokerId, packageId: 'broker_welcome',
      method: 'free_grant', amount: 0, credits: WELCOME_CREDITS, status: 'completed', reviewedAt: new Date(),
    }],
    skipDuplicates: true,
  });
  const where = { id: brokerId, role: 'broker', status: 'active' };
  const select = { listingCredits: true };
  if (!grant.count) return tx.user.findUniqueOrThrow({ where, select });
  return tx.user.update({ where, select, data: { listingCredits: { increment: WELCOME_CREDITS } } });
}

// Existing approved brokers get the same grant on login or account refresh.
// Read the current balance with the marker so a concurrent grant is visible.
export async function withWelcomeCredits(db, user) {
  if (user.role !== 'broker' || user.status !== 'active') return user;
  const grant = await db.transaction.findUnique({
    where: { id: welcomeGrantId(user.id) },
    select: { broker: { select: { listingCredits: true } } },
  });
  const balance = grant?.broker ?? await db.$transaction((tx) => grantWelcomeCredits(tx, user.id));
  return { ...user, ...balance };
}

export function mockPaymentsEnabled() {
  return process.env.NODE_ENV === 'development' && process.env.ENABLE_MOCK_PAYMENTS === 'true';
}

export class InsufficientCreditsError extends Error {
  constructor() {
    super('Insufficient credits. Please purchase a credit package.');
    this.code = 'INSUFFICIENT_CREDITS';
  }
}

// Call only inside the transaction that performs the paid operation.
export async function spendCredits(tx, userId, cost) {
  const result = await tx.user.updateMany({
    where: { id: userId, listingCredits: { gte: cost } },
    data: { listingCredits: { decrement: cost } },
  });
  if (result.count === 0) throw new InsufficientCreditsError();
  const user = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { listingCredits: true },
  });
  return user.listingCredits;
}

// The caller holds the listing row lock. Never create a charge for an older listing.
export function markFirstApproval(tx, listingId, firstApprovedAt = new Date()) {
  return tx.listingCredit.updateMany({
    where: { listingId, firstApprovedAt: null },
    data: { firstApprovedAt },
  });
}

export const CREDIT_PACKAGES = {
  small: { credits: 5, price: 50 },
  medium: { credits: 10, price: 90 },
  large: { credits: 20, price: 150 },
};

export const PACKAGE_IDS = Object.keys(CREDIT_PACKAGES);

// Payment methods, tailored for the Egyptian market.
//   vodafone_cash / instapay — manual. Broker transfers to our account and we
//                   verify by hand; credits are granted only after admin approval.
//   demo          — instant on explicitly enabled demo deployments only.
//   card / fawry  — separate development-only sandbox methods.
export const PAYMENT_METHODS = {
  vodafone_cash: { instant: false },
  instapay: { instant: false },
  demo: { instant: true, enabled: () => process.env.DEMO_MODE === 'true' },
  card: { instant: true, enabled: mockPaymentsEnabled },
  fawry: { instant: true, enabled: mockPaymentsEnabled },
};

export const PAYMENT_METHOD_IDS = Object.keys(PAYMENT_METHODS);

export const MANUAL_PAYMENT_CONFIG = {
  vodafone_cash: () => process.env.VODAFONE_CASH_WALLET?.trim() || '',
  instapay: () => process.env.INSTAPAY_ACCOUNT?.trim() || '',
};

export function isManualPaymentConfigured(method) {
  return Boolean(MANUAL_PAYMENT_CONFIG[method]?.());
}
