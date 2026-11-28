import { expectTypeOf, it } from "vitest";
import type { CreateAdminProductRequest, UpdateAdminProductRequest, ProductPurchaseLink } from "../types/api";

it("infers precise link and request types from the runtime schema", () => {
  expectTypeOf<ProductPurchaseLink>().toEqualTypeOf<{ title: string; url: string }>();
  expectTypeOf<CreateAdminProductRequest["purchaseLinks"]>().toEqualTypeOf<ProductPurchaseLink[] | undefined>();
  expectTypeOf<UpdateAdminProductRequest["purchaseLinks"]>().toEqualTypeOf<ProductPurchaseLink[] | undefined>();
  // tsc must reject malformed DTOs; these assertions also catch accidental any inference.
  // @ts-expect-error A URL is required.
  const missingUrl: ProductPurchaseLink = { title: "Guide" };
  // @ts-expect-error Link titles are strings, not numbers.
  const invalidTitle: UpdateAdminProductRequest = { purchaseLinks: [{ title: 12, url: "https://example.com" }] };
  void missingUrl;
  void invalidTitle;
});
