import { z } from "zod";
import { createProductSchema, updateProductSchema, productTypeSchema, fieldTypeSchema } from "./schemas.js";
import { purchaseLinksSchema } from "./purchase-links.js";

// Zod is the runtime/type source. Swagger is derived, never a second input validator.
const timestamp = z.string().datetime();
const optionalDates = { createdAt: timestamp.optional(), updatedAt: timestamp.optional() };
const sortOrder = z.number().int();
const category = z.object({
  id: z.string(), slug: z.string(), title: z.string(), description: z.string().nullable().optional(),
  isActive: z.boolean(), sortOrder, ...optionalDates,
});
const deliveryPool = z.object({
  id: z.string(), slug: z.string(), title: z.string(), description: z.string().nullable().optional(),
  _count: z.object({ items: z.number().int().nonnegative() }).optional(), ...optionalDates,
});
const relationMetadata = { productId: z.string().optional(), ...optionalDates };
export const publicProductSchema = z.object({
  id: z.string(), slug: z.string(), title: z.string(), description: z.string().nullable().optional(),
  type: productTypeSchema, price: z.number().int().nonnegative().max(2147483647),
  superipMinAmount: z.number().int().min(1000).max(200000000).optional(),
  isActive: z.boolean(), sortOrder, archivedAt: timestamp.nullable().optional(), ...optionalDates,
  categoryId: z.string().nullable().optional(), deliveryPoolId: z.string().nullable().optional(),
  category: category.nullable().optional(), deliveryPool: deliveryPool.nullable().optional(),
  purchaseLinks: purchaseLinksSchema.describe("Ordered pre-purchase buttons. Empty array means no buttons. Each URL opens in a new tab."),
  features: z.array(z.object({ id: z.string(), title: z.string(), sortOrder, ...relationMetadata })),
  fields: z.array(z.object({ id: z.string(), key: z.string(), label: z.string(), type: fieldTypeSchema,
    required: z.boolean(), optionsJson: z.string().nullable().optional(), sortOrder, ...relationMetadata })),
});
const priceCurrency = z.enum(["TOMAN", "USD"]);
const profitType = z.enum(["TOMAN", "USD", "PERCENT"]);
const money = z.number().int().nonnegative();
const pricingProperties = { priceCurrency, basePrice: z.string(), profitType, profitValue: z.string() };
const exchangeRate = z.object({
  rateToman: money, source: z.enum(["WALLEX", "FALLBACK", "DEFAULT"]), symbol: z.literal("USDTTMN"),
  status: z.enum(["FRESH", "STALE", "FALLBACK", "DEFAULT"]), stale: z.boolean(),
  fetchedAt: timestamp.nullable(), lastAttemptAt: timestamp.nullable(), lastSuccessAt: timestamp.nullable(),
  lastErrorCode: z.string().nullable(), staleAfterSeconds: z.number().int(),
});
export const adminProductSchema = publicProductSchema.extend({
  ...pricingProperties, basePrice: z.string().nullable(),
  shareboxCategoryId: z.string().nullable(), shareboxCategoryName: z.string().nullable(),
  pricing: z.object({ ...pricingProperties, baseToman: money, profitToman: money, unitPrice: money,
    quantity: z.number().int(), totalAmount: money, totalProfit: money, exchangeRate }).optional(),
  _count: z.object({ orderItems: z.number().int().nonnegative() }).optional(),
});
export const productListQuerySchema = z.object({ category: z.string().optional() });
const idParams = z.object({ id: z.string().min(1) });
const slugParams = z.object({ slug: z.string().min(1) });
const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() }) });

export const purchaseLinksExample = [
  { title: "آموزش و راهنما", url: "https://example.com/guide" },
  { title: "پیش‌نیازها", url: "https://example.com/requirements" },
];
export const createProductExample = { slug: "subscription-guide", title: "اشتراک نمونه", type: "CUSTOM_FORM",
  priceCurrency: "TOMAN", basePrice: "100000", profit: "0", purchaseLinks: purchaseLinksExample };
const publicExample = { id: "cmexampleproduct", slug: createProductExample.slug, title: createProductExample.title,
  type: "CUSTOM_FORM", price: 100000, isActive: true, sortOrder: 0, fields: [], features: [], purchaseLinks: purchaseLinksExample };
