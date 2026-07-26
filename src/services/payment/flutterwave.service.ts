import axios from 'axios';
import crypto from 'crypto';
import { AppError } from '@/middleware/errorHandler';
import { Currency } from '@/models/payment.model';
import { ProviderTransaction } from './paystack.service';

const FLW_BASE = 'https://api.flutterwave.com/v3';

const secretKey = () => {
  const key = process.env.FLUTTERWAVE_SECRET_KEY;
  if (!key) throw new AppError('Flutterwave is not configured on this server', 503, 'PROVIDER_UNAVAILABLE');
  return key;
};

const headers = () => ({ Authorization: `Bearer ${secretKey()}` });

/**
 * Unlike Paystack, Flutterwave quotes amounts in major units — 5000 means
 * ₦5,000, not ₦50. Passing kobo here would overcharge by 100x.
 */
export const createPaymentLink = async (params: {
  reference: string;
  amount: number;
  currency: Currency;
  customerEmail: string;
  customerName: string;
  description: string;
  callbackUrl: string;
  metadata?: Record<string, unknown>;
}) => {
  const { data } = await axios.post(`${FLW_BASE}/payments`, {
    tx_ref:       params.reference,
    amount:       params.amount,
    currency:     params.currency,
    redirect_url: params.callbackUrl,
    customer:     { email: params.customerEmail, name: params.customerName },
    customizations: { title: 'WILDE', description: params.description },
    meta:         params.metadata,
  }, { headers: headers() });

  return data.data as { link: string };
};

export const verifyTransaction = async (reference: string): Promise<ProviderTransaction> => {
  const { data } = await axios.get(`${FLW_BASE}/transactions/verify_by_reference`, {
    params: { tx_ref: reference },
    headers: headers(),
  });

  const tx = data.data;
  return {
    status:    tx.status === 'successful' ? 'success' : tx.status === 'failed' ? 'failed' : 'pending',
    reference: tx.tx_ref,
    amount:    Number(tx.amount),
    currency:  tx.currency,
  };
};

/**
 * Flutterwave does not sign the body. It echoes back a fixed secret hash, set
 * on the webhook page of their dashboard, in the `verif-hash` header — so this
 * is a shared-secret comparison rather than a signature check, and the value
 * must be configured on both ends to be worth anything.
 */
export const verifyWebhookSignature = (signature: string | undefined) => {
  const expected = process.env.FLUTTERWAVE_WEBHOOK_HASH;
  if (!expected || !signature) return false;

  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
