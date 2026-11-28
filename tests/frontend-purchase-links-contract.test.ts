import { expect, it } from "vitest";
import { publicProductResponse, publicProductsResponse } from "../lib/catalog-response";
const product = { id: "p1", slug: "sample", title: "Sample", type: "CUSTOM_FORM", price: 10000, features: [], fields: [] };
it("keeps old catalog responses compatible but rejects malformed purchase links", () => {
  expect(publicProductResponse({ product }).product.id).toBe("p1");
  const links = [{ title: "Guide", url: "https://example.com/guide" }];
  expect(publicProductResponse({ product: { ...product, purchaseLinks: links } }).product.purchaseLinks).toEqual(links);
  for (const purchaseLinks of [null, {}, [{ title: "Guide", url: "javascript:alert(1)" }], [{ title: "Guide" }]]) {
    expect(() => publicProductResponse({ product: { ...product, purchaseLinks } })).toThrow();
    expect(() => publicProductsResponse({ products: [{ ...product, purchaseLinks }] })).toThrow();
  }
});
