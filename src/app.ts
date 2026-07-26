import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { rateLimit } from 'express-rate-limit';
import router from './routes';
import { initFirebase } from './config/firebase';
import { AppError, errorHandler } from './middleware/errorHandler';
import { notFoundHandler } from './middleware/notFoundHandler';

// Must run before any request is served — every authenticated route depends on
// it. Initialised here rather than in `index.ts` so the test suites, which
// import `app` directly, go through the same path as the real server.
initFirebase();

/**
 * The frontend runs from several origins: the deployed web app, the Vite dev
 * server, and the two fixed origins the Capacitor native shells use
 * (`capacitor.config.ts` sets `androidScheme: 'https'`, so Android is
 * `https://localhost`; iOS defaults to the `capacitor` scheme).
 *
 * A single `FRONTEND_URL` string could never cover them, so the deployed
 * origins come from a comma-separated `FRONTEND_URLS` (the old singular name is
 * still honoured) and the rest are added by platform.
 */
const NATIVE_ORIGINS = ['capacitor://localhost', 'https://localhost'];
const DEV_ORIGINS    = ['http://localhost:5173', 'http://localhost:4000'];

const configuredOrigins = (process.env.FRONTEND_URLS ?? process.env.FRONTEND_URL ?? '')
  .split(',')
  .map(origin => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

const allowedOrigins = new Set([
  ...configuredOrigins,
  ...NATIVE_ORIGINS,
  ...(process.env.NODE_ENV === 'production' ? [] : DEV_ORIGINS),
]);

const app = express();

app.use(helmet());
app.use(cors({
  // `credentials` is deliberately omitted: auth travels as a Bearer header, not
  // a cookie, and pairing it with a wildcard origin is rejected by browsers.
  origin: (origin, callback) => {
    // No Origin header — curl, server-to-server, and provider webhooks.
    if (!origin) return callback(null, true);
    if (allowedOrigins.has(origin.replace(/\/$/, ''))) return callback(null, true);
    callback(new AppError(`Origin ${origin} is not allowed by CORS`, 403, 'CORS_DENIED'));
  },
}));
/**
 * Provider webhooks are signed over the exact bytes sent. Parsing to JSON and
 * re-serialising changes key order and whitespace, so the HMAC would never
 * match — this must stay ahead of `express.json()`.
 */
app.use('/api/payments/webhook', express.raw({ type: 'application/json' }));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('combined'));
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  // Webhooks arrive from a handful of provider IPs and retry on failure, so the
  // per-IP budget is the wrong tool: throttling them loses settled payments.
  // They are rate-limited by the provider and gated on a signature instead.
  skip: (req) => req.path.startsWith('/api/payments/webhook'),
}));

app.use('/api', router);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
