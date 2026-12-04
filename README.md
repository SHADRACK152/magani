# Magani 🌍

> **Predictive stockout radar & peer-clinic supply sharing for rural Kenya & Nigeria**

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Node 18+](https://img.shields.io/badge/Node-%3E%3D18-brightgreen?logo=node.js)](https://nodejs.org)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript)](https://www.typescriptlang.org)
[![Postgres](https://img.shields.io/badge/Neon-Serverless%20Postgres-00E599?logo=postgresql)](https://neon.tech)

---

## What is Magani?

**Magani** (Swahili/Hausa: *"store"* or *"repository"*) is an early-warning medicine stockout radar and peer-clinic supply sharing platform built for rural health facilities in **Kenya** and **Nigeria**.

Rural dispensaries and health centres routinely run out of essential medicines — artemether-lumefantrine, oxytocin, amoxicillin — days before their resupply. Magani connects three actors who have never before shared a live dashboard:

| Role | Who they are | What Magani gives them |
|---|---|---|
| **Hospital / Clinic** | Dispensaries, health centres, rural hospitals | Live tracer stock alerts, days-of-stock tracking, reorder requests from supplier catalog |
| **Medical Supplier** | County stores, depots, partner distributors | Medicine catalog management, incoming reorder queue, dispatch and expiry tracking |
| **County / LGA Supervisor** | Sub-county pharmacists, LGA logistics officers | Regional stockout oversight, transfer approvals, facility reporting compliance |

---

## Architecture

```
┌─────────────────────────────────────────────┐
│          React 19 + TypeScript (Vite 6)      │
│                                             │
│  LandingPage → AuthPage → [role dashboard]  │
│  ClinicDashboard | SupplierDashboard        │
│  SupervisorDashboard                        │
└───────────────────┬─────────────────────────┘
                    │ HTTP REST (port 3001)
┌───────────────────▼─────────────────────────┐
│          Express 5 API Server               │
│                                             │
│  /api/auth  /api/catalog  /api/reorders     │
│  /api/radar  /api/health                   │
└───────────────────┬─────────────────────────┘
                    │ @neondatabase/serverless
┌───────────────────▼─────────────────────────┐
│          Neon Serverless Postgres            │
│                                             │
│  organizations · supplier_catalog           │
│  facility_reorders · stock_radar_items      │
│  access_requests · newsletter_subscribers   │
└─────────────────────────────────────────────┘
```

---

## Medicine Data Flow (Supplier → Clinic)

```
Supplier keys in medicine catalog
        │
        ▼
  POST /api/catalog  →  supplier_catalog table
        │
        ▼
Clinic selects from live dropdown
        │
        ▼
  POST /api/reorders  →  facility_reorders table
        │
        ▼
Supplier sees reorder queue, dispatches
        │
        ▼
  PATCH /api/reorders/:id/dispatch
```

No medicines are pre-loaded. Every item in the catalog comes from a registered supplier. Clinics only see medicines from verified suppliers in their region.

---

## Getting Started

### Prerequisites

- **Node.js ≥ 18**
- **A [Neon](https://neon.tech) serverless Postgres database** (free tier works)
- Git

### 1. Clone

```bash
git clone https://github.com/SHADRACK152/magani.git
cd magani
```

### 2. Configure environment

```bash
cp .env.example .env
```

Open `.env` and fill in:

```env
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
API_PORT=3001
```

### 3. Install dependencies

```bash
npm install
```

### 4. Start development servers

```bash
npm run dev
```

This concurrently starts:
- **API server** on `http://localhost:3001` (Express + Neon)
- **Frontend** on `http://localhost:5173` (Vite + React)

---

## NPM Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start both API and frontend concurrently |
| `npm run dev:api` | Start API server only (port 3001) |
| `npm run dev:web` | Start Vite frontend only (port 5173) |
| `npm run build` | Production build (TypeScript check + Vite bundle) |
| `npm run preview` | Preview production build locally |

---

## API Reference

All endpoints are prefixed `/api`. The server must be running on `API_PORT` (default `3001`).

### Authentication

| Method | Path | Body | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | `{ orgName, orgType, orgCode, pin, ... }` | Register a new organization |
| `POST` | `/api/auth/login` | `{ orgCode, pin }` | Sign in and receive session payload |
| `POST` | `/api/auth/reset-pin` | `{ orgCode, newPin }` | Reset organization PIN |

### Supplier Catalog

| Method | Path | Params | Description |
|---|---|---|---|
| `GET` | `/api/catalog` | `?country=` `?county=` `?category=` | List available medicines from suppliers |
| `POST` | `/api/catalog` | `{ supplierId, name, category, unit, stockQty, expiryDate, ... }` | Supplier adds a new medicine |
| `PATCH` | `/api/catalog/:id/flag-expiry` | — | Flag a catalog item as near-expiry |

### Facility Reorders

| Method | Path | Params | Description |
|---|---|---|---|
| `GET` | `/api/reorders` | `?supplierId=` `?clinicId=` | List reorder requests |
| `POST` | `/api/reorders` | `{ clinicId, catalogItemId, quantityRequested }` | Clinic submits a reorder request |
| `PATCH` | `/api/reorders/:id/dispatch` | `{ dispatchedQty, dispatchedAt }` | Supplier marks order dispatched |

### Stock Radar

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/radar` | List active stockout alerts for supervisor overview |
| `GET` | `/api/health` | Server health check — returns `{ ok: true }` |

---

## Role Dashboards

### 🏥 Clinic Dashboard (`/dashboard`)

- Live tracer stock list pulled from supplier catalog
- Reorder modal: select medicine from dropdown → submit quantity → goes to supplier queue
- Days-of-stock (DSR) indicators and alert severity badges
- Offline PWA mode with queued UUID sync events
- State persisted per `orgId` in `localStorage`

### 🏭 Supplier Dashboard (`/supplier-dashboard`)

- Add medicines to catalog with stock quantity, unit, category, expiry date
- View incoming reorder requests from clinics in real time
- Dispatch orders and track near-expiry items
- Flag items for expiry review

### 🗂 Supervisor Dashboard (`/supervisor-dashboard`)

- Regional stockout oversight across supervised facilities
- Transfer approval queue with facility-to-facility routing
- Reporting compliance monitor (missing/late weekly logs)
- Facility health scorecard

---

## Database Schema

```sql
organizations       -- registered clinics, suppliers, supervisors
supplier_catalog    -- medicines keyed in by suppliers
facility_reorders   -- reorder requests from clinics to suppliers
stock_radar_items   -- supervisor-visible stockout alerts
access_requests     -- pending access/onboarding requests
newsletter_subscribers
```

Schema is auto-applied from `server/db.ts` on first API start (uses `CREATE TABLE IF NOT EXISTS`).

---

## Healthcare Research Dataset

Magani bundles five **synthetic case-study CSV tables** in `public/data/synthetic/`:

| File | Purpose |
|---|---|
| `country.csv` | Country, WHO region, income group, healthcare model and population |
| `date.csv` | Quarter/date dimension and pandemic phase (2018 Q1–2024 Q4) |
| `health_system.csv` | Simulated regional health-system size and hospital counts |
| `fact_health_performance.csv` | Beds per 1,000, ICU occupancy, emergency performance, waiting times, outcomes, disease indicators and health spending |
| `workforce.csv` | Annual doctor/nurse density, vacancy, burnout and international recruitment |

The five tables are parsed and joined by the analytical engine in `src/data/syntheticDataset.ts`. It produces macro-level comparisons, pandemic-phase summaries, workforce indicators and a Kenya/Nigeria regional planning bridge.

**Where the dataset is used in the application:**
- **Supervisor → Scorecard:** country/region comparison, hospital capacity indicators, ICU occupancy, waiting-time trends, workforce pressure, disease and spending summaries.
- **Capacity Monitoring:** a clearly labelled synthetic regional reference table provides context beside live facility-submitted bed, ICU, staffing and waiting-time reports.
- **Magani Copilot:** receives a read-only summary of the synthetic scorecard alongside the current application snapshot so it can answer planning questions with the source distinction intact.
- **Offline/reload support:** the computed scorecard is cached in browser local storage; the bundled CSVs are reloaded when available, and supervisors can import all five CSVs as a fallback.

The data is **simulated, not official national statistics or live hospital data**. It must not be used as a substitute for facility verification, clinical triage, or real-time bed availability. Live facility capacity is stored separately from the research benchmark.

## Data & Privacy

> **No patient data is collected or stored at any point.**

Magani stores only:
- **Organization records** (facility name, county, registry code, role)
- **Supply chain data** (medicine names, stock quantities, reorder requests)
- **Logistics metadata** (travel time, lead time, dispatch timestamps)

**Compliance:**
- 🇰🇪 Kenya Data Protection Act, 2019
- 🇳🇬 Nigeria Data Protection Regulation (NDPR)

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript 5, Vite 6 |
| State & Auth | Custom session store, `localStorage` |
| API | Express 5, Node.js ≥ 18 |
| Database | Neon Serverless Postgres, `@neondatabase/serverless` |
| Styling | CSS Modules, custom design tokens |
| Build | Vite + `tsc -b` |

---

## Contributing

Pull requests are welcome. For major changes, open an issue first to discuss what you would like to change.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/my-feature`)
3. Commit your changes (`git commit -m 'feat: add my feature'`)
4. Push to the branch (`git push origin feature/my-feature`)
5. Open a Pull Request

---

## License

[MIT](LICENSE) © 2026 Magani Health

---

<p align="center">
  Built for rural health workers in Kenya and Nigeria 🌍
</p>

## Production deployment

The production application is deployed from the `main` branch through Vercel.
