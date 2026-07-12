import nodemailer from 'nodemailer';
import { logger } from '@/config/logger';

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});

export const sendEmail = async (to: string, subject: string, html: string) => {
  try {
    await transporter.sendMail({ from: process.env.FROM_EMAIL, to, subject, html });
    logger.info(`Email sent to ${to}`);
  } catch (err) {
    logger.error(`Email failed: ${err}`);
  }
};

export const sendWelcomeEmail = (to: string, name: string) =>
  sendEmail(to, 'Welcome to WILDE 🪶', `
    <h2>Hey ${name}, welcome to WILDE!</h2>
    <p>Where Creatives find their voice. Start writing, sharing, and earning today.</p>
  `);
