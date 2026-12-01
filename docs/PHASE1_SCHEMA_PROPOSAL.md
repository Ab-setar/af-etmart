# Phase 1: Database Schema Proposal

> Status: **awaiting approval**. No SQL or code has been written or run. On approval this replaces the table definitions in [DATABASE_DESIGN.md](DATABASE_DESIGN.md) for the defense release.

## 1. Architecture in brief

PostgreSQL 16, 14 tables, versioned migrations. The database enforces what it can (keys, checks, ownership links). Services enforce rules that span rows, such as status transitions and totals, inside transactions.

```mermaid
erDiagram
  users ||--o{ refresh_tokens : holds
  users ||--o{ addresses : has
  users ||--o{ seller_applications : submits
  users ||--o| seller_profiles : owns
  seller_applications ||--o| seller_profiles : approves
  seller_profiles ||--o{ products : sells
  categories ||--o{ products : groups
  products ||--o{ product_images : shows
  users ||--o| carts : owns
  carts ||--o{ cart_items : contains
  products ||--o{ cart_items : listed_in
  users ||--o{ orders : places
  orders ||--|{ seller_orders : splits
  seller_profiles ||--o{ seller_orders : fulfils
  seller_orders ||--|{ order_items : contains
  products ||--o{ order_items : bought_as
  seller_orders ||--o{ order_status_history : tracks
```

### Relationships

- A user has many addresses, applications, tokens and orders, and at most one cart and one seller profile.
- A seller profile comes from one application and owns many products.
- A product belongs to one seller and one category, and has many images.
- A cart holds one line per product.
- An order splits into one seller order per seller. Each holds its items and status history.

`seller_orders` is the key to multi-seller orders: the customer sees one order, while each seller works only on their own part. The order's overall progress is derived from those parts, so it cannot disagree with them.

## 2. Table review and changes

All requested tables are kept except `reviews`, which is deferred. Two others are needed: `order_status_history` (order history) and `refresh_tokens` (used in the authentication phase; remove it here if you prefer to add it then).

| Change | Reason |
|---|---|
| Remove `payments`, `payment_events` | Only cash on delivery; two columns on `seller_orders` record cash. Add payment tables with online payment |
| Defer `reviews`, `return_requests`, `audit_logs` | Outside the defense release |
| Defer `inventory_movements` | Order items and status history explain order-driven changes; manual stock edits will not be traced |
| `users.email` required | Your email uniqueness requirement; phone optional |
| `order_items` gains `seller_id` with composite foreign keys | The database, not only code, rejects another seller's product |
| `seller_profiles` composite key to its application | A profile cannot use another user's application |
| Order address as columns, not JSONB | Constraints apply to the snapshot |
| Flat categories; no commission, document keys or `returned` status | Not needed yet; add by later migration |
| Add `seller_profiles.delivery_note` | Seller delivery information |

### Conflicts with the documentation

| Topic | Documents say | Your request says | Proposed |
|---|---|---|---|
| Database hosting | Render Postgres only suggested (D10) | PostgreSQL on Render | Follow your request and update D10 |
| Project status | CLAUDE.md lists COD and delivery as open and forbids code before approval | COD and one-city delivery decided | Update CLAUDE.md on approval |
| Sign-in | Email or phone (D8, suggested) | Email uniqueness | Email required; confirm |
| Reviews | Excluded from defense release | Review the entity | Defer |
| Commission | Keep a rate field (D4, suggested) | Not mentioned | Omit; confirm |
| Libraries | Not approved (D18) | No unnecessary dependencies | Approve the list in section 7 |
| Start date | 27 November | Implementation begins now | Start on approval |

## 3. Conventions

- `id`: `BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`.
- Columns are `NOT NULL` unless marked `?`.
- "ts": `created_at`, `updated_at` as `TIMESTAMPTZ DEFAULT now()`, with an update trigger.
- Foreign keys are `ON DELETE RESTRICT` unless marked *cascade*.
- Required text is checked as non-blank, with a maximum length.
- Phone check: `^\+251[0-9]{9}$`.

### Money

| Option | For | Against |
|---|---|---|
| `BIGINT` santim | Exact, simple integer arithmetic, same unit in API | Convert for display; `pg` returns strings |
| `NUMERIC(12,2)` | Exact, readable in SQL | `pg` returns strings and JavaScript decimal arithmetic needs care or a library |

**Choice: `BIGINT` santim.** Prices are limited to 1–10,000,000,000 santim and quantities to 99, keeping each value within JavaScript's safe integer range. Code must still check converted totals.

