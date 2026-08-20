
# Order History Aggregator Platform — Implementation Plan

## Overview
A unified web platform that **automatically extracts** order history from Amazon, Flipkart, Meesho, Myntra, and other e-commerce platforms into a single dashboard. The primary data sources are email parsing (IMAP) and receipt OCR. Manual entry is available as a secondary fallback only.

## Tech Stack
- **Framework**: Next.js 14 (App Router)
- **Styling**: Vanilla CSS with CSS Modules + CSS custom properties for theming
- **Database**: PostgreSQL hosted on Neon, with Prisma ORM
- **Authentication**: Simple JWT-based (username/email + password, bcrypt hashing)
- **Email Parsing**: `imapflow` (IMAP client) + `mailparser` to parse order confirmation emails
- **Receipt OCR**: `tesseract.js` for client-side OCR on uploaded receipt screenshots/PDFs
- **Deployment**: Vercel (frontend + API routes) + Neon (database)

---

## Database Schema (Prisma)

```
User
  id           UUID (primary)
  email        String (unique)
  passwordHash String
  name         String
  createdAt    DateTime

Platform (supported e-commerce platforms)
  id           UUID (primary)
  name         String (e.g., "Amazon", "Flipkart")
  logoUrl      String
  emailDomains String[] (e.g., ["amazon.in", "amazon.com"])
  senderPatterns String[] (e.g., ["shipment@", "confirmation@"])

EmailAccount
  id           UUID (primary)
  userId       UUID (FK → User)
  provider     String (gmail, outlook, yahoo)
  email        String
  appPassword  String (encrypted at rest)
  lastSyncedAt DateTime
  createdAt    DateTime

Order
  id           UUID (primary)
  userId       UUID (FK → User)
  platformId   UUID (FK → Platform)
  orderNumber  String
  orderDate    DateTime
  totalAmount  Decimal
  currency     String (default: "INR")
  status       String (delivered, shipped, cancelled, processing)
  source       String (email, manual, ocr)
  emailSubject String? (reference)
  createdAt    DateTime

OrderItem
  id          UUID (primary)
  orderId     UUID (FK → Order)
  productName String
  productUrl  String?
  imageUrl    String?
  quantity    Int
  price       Decimal
  category    String?
```

---

## Application Structure

```
D:\History Fetcher\
├── prisma/
│   ├── schema.prisma
│   └── seed.js                    # Seed platforms + sample data
├── src/
│   ├── app/
│   │   ├── layout.js              # Root layout with nav
│   │   ├── page.js                # Dashboard
│   │   ├── globals.css             # Global styles + CSS variables
│   │   ├── login/
│   │   │   └── page.js             # Login page
│   │   ├── register/
│   │   │   └── page.js             # Register page
│   │   ├── orders/
│   │   │   ├── page.js             # All orders list
│   │   │   ├── OrderList.module.css
│   │   │   └── [id]/
│   │   │       └── page.js         # Order detail view
│   │   ├── add-order/
│   │   │   ├── page.js             # Manual entry (secondary fallback)
│   │   │   └── AddOrder.module.css
│   │   ├── connect-email/
│   │   │   ├── page.js             # Email connection setup (PRIMARY)
│   │   │   └── ConnectEmail.module.css
│   │   ├── upload-receipt/
│   │   │   ├── page.js             # Receipt OCR upload (PRIMARY)
│   │   │   └── UploadReceipt.module.css
│   │   ├── analytics/
│   │   │   ├── page.js             # Spending analytics
│   │   │   └── Analytics.module.css
│   │   └── api/
│   │       ├── auth/
│   │       │   ├── login/route.js
│   │       │   └── register/route.js
│   │       ├── orders/
│   │       │   ├── route.js         # GET (list), POST (create)
│   │       │   └── [id]/route.js   # GET, PUT, DELETE
│   │       ├── email/
│   │       │   ├── connect/route.js    # POST: save email credentials
│   │       │   ├── sync/route.js        # POST: trigger email sync
│   │       │   └── accounts/route.js    # GET: list connected emails
│   │       ├── receipt/
│   │       │   └── ocr/route.js        # POST: upload + OCR
│   │       └── analytics/
│   │           └── spending/route.js    # GET: spending stats
│   ├── lib/
│   │   ├── db.js                  # Prisma client singleton
│   │   ├── auth.js                # JWT helpers (sign, verify, middleware)
│   │   ├── email-parsers/
│   │   │   ├── index.js           # Parser router by sender domain
│   │   │   ├── amazon.js          # Amazon email parser (detailed)
│   │   │   ├── flipkart.js        # Flipkart email parser (detailed)
│   │   │   ├── meesho.js          # Meesho email parser (detailed)
│   │   │   ├── myntra.js          # Myntra email parser (detailed)
│   │   │   ├── snapdeal.js        # Snapdeal email parser
│   │   │   ├── ajio.js            # Ajio email parser
│   │   │   └── generic.js         # Fallback regex parser for unknown platforms
│   │   ├── ocr-extractors/
│   │   │   ├── index.js           # OCR text → structured order data
│   │   │   └── receipt-parser.js  # Regex patterns to find order details in OCR text
│   │   └── encryption.js          # Encrypt/decrypt email passwords at rest
│   └── middleware.js              # Auth guard for protected routes
├── public/
│   └── logos/                     # Platform logos
├── package.json
├── .env.local                     # DB_URL, JWT_SECRET, ENCRYPTION_KEY
└── next.config.js
```

