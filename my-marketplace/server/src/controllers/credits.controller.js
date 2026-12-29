import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { validateReceiptOwner, fileUrl, uploadFilename } from '../lib/uploads.js';
import { serializeTransaction } from '../lib/serializers.js';
import {
  CREDIT_PACKAGES,
  MANUAL_PAYMENT_CONFIG,
  PACKAGE_IDS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_IDS,
  isManualPaymentConfigured,
  mockPaymentsEnabled,
} from '../lib/credits.js';

// Strip password before sending the user back.
function publicUser(user) {
  const rest = { ...user };
  delete rest.password;
  return rest;
}

// GET /api/credits/packages — public pricing + payment config for the UI.
export function getPackages(_req, res) {
  const vodafoneCashWallet = MANUAL_PAYMENT_CONFIG.vodafone_cash();
  const instapayAccount = MANUAL_PAYMENT_CONFIG.instapay();
  res.json({
    success: true,
    packages: PACKAGE_IDS.map((id) => ({ id, ...CREDIT_PACKAGES[id] })),
    methods: PAYMENT_METHOD_IDS.filter((id) => {
      if (PAYMENT_METHODS[id].instant) return PAYMENT_METHODS[id].enabled();
      return isManualPaymentConfigured(id);
    }),
    mock_payments_enabled: mockPaymentsEnabled(),
    ...(vodafoneCashWallet ? { vodafone_cash_wallet: vodafoneCashWallet } : {}),
    ...(instapayAccount ? { instapay_account: instapayAccount } : {}),
  });
}

const purchaseSchema = z
  .object({
    package: z.enum(PACKAGE_IDS),
    method: z.enum(PAYMENT_METHOD_IDS),
    // Manual methods: sender wallet/account identifier.
    sender_number: z
      .string()
      .trim()
      .min(6, 'Sender wallet number is too short')
      .max(20, 'Sender wallet number is too long')
      .optional(),
    // Optional transfer screenshot (URL from POST /api/uploads/receipt).
    receipt_url: z
      .string()
      .url()
      .optional()
      .or(z.literal('').transform(() => undefined)),
  })
  .refine((d) => !['vodafone_cash', 'instapay'].includes(d.method) || Boolean(d.sender_number), {
    message: 'Sender identifier is required for manual payment',
    path: ['sender_number'],
  });

// POST /api/credits/purchase — broker only.
//
// vodafone_cash / instapay → create a PENDING transaction; credits are granted
//                             later when an admin approves.
// demo / card / fawry → instant, subject to each method's server-side gate.
export async function purchaseCredits(req, res, next) {
  try {
    const requestedMethod = req.body?.method;
    if (['vodafone_cash', 'instapay'].includes(requestedMethod) && !isManualPaymentConfigured(requestedMethod)) {
      return res.status(400).json({
        success: false,
        code: 'PAYMENT_METHOD_UNAVAILABLE',
        message: `Manual payment method "${requestedMethod}" is unavailable because its account is not configured.`,
      });
    }

    const parsed = purchaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: parsed.error.issues.map((i) => i.message).join(', '),
      });
    }

    const { package: packageId, method } = parsed.data;
    const pkg = CREDIT_PACKAGES[packageId];
    const isManualMethod = !PAYMENT_METHODS[method].instant;
    const senderNumber = isManualMethod ? parsed.data.sender_number : null;
    await validateReceiptOwner(parsed.data.receipt_url, req.user.id);
    const receiptUrl = parsed.data.receipt_url ? fileUrl(req, uploadFilename(parsed.data.receipt_url), true) : null;

    // Instant methods: create as completed and grant credits in
    // one atomic transaction so the two writes can't drift apart.
    if (PAYMENT_METHODS[method].instant) {
      if (!PAYMENT_METHODS[method].enabled()) {
        if (method === 'demo') {
          return res.status(403).json({
            success: false,
            code: 'DEMO_PAYMENTS_DISABLED',
            message: 'Demo payments are unavailable.',
            credits_added: 0,
          });
        }
        console.warn('Blocked mock payment attempt', { brokerId: req.user.id, method, packageId });
        return res.status(403).json({
          success: false,
          code: 'MOCK_PAYMENTS_DISABLED',
          message: 'Card/Fawry payments are unavailable without verified payment. Mock payments require NODE_ENV=development and ENABLE_MOCK_PAYMENTS=true.',
          credits_added: 0,
        });
      }
      const [tx, user] = await prisma.$transaction([
        prisma.transaction.create({
          data: {
            brokerId: req.user.id,
            packageId,
            amount: pkg.price,
            credits: pkg.credits,
            method,
            status: 'completed',
            senderNumber,
            receiptUrl,
            reviewedAt: new Date(),
          },
        }),
        prisma.user.update({
          where: { id: req.user.id },
          data: { listingCredits: { increment: pkg.credits } },
        }),
      ]);

      return res.status(201).json({
        success: true,
        status: 'completed',
        message: `تمت إضافة ${pkg.credits} رصيد إعلانات بنجاح.`,
        transaction: serializeTransaction(tx),
        credits_added: pkg.credits,
        user: publicUser(user),
      });
    }

    // Manual methods: record the request and wait for admin verification.
    const tx = await prisma.transaction.create({
      data: {
        brokerId: req.user.id,
        packageId,
        amount: pkg.price,
        credits: pkg.credits,
        method,
        status: 'pending',
        senderNumber,
        receiptUrl,
      },
    });

    return res.status(201).json({
      success: true,
      status: 'pending',
      message: 'تم استلام طلب الدفع. سيُضاف الرصيد بعد مراجعة الإدارة للتحويل.',
      transaction: serializeTransaction(tx),
    });
  } catch (err) {
    next(err);
  }
}

// Keep refunds out of the purchase list, even for clients that only read transactions.
export async function listMyTransactions(req, res, next) {
  try {
    const brokerId = req.user.id;
    const [rows, refunds] = await Promise.all([
      prisma.transaction.findMany({ where: { brokerId }, orderBy: { createdAt: 'desc' } }),
      prisma.listingCredit.findMany({
        where: { brokerId, refundedAt: { not: null } },
        select: { listingId: true, refundedAt: true },
        orderBy: { refundedAt: 'desc' },
      }),
    ]);
    res.json({
      success: true,
      transactions: rows.map(serializeTransaction),
      refunds: refunds.map(({ listingId, refundedAt }) => ({ listing_id: listingId, credits: 1, refunded_at: refundedAt })),
    });
  } catch (err) {
    next(err);
  }
}
