# Per-product pre-purchase buttons

## User-facing behavior

In **Admin → Products → Create/Edit → دکمه‌های راهنمای پیش از خرید**, add a title and a full URL for each button. Add, remove and move buttons up/down; save with the rest of the product. The feature works for all product types. No buttons are required.

Authenticated buyers see the selected product's buttons immediately below payment-method selection, before the order fields/submit button. Guests can read them before OTP/login. Links open a new tab (`noopener noreferrer`) without submitting an order or discarding form input. Products without buttons render no empty section. These are public informational links, **not secret delivery links or payment methods**.

## Contract and ownership

- `backend/src/modules/catalog/purchase-links.js`: browser-safe Zod schema and limits; shared by backend validation, frontend editor and safe rendering.
- `backend/src/modules/catalog/schemas.js`: product input schemas; `types/api.ts` infers create/PATCH request types and link types from these actual runtime schemas rather than copying DTOs.
- `backend/src/modules/catalog/contract.js`: public/admin response schemas, request/response examples, operation IDs and status/error documentation. Swagger schemas are derived from Zod. The route validator uses Zod without AJV coercion/default insertion, preserving PATCH semantics.
- `backend/prisma/schema.prisma`: `ProductPurchaseLink` child relation, cascade delete, unique `(productId, sortOrder)` ordering. Replacing links runs inside the existing product transaction. Link IDs/order indexes are storage details, not part of the public DTO.
- `components/admin/product-purchase-links-editor.tsx`: isolated controlled editor.
- `components/store/product-purchase-links.tsx`: isolated accessible safe-link rendering.

Affected API paths (base `/api/v1`):

- `POST /admin/products`: create; 201.
- `PATCH /admin/products/{id}`: partial update; 200.
- `GET /admin/products`: includes ordered links in each product; 200.
- `GET /products` and `GET /products/{slug}`: public ordered links; 200.

Existing authentication remains unchanged: writes/admin listing require an ADMIN session; public listing/detail require none. Swagger UI is `/docs`, JSON is `/docs/json`. Each affected operation documents input, success envelope and error envelopes. Public responses still omit internal pricing/profit fields.

### Input

```json
{
  "slug": "subscription-guide",
  "title": "اشتراک نمونه",
  "type": "CUSTOM_FORM",
  "priceCurrency": "TOMAN",
  "basePrice": "100000",
  "profit": "0",
  "purchaseLinks": [
    { "title": "آموزش و راهنما", "url": "https://example.com/guide" },
    { "title": "پیش‌نیازها", "url": "https://example.com/requirements" }
  ]
}
```

`purchaseLinks` is an array of `{ title: string, url: string }`:

- Maximum 10 buttons per product, in array/display order.
- Title: trimmed, 1–80 characters; plain text, no HTML interpretation.
- URL: trimmed, maximum 2048 characters; valid absolute HTTP(S) only. Credentials, whitespace, backslashes, relative URLs and `javascript:`/`data:`/FTP are rejected. Encoded spaces in legitimate URLs are supported. The server never fetches these URLs.
- **POST omission → `[]`. PATCH omission → preserve. PATCH `[]` → remove all. PATCH array → replace all atomically.** `null`, incomplete/blank rows and invalid URLs are errors, never silently discarded.
- Existing products return `purchaseLinks: []`. For rolling deployment, the new frontend also tolerates an older backend that omits the property; malformed present values fail public response validation, and rendering independently refuses unsafe hrefs.

Example partial update:

```json
{ "purchaseLinks": [{ "title": "پیش‌نیازها", "url": "https://example.com/requirements" }] }
```

Example public success envelope (minimal populated fields):

```json
{
  "data": {
    "product": {
      "id": "cmexampleproduct",
      "slug": "subscription-guide",
      "title": "اشتراک نمونه",
      "type": "CUSTOM_FORM",
      "price": 100000,
      "isActive": true,
      "sortOrder": 0,
      "features": [],
      "fields": [],
      "purchaseLinks": [
        { "title": "پیش‌نیازها", "url": "https://example.com/requirements" }
      ]
    }
  }
}
```

Example invalid input (HTTP 400):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": { "formErrors": [], "fieldErrors": { "purchaseLinks": ["Invalid input"] } }
  }
}
```

Validation messages depend on the failed constraint; do not parse message text. Additional documented errors include 401 `UNAUTHORIZED`, 403 `FORBIDDEN`, 404 `PRODUCT_NOT_FOUND`, rate limiting and integration/server failures. Existing product uniqueness/database errors remain the legacy server-error envelope; this feature does not rewrite unrelated error handling. Invalid edits and transaction failures leave previous links/metadata intact.

## Migration and rollout (not automatic deployment)

The additive migration is:

`backend/prisma/migrations/20261128000000_product_purchase_links/migration.sql`

It creates **only** the new child table/index. Existing products, IDs, orders, payments, wallets, inventory and prices are not rebuilt or rewritten. Existing products have zero child rows. Run migration before starting the updated backend. Regenerate Prisma Client before startup.

Production deployment requires separately authorized rollout, verified target revision, a current SQLite backup and health checks. Do not run `backend/scripts/apply-schema.js` against an existing database: it creates a fresh database and is test/setup-only.

For an existing installation whose older schema changes were applied manually, use its established release procedure and execute **this migration only** against the explicitly verified `DATABASE_URL`; do not blindly run all historical migrations. From `backend/`, the relevant command is:

```sh
npx prisma db execute --schema prisma/schema.prisma --file prisma/migrations/20261128000000_product_purchase_links/migration.sql
npm run prisma:generate
```

Before executing, verify that `ProductPurchaseLink` does not already exist. This SQL intentionally is not silent `IF NOT EXISTS`: if already present, compare columns/FK/index with the schema and skip only when verified identical. For installations with a correctly baselined Prisma migration history, use their normal `prisma migrate deploy` instead. Never mix both approaches without recording the migration state.

Acceptance after rollout: backend health, Swagger JSON, old-product empty links, one authorized product's save/read/reorder/clear, public display below payment choices, and no change in price/payment behavior. Do not create test products or alter live products without authorization.

Rollback: restore the prior application revision and Prisma Client/build; leave the additive table in place so link configuration is not lost. Old code ignores it. Do not restore a whole database backup over subsequent customer orders. Database restoration is a separate recovery operation, not normal code rollback.

## Verification

Disposable SQLite only; no real payments or live products are used.

```sh
cd backend
npm run prisma:generate
npm test -- --maxWorkers=2 --testTimeout=20000
cd ..
npm run test:frontend
npx tsc --noEmit
npm run build
```

Bounded worker count avoids concurrent Prisma subprocesses exceeding the legacy default five-second test timeout on a busy host; assertions are unchanged.

Coverage includes all four product types, ordered persistence/readback, legacy defaults, omitted PATCH preservation, clearing/replacement, validation boundaries, auth, transaction rollback, cross-product isolation, cascading deletion, additive migration/data integrity and schema equivalence. Swagger examples are validated and exercised against real HTTP injection. Frontend tests exercise the actual admin form save path and actual storefront placement, guest visibility, safe new-tab links, deletion and correction after invalid input. Compile-time checks reject malformed link/request types.