const adminExample = { ...publicExample, priceCurrency: "TOMAN", basePrice: "100000", profitType: "TOMAN", profitValue: "0",
  shareboxCategoryId: null, shareboxCategoryName: null };
function jsonSchema(schema, io = "output") {
  return z.toJSONSchema(schema, { target: "openapi-3.0", io });
}
function response(schema, example) { return { ...jsonSchema(schema), example }; }
function error(code, message, description) {
  return { ...response(errorSchema, { error: { code, message } }), description };
}
const errors = {
  400: error("VALIDATION_ERROR", "Request validation failed", "Invalid input, unsafe URL, limits, product/pricing restrictions. Validation errors include details.fieldErrors and details.formErrors."),
  401: error("UNAUTHORIZED", "Authentication is required", "Missing or expired session."),
  403: error("FORBIDDEN", "Access is denied", "Session must belong to an ADMIN."),
  404: error("PRODUCT_NOT_FOUND", "Product was not found", "Unknown product or unavailable public product."),
  429: error("RATE_LIMITED", "Too many requests", "Request rate limit reached."),
  500: error("INTERNAL_SERVER_ERROR", "Unexpected server error", "Unexpected server/database failure; no partial link update is committed."),
  502: error("SHAREBOX_UPSTREAM_ERROR", "ShareBox request failed", "Upstream category lookup failed."),
  503: error("SHAREBOX_UNAVAILABLE", "ShareBox unavailable", "Requested integration is unavailable."),
};

/** Generate docs and validate requests with the very same Zod schemas used by the service. */
function route({ operationId, summary, admin = false, list = false, body, params, querystring, status = 200, example }) {
  const product = admin ? adminProductSchema : publicProductSchema;
  const sample = admin ? adminExample : publicExample;
  const data = list ? z.object({ products: z.array(product) }) : z.object({ product });
  const responseSchema = z.object({ data });
  const requestSchemas = { body, params, querystring };
  const schema = {
    operationId, summary, tags: [admin ? "Admin products" : "Catalog"], security: admin ? [{ adminSession: [] }] : [],
    description: "purchaseLinks is an ordered array of title/url pairs (maximum 10). HTTP(S) absolute URLs only; no credentials, whitespace or backslashes. Titles: 1–80 characters after trimming; URLs: maximum 2048. POST omission creates no links. PATCH omission preserves existing links; [] removes all; an array replaces all atomically in its given order. Public responses never include internal pricing. Existing products return purchaseLinks: [].",
    response: {
      [status]: response(responseSchema, { data: list ? { products: [sample] } : { product: sample } }),
      400: errors[400], 429: errors[429], 500: errors[500],
      ...(admin ? { 401: errors[401], 403: errors[403] } : {}),
      ...(params ? { 404: errors[404] } : {}),
      ...(body ? { 502: errors[502], 503: errors[503] } : {}),
    },
  };
  for (const [part, validator] of Object.entries(requestSchemas)) {
    if (validator) schema[part] = jsonSchema(validator, "input");
  }
  if (body) {
    schema.body.example = example;
    schema.body.properties.purchaseLinks.description = "Array order is display order. PATCH: omitted = preserve; [] = clear; supplied array = replace.";
    if (status === 201) schema.body.anyOf = [{ required: ["price"] }, { required: ["basePrice"] }];
  }
  return {
    schema,
    // Do not run AJV defaults/coercion before Zod: a PATCH omission must stay omitted.
    validatorCompiler: ({ httpPart }) => value => {
      const parsed = requestSchemas[httpPart].safeParse(value);
      return parsed.success ? { value: parsed.data } : { error: parsed.error };
    },
  };
}
export const catalogContracts = {
  list: route({ operationId: "listProducts", summary: "List active public products", list: true, querystring: productListQuerySchema }),
  detail: route({ operationId: "getProduct", summary: "Get an active product by slug", params: slugParams }),
  adminList: route({ operationId: "listAdminProducts", summary: "List products including purchase buttons and pricing", admin: true, list: true }),
  create: route({ operationId: "createProduct", summary: "Create product with optional purchase buttons", admin: true, body: createProductSchema, status: 201, example: createProductExample }),
  update: route({ operationId: "updateProduct", summary: "Partially update product and optionally replace purchase buttons", admin: true, body: updateProductSchema, params: idParams, example: { purchaseLinks: purchaseLinksExample } }),
};
