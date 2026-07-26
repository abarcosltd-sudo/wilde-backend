# WILDE Backend

Node.js + Express + TypeScript REST API. Standalone repo — deploy independently (e.g. Render, Railway, Fly.io, an EC2/VM, or as a container).

## Setup

```bash
npm install
cp .env.example .env   # fill in Firebase Admin creds, OpenAI, payment, and SMTP keys
npm run dev             # local dev (nodemon + ts-node)
npm run build && npm start   # production
```

Set `FRONTEND_URLS` in `.env` to a comma-separated list of the origins the frontend is served from, so CORS allows them. The Capacitor native origins (`capacitor://localhost`, `https://localhost`) and — outside production — the Vite dev server are allowed automatically. The frontend lives in its own repo: https://github.com/<your-org>/wilde-frontend

Firebase Admin credentials are **required to boot in production**: without them every authenticated route would fail, so `initFirebase()` throws rather than starting a server that cannot work. Outside production it warns and continues, which is what lets the test suite run without a service account.

## Structure

```
src/
├── config/        # App configuration (firebase, env, logger)
├── controllers/   # Route handler functions
├── middleware/    # Auth, validation, error, rate-limit
├── models/        # Zod schemas for request validation
├── routes/        # Express routers
├── services/      # Business logic (firebase, payment, AI, email, export)
├── types/         # TypeScript interfaces
├── utils/         # Helper functions
└── jobs/          # Scheduled jobs (streaks, reminders)
```

## API Endpoints

| Resource | Method | Path |
|----------|--------|------|
| Auth | POST | /api/auth/sync-user |
| Works | GET/POST | /api/works |
| Works | GET/PUT/DELETE | /api/works/:id |
| Chapters | GET/POST | /api/works/:id/chapters |
| Users | GET | /api/users/:uid |
| Follow | POST/DELETE | /api/users/:uid/follow |
| Community | GET/POST | /api/posts |
| Groups | GET/POST | /api/groups |
| AI | POST | /api/ai/generate |
| AI | GET | /api/ai/prompts |
| Export | POST | /api/export |
| Marketplace | GET/POST | /api/market/listings |
| Jobs | GET/POST | /api/jobs |
| Payments | GET | /api/payments/pricing/premium |
| Payments | POST | /api/payments/initiate |
| Payments | GET | /api/payments/verify/:ref |
| Payments | POST | /api/payments/webhook/paystack |
| Payments | POST | /api/payments/webhook/flutterwave |

## Payments

Prices are resolved server-side from the Work / listing document or from
`PREMIUM_PRICE_NGN`; the client sends only what it is buying. `POST
/api/payments/initiate` creates the pending Order and returns a provider
checkout URL.

The **webhook is the authoritative settlement path** — it arrives whether or not
the buyer returns to the app. `GET /verify/:ref` runs the same idempotent
fulfilment so the buyer sees a result immediately; whichever lands second is a
no-op.

Both webhook routes are unauthenticated and gated on the request signature
instead, so they must be registered with the providers and reachable publicly:

- **Paystack** — signs with your secret key (HMAC-SHA512). Set the webhook URL in
  Dashboard → Settings → API Keys & Webhooks.
- **Flutterwave** — does not sign; it echoes a fixed secret in the `verif-hash`
  header. Set the same value in their dashboard and in `FLUTTERWAVE_WEBHOOK_HASH`,
  or its webhooks are rejected.

Verify locally with a tunnel (`ngrok http 4000`) pointed at
`/api/payments/webhook/<provider>`.
