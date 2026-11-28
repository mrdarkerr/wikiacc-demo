import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDatabase } from "./helpers/database.js";
import { createProductSchema, updateProductSchema } from "../src/modules/catalog/schemas.js";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "product-links-test-secret-only";
process.env.SMS_CONFIG_ENCRYPTION_KEY = "product-links-encryption-test-secret-only";
const db = createTestDatabase("purchase-links");
let app, cookie, userCookie, deliveryPoolId;
let requestSequence = 0;
const categoryId = "836cabbe-413d-4c97-a00a-d2f66b36c354";
const offlineFetch = vi.fn(() => { throw new Error("Purchase-link acceptance must not access the network"); });
const shareboxClient = {
  origin: "https://sharebox.example.test",
  listCategories: vi.fn(async () => ({
    data: [{ id: categoryId, name: "Synthetic category" }],
    meta: { page: 1, page_size: 100, total: 1, total_pages: 1 },
  })),
};
const purchaseLinks = [
  { title: "آموزش و راهنما", url: "https://example.com/guide?source=shop#help" },
  { title: "پیش‌نیازها", url: "http://example.com/requirements" },
];
const productInput = { title: "Product with links", type: "CUSTOM_FORM", price: 10000 };
const productTypes = ["CUSTOM_FORM", "INSTANT_DELIVERY", "SHAREBOX", "SUPERIP_WALLET"];
const typeInput = (type) => ({
  ...productInput, type,
  ...(type === "SUPERIP_WALLET" ? { price: 0 } : {}),
  ...(type === "INSTANT_DELIVERY" ? { deliveryPoolId } : {}),
  ...(type === "SHAREBOX" ? { shareboxCategoryId: categoryId } : {}),
});
const request = (method, url, payload, auth = cookie) => app.inject({
  method, url: `/api/v1${url}`, payload,
  headers: auth ? { cookie: auth } : {},
  // Keep this validation matrix independent of the global per-client rate limit.
  remoteAddress: `127.0.0.${++requestSequence % 250 + 1}`,
});
const storedLinks = (productId) => db.prisma.productPurchaseLink.findMany({
  where: { productId }, orderBy: { sortOrder: "asc" },
});
async function createProduct(slug, extra = {}) {
  const response = await request("POST", "/admin/products", { ...productInput, slug, ...extra });
  expect(response.statusCode, response.body).toBe(201);
  return response.json().data.product;
}
async function expectReads(product, links) {
  const detail = await request("GET", `/products/${product.slug}`, undefined, null);
  expect(detail.statusCode, detail.body).toBe(200);
  expect(detail.json().data.product.purchaseLinks).toEqual(links);
  for (const [path, auth] of [["/products", null], ["/admin/products", cookie]]) {
    const response = await request("GET", path, undefined, auth);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.products.find((item) => item.id === product.id)?.purchaseLinks).toEqual(links);
  }
}

beforeAll(async () => {
  vi.stubGlobal("fetch", offlineFetch);
  const { buildApp } = await import("../src/app.js");
  app = await buildApp({
    prisma: db.prisma, logger: false, enableJibitReconciliation: false, shareboxClient,
    schedulerOptions: { enabled: false }, telegramWorkerOptions: { enabled: false },
    smsQueueOptions: { enabled: false }, shareboxWorkerOptions: { enabled: false },
    superipWorkerOptions: { enabled: false },
  });
  const admin = await db.prisma.user.create({ data: { name: "Links admin", role: "ADMIN" } });
  const user = await db.prisma.user.create({ data: { name: "Links buyer" } });
  cookie = `wikiacc_session=${app.jwt.sign({ id: admin.id, role: "ADMIN" })}`;
  userCookie = `wikiacc_session=${app.jwt.sign({ id: user.id, role: "USER" })}`;
  const pool = await db.prisma.deliveryPool.create({ data: { slug: "links-pool", title: "Links inventory" } });
  deliveryPoolId = pool.id;
  const settings = await request("PATCH", "/admin/sharebox/settings", { enabled: true, apiKey: "sbx_sales_purchase-links-test-only" });
  expect(settings.statusCode, settings.body).toBe(200);
});
afterAll(async () => {
  try { await app?.close(); await db.close(); }
  finally { vi.unstubAllGlobals(); }
  expect(offlineFetch).not.toHaveBeenCalled();
});

