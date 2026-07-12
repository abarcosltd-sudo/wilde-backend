import { z } from 'zod';

export const initiatePaymentSchema = z.object({
  orderId:  z.string().min(1),
  amount:   z.number().min(100),
  email:    z.string().email(),
  currency: z.enum(['NGN', 'USD']).default('NGN'),
  provider: z.enum(['paystack', 'flutterwave', 'stripe']).default('paystack'),
});

export type InitiatePaymentInput = z.infer<typeof initiatePaymentSchema>;