## 4. Tables

### users
`id`; `full_name` TEXT (1–120); `email` TEXT; `phone` TEXT? unique; `password_hash` TEXT; `role` TEXT default `customer` (`customer`, `seller`, `admin`); `status` TEXT default `active` (`active`, `suspended`, `closed`); ts.
Unique index on `lower(email)`. Index `(role, status)`.

### refresh_tokens
`id`; `user_id` → users *cascade*; `family_id` UUID; `token_hash` TEXT unique; `expires_at` TIMESTAMPTZ; `used_at`?, `revoked_at`?; `created_at`.
Check `expires_at > created_at`. Indexes `user_id`, `family_id`, `expires_at`.

### addresses
`id`; `user_id` → users; `recipient_name`, `phone`, `city` TEXT; `subcity`?, `woreda`?, `house_number`? TEXT; `landmark` TEXT; `is_default` BOOLEAN default false; ts.
Index `user_id`; unique `(user_id)` where `is_default`.

### seller_applications
`id`; `user_id` → users; `business_name`, `legal_name`, `business_phone`, `business_email`, `physical_address`, `tin_number`, `license_number` TEXT; `status` TEXT default `pending` (`pending`, `approved`, `rejected`); `rejection_reason`?; `reviewed_by`? → users; `reviewed_at`?; ts.
Checks: pending has no reviewer or time; reviewed has both; rejection reason present exactly when rejected. Unique `(id, user_id)`; unique `(user_id)` where status is `pending` or `approved`. Index `(status, created_at)`.

### seller_profiles
`id`; `user_id` unique → users; `application_id` unique; `store_name`, `slug` unique; `description`?; `public_phone`, `public_email`?, `physical_address`, `legal_name`, `tin_number`, `license_number`; `delivery_fee_santim` BIGINT default 0 (0–10,000,000,000); `delivery_note`?; `status` default `active` (`active`, `suspended`); ts.
Foreign key `(application_id, user_id)` → seller_applications `(id, user_id)`. Unique index `lower(store_name)`. Index `status`.

### categories
`id`; `name`; `slug` unique; `is_active` BOOLEAN default true; ts. Unique index `lower(name)`.

### products
`id`; `seller_id` → seller_profiles; `category_id` → categories; `name` (2–200); `slug` unique; `description` (max 5000); `price_santim` BIGINT (range above); `stock_quantity` INTEGER default 0 (0–1,000,000); `status` default `draft` (`draft`, `active`, `suspended`, `archived`); `moderation_reason`?; ts.
Check: reason present when suspended. Unique `(id, seller_id)`. Indexes `(seller_id, status)`; `(category_id, created_at DESC, id)` and `(created_at DESC, id)` where active.

### product_images
`id`; `product_id` → products *cascade*; `storage_key` unique; `alt_text`?; `sort_order` INTEGER default 0 (`>= 0`); `created_at`. Unique `(product_id, sort_order)`.

### carts
`id`; `user_id` unique → users *cascade*; ts.

### cart_items
`id`; `cart_id` → carts *cascade*; `product_id` → products; `quantity` (1–99); ts. Unique `(cart_id, product_id)`. Index `product_id`. No price is stored.

### orders
`id`; `order_number` unique; `customer_id` → users; `recipient_name`, `phone`, `city`, `subcity`?, `woreda`?, `house_number`?, `landmark`; `payment_method` default `cod` (only `cod`); `items_total_santim`, `delivery_total_santim`, `total_santim` BIGINT; `idempotency_key` UUID; `request_hash`; `placed_at`, `updated_at`.
Checks: items > 0, delivery ≥ 0, total = items + delivery. Unique `(customer_id, idempotency_key)`. Indexes `(customer_id, placed_at DESC)`, `placed_at`.

### seller_orders
`id`; `order_id` → orders; `seller_id` → seller_profiles; `status` default `pending` (`pending`, `confirmed`, `dispatched`, `delivery_failed`, `delivered`, `rejected`, `cancelled`); `subtotal_santim`, `delivery_fee_santim`, `total_santim`; `status_reason`?; `delivered_at`?; `cash_collected_at`?; `cash_recorded_by`? → users; ts.
Checks: subtotal > 0, fee ≥ 0, total = subtotal + fee; `delivered_at` present exactly when delivered; reason present when rejected or cancelled; cash fields both set or both empty, and only when delivered.
Unique `(order_id, seller_id)`, `(id, seller_id)`. Indexes `(seller_id, status, created_at DESC)`, `(status, created_at)`.

