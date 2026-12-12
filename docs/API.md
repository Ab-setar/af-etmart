# AF-EtMart API (v1)

Base path: `/api/v1`. JSON only. Delivery: Addis Ababa only. Payment: cash on delivery only.

## Conventions
- **Success:** `{ "data": { ... }, "meta": { ... } }`. Lists add `meta: { page, limit, hasMore }`.
- **Errors:** `{ "error": { "code", "message", "details", "requestId" } }`. Validation errors are HTTP 422 with `details` listing fields. Other codes: 400 bad JSON, 401 not logged in, 403 wrong role, 404 not found, 409 conflict, 429 rate limited, 500 generic.
- **IDs** are strings (never convert to numbers). **Money** is whole santim (integer); 1 birr = 100 santim.
- **Auth:** `Authorization: Bearer <accessToken>`. Access tokens last 15 minutes; renew with `/auth/refresh`. Refresh tokens rotate on every use; sending an old one revokes the whole session.
- **Phone format:** `+251` followed by 9 digits.
- **Paging:** `?page=1&limit=20` (limit max 50, or 100 where noted).
- **Rate limits (per IP):** login/register 20 per 15 min, refresh 60 per 15 min, everything else 300 per minute. Answer is 429 with `Retry-After`.
- **CORS:** only origins listed in the server's `CORS_ORIGINS`. Allowed methods: GET, POST, PUT, PATCH, DELETE. Allowed request headers: Authorization, Content-Type.
- Unknown request fields are rejected with 422. Prices, totals, roles, seller IDs and order statuses are never accepted from the client except where listed below.

## Public
| Method | Path | Notes |
|---|---|---|
| GET | /health | Server and database check (not rate limited; the database is asked at most once every 5 seconds) |
| GET | /categories | Active categories |
| GET | /products | Query: `q`, `categoryId`, `storeSlug`, `minPrice`, `maxPrice`, `sort` (newest, price_asc, price_desc), `page`, `limit` |
| GET | /products/:id | Active products only |
| GET | /stores | Active stores (`page`, `limit` up to 100) |
| GET | /stores/:slug | Public store page |

## Auth
| Method | Path | Body |
|---|---|---|
| POST | /auth/register | `fullName`, `email`, `password` (10-128 chars), `phone` (optional). Always creates a customer |
| POST | /auth/login | `email`, `password`. Returns access and refresh tokens |
| POST | /auth/refresh | `refreshToken` |
| POST | /auth/logout | `refreshToken` |
| GET | /auth/me | Current user (login needed) |

## Customer (any logged-in user)
| Method | Path | Body or notes |
|---|---|---|
| PATCH | /users/me | `fullName`, `phone` (at least one) |
| GET, POST | /addresses | POST: `recipientName`, `phone`, `city`, `landmark` required; `subcity`, `woreda`, `houseNumber`, `isDefault` optional. Max 10 |
| PATCH, DELETE | /addresses/:id | PATCH: any of the fields, `isDefault` only `true` |
| GET, DELETE | /cart | Grouped by store with delivery fees and totals. DELETE empties the cart |
| POST | /cart/items | `productId`, `quantity` (1-99). Max 50 lines. Own products are refused (`OWN_PRODUCT`) |
| PATCH, DELETE | /cart/items/:productId | PATCH: `quantity` |
| POST | /orders | Checkout. Body: `addressId`, `idempotencyKey` (new UUID per attempt, reuse it only when retrying), `expectedTotalSantim` (required: the total the customer saw, `cart.totals.totalSantim` from `GET /cart`). 201 new, 200 when the same key is repeated |
| GET | /orders, /orders/:id | Own orders only |
| POST | /orders/:id/cancel | Body `{}` or `{ "reason" }`. Cancels the parts no seller has confirmed yet |
| POST | /seller-applications | Customers only: `businessName`, `legalName`, `businessPhone`, `businessEmail`, `physicalAddress`, `tinNumber`, `licenseNumber` |
| GET | /seller-applications/mine | Own applications |

Checkout error codes: `EMPTY_CART` (422), `CITY_NOT_SERVED` (422), `CART_CHANGED` (409, `details` lists items), `PRICE_CHANGED` (409, `details.totalSantim`), `IDEMPOTENCY_KEY_REUSED` (409), `OWN_PRODUCT` (403), `TOO_MANY_PENDING_ORDERS` (409: a customer can have at most 5 orders waiting for confirmation).

An order contains `sellerOrders`, one per store, each with its own status: pending, confirmed, dispatched, delivery_failed, delivered, rejected, cancelled. Items keep the product name and price from the moment of purchase. A part that is still pending 48 hours after it was placed is cancelled automatically (reason: not confirmed by the seller within 48 hours) and its stock returns.

## Seller (role seller; only their own store's data)
| Method | Path | Body or notes |
|---|---|---|
| GET, PATCH | /seller/store | PATCH: `storeName`, `description`, `publicPhone`, `publicEmail`, `physicalAddress`, `deliveryFeeSantim`, `deliveryNote` |
| GET, POST | /seller/products | POST: `categoryId`, `name`, `description`, `priceSantim`, `stockQuantity`, `status` (draft or active) |
| GET, PATCH | /seller/products/:id | PATCH: same fields, `status` may be draft, active or archived |
| POST | /seller/products/:id/images | `storageKey`, `altText`. Max 8 images |
| PUT | /seller/products/:id/images/order | `imageIds` (full list in the new order) |
| DELETE | /seller/products/:id/images/:imageId | |
| GET | /seller/orders | `status`, `page`, `limit` |
| GET | /seller/orders/:id | Includes the delivery contact details |
| PATCH | /seller/orders/:id/status | `status`, `reason` |

Seller order changes: pending to confirmed or rejected; confirmed to dispatched or cancelled; dispatched to delivered or delivery_failed; delivery_failed to dispatched or cancelled. A reason is required for rejected, cancelled and delivery_failed. Rejecting or cancelling returns the stock exactly once. Marking delivered records the cash collection. A wrong move is 409 `INVALID_TRANSITION`.

## Admin (role admin)
| Method | Path | Body or notes |
|---|---|---|
| GET | /admin/seller-applications | `status` (default pending), `page`, `limit` |
| POST | /admin/seller-applications/:id/approve | `storeName` (optional). Creates the store and makes the user a seller |
| POST | /admin/seller-applications/:id/reject | `reason` |
| GET | /admin/stores | `status` |
| POST | /admin/stores/:id/suspend, /reactivate | suspend: `reason` |
| GET, POST | /admin/categories | POST: `name`, `slug` (optional) |
| PATCH | /admin/categories/:id | `name`, `isActive` |
| POST | /admin/products/:id/suspend, /reactivate | suspend: `reason`; reactivate: `{}` |
| GET | /admin/orders, /admin/orders/:id | `status`, `page`, `limit` |
| POST | /admin/orders/:id/cancel | `reason` (required). Allowed while not yet delivered |
| GET | /admin/users | `role`, `status`, `page`, `limit` |
| POST | /admin/users/:id/suspend | `reason`. Revokes their sessions. Admins and yourself cannot be suspended. If the user is a seller, their store is suspended too. Reactivating the user does not reopen the store: use `/admin/stores/:id/reactivate` |
| POST | /admin/users/:id/reactivate | No body |
