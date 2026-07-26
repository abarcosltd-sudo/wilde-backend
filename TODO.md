# WILDE Backend — Outstanding Work

Compiled from an audit on 2026-07-26, after the blockers, the AI path and
payments landed. Nothing here is a regression — it is unbuilt, dead, or
undecided. The frontend's counterpart list is in `../wilde-frontend/TODO.md`.

## Context

This API deliberately owns only what cannot live in a browser because it needs a
secret or server-side trust: **AI generation** and **payments**. The frontend
does every ordinary read and write through Firestore directly. That split is
intentional and should be the default answer when adding anything new.

## Done (2026-07-26)

- [x] **`initFirebase()` was never called.** Zero call sites — `adminAuth()` hit
  an uninitialised app, threw inside `requireAuth`'s `try`, and the bare `catch`
  reported **"Invalid token"** for perfectly valid tokens. This alone made the
  whole API unusable and explains the "live but empty" Render deployment. Now
  called from `app.ts` (not `index.ts`, so the test suites take the same path),
  fatal in production, warn-and-continue elsewhere.
- [x] **`isFirebaseReady()` / `assertReady()`** — a misconfigured server now
  answers 503 with a reason instead of 401 "Invalid token" or an opaque 500. The
  missing-token 401 is still checked first, so unauthenticated callers behave
  the same either way.
- [x] **CORS** — `FRONTEND_URLS` (comma-separated) plus the Capacitor origins
  and, outside production, the Vite dev server. A single `FRONTEND_URL` string
  could never cover them, and unset it fell through to `*`, which pairs
  illegally with `credentials: true`.
- [x] **`.env.example`** — the README told you to copy a file that did not exist.
- [x] **AI path** — validated `{workType, topic, prompt}`; `prompt.templates.ts`
  promoted from dead code; lazy OpenAI client with mapped errors; `topic`
  persisted; `GET /api/ai/prompts`; per-uid hourly rate limit.
- [x] **Payments** — server-side pricing, server-created Orders, signature-
  verified webhooks, idempotent fulfilment, authorised verify.

## High priority

- [ ] **Payments have never touched a real provider.** The whole path is
  verified by typecheck and unit tests only. The webhook is what settles a
  purchase when the buyer closes the tab, and it cannot be exercised locally
  without a tunnel (ngrok or similar) pointed at
  `POST /api/payments/webhook/paystack`. Until this runs against Paystack test
  keys, payments are unproven, not done.
- [ ] **SMTP config is undocumented.** `mailer.service.ts` reads `SMTP_HOST`,
  `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `FROM_EMAIL` — none of which are in
  `.env.example`. Add them, or delete the mailer (see below).
- [ ] **Two integration tests need a Firestore mock.** `tests/unit/works.test.ts`
  and `tests/integration/community.test.ts` assert `200` from unauthenticated
  routes that read Firestore. With no service account and no mock they return
  503. They have never passed in any environment — `jest.config.ts` has no
  `setupFiles`. Mock `firebase-admin` rather than relaxing the assertions.
- [ ] **Redeploy Render from this repo.** The deployment is stale; it predates
  every fix above.

## Decisions needed — these gate a lot of the rest

- [ ] **Eight of ten route groups have no caller.** `/api/auth`, `/api/users`,
  `/api/works`, `/api/community`, `/api/market`, `/api/jobs`, `/api/export` and
  `/api/notifications` are fully written, reachable, and called by nothing — the
  frontend does all of it through Firestore. Only `/api/ai` and `/api/payments`
  are live. This is maintenance surface with zero coverage. Either delete them,
  or migrate those features off Firestore and onto the API. **Answer this before
  building anything else**, because it decides whether the items below are worth
  keeping at all.
- [ ] **Stripe.** Removed from the provider enum — it was accepted there with no
  service behind it, so selecting it produced a 500. Add it back only alongside
  an implementation, and only if you need non-African cards.

## Scheduled jobs — currently inert

- [ ] **Nothing schedules anything.** `processStreaks` and `processReminders`
  are exported and called from nowhere. There is no scheduler and no `node-cron`
  dependency. Either wire a scheduler (or an external cron hitting a protected
  route) or delete both.
- [ ] **`processStreaks` is a stub** — it logs a date and returns; the query was
  never written. Note that streaks already work client-side in the frontend's
  `useStreaks.ts` with real day-based math, so **this job may be redundant
  entirely**. Decide before implementing it.
- [ ] **`processReminders` is complete but unreachable**, and depends on both the
  scheduler above and the frontend's missing local-notification capability.

## Money — not implemented

- [ ] **Seller payouts.** Funds reach the platform account and stop there.
  `totalSales` is a counter, not a balance. There is no transfer to sellers,
  which is what the frontend's Help page currently discloses.
- [ ] **Refunds and disputes.** No refund path. `OrderStatus` declares
  `'cancelled'` and `'disputed'` and nothing ever sets either.

## Dead weight

- [ ] **`multer` and `officegen` are unused** — no imports anywhere in `src`.
- [ ] **`html-pdf-node` is used only by `POST /api/export`**, which nothing
  calls; the frontend rewrote export client-side. It pulls puppeteer (~200MB+),
  which dominates `npm install` time. Dropping the endpoint and the dependency
  would make every install and deploy meaningfully faster.
- [ ] **`sendWelcomeEmail` has no callers**, and `sendEmail` is reached only from
  the reminder job that never runs. Email is entirely dormant.
