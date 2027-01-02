<div align="center">

# 🏍️ Yaarido

**Har Safar, Yaari Ke Saath.** Every journey, together.

Shared bike and car rides for every day (RideMate), with train and flight tickets on request. Built with React, Vite, Tailwind CSS and Supabase. Until the end of 2026 the project was called YatraSetu Travels.

[![React](https://img.shields.io/badge/React-18.3.1-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6.0.7-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4.17-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_17-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![Deno](https://img.shields.io/badge/Edge_Functions-Deno_2-000000?logo=deno&logoColor=white)](https://deno.com/)

[Overview](#-project-overview) • [Features](#-key-features) • [Architecture](#-system-architecture) • [Database](#-database-architecture) • [Getting Started](#-getting-started) • [Documentation](#-documentation)

## 🌐 Live Website

- **Website**: https://yaarido.in (https://yatrasetu-travels.netlify.app leads there, see [docs/CUSTOM_DOMAIN_AND_CAPTCHA.md](docs/CUSTOM_DOMAIN_AND_CAPTCHA.md))
- **Backend**: Supabase (`PostgreSQL 17`, Auth, RLS, Private Storage, Realtime, 6 Edge Functions)

</div>

---

## 📑 Table of Contents

- [Project Overview](#-project-overview)
- [Key Features](#-key-features)
- [Technology Stack](#-technology-stack)
- [System Architecture](#-system-architecture)
- [Complete Booking Workflow](#-complete-booking-workflow)
- [Database Architecture](#-database-architecture)
- [Booking Status Lifecycle](#-booking-status-lifecycle)
- [Edge Functions](#-edge-functions)
- [Storage Architecture](#-storage-architecture)
- [Security Architecture](#-security-architecture)
- [Payment and Revenue Management](#-payment-and-revenue-management)
- [Project Folder Structure](#-project-folder-structure)
- [Getting Started](#-getting-started)
- [Environment Variables](#-environment-variables)
- [Testing](#-testing)
- [Documentation](#-documentation)
- [Project Contributors](#-project-contributors)
- [Future Enhancements](#-future-enhancements)
- [Contributing](#-contributing)

---

## 🌍 Project Overview

**Yaarido** brings people on the same way together, and helps with tickets for longer journeys.

- **RideMate** (main service): members find, offer and request shared rides on bikes, scooties and in cars, once or on several days. Identity and vehicle papers are read by a person. Cost sharing, chat, start code, trip sharing and complaints are included. Payment for rides is switched off.
- **Train and flight tickets**: customers send a request, receive a quotation with the fare and the service charge, pay through Razorpay and download the ticket and a signed receipt. Bus tickets are coming soon.
- **Administrators** handle requests, quotations, tickets, refunds, reviews, settlements and settings.

---

## ✨ Key Features

### Customer Features
- Email & password registration, email verification, login, logout, and password recovery via Supabase Auth
- **Flight, Train (Normal & Tatkal), and Bus** booking requests with dynamic passenger lists and per-passenger `berth_preference`
- Real-time booking status tracking and immutable status history timeline
- Quotation review, acceptance, and rejection with remarks
- Manual UPI payment submission with normalized UTR/reference number and receipt upload
- Secure 60-second signed URL downloads for confirmed tickets
- Realtime in-app notifications (`supabase_realtime`)

### Administrator Features
- Admin dashboard with booking, quotation, payment, and ticket management
- Equal operational read access across verified admins; assigned-admin quotation sending
- Personal UPI ID and private payment QR management (`admin_payment_profiles`)
- Manual bank/UPI payment verification and rejection (preserving rejected attempts)
- Booking confirmation and confirmed ticket upload/replacement with `actual_ticket_cost`
- Ticket-wise and administrator-wise revenue & profit reporting (`get_admin_revenue_report`)
- Agency settings and public policy management (`agency_settings`)

---

## 🛠 Technology Stack

| Layer | Technology | Version / Details |
| :--- | :--- | :--- |
| **Frontend** | React, Vite, React Router, Tailwind CSS | React `18.3.1`, Vite `6.0.7`, Router `7.1.1`, Tailwind `3.4.17` |
| **Client SDK** | `@supabase/supabase-js` | `^2.49.1` |
| **Database** | Supabase PostgreSQL | PostgreSQL `17`, 11 versioned SQL migrations, RLS enabled |
| **Auth & Storage** | Supabase Auth, Private Storage, Realtime | Email verification, 3 private buckets, `supabase_realtime` |
| **Edge Functions** | Supabase Edge Runtime (TypeScript / Deno) | 6 active functions (`verify_jwt: true`, shared `withCors`) |
| **Tooling** | Git, GitHub, npm, Supabase CLI | Supabase CLI `3.8.0` |

---

## 🏗 System Architecture

```mermaid
flowchart TD
    U["Customer & Administrator"] --> FE["React Frontend (Vite + Tailwind)"]
    FE --> SDK["Supabase JS SDK (Anon Key + JWT)"]
    SDK --> AUTH["Supabase Auth (Email Verification)"]
    SDK --> RPC["PostgreSQL RPCs (SECURITY DEFINER)"]
    SDK --> EF["Edge Functions (Deno + withCors)"]
    RPC --> DB["PostgreSQL + RLS Policies"]
    EF --> DB
    EF --> ST["Private Storage Buckets"]
    DB --> RT["Supabase Realtime (notifications)"]
```

---

## 🔄 Complete Booking Workflow

```mermaid
flowchart LR
    A["request_submitted"] --> B["under_review"]
    B --> C["quotation_sent"]
    C --> D["payment_pending"]
    C --> E["quotation_rejected"]
    E --> B
    D --> F["receipt_submitted"]
    F --> G["payment_verification"]
    G --> H["payment_verified"]
    G --> I["payment_rejected"]
    I --> F
    H --> J["booking_in_progress"]
    J --> K["confirmed"]
    K --> L["Ticket Uploaded & Downloaded"]
    A --> X["cancelled"]
    B --> X
    C --> X
    D --> X
```

---

## 🗄 Database Architecture

All 14 application tables are protected with Row Level Security (RLS). *(Note: `admin_invitations` is preserved in the schema as inactive/deferred; admins are provisioned directly by the database owner.)*

- `profiles`, `user_roles`, `agency_settings`, `admin_payment_profiles`
- `bookings`, `passengers`, `quotations`, `payments`, `payment_receipts`, `tickets`
- `booking_status_history`, `notifications`, `audit_logs`, `admin_invitations` *(deferred)*

<details>
<summary>View Entity Relationship Diagram (Mermaid)</summary>

```mermaid
erDiagram
    profiles ||--|| user_roles : "has_role"
    profiles ||--o| admin_payment_profiles : "configures"
    profiles ||--o{ bookings : "submits"
    profiles ||--o{ notifications : "receives"
    profiles ||--o{ audit_logs : "performs"

    bookings ||--|{ passengers : "includes"
    bookings ||--o{ quotations : "receives"
    bookings ||--o{ payments : "paid_via"
    bookings ||--o{ tickets : "delivers"
    bookings ||--o{ booking_status_history : "tracks"

    payments ||--o{ payment_receipts : "evidenced_by"
```

</details>

See [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) for full column definitions, constraints, and indexes.

---

## 📊 Booking Status Lifecycle

| Status | Description | Responsible Actor |
| :--- | :--- | :--- |
| `request_submitted` | Initial booking request submitted by customer | Customer |
| `under_review` | Request claimed by an administrator for review | Admin |
| `quotation_sent` | Itemized quotation with collector UPI/QR sent | Admin |
| `quotation_rejected` | Quotation declined by customer | Customer |
| `payment_pending` | Quotation accepted; awaiting manual UPI payment | Customer |
| `receipt_submitted` | UTR and payment receipt uploaded | Customer |
| `payment_verification` | Admin reviewing bank/UPI records | Admin |
| `payment_rejected` | Payment rejected with reason; resubmission allowed | Admin |
| `payment_verified` | Payment confirmed in bank/UPI records | Admin |
| `booking_in_progress` | Admin issuing the actual travel ticket | Admin |
| `confirmed` | Booking confirmed (ticket upload follows) | Admin |
| `cancelled` | Booking cancelled prior to payment submission | Customer / Admin |

---

## ⚡ Edge Functions

| Function | Purpose | Auth & Role |
| :--- | :--- | :--- |
| `submit_payment` | Validates receipt (1B–10MB, magic bytes) & finalizes payment | Verified `customer` |
| `get_signed_download_url` | Generates 60s signed URLs for receipts, tickets, agency assets, quotation QRs | Verified `customer` / `admin` |
| `upload_confirmed_ticket` | Validates ticket (<=20MB) & `actual_ticket_cost` on confirmed bookings | Verified `admin` |
| `replace_confirmed_ticket` | Replaces an existing ticket with mandatory reason & audit trail | Verified `admin` |
| `upload_agency_asset` | Uploads agency logo or payment QR (<=5MB) | Verified `admin` |
| `upload_admin_payment_qr` | Uploads individual admin payment QR (<=5MB) | Verified `admin` |

---

## 🗂 Storage Architecture

| Bucket | Visibility | Max Size | Allowed MIME Types |
| :--- | :--- | :--- | :--- |
| `payment-receipts` | Private | 10 MB | `image/jpeg`, `image/png`, `image/webp`, `application/pdf` |
| `confirmed-tickets` | Private | 20 MB | `application/pdf`, `image/jpeg`, `image/png`, `image/webp` |
| `agency-assets` | Private | 5 MB | `image/jpeg`, `image/png`, `image/webp` |

Access is granted exclusively via 60-second signed URLs from `get_signed_download_url`. Orphaned file reconciliation is available via `supabase/scripts/reconcile_storage.ts` (dry-run by default).

---

## 🔐 Security Architecture

- **Authentication**: Supabase Auth with mandatory email verification (`private.is_authenticated_verified()`).
- **Roles**: `customer` and `admin` in `public.user_roles`; owner-controlled admin provisioning via `supabase/scripts/provision_first_admin.sql` and `provision_additional_admin.sql`.
- **RLS & Least Privilege**: RLS enabled on all tables; `actual_ticket_cost` excluded from customer `SELECT` grants on `public.tickets`; `SECURITY DEFINER` RPCs use `SET search_path = ''` and `FOR UPDATE` locking.
- **Payment Integrity**: Normalized UTR uniqueness, partial unique index for 1 verified payment per booking, and immutable quotation collector snapshots.

---

## 💰 Payment and Revenue Management

Customers pay manually via UPI using the quotation's snapshotted collector UPI/QR. Revenue is computed per verified payment:

> **Example Calculation:**  
> Customer payment (`total_paid`): **₹1,600**  
> Actual ticket cost (`actual_ticket_cost`): **₹1,450**  
> Agency earning (`agency_earning`): **₹150**

`get_admin_revenue_report` sums all current `tickets.actual_ticket_cost` per booking, counts each verified payment once, preserves `NULL` earnings when historical costs are unknown, and attributes revenue to `quotations.collector_admin_id`.

---

## 📁 Project Folder Structure

```text
Travel-Ticket-Booking-System/
├── docs/                  # Architecture, contracts, integration & testing guides
├── public/                # Static frontend assets
├── src/                   # React frontend (pages, components, services, routes)
├── supabase/
│   ├── config.jsonc       # Supabase CLI configuration
│   ├── functions/         # 6 Edge Functions + _shared/ (cors, ticket, validation)
│   ├── migrations/        # 11 versioned PostgreSQL migrations
│   ├── scripts/           # Admin provisioning, verification SQL & reconcile_storage.ts
│   └── tests/database/    # pgTAP database test suites
├── package.json
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites
- Node.js `v22+` & `npm`
- Supabase CLI (`npx supabase`)

### Setup
```bash
git clone https://github.com/Priyanshu-32676/Travel-Ticket-Booking-System.git
cd Travel-Ticket-Booking-System
npm install
```

Create `.env.local` in the project root (see [Environment Variables](#-environment-variables)), then start the dev server:
```bash
npm run dev
npm run build
```

### Backend Deployment (Supabase)
```bash
npx supabase link --project-ref <your_project_ref>
npx supabase db push --remote
npx supabase functions deploy <function_name> --project-ref <your_project_ref> --use-api
```

---

## Razorpay integration

See [Razorpay setup](docs/RAZORPAY_SETUP.md) for configuration, deployment, and refund handling.

## 🔑 Environment Variables

**Frontend (`.env.local`)**:
```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

**Edge Functions (Supabase Server-Side)**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (automatically injected by Supabase Edge Runtime).

---

## 🧪 Testing

- **Executed**: `deno check` on all 6 Edge Functions (`0` errors); `deno test` (**8 passed, 0 failed**); `vite build` (`0` errors); manual E2E testing against hosted Supabase.
- **Pending**: Live pgTAP execution (`supabase/tests/database/*.test.sql` and `supabase/scripts/test_phase7a.sql`).

---

## 📚 Documentation

| Document | Description |
| :--- | :--- |
| [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | 14-table schema, constraints, and ERD |
| [BACKEND_CONTRACT.md](docs/BACKEND_CONTRACT.md) | RPC and Edge Function contracts |
| [SECURITY_RULES.md](docs/SECURITY_RULES.md) | RLS policies, storage security, and test plan |
| [AUTH_SETUP.md](docs/AUTH_SETUP.md) | Supabase Auth & SDK integration |
| [BOOKING_QUOTATION_GUIDE.md](docs/BOOKING_QUOTATION_GUIDE.md) | Booking & quotation RPC guide |
| [PAYMENT_INTEGRATION_GUIDE.md](docs/PAYMENT_INTEGRATION_GUIDE.md) | Manual UPI payment & receipt guide |
| [TICKET_INTEGRATION_GUIDE.md](docs/TICKET_INTEGRATION_GUIDE.md) | Ticket upload, replacement & download guide |
| [ADMIN_PAYMENT_QR_GUIDE.md](docs/ADMIN_PAYMENT_QR_GUIDE.md) | Per-admin UPI & QR setup guide |
| [REVENUE_REPORT_GUIDE.md](docs/REVENUE_REPORT_GUIDE.md) | Admin revenue & profit reporting guide |
| [NOTIFICATIONS_GUIDE.md](docs/NOTIFICATIONS_GUIDE.md) | Realtime notifications guide |
| [ADMIN_USER_GUIDE.md](docs/ADMIN_USER_GUIDE.md) | Administrator operational guide |
| [DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) | Hosted Supabase deployment steps |
| [SECURITY_AUDIT_REPORT.md](docs/SECURITY_AUDIT_REPORT.md) | Security audit summary |
| [TESTING_REPORT.md](docs/TESTING_REPORT.md) | Automated & manual test status |
| [PROJECT_HANDOVER.md](docs/PROJECT_HANDOVER.md) | Project handover summary |
| [FINAL_BACKEND_REPORT.md](docs/FINAL_BACKEND_REPORT.md) | Final backend implementation report |

---

## 👥 Project Contributors

| Contributor | Role | Responsibilities |
| :--- | :--- | :--- |
| [**Kumar Priyanshu**](https://github.com/Priyanshu-32676) | Backend & Database Developer | Database architecture, Supabase backend, Auth & RLS, Edge Functions, payment & storage management, testing & documentation |
| [**Ashu Kumar**](https://github.com/AshuKumar412) | Frontend Developer | React frontend, UI/UX design, customer & admin dashboards, responsive design, frontend integration & client-side testing |

---

## 🔮 Future Enhancements

*(Proposed future enhancements — not currently implemented)*
- Automated payment gateway integration
- Email and SMS notifications
- Mobile application
- Advanced analytics
- Multilingual support
- Automated refund management

---

## 🤝 Contributing

1. Fork or branch from `main`.
2. Make your changes and verify `npm run build` / `deno check`.
3. Open a Pull Request for review.

---

<div align="center">

**Yaarido** — *Connecting You to Every Destination*  
Developed by **Kumar Priyanshu** and **Ashu Kumar**.

[⬆ Back to Top](#%EF%B8%8F-yaarido)

</div>
