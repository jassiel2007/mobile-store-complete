# Mobile Store — Complete Fullstack Project

This repo contains a fullstack e-commerce demo:
- **server/** (Express + SQLite + Stripe + JWT auth)
- **client/** (Vite + React + Tailwind)

## Quickstart (local)

### 1) Server
```bash
cd server
npm install
cp .env.example .env   # edit values (JWT_SECRET, STRIPE_SECRET, CLIENT_URL)
npm run seed
npm start
```

Server runs on http://localhost:4000 by default.

### 2) Client
```bash
cd client
npm install
npm run dev
```

Client runs on http://localhost:5173 by default.

### Admin
Default admin created from .env (ADMIN_EMAIL, ADMIN_PWD). Use those to login in the Admin page.

### Stripe
Set `STRIPE_SECRET` in server/.env to your test secret key (sk_test...). The client will redirect to Stripe Checkout for payments in test mode.

### Docker
There is a Dockerfile for the server. Build and run in Docker if desired.

---
