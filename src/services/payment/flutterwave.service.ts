import axios from 'axios';

const FLW_BASE = 'https://api.flutterwave.com/v3';
const headers = { Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}` };

export const createPaymentLink = async (params: {
  tx_ref: string; amount: number; currency: string;
  customer: { email: string; name: string; };
  redirect_url: string;
}) => {
  const { data } = await axios.post(`${FLW_BASE}/payments`, params, { headers });
  return data.data as { link: string };
};
