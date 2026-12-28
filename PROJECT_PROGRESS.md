# AF-EtMart Backend Progress

## Current milestone
Milestone 4: Core modules (complete)

## Completed: Milestone 1, backend foundation
- Git ignore rules and environment validation
- PostgreSQL connection pool and local databases
- Express app, request IDs and health check
- Centralized error handling and request validation
- Security headers (helmet)
- Server startup and graceful shutdown
- Automated tests (`npm test` in `server/`)

## Decisions
- Node.js with ES modules, Express, pg, Zod
- Environment files loaded with Node's `--env-file`
- Application database role is not a superuser
- Tests use Node's built-in `node:test` and `fetch`
- Commit and push after every milestone

## Actual test results (2026-11-30)
- `npm test`: 11 passed, 0 failed
- `npm audit`: 0 vulnerabilities
- Manual: database connection, health check and SIGTERM shutdown passed

## Not yet covered
- Automated tests against the real test database
- Automated test of startup and shutdown
- CORS and rate limiting (to be added with later milestones)

## Pending
- Milestones 2 to 5

## Next task
Review and finalize the database schema

## Update 2026-12-01 (Milestone 2 checkpoint)
- Decision: backend converted to TypeScript; Node runs .ts files and `tsc` checks types.
- Decision: schema recommendations approved; own SQL migration runner; node:test.
- Done: migration runner, migrations 0001 (users, tokens, addresses) and 0002 (seller applications, stores).
- Test result: type check passed; 28 tests passed, 0 failed.
- Next: categories, products and product images.

## Update 2026-12-01
- Done: migrations 0003-0006 (catalog, carts, orders, audit logs); 15 tables.
- Test result: type check and all tests passed.
- Next: seed data, then Milestone 3.

## Update 2026-12-01
- Milestone 2 complete: 15 tables, migration runner, safe seed data.
- Test result: type check and all tests passed; seed run twice.
- Next: Milestone 3, authentication.

## Update 2026-12-02
- Milestone 2 complete: 15 tables, migration runner, safe seed data.
- Test result: type check and all tests passed; seed run twice.
- Next: Milestone 3, authentication.

## Update 2026-12-02
- Milestone 3 complete: register, login, refresh rotation with reuse detection, logout, /me, authenticate and requireRole middleware.
- Decision: jose for JWT (HS256, 15 min); refresh tokens stored as SHA-256 hashes.
- Test result: type check and all 54 tests passed.
- Known gaps for Milestone 5: login rate limiting; suspended users keep a valid access token until it expires.
- Next: Milestone 4, core modules (users, seller applications, stores, categories, products...).

## Update 2026-12-02
- Batch A done: users profile update, seller applications, admin approval and rejection with audit logs.
- Test result: type check and all 62 tests passed.
- Note: a new seller must log in or refresh to get a token with the seller role.
- Next: Batch B, stores and categories.

## Update 2026-12-02
- Batch B done: public and seller store endpoints, admin store suspension, categories.
- Test result: type check and all 69 tests passed.
- Next: Batch C, products, images, search and filtering.

## Update 2026-12-02
- Batch C done: products, images, search and filtering, admin product moderation.
- Test result: type check and all 76 tests passed.
- Next: Batch D, addresses and carts.

## Update 2026-12-02
- Batch D done: addresses and carts with seller grouping, exact integer totals and stock checks.
- Test result: type check and all 87 tests passed.
- Next: Batch E, checkout and orders (launch city name still needed).

## Update 2026-12-03
- Batch E done: checkout with seller order split, snapshots, idempotency, guarded stock and COD only; customer order views.
- Decision: delivery only in Addis Ababa for now (src/config/delivery.ts).
- Test result: type check and all 93 tests passed, including concurrent buyers for limited stock.
- Next: Batch F, seller fulfilment, cancellation with stock restore, admin operations.

## Update 2026-12-03
- Batch F done: seller order list and detail, guarded status changes, stock restored once on rejection or cancellation, customer cancel, admin cancel with audit log, admin user suspend and reactivate.
- Test result: type check and all 99 tests passed.
- Next: Milestone 5, security hardening, API docs and production preparation.

## Update 2026-12-03
- Milestone 4 complete (auth, sellers, catalog, cart, checkout, fulfilment, admin).
- Milestone 5 batch G done: CORS allow-list (CORS_ORIGINS), in-memory rate limits (login/register 20 per 15 min, refresh 60 per 15 min, general 300 per minute), TRUST_PROXY setting.
- Test result: type check and all 103 tests passed.
- Next: API documentation, security review, production preparation (Render, database SSL), merge into main.

## Update 2026-12-03
- Milestone 5 batch H done: access tokens now check role and status in the database on every request (suspension and role changes apply at once); docs/API.md and docs/SECURITY.md added.
- Test result: type check and all 104 tests passed.
- Next: batch I, production preparation (Render, database SSL, database roles), CLAUDE.md update, merge into main.

## Update 2026-12-04
- Milestone 5 batch I done: production guard (CORS_ORIGINS required), create-admin script, render.yaml, docs/DEPLOY.md, docs/db-roles.sql, optional MIGRATION_DATABASE_URL, CLAUDE.md rules.
- Test result: type check and all 105 tests passed.
- Next: open the pull request and merge backend/foundation into main, then deploy on Render.

## Update 2026-12-11
- Audit batch J done: CORS allows PUT (with preflight test), health check cached 5 s, checkout requires expectedTotalSantim, DEPLOY.md fixed, root .gitignore added, stray files removed.
- Test result: type check and all 110 tests passed.
- Next: batch K (seller suspension also suspends the store, 48-hour expiry of unconfirmed orders, open-order cap), then batch L (restricted database role).

## Update 2026-12-11
- Audit batch K done: suspending a seller user suspends their store (audit entry), pending orders expire after 48 hours (startup + hourly, stock returned once), max 5 pending orders per customer.
- Test result: type check and all 113 tests passed.
- Next: update docs/API.md, then batch L (restricted database role).

## Update 2026-12-12
- Docs updated for batches J and K (API.md, SECURITY.md).
- Next: deploy on Render per docs/DEPLOY.md, post-deploy checks, then batch L (restricted database role).

## Update 2026-12-13
- Frontend F1 done: client/ scaffold (Vite, React, Tailwind, router, TanStack Query), API client, home page with API status.
- Next: F2 (login, register, token refresh, protected pages).
- Render: API deployed but health check not yet confirmed; connect and verify after the frontend exists.

## Update 2026-12-28
- Frontend F2 done: register, login, logout, token refresh with tab lock (refresh token in localStorage, access token in memory), RequireAuth guard, account page.
- Next: F3 (product list with search, filters and paging, product page, store page).

## Update 2026-12-28
- Frontend F3 done: product list with search, category, price and sort filters and paging in the URL, product page, store page, ETB formatting, api client returns paging meta.
- Next: F4 (cart and delivery addresses).

## Update 2026-12-28
- Frontend F4 done: add to cart, cart page (server totals, per-store delivery fees, issue flags), header cart count, address book (add, default, delete).
- Next: F5 (checkout with expected total and idempotency key, my orders, cancel).

## Update 2026-12-28
- Frontend F5 done: checkout (address choice, expected total, one idempotency key per address), orders list, order page with history, cancel of unconfirmed parts.
- Next: F6 (polish: mobile 360px, keyboard and contrast checks, empty and error states), then seller and admin screens.

## Update 2026-12-28
- Frontend F6 done: polish (focus outline, reduced motion, header wraps on phones, page titles, crash page, card heading levels).
- Customer shopping flow complete. Next: seller screens (apply, store, products, orders), then admin screens.
