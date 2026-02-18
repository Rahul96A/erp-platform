# ERP Platform — Multi-Tenant SaaS

Production-grade multi-tenant ERP platform built with NestJS, React 18, PostgreSQL, and Redis.

## Tech Stack

**Backend:** NestJS · PostgreSQL · Prisma ORM · Redis · BullMQ · JWT · Stripe
**Frontend:** React 18 · TypeScript · Vite · TanStack Query · Zustand · TailwindCSS
**DevOps:** Docker · Nginx · GitHub Actions

## Quick Start

### Production (Docker)

```bash
cp .env.example .env        # Configure environment variables
docker-compose up -d        # Start all services
```

Access: http://localhost

### Development

```bash
# Start infrastructure (Postgres + Redis)
make dev

# Backend
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate dev
npm run start:dev

# Frontend (new terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Access: http://localhost:3000
API: http://localhost:3001/api/v1

### Seed Demo Data

```bash
make seed
# Login: admin@demo.com / Admin1234!
# Tenant slug: demo-company
```

## Project Structure

```
erp-platform/
├── backend/
│   ├── src/
│   │   ├── common/           # Guards, filters, interceptors, decorators
│   │   ├── config/           # Configuration modules
│   │   └── modules/
│   │       ├── auth/         # JWT auth, strategies
│   │       ├── tenants/      # Tenant management
│   │       ├── users/        # User CRUD
│   │       ├── crm/          # Leads + Customers
│   │       ├── invoices/     # Invoice management
│   │       ├── inventory/    # Products + Stock movements
│   │       ├── hr/           # Employee management
│   │       ├── dashboard/    # Aggregated metrics
│   │       ├── stripe/       # Subscription billing
│   │       ├── queues/       # BullMQ job processors
│   │       └── health/       # Health + Prometheus metrics
│   └── prisma/               # Schema + migrations + seed
├── frontend/
│   └── src/
│       ├── features/         # Feature-based modules
│       ├── components/       # Shared UI components
│       ├── routes/           # React Router config
│       ├── services/         # Axios API client
│       ├── store/            # Zustand auth store
│       └── types/            # TypeScript types
├── nginx/                    # Reverse proxy config
├── docker-compose.yml
└── .github/workflows/ci.yml
```

## API Endpoints

| Resource       | Base Path              |
|----------------|------------------------|
| Auth           | POST /api/v1/auth/...  |
| Users          | /api/v1/users          |
| Leads          | /api/v1/crm/leads      |
| Customers      | /api/v1/crm/customers  |
| Invoices       | /api/v1/invoices       |
| Products       | /api/v1/inventory/products |
| Stock Movements| /api/v1/inventory/stock-movements |
| Employees      | /api/v1/hr/employees   |
| Dashboard      | /api/v1/dashboard/metrics |
| Health         | /api/v1/health         |
| Metrics        | /api/v1/health/metrics |
| Stripe Webhook | POST /api/v1/stripe/webhook |

## Security

- JWT access tokens (15m) + refresh tokens (7d, stored hashed)
- Role-based access control (ADMIN / MANAGER / USER)
- Row-Level Security enforced via `tenantId` on all queries
- Helmet, CORS, rate limiting, input validation
- Bcrypt password hashing (12 rounds)

## What to Harden Before Production

1. **PostgreSQL RLS policies** — Add `CREATE POLICY` statements in migrations
2. **Rate limiting** — Tune per-endpoint limits
3. **Stripe webhooks** — Verify raw body signature strictly
4. **Email service** — Wire nodemailer/SendGrid in queue processors
5. **Refresh token rotation** — Detect token reuse for session invalidation
6. **Audit log table** — Track who changed what across all entities
7. **Financial precision** — Use integer cents internally, convert at display layer
8. **Invoice workflow** — Add approval state machine for enterprise
