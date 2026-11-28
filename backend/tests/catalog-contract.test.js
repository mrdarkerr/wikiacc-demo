import { afterAll, beforeAll, expect, it } from "vitest";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { createTestDatabase } from "./helpers/database.js";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "catalog-contract-test-secret-only";
const db = createTestDatabase("catalog-contract");
let app, cookie, spec;
beforeAll(async () => {
  const { buildApp } = await import("../src/app.js");
  app = await buildApp({ prisma: db.prisma, logger: false, enableJibitReconciliation: false });
  await app.ready();
  const admin = await db.prisma.user.create({ data: { name: "Contract admin", role: "ADMIN" } });
  cookie = `wikiacc_session=${app.jwt.sign({ id: admin.id, role: "ADMIN" })}`;
  spec = app.swagger();
});
afterAll(async () => { await app?.close(); await db.close(); });
const ajv = new Ajv({ strict: false });
addFormats(ajv);
function validate(schema, payload) {
  const check = ajv.compile(schema);
  expect(check(payload), JSON.stringify(check.errors)).toBe(true);
}
it("documents purchase links on every affected endpoint with executable request/response examples", async () => {
  const operations = [
    ["/api/v1/products", "get"], ["/api/v1/products/{slug}", "get"],
    ["/api/v1/admin/products", "get"], ["/api/v1/admin/products", "post"], ["/api/v1/admin/products/{id}", "patch"],
  ];
  for (const [path, method] of operations) {
    const operation = spec.paths[path][method];
    expect(operation.operationId).toBeTruthy();
    const success = operation.responses[method === "post" ? "201" : "200"].content["application/json"].schema;
    const props = success.properties.data.properties;
    const product = props.product ?? props.products.items;
    expect(product.properties.purchaseLinks.maxItems).toBe(10);
    expect(product.required).toContain("purchaseLinks");
    expect(success.example).toBeTruthy();
    validate(success, success.example);
    for (const status of path.includes("admin") ? [400, 401, 403, 429, 500] : [400, 429, 500]) {
      const error = operation.responses[status].content["application/json"].schema;
      validate(error, error.example);
    }
  }
  const operation = spec.paths["/api/v1/admin/products"].post;
  const bodySchema = operation.requestBody.content["application/json"].schema;
  expect(bodySchema.example.purchaseLinks).toHaveLength(2);
  validate(bodySchema, bodySchema.example);
  const response = await app.inject({ method: "POST", url: "/api/v1/admin/products", headers: { cookie }, payload: bodySchema.example });
  expect(response.statusCode).toBe(201);
  validate(operation.responses[201].content["application/json"].schema, response.json());
  const product = response.json().data.product;
  const publicResult = await app.inject({ url: `/api/v1/products/${product.slug}` });
  validate(spec.paths["/api/v1/products/{slug}"].get.responses[200].content["application/json"].schema, publicResult.json());
  expect(publicResult.json().data.product.purchaseLinks).toEqual(bodySchema.example.purchaseLinks);
  expect(publicResult.json().data.product).not.toHaveProperty("basePrice");
  const patchSchema = spec.paths["/api/v1/admin/products/{id}"].patch.requestBody.content["application/json"].schema;
  expect(patchSchema.properties.purchaseLinks).not.toHaveProperty("default");
  const changed = await app.inject({ method: "PATCH", url: `/api/v1/admin/products/${product.id}`, headers: { cookie }, payload: { title: "Contract renamed" } });
  expect(changed.statusCode).toBe(200);
  expect(changed.json().data.product.purchaseLinks).toEqual(product.purchaseLinks);
});
