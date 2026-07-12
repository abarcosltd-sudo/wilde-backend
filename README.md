# WILDE Backend

Node.js + Express + TypeScript REST API. Standalone repo — deploy independently (e.g. Render, Railway, Fly.io, an EC2/VM, or as a container).

## Setup

```bash
npm install
cp .env.example .env   # fill in Firebase Admin creds, OpenAI, payment, and SMTP keys
npm run dev             # local dev (nodemon + ts-node)
npm run build && npm start   # production
```

Set `FRONTEND_URL` in `.env` to wherever the WILDE frontend is hosted, so CORS allows it. The frontend lives in its own repo: https://github.com/<your-org>/wilde-frontend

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
| Export | POST | /api/export |
| Marketplace | GET/POST | /api/market/listings |
| Jobs | GET/POST | /api/jobs |
| Payments | POST | /api/payments/initiate |
| Payments | GET | /api/payments/verify/:ref |
