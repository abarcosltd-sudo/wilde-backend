import axios from 'axios';
import crypto from 'crypto';
import { AppError } from '@/middleware/errorHandler';
import { Currency } from '@/models/payment.model';

const PAYSTACK_BASE = 'https://api.paystack.co';

const secretKey = () => {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new AppError('Paystack is not configured on this server', 503, 'PROVIDER_UNAVAILABLE');
  return key;
};

const headers = () => ({ Authorization: `Bearer ${secretKey()}` });

/**
 * Paystack quotes every amount in the currency's smallest unit — kobo for NGN,
 * cents for USD. Both happen to be 1/100, but the conversion is named rather
 * than inlined so it stays visible next to Flutterwave's, which does not
 * convert at all.
 */
export const toMinorUnits = (amount: number, _currency: Currency) => Math.round(amount * 100);

export const initializeTransaction = async (params: {
  email: string;
  amount: number;
  currency: Currency;
  reference: string;
  callbackUrl: string;
  metadata?: Record<string, unknown>;
}) => {
  const { data } = await axios.post(`${PAYSTACK_BASE}/transaction/initialize`, {
    email:        params.email,
    amount:       toMinorUnits(params.amount, params.currency),
    currency:     params.currency,
    reference:    params.reference,
    callback_url: params.callbackUrl,
    metadata:     params.metadata,
  }, { headers: headers() });

  return data.data as { authorization_url: string; access_code: string; reference: string };
};

export interface ProviderTransaction {
  status: 'success' | 'failed' | 'pending';
  reference: string;
  /** Major units, normalised from the provider's own representation. */
  amount: number;
  currency: string;
}

export const verifyTransaction = async (reference: string): Promise<ProviderTransaction> => {
  const { data } = await axios.get(
    `${PAYSTACK_BASE}/transaction/verify/${encodeURIComponent(reference)}`,
    { headers: headers() },
  );

  const tx = data.data;
  return {
    status:    tx.status === 'success' ? 'success' : tx.status === 'failed' ? 'failed' : 'pending',
    reference: tx.reference,
    amount:    Number(tx.amount) / 100,
    currency:  tx.currency,
  };
};

/**
 * Paystack signs the webhook body with HMAC-SHA512 keyed on the secret key.
 * Must run against the raw bytes — re-serialising the parsed JSON changes key
 * order and whitespace, and the digest no longer matches.
 */
export const verifyWebhookSignature = (rawBody: Buffer, signature: string | undefined) => {
  if (!signature) return false;

  const expected = crypto.createHmac('sha512', secretKey()).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);

  // timingSafeEqual throws on a length mismatch, which is itself a mismatch.
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
