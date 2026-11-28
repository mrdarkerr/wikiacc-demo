import { purchaseLinksSchema } from "../backend/src/modules/catalog/purchase-links.js";
import { ApiError } from "./api-error";
import type { Product } from "../types/api";

function isProduct(value: unknown): value is Product {
  if (!value || typeof value !== "object") return false;
  const product = value as Record<string, unknown>;
  return typeof product.id === "string" && typeof product.slug === "string" && typeof product.title === "string"
    && ["INSTANT_DELIVERY", "CUSTOM_FORM", "SHAREBOX", "SUPERIP_WALLET"].includes(String(product.type))
    && Number.isInteger(product.price) && typeof product.price === "number" && product.price >= 0 && product.price <= 2147483647
    && (product.superipMinAmount === undefined || (typeof product.superipMinAmount === "number" && Number.isInteger(product.superipMinAmount) && product.superipMinAmount >= 1000 && product.superipMinAmount <= 200000000))
    && (product.purchaseLinks === undefined || purchaseLinksSchema.safeParse(product.purchaseLinks).success)
    && Array.isArray(product.fields) && Array.isArray(product.features);
}
function invalid(): never { throw new ApiError(502, "قیمت محصولات دریافت نشد؛ دوباره تلاش کنید.", { error: { code: "API_INVALID_RESPONSE", message: "قیمت محصولات دریافت نشد؛ دوباره تلاش کنید." } }); }
export function publicProductsResponse(value: unknown): { products: Product[] } {
  if (!value || typeof value !== "object" || !("products" in value) || !Array.isArray(value.products) || !value.products.every(isProduct)) return invalid();
  return { products: value.products };
}
export function publicProductResponse(value: unknown): { product: Product } {
  if (!value || typeof value !== "object" || !("product" in value) || !isProduct(value.product)) return invalid();
  return { product: value.product };
}