### order_items
`id`; `seller_order_id`; `seller_id`; `product_id`; `product_name`; `unit_price_santim`; `quantity` (1–99); `line_total_santim`; `created_at`.
Foreign keys `(seller_order_id, seller_id)` → seller_orders `(id, seller_id)` and `(product_id, seller_id)` → products `(id, seller_id)`. Check line total = price × quantity. Unique `(seller_order_id, product_id)`. Index `product_id`. Trigger blocks updates and deletes.

### order_status_history
`id`; `seller_order_id` → seller_orders; `from_status`?; `to_status`; `changed_by`? → users; `note`?; `created_at`. Status values checked. Index `(seller_order_id, created_at)`. Trigger blocks updates and deletes.

## 5. Business rules

| Rule | Enforced by |
|---|---|
| Unique email, one pending or approved application per user | Database |
| Approval creates the profile and sets role `seller` in one transaction | Service |
| Only active sellers publish; public sees active products of active sellers | Service and queries |
| Sellers cannot buy their own products | Service |
| Delivery only in the launch city (name still needed) | Service configuration |
| An order item belongs to the same seller as its seller order | Database |
| A seller reads and changes only their seller orders | Queries scoped by `seller_id` from the login, never from the request |
| Allowed status transitions | Service: `UPDATE ... WHERE id AND seller_id AND status = expected`, history in same transaction |
| Order totals equal the sum of seller orders and items | Service, verified by tests |
| Stock never negative | Check constraint |
| No overselling | Transaction below |

### Order placement and stock

1. Begin a transaction on one connection; for a repeated idempotency key with the same request hash, return the existing order; reject a different hash (the unique key also stops a simultaneous repeat).
2. Lock the cart, then product rows with `SELECT ... ORDER BY id FOR UPDATE`.
3. Validate product, seller, stock and the total the customer reviewed.
4. Insert order, seller orders, items and history.
5. `UPDATE products SET stock_quantity = stock_quantity - $q WHERE id = $id AND stock_quantity >= $q`; if no row changes, roll back.
6. Empty the cart and commit.

Rejection or cancellation restores stock only in the transaction whose guarded status update succeeds, so it happens once.

Order status transitions are those in [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md#seller-order-states), without returns.

## 6. Risks

| Risk | Severity | Handling |
|---|---|---|
| A query forgets the owner filter | High | Repository rules and cross-seller tests; the database cannot know who is asking |
| Totals or status changed incorrectly by code or manual SQL | Medium | Transactions, tests, restricted access |
| Profile exists for an unapproved application or role is out of step | Medium | One approval transaction, tested |
| Seller marks cash collected falsely | Medium | Record who and when; dispute handling later |
| Single database user on hosting has full rights | Medium | Review separate migration and application roles before launch |
| No admin audit log or stock ledger | Medium | Accepted for defense only |
| Personal data and TIN exposure | High | Fake data only; never select hashes or private fields into public responses |
| Deadlock under concurrency | Low | Consistent lock order; retry |

## 7. Approval and implementation

**Please confirm:**

1. This schema, including the deferred and removed tables.
2. Email required for every account.
3. One flat delivery fee per seller.
4. No commission field for now.
5. One role per account, with sellers also able to buy (but not their own products).
6. The dependencies below.

The launch city name is needed before checkout, not for these tables. Tax handling (D19) is unresolved and may need a later migration.

Network access for package installs is currently off in this workspace, so these packages cannot be installed here until it is enabled and a new chat is started.

**Dependencies to approve:** `express`, `pg`, `node-pg-migrate`, `zod` (environment validation), `argon2` (hashes for seed users); development: `vitest`. Environment files load with Node's `--env-file`, so no `dotenv`.

**Work:** `server/` structure, validated configuration, connection pool, `.env.example` and `.gitignore`, SQL migrations, a seed that refuses to run in production and takes its password from the environment, and tests against a separate test database for every constraint, cross-seller rejection and concurrent purchase of the last item.

Not included: authentication, APIs for features, frontend, cart or checkout code. The concurrency test exercises the SQL pattern, not a finished checkout.

## Approved changes (2026-11-30)
This section overrides the text above where they differ.
- Schema approved, with an added `audit_logs` table (15 tables).
- A status reason is required for rejected orders only.
- Product name search uses `pg_trgm`; active product prices are indexed.
- Image positions use a deferrable unique constraint.
- Own SQL migration runner and `node:test`; backend in TypeScript.