---

## Implementation Steps

### Step 1: Project Setup & Database
- Initialize Next.js project (`npx create-next-app`)
- Install dependencies: `prisma`, `@prisma/client`, `bcryptjs`, `jsonwebtoken`, `imapflow`, `mailparser`, `tesseract.js`
- Configure Prisma with Neon PostgreSQL connection
- Define and push database schema
- Create `src/lib/db.js` (Prisma client singleton)
- Seed 8+ platforms (Amazon, Flipkart, Meesho, Myntra, Snapdeal, Ajio, Nykaa, CRED)

### Step 2: Authentication
- `src/lib/auth.js` — JWT sign/verify helpers, bcryptjs password hashing
- `src/middleware.js` — Protect all routes except `/login`, `/register`, `/api/auth/*`
- `POST /api/auth/register` — User registration
- `POST /api/auth/login` — Login, set JWT in httpOnly cookie
- Login & Register UI pages with form validation

### Step 3: Global Layout & Navigation
- Root layout with responsive sidebar navigation
- CSS custom properties for colors, spacing, shadows, border-radius
- Navigation: Dashboard, Orders, Connect Email (★), Upload Receipt (★), Add Order, Analytics
- Priority indicators: Email and Receipt links are visually prominent (primary CTAs)
- Manual entry link is present but de-emphasized (secondary action)

### Step 4: Dashboard Page (Home — `/`)
- **Hero/Setup Prompt**: If no email accounts connected → prominent CTA "Connect Your Email to Auto-Import Orders"
- **Summary Cards**: Total Orders, Total Spending, Orders This Month, Connected Platforms
- **Recent Orders**: Last 10 orders with platform badges, auto-refresh
- **Spending by Platform**: CSS-based horizontal bar chart
- **Quick Actions**: "Sync Emails Now" (primary), "Upload Receipt" (primary), "Add Order Manually" (secondary, smaller)
- **Sync Status**: Last sync time, number of orders found per sync

### Step 5: Email Integration (PRIMARY — `/connect-email`)
- **Connect Email Page**: 
  - Provider selector (Gmail, Outlook, Yahoo, Other)
  - Email address input
  - App Password input (with help link to generate for Gmail)
  - "Connect & Start Importing" button
  - List of already connected email accounts with sync status
- **Sync API** (`POST /api/email/sync`):
  - Connects via IMAP using stored credentials
  - Searches inbox for emails from known sender domains (configurable per platform)
  - Filters by subject keywords: "order", "shipped", "delivered", "confirmation", "invoice"
  - For each matching email → route to the correct platform parser
