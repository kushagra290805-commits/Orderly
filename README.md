# 🛒 OrderHub — Unified Order History Aggregator

A web platform that **automatically extracts** order history from Amazon, Flipkart, Meesho, Myntra, and other e-commerce platforms into a single dashboard.

## Features

- **📧 Email Parsing (Primary)** — Connect your Gmail/Outlook/Yahoo email via IMAP. The app scans your inbox for order confirmation emails and extracts product details, prices, and order dates automatically.
- **📷 Receipt OCR (Primary)** — Upload screenshots or PDFs of order receipts. Client-side OCR (Tesseract.js) extracts text and identifies platform, items, and prices.
- **✏️ Manual Entry (Secondary)** — Add orders manually as a fallback.
- **📊 Analytics Dashboard** — Spending by platform, monthly trends, order status breakdowns.
- **🔐 JWT Authentication** — Secure login with bcrypt password hashing.
- **🔒 Encrypted Storage** — Email passwords encrypted at rest with AES-256-GCM (authenticated encryption).
- **♻️ Resumable Sync** — Large mailboxes are processed in resumable batches, so a sync never dies on a serverless timeout.
- **🧾 Sync Ledger** — Every email the sync agent examines is recorded, so re-syncs skip already-seen mail and deleted orders can be restored.

## Supported Platforms

Amazon, Flipkart, Meesho, Myntra, Snapdeal, Ajio, Nykaa, CRED — plus a generic parser for any other platform.

## Tech Stack

- **Next.js 14** (App Router) — Full-stack React framework
- **Vanilla CSS** with CSS Modules + Custom Properties
- **PostgreSQL** (Neon) via Prisma ORM
- **JWT** authentication (bcryptjs + jsonwebtoken)
- **IMAP** email parsing (imapflow + mailparser)
- **OCR** with Tesseract.js (client-side)
- **Deployment**: Vercel + Neon

---

## Getting Started

### Prerequisites

- Node.js 18+
- A PostgreSQL database (local or [Neon](https://neon.tech))

### 1. Clone and Install

```bash
git clone <your-repo-url>
cd "Orderly"
npm install
```

### 2. Set Up Environment

```bash
cp .env.example .env.local
```

Edit `.env.local` with your values:

```env
# Neon PostgreSQL connection string
DATABASE_URL="postgresql://user:password@ep-xxxxx.us-east-2.aws.neon.tech/dbname?sslmode=require"

# JWT secret — must be at least 32 characters. Required in production; the app
# refuses to start a request without it rather than falling back to a default.
# Generate: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
JWT_SECRET="your-super-secret-jwt-key"

# Exactly 64 hex characters (32 bytes) for AES-256-GCM
# Generate: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
ENCRYPTION_KEY="0123456789abcdef..."

# Groq API key — powers LLM order extraction from emails
GROQ_API_KEY="gsk_..."
```

> **Note:** the Prisma CLI reads `.env`, not `.env.local`. If you keep secrets only
> in `.env.local`, commands like `npx prisma db push` won't see `DATABASE_URL`.
> Either also create a `.env`, or prefix the command with the variable set in your shell.

### 3. Set Up Database

```bash
# Push schema to database
npx prisma db push

# Seed supported platforms
npm run db:seed
```

### 4. Run Dev Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

---

## Deployment (Vercel + Neon)

### 1. Create a Neon Database

1. Go to [neon.tech](https://neon.tech) and create a free PostgreSQL database
2. Copy the connection string

### 2. Deploy to Vercel

1. Push your code to GitHub
2. Import the repository in [Vercel](https://vercel.com)
3. Add environment variables in Vercel dashboard:
   - `DATABASE_URL` — Neon connection string
   - `JWT_SECRET` — Random string, 32+ characters
   - `ENCRYPTION_KEY` — 64 hex characters
   - `GROQ_API_KEY` — For LLM order extraction
   - `SYNC_BATCH_SIZE` *(optional)* — Emails per sync request, default `20`
   - `SYNC_TIME_BUDGET_MS` *(optional)* — Per-request budget, default `40000`

### 3. Set Up Database

After deployment, run the Prisma commands:

```bash
npx prisma db push
npm run db:seed
```

### 4. Using Email Sync

To sync orders from your email:

1. **Gmail**: Go to Google Account → Security → 2-Step Verification → App Passwords → Generate
2. **Outlook**: Go to Microsoft Account → Security → App Passwords
3. Enter the app password when connecting your email in OrderHub

---

## How Email Sync Works

Sync is **resumable**. Serverless functions have a hard execution limit, so a single
request processes a bounded batch (`SYNC_BATCH_SIZE`, default 20) and stops once it
hits `SYNC_TIME_BUDGET_MS`. It returns a `cursor` (the last IMAP UID it handled) and
a `done` flag; the client re-posts with that cursor until `done` is true. The
`lastSyncedAt` watermark only advances on completion, so an interrupted run can
never permanently skip mail.

### The Sync Ledger

Every email the agent examines is recorded in the `synced_emails` table, keyed
uniquely on `(userId, messageId)`. This serves two purposes:

1. **Dedup** — already-seen mail is skipped on re-sync, so you never pay for the
   same LLM extraction twice. This applies to *all* outcomes, including rejected
   and flagged-for-review emails.
2. **Recovery** — the normalized extraction is retained, so an order that was
   deleted can be rebuilt without re-reading IMAP or calling the LLM again.

Each row carries an `outcome`:

| Outcome  | Meaning                                    | Re-synced? |
| -------- | ------------------------------------------ | ---------- |
| `upsert` | Order created or updated                   | No         |
| `review` | Extracted but needs manual confirmation    | No         |
| `reject` | Failed validation (deterministic)          | No         |
| `error`  | Extraction threw — usually LLM/network     | **Yes**    |
| `deleted`| Linked order was deleted by the user       | No         |

Only `error` is retried, since it indicates a transient failure. `deleted` is
deliberately excluded so syncing never resurrects an order you intentionally removed.

### Restore API

- `GET /api/email/synced?outcome=deleted` — list recoverable entries
- `POST /api/email/synced` with `{ "id": "<entryId>" }` — rebuild the order

Restore replays the stored payload through the normal ingest path, so it reuses the
same validation rules as a live sync and costs nothing in LLM usage.

---

## Project Structure

```
src/
├── app/                    # Next.js App Router pages
│   ├── page.js             # Dashboard
│   ├── login/              # Login page
│   ├── register/           # Registration page
│   ├── orders/             # Order list & detail
│   ├── connect-email/      # Email connection (PRIMARY)
│   ├── upload-receipt/     # Receipt OCR (PRIMARY)
│   ├── add-order/          # Manual entry (SECONDARY)
│   ├── analytics/          # Spending analytics
│   └── api/                # API routes
├── lib/
│   ├── db.js               # Prisma client
│   ├── auth.js             # JWT helpers
│   ├── encryption.js       # AES-256-GCM encryption
│   ├── ingest.js           # Shared validate + upsert pipeline
│   ├── email-parsers/      # Platform-specific email parsers
│   └── ocr-extractors/     # Receipt text extraction
└── middleware.js            # Auth guard
```

## User Flow

1. **Register** → 2. **Connect Email** (primary CTA) → 3. **Auto-sync** orders → 4. **View dashboard** → 5. **Upload missed receipts** → 6. **Browse analytics**

Manual entry is accessible but de-emphasized — it's the fallback, not the main path.

## License

MIT