describe("per-product purchase links", () => {
  it("preserves inactive status and display order on link-only or metadata-only PATCH", async () => {
    const product = await createProduct("inactive-links", { isActive: false, sortOrder: 42, purchaseLinks });
    for (const payload of [{ purchaseLinks: [] }, { title: "Renamed inactive product" }]) {
      const parsed = updateProductSchema.parse(payload);
      expect(parsed).not.toHaveProperty("isActive");
      expect(parsed).not.toHaveProperty("sortOrder");
      const result = await request("PATCH", `/admin/products/${product.id}`, payload);
      expect(result.statusCode, result.body).toBe(200);
      expect(result.json().data.product).toMatchObject({ isActive: false, sortOrder: 42 });
      expect((await request("GET", `/products/${product.slug}`, undefined, null)).statusCode).toBe(404);
    }
    const explicit = await request("PATCH", `/admin/products/${product.id}`, { isActive: true, sortOrder: 7 });
    expect(explicit.json().data.product).toMatchObject({ isActive: true, sortOrder: 7 });
  });

  it("returns pair-only link DTOs when an ordered product is archived", async () => {
    const product = await createProduct("archive-links", { purchaseLinks });
    const user = await db.prisma.user.create({ data: { name: "Archive buyer" } });
    await db.prisma.order.create({ data: { userId: user.id, totalAmount: product.price, items: {
      create: { productId: product.id, titleSnapshot: product.title, priceSnapshot: product.price, productTypeSnapshot: product.type },
    } } });
    const result = await request("DELETE", `/admin/products/${product.id}`);
    expect(result.statusCode, result.body).toBe(200);
    expect(result.json().data.action).toBe("ARCHIVED");
    expect(result.json().data.product.purchaseLinks).toEqual(purchaseLinks);
    expect(await storedLinks(product.id)).toHaveLength(purchaseLinks.length);
  });

  it("defaults raw create input to [] without injecting that default into a partial PATCH", () => {
    expect(createProductSchema.parse({ ...productInput, slug: "raw-default" }).purchaseLinks).toEqual([]);
    for (const input of [{}, { title: "Metadata only" }, { price: 12000 }]) {
      const parsed = updateProductSchema.parse(input);
      expect(parsed).not.toHaveProperty("purchaseLinks");
    }
    expect(updateProductSchema.parse({ purchaseLinks: [] }).purchaseLinks).toEqual([]);
  });

  it.each(productTypes)("returns [] for existing and newly created %s products without links", async (type) => {
    // Direct persistence represents a pre-feature row, with no link relation writes.
    const legacy = await db.prisma.product.create({ data: {
      ...typeInput(type), slug: `legacy-links-${type.toLowerCase().replaceAll("_", "-")}`,
      ...(type === "SHAREBOX" ? { shareboxCategoryName: "Synthetic category" } : {}),
    } });
    expect(await storedLinks(legacy.id)).toEqual([]);
    await expectReads(legacy, []);
    const created = await createProduct(`default-links-${type.toLowerCase().replaceAll("_", "-")}`, typeInput(type));
    expect(created.purchaseLinks).toEqual([]);
    await expectReads(created, []);
  });

  it.each(productTypes)("round-trips ordered pairs, omission, replacement and clearing for %s", async (type) => {
    const product = await createProduct(`roundtrip-links-${type.toLowerCase().replaceAll("_", "-")}`, {
      ...typeInput(type),
      purchaseLinks: purchaseLinks.map((link) => ({ title: `  ${link.title}  `, url: `  ${link.url}  ` })),
    });
    // Exact equality also forbids leaking id, productId or sortOrder in responses.
    expect(product.purchaseLinks).toEqual(purchaseLinks);
    await expectReads(product, purchaseLinks);
    const before = await storedLinks(product.id);
    expect(before.map(({ title, url, sortOrder }) => ({ title, url, sortOrder }))).toEqual(
      purchaseLinks.map((link, sortOrder) => ({ ...link, sortOrder })),
    );
    const metadataPatch = type === "SUPERIP_WALLET" ? { superipMinAmount: 2000 } : { price: 12345 };
    for (const patch of [{ title: "Renamed product" }, metadataPatch, {}]) {
      const result = await request("PATCH", `/admin/products/${product.id}`, patch);
      expect(result.statusCode, result.body).toBe(200);
      expect(result.json().data.product.purchaseLinks).toEqual(purchaseLinks);
      expect(await storedLinks(product.id)).toEqual(before);
    }
    const replacement = [purchaseLinks[1], { title: "New guide", url: "https://example.org/new" }, purchaseLinks[0]];
    const replaced = await request("PATCH", `/admin/products/${product.id}`, { purchaseLinks: replacement });
    expect(replaced.statusCode, replaced.body).toBe(200);
    expect(replaced.json().data.product.purchaseLinks).toEqual(replacement);
    expect((await storedLinks(product.id)).map(({ title, url, sortOrder }) => ({ title, url, sortOrder }))).toEqual(
      replacement.map((link, sortOrder) => ({ ...link, sortOrder })),
    );
    await expectReads(product, replacement);
    const cleared = await request("PATCH", `/admin/products/${product.id}`, { purchaseLinks: [] });
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(cleared.json().data.product.purchaseLinks).toEqual([]);
    expect(await storedLinks(product.id)).toEqual([]);
    await expectReads(product, []);
  });

  it("guards link creation, mutation, deletion and admin listing without changing stored state", async () => {
    const product = await createProduct("guarded-links", { purchaseLinks });
    const before = await storedLinks(product.id);
    const count = await db.prisma.product.count();
    for (const [auth, status] of [[null, 401], [userCookie, 403]]) {
      for (const [method, path, payload] of [
        ["GET", "/admin/products"],
        ["POST", "/admin/products", { ...productInput, slug: "unauthorized-links", purchaseLinks }],
        ["PATCH", `/admin/products/${product.id}`, { title: "Unauthorized", purchaseLinks: [] }],
        ["DELETE", `/admin/products/${product.id}`],
      ]) {
        const response = await request(method, path, payload, auth);
        expect(response.statusCode, response.body).toBe(status);
      }
    }
    expect(await db.prisma.product.count()).toBe(count);
    expect(await storedLinks(product.id)).toEqual(before);
    expect((await db.prisma.product.findUnique({ where: { id: product.id } })).title).toBe(product.title);
    await expectReads(product, purchaseLinks);
  });

  const invalidLinks = [
    ["null", null], ["object", {}], ["string", "https://example.com"], ["null item", [null]],
    ["empty title", [{ title: "", url: "https://example.com" }]],
    ["blank title", [{ title: " \t ", url: "https://example.com" }]],
    ["long title", [{ title: "x".repeat(81), url: "https://example.com" }]],
    ["missing title", [{ url: "https://example.com" }]],
    ["missing URL", [{ title: "Guide" }]],
    ["non-string URL", [{ title: "Guide", url: 123 }]],
    ["too many links", Array.from({ length: 11 }, () => purchaseLinks[0])],
    ...[
      "", "javascript:alert(1)", "data:text/html,hi", "/guide", "//example.com", "ftp://example.com",
      "https://user:pass@example.com", "https://user@example.com", "https://", "https://example.com/has space",
      "https://example.com/has\tspace", "https://example.com/has\nspace", "https://example.com\\evil",
      "https://example.com/a\\b", `https://example.com/${"x".repeat(2048)}`,
    ].map((url) => [JSON.stringify(url.slice(0, 90)), [{ title: "Guide", url }]]),
  ];
  it.each(invalidLinks)("rejects %s on create and PATCH without partial writes", async (_label, invalid) => {
    const suffix = `invalid-${requestSequence}`;
    const product = await createProduct(suffix, { purchaseLinks });
    const before = await db.prisma.product.findUnique({ where: { id: product.id }, include: { purchaseLinks: { orderBy: { sortOrder: "asc" } } } });
    const create = await request("POST", "/admin/products", { ...productInput, slug: `${suffix}-rejected`, purchaseLinks: invalid });
    expect(create.statusCode, create.body).toBe(400);
    expect(create.json().error.code).toBe("VALIDATION_ERROR");
    expect(await db.prisma.product.findUnique({ where: { slug: `${suffix}-rejected` } })).toBeNull();
    const patch = await request("PATCH", `/admin/products/${product.id}`, { title: "Should not change", purchaseLinks: invalid });
    expect(patch.statusCode, patch.body).toBe(400);
    expect(patch.json().error.code).toBe("VALIDATION_ERROR");
    expect(await db.prisma.product.findUnique({ where: { id: product.id }, include: { purchaseLinks: { orderBy: { sortOrder: "asc" } } } })).toEqual(before);
  });

  it("accepts the exact 10-link, 80-character title and 2048-character URL boundaries after trimming", async () => {
    const url = `https://example.com/${"a".repeat(2048 - "https://example.com/".length)}`;
    const links = Array.from({ length: 10 }, (_, index) => ({ title: `${index}${"x".repeat(79)}`, url }));
    const product = await createProduct("boundary-links", {
      purchaseLinks: links.map((link) => ({ title: ` ${link.title} `, url: ` ${link.url} ` })),
    });
    expect(product.purchaseLinks).toEqual(links);
    const response = await request("PATCH", `/admin/products/${product.id}`, { purchaseLinks: links });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data.product.purchaseLinks).toEqual(links);
    await expectReads(product, links);
  });

  it("rolls back link replacement and all metadata when a unique slug collision fails", async () => {
    const features = [{ title: "Original feature", sortOrder: 0 }];
    const fields = [{ key: "email", label: "Original email", type: "EMAIL", required: true }];
    const product = await createProduct("atomic-links-source", { purchaseLinks, features, fields });
    const other = await createProduct("atomic-links-occupied", { purchaseLinks: [purchaseLinks[1]] });
    const snapshot = (id) => db.prisma.product.findUnique({ where: { id }, include: {
      purchaseLinks: { orderBy: { sortOrder: "asc" } }, features: true, fields: true,
    } });
    const before = await snapshot(product.id);
    const otherBefore = await snapshot(other.id);
    const payload = {
      slug: other.slug, title: "Should roll back", price: 99999,
      purchaseLinks: [{ title: "Replacement", url: "https://example.org/replaced" }],
      features: [{ title: "Replacement feature" }], fields: [],
    };
    const response = await request("PATCH", `/admin/products/${product.id}`, payload);
    // The legacy error handler currently surfaces Prisma uniqueness errors as 500;
    // this acceptance covers transaction safety, not a new error-code contract.
    expect(response.statusCode, response.body).toBeGreaterThanOrEqual(400);
    expect(response.statusCode).toBeLessThan(600);
    expect(await snapshot(product.id)).toEqual(before);
    expect(await snapshot(other.id)).toEqual(otherBefore);
    await expectReads(product, purchaseLinks);
    // Prove that the same payload is valid once the conflicting slug is removed.
    const retried = await request("PATCH", `/admin/products/${product.id}`, { ...payload, slug: "atomic-links-retried" });
    expect(retried.statusCode, retried.body).toBe(200);
    expect(retried.json().data.product.purchaseLinks).toEqual(payload.purchaseLinks);
    expect(await snapshot(other.id)).toEqual(otherBefore);
  });

  it("isolates replacement and clearing by product, and cascades only the deleted product's links", async () => {
    const first = await createProduct("isolated-links-first", { purchaseLinks });
    const second = await createProduct("isolated-links-second", { purchaseLinks });
    const secondBefore = await storedLinks(second.id);
    const replacement = [{ title: "First only", url: "https://example.org/first" }];
    expect((await request("PATCH", `/admin/products/${first.id}`, { purchaseLinks: replacement })).statusCode).toBe(200);
    expect(await storedLinks(second.id)).toEqual(secondBefore);
    expect((await request("PATCH", `/admin/products/${first.id}`, { purchaseLinks: [] })).statusCode).toBe(200);
    expect(await storedLinks(first.id)).toEqual([]);
    expect(await storedLinks(second.id)).toEqual(secondBefore);
    expect((await request("PATCH", `/admin/products/${first.id}`, { purchaseLinks })).statusCode).toBe(200);
    const deleted = await request("DELETE", `/admin/products/${first.id}`);
    expect(deleted.statusCode, deleted.body).toBe(200);
    expect(deleted.json().data.action).toBe("DELETED");
    expect(await db.prisma.product.findUnique({ where: { id: first.id } })).toBeNull();
    expect(await storedLinks(first.id)).toEqual([]);
    expect(await storedLinks(second.id)).toEqual(secondBefore);
    expect((await request("GET", `/products/${first.slug}`, undefined, null)).statusCode).toBe(404);
    await expectReads(second, purchaseLinks);
  });
});