- **Platform Email Parsers** (`src/lib/email-parsers/`):
  - Each parser extracts: order number, order date, items (name, price, quantity, URL), total amount, currency, status
  - **Amazon**: Parses "Order Confirmation" and "Your Order Has Shipped" emails — extracts from structured email body (HTML tables)
  - **Flipkart**: Parses Flipkart order emails — extracts item names, prices, order ID
  - **Meesho**: Parses Meesho confirmation emails — extracts order details
  - **Myntra**: Parses Myntra order emails — extracts product details
  - **Snapdeal/Ajio/Nykaa**: Similar parsers
  - **Generic fallback**: Regex-based extraction for unrecognized platforms (catches order IDs, prices, dates from any order email)
- **Duplicate Detection**: Before saving, check if order number + platform already exists → skip
- **Post-sync summary**: "Found 47 orders from Amazon, 23 from Flipkart..."

### Step 6: Receipt OCR (PRIMARY — `/upload-receipt`)
- **Upload Page**:
  - Drag-and-drop zone for images (PNG, JPG) and PDFs
  - Multi-file upload support (batch upload receipts)
  - Client-side OCR with Tesseract.js (runs in browser, no server load)
- **OCR Processing**:
  - Extract text from receipt image
  - Run through `receipt-parser.js` to identify: platform name, order number, items with prices, date, total
  - Platform-specific OCR patterns for Amazon invoices, Flipkart invoices, etc.
- **Review & Save**:
  - Show extracted data in editable form
  - User reviews/confirms accuracy before saving
  - Auto-detect platform from receipt text
- **Save**: POST to `/api/orders` with source="ocr"

### Step 7: Order Management (`/orders`)
- `GET /api/orders` — List with filters: platform, date range, status, source, search by product name
- `POST /api/orders` — Create (used by all three sources: email, ocr, manual)
- `PUT/DELETE /api/orders/[id]` — Update/delete
- **Orders Table Page**:
  - Sortable columns: Date, Platform, Order #, Items, Total, Status
  - Platform filter pills (colored badges for each platform)
  - Date range picker
  - Click row → expand/view full order detail
  - Source badges (auto-extracted vs manual) for transparency
- **Order Detail Page** (`/orders/[id]`):
  - Full order info with platform logo
  - Item list with individual prices
  - Status timeline (if available)
  - "Edit" and "Delete" actions

### Step 8: Manual Order Entry (SECONDARY — `/add-order`)
- Available but **de-emphasized** in navigation (smaller link, not in main nav)
- Quick-add form: Platform, Order Number, Order Date, Items (dynamic rows), Total
- Pre-suggests platform based on order number format (e.g., starts with "404-" → Amazon)
- Save via `POST /api/orders` with source="manual"

### Step 9: Analytics Page (`/analytics`)
- Spending by platform (horizontal bar chart with percentages)
- Monthly spending trend (CSS line/bar chart)
- Order status breakdown (pie/donut via CSS)
- Top spending categories
- Average order value per platform
- Date range selector (last 7 days, 30 days, 3 months, 6 months, 1 year, all time)

### Step 10: Polish & Deploy
- Loading skeletons on all pages
- Error states with retry actions
- Empty states with helpful CTAs ("No orders yet — connect your email to start")
- Responsive design (mobile, tablet, desktop)
- Toast notifications for sync results, save confirmations, errors
- `.env.example` with all required variables documented
- Deploy guide: Vercel + Neon setup instructions
- README.md with full setup and usage documentation

---

## Priority Flow (User Journey)
1. **Register** → 2. **Connect Email** (primary CTA on dashboard) → 3. **Auto-sync runs** → 4. **See orders on dashboard** → 5. **Upload any missed receipts** → 6. **Browse analytics**
- Manual entry is accessible from dashboard as a small "Add manually" link — never the primary action

## Key Design Decisions
- **Email parsing & OCR are the primary data sources** — the UI funnels users toward these first
- **Manual entry is complementary** — smaller UI presence, accessible but not promoted
- **CSS Modules** for component-scoped styles, **CSS custom properties** for theming
- **JWT in httpOnly cookies** for security
- **IMAP with App Passwords** for email access (Gmail App Passwords are standard and easy to generate)
- **Client-side OCR** (Tesseract.js) — no server processing, works on Vercel serverless
- **Encrypt email passwords** at rest with AES-256
- **Seed 8+ Indian platforms** with known sender domains and email patterns
- **Duplicate detection** prevents re-importing the same orders across syncs
