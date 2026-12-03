# Security notes

## Enforced and tested
- Passwords: Argon2id. Login errors are identical for every cause and take similar time.
- Sessions: 15-minute access tokens, rotating refresh tokens stored only as hashes, reuse revokes the whole family.
- Role and status are read from the database on every request, so suspensions and role changes apply at once.
- Ownership: sellers only see and change their own store, products and orders; customers only their own addresses, cart and orders. Another person's record answers 404.
- Clients never send prices, totals, roles, seller IDs or order statuses. Unknown fields are rejected.
- Money is integer santim (BIGINT). Order items keep name and price snapshots.
- Overselling: products are locked in ID order and stock is decremented only when enough remains (tested with simultaneous buyers). Stock is returned exactly once on rejection or cancellation.
- Repeated checkout requests with the same key return the same order.
- Database rules back up the code: checks, composite foreign keys, permanent order history and audit logs.
- Errors never include stack traces, SQL or secrets. Security headers (helmet), 100 kb body limit, CORS allow-list, rate limits.

## Accepted for now
- Rate limit counters are in memory (one server instance). Use a shared store if the API runs on several instances.
- Limits are per IP; many users behind one mobile network IP share a limit.
- No password reset or email verification yet (needs an email service).
- Images: only storage keys are stored; upload and scanning come with the file service.
- Use fake data in development. Real customer data needs a legal check on Ethiopian data rules.
- Before launch: separate database users (migrations vs app), database SSL, backups, tax rules.
