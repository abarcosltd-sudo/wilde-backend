import axios from 'axios';

const PAYSTACK_BASE = 'https://api.paystack.co';
const headers = { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` };

export const initializeTransaction = async (params: {
  email: string; amount: number; metadata?: Record<string, unknown>;
}) => {
  const { data } = await axios.post(`${PAYSTACK_BASE}/transaction/initialize`, params, { headers });
  return data.data as { authorization_url: string; access_code: string; reference: string };
};

export const verifyTransaction = async (reference: string) => {
  const { data } = await axios.get(`${PAYSTACK_BASE}/transaction/verify/${reference}`, { headers });
  return data.data;
};
