// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { AdminProductFormClient } from "../app/admin/products/new/product-form-client";
import { StorefrontClient } from "../components/store/storefront-client";

const state = vi.hoisted(() => ({
  search: "edit=p1&product=sample", user: { id: "u1", role: "USER", wallet: { balance: 10000 } } as object | null,
  links: [{ title: "آموزش و راهنما", url: "https://example.com/guide" }, { title: "پیش‌نیازها", url: "https://example.com/requirements" }],
  update: vi.fn(), create: vi.fn(), push: vi.fn(), refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.search), useRouter: () => ({ push: state.push, refresh: state.refresh }), usePathname: () => "/admin/products/new" }));
vi.mock("../lib/use-current-user", () => ({ useCurrentUser: () => ({ user: state.user, loading: false, refresh: state.refresh }), dashboardPath: () => "/dashboard" }));
vi.mock("../lib/use-pricing", () => ({ usePricingPreview: () => ({ input: { priceCurrency: "TOMAN", basePrice: "10000", profit: "0" }, pricing: { unitPrice: 10000, baseToman: 10000, profitToman: 0, exchangeRate: { source: "DEFAULT", status: "DEFAULT", rateToman: 270000 } }, pending: false, error: "" }) }));
vi.mock("../lib/use-public-products", () => ({ usePublicProducts: () => ({ products: [product()], loading: false, error: "", replaceProduct: vi.fn() }) }));
vi.mock("../lib/api", async () => {
  const actual = await vi.importActual<typeof import("../lib/api")>("../lib/api");
  return { ...actual, api: {
    admin: { products: { list: async () => ({ products: [product()] }), update: state.update, create: state.create }, categories: { list: async () => ({ categories: [] }) }, deliveryPools: { list: async () => ({ pools: [] }) }, sharebox: { categories: async () => ({ data: { categories: [] } }) } },
    wallet: { get: async () => ({ wallet: { balance: 10000 } }) },
  } };
});
function product() { return { id: "p1", slug: "sample", title: "Sample product", type: "CUSTOM_FORM", price: 10000, priceCurrency: "TOMAN", basePrice: "10000", profitType: "TOMAN", profitValue: "0", sortOrder: 0, isActive: true, fields: [], features: [], purchaseLinks: state.links }; }
beforeEach(() => { vi.clearAllMocks(); state.search = "edit=p1&product=sample"; state.user = { id: "u1", role: "USER", wallet: { balance: 10000 } }; state.links = [{ title: "آموزش و راهنما", url: "https://example.com/guide" }, { title: "پیش‌نیازها", url: "https://example.com/requirements" }]; });
afterEach(cleanup);

it("loads, edits, reorders and saves purchase buttons through the product form", async () => {
  render(createElement(AdminProductFormClient));
  const firstTitle = await screen.findByLabelText("عنوان دکمه 1");
  expect((firstTitle as HTMLInputElement).value).toBe("آموزش و راهنما");
  fireEvent.change(firstTitle, { target: { value: "راهنمای خرید" } });
  fireEvent.click(screen.getByRole("button", { name: "انتقال دکمه 2 به بالا" }));
  fireEvent.click(screen.getByRole("button", { name: "افزودن دکمه" }));
  fireEvent.change(screen.getByLabelText("عنوان دکمه 3"), { target: { value: "اطلاعات لازم" } });
  fireEvent.change(screen.getByLabelText("لینک دکمه 3"), { target: { value: "https://example.com/info" } });
  fireEvent.click(screen.getByRole("button", { name: "ذخیره تغییرات" }));
  await waitFor(() => expect(state.update).toHaveBeenCalledWith("p1", expect.objectContaining({ purchaseLinks: [state.links[1], { ...state.links[0], title: "راهنمای خرید" }, { title: "اطلاعات لازم", url: "https://example.com/info" }] })));
});

it("renders safe links directly below payment methods without submitting checkout", async () => {
  const { container } = render(createElement(StorefrontClient));
  const guide = await screen.findByRole("link", { name: /آموزش و راهنما/ });
  expect(guide.getAttribute("href")).toBe(state.links[0].url);
  expect(guide.getAttribute("target")).toBe("_blank");
  expect(guide.getAttribute("rel")).toContain("noopener");
  const payment = container.querySelector('input[name="paymentMethod"]')!.closest("fieldset")!;
  expect(payment.nextElementSibling!.contains(guide)).toBe(true);
  expect(screen.getByRole("link", { name: /پیش‌نیازها/ })).toBeTruthy();
});

it("allows reading guidance before login", async () => {
  state.user = null;
  render(createElement(StorefrontClient));
  expect(await screen.findByRole("link", { name: /آموزش و راهنما/ })).toBeTruthy();
});
it("removes all buttons explicitly and preserves other product settings", async () => {
  render(createElement(AdminProductFormClient));
  await screen.findByLabelText("عنوان دکمه 1");
  fireEvent.click(screen.getByRole("button", { name: "حذف دکمه 2" }));
  fireEvent.click(screen.getByRole("button", { name: "حذف دکمه 1" }));
  fireEvent.click(screen.getByRole("button", { name: "ذخیره تغییرات" }));
  await waitFor(() => expect(state.update).toHaveBeenCalledWith("p1", expect.objectContaining({ title: "Sample product", purchaseLinks: [] })));
});
it("refuses unsafe URLs and keeps the editor available for correction", async () => {
  render(createElement(AdminProductFormClient));
  const input = await screen.findByLabelText("لینک دکمه 1");
  fireEvent.change(input, { target: { value: "javascript:alert(1)" } });
  fireEvent.click(screen.getByRole("button", { name: "ذخیره تغییرات" }));
  expect(state.update).not.toHaveBeenCalled();
  expect(screen.getByText(/عنوان و لینک دکمه 1 را بررسی کنید/)).toBeTruthy();
  fireEvent.change(input, { target: { value: "https://example.com/fixed" } });
  fireEvent.click(screen.getByRole("button", { name: "ذخیره تغییرات" }));
  await waitFor(() => expect(state.update).toHaveBeenCalledOnce());
});
it("does not show an empty guidance block or unsafe response URLs", async () => {
  state.links = [];
  const view = render(createElement(StorefrontClient));
  expect(screen.queryByRole("navigation", { name: "راهنمای پیش از خرید" })).toBeNull();
  state.links = [{ title: "Unsafe", url: "javascript:alert(1)" }];
  view.rerender(createElement(StorefrontClient));
  expect(screen.queryByRole("link", { name: /Unsafe/ })).toBeNull();
});
