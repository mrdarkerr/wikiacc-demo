"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Loader2,
  ReceiptText,
  ShieldCheck,
  ShoppingCart,
  WalletCards,
} from "lucide-react";

import { ProductPurchaseLinks } from "./product-purchase-links";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { OtpAuthForm } from "@/components/auth/otp-auth-form";
import { SuperipOrderStatus } from "@/components/superip-order-status";
import { DeliveryContentList } from "@/components/order-delivery-content";
import { itemDeliveryContents } from "@/lib/sharebox";
import { api, ApiError } from "@/lib/api";
import { checkoutPriceChange, checkoutWalletBalance } from "@/lib/checkout";
import { usePublicProducts } from "@/lib/use-public-products";
import { walletCreditInput, orderNeedsFulfillmentPolling as orderNeedsShareBoxPolling } from "@/lib/superip";
import { dashboardPath, useCurrentUser } from "@/lib/use-current-user";
import type {
  Order,
  OrderDelivery,
  PaymentMethod,
  Product,
  ProductField,
} from "@/types/api";

type FieldValues = Record<string, string>;

function formatCurrency(amount: number) {
  return `${new Intl.NumberFormat("fa-IR").format(amount)} تومان`;
}

function orderCode(order: Order) {
  return `WKA-${order.id.slice(-6).toUpperCase()}`;
}

function deliveryMessages(order: Order) {
  return order.items.flatMap(itemDeliveryContents);
}

function productTypeLabel(product: Product) {
  if (product.type === "SUPERIP_WALLET") return "شارژ کیف پول نمایندگی";
  if (product.type === "SHAREBOX") return "لایسنس شیر‌باکس";
  if (product.type === "INSTANT_DELIVERY") return "تحویل فوری";
  return "سفارش اختصاصی";
}

function fieldInputType(type: ProductField["type"]) {
  if (type === "EMAIL") {
    return "email";
  }

  if (type === "PHONE") {
    return "tel";
  }

  return "text";
}

function optionLabel(option: unknown) {
  if (typeof option === "string" || typeof option === "number") {
    return String(option);
  }

  if (option && typeof option === "object") {
    const record = option as Record<string, unknown>;
    if (typeof record.label === "string") {
      return record.label;
    }

    if (typeof record.value === "string" || typeof record.value === "number") {
      return String(record.value);
    }
  }

  return "";
}

function fieldOptions(optionsJson?: string | null) {
  if (!optionsJson) {
    return [];
  }

  try {
    const parsed = JSON.parse(optionsJson) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.map(optionLabel).filter(Boolean);
    }
  } catch {
    return optionsJson
      .split(/[\n,]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

function apiErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) {
    return "ثبت سفارش انجام نشد.";
  }

  const code = error.payload?.error?.code;
  if (code === "SUPERIP_BELOW_MINIMUM") return "مبلغ شارژ از حداقل این محصول کمتر است؛ صفحه را تازه‌سازی و مبلغ را اصلاح کنید.";
  if (code?.startsWith("SUPERIP_")) return "شارژ سوپر ایپی در دسترس نیست یا اطلاعات ورودی معتبر نیست؛ نام کاربری و مبلغ را بررسی کنید.";
  if (code === "PRICE_CHANGED") return "قیمت محصول تغییر کرده است؛ قیمت تازه را بررسی و خرید را دوباره تأیید کنید.";
  if (code === "PRICING_AMOUNT_TOO_LARGE") return "مبلغ این خرید از محدودهٔ مجاز بیشتر است؛ تعداد را کاهش دهید.";
  if (code === "PAYMENT_AMOUNT_INVALID") return "پرداخت مستقیم برای این مبلغ ممکن نیست؛ از کیف پول استفاده کنید یا با پشتیبانی تماس بگیرید.";
  if (code === "VALIDATION_ERROR") return "تعداد و اطلاعات ضروری سفارش را بررسی کنید.";

  if (error.status === 401) {
    return "برای ثبت سفارش ابتدا وارد حساب کاربری شوید.";
  }

  if (code === "INSUFFICIENT_WALLET_BALANCE") {
    return "موجودی کیف پول برای این خرید کافی نیست.";
  }

  if (code === "OUT_OF_STOCK") {
    return "موجودی تحویل فوری این محصول تمام شده است.";
  }

  if (code === "PRODUCT_NOT_FOUND") {
    return "این محصول دیگر فعال نیست.";
  }

  if (
    code === "SHAREBOX_CATEGORY_MISSING" ||
    code === "SHAREBOX_DISABLED" ||
    code === "SHAREBOX_NOT_CONFIGURED" ||
    code === "SHAREBOX_UNAVAILABLE" ||
    code === "SHAREBOX_REQUEST_FAILED"
  ) {
    return "صدور لایسنس شیر‌باکس موقتاً در دسترس نیست. کمی بعد دوباره تلاش کنید.";
  }

  if (code === "SHAREBOX_CUSTOMER_DETAILS_REQUIRED") {
    return "برای صدور لایسنس، نام و شماره موبایل حساب کاربری باید کامل باشد.";
  }

  if (code === "TOO_MANY_PENDING_PAYMENTS") {
    return "چند پرداخت مستقیم شما هنوز تعیین تکلیف نشده است؛ ابتدا وضعیت سفارش‌های قبلی را بررسی کنید.";
  }

  if (
    code === "JIBIT_NOT_CONFIGURED" ||
    code === "JIBIT_REQUEST_FAILED" ||
    code === "JIBIT_UNAVAILABLE"
  ) {
    return "در حال حاضر اتصال به درگاه جیبیت ممکن نیست. کمی بعد دوباره تلاش کنید.";
  }

  return error.message;
}

export function StorefrontClient() {
  const searchParams = useSearchParams();
  const { loading: authLoading, refresh: refreshUser, user } = useCurrentUser();
  const requestedProduct = searchParams.get("product") ?? "";
  const { products, loading, error: loadError, replaceProduct } = usePublicProducts();
  const [fieldValues, setFieldValues] = useState<FieldValues>({});
  const [quantity, setQuantity] = useState(1);
  const [resellerUsername, setResellerUsername] = useState("");
  const [creditAmount, setCreditAmount] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("JIBIT");
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [priceNotice, setPriceNotice] = useState("");
  const [walletStatus, setWalletStatus] = useState<{ loading: boolean; balance: number | null } | null>(null);
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [fulfillmentPollCount, setFulfillmentPollCount] = useState(0);
  const [fulfillmentRefreshError, setFulfillmentRefreshError] = useState("");
  const submitLock = useRef(false);
  const walletEpoch = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const selectedProduct = useMemo(
    () => products.find((product) => product.slug === requestedProduct || product.id === requestedProduct) ?? null,
    [products, requestedProduct],
  );

  const orderDeliveries = useMemo(
    () => (createdOrder ? deliveryMessages(createdOrder) : []),
    [createdOrder],
  );

  useEffect(() => {
    if (
      !createdOrder ||
      !orderNeedsShareBoxPolling(createdOrder) ||
      fulfillmentPollCount >= 12
    ) {
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      api.orders
        .get(createdOrder.id)
        .then((result) => {
          if (!active) return;
          setCreatedOrder(result.order);
          setFulfillmentRefreshError("");
        })
        .catch(() => {
          if (active) {
            setFulfillmentRefreshError(
              "تازه‌سازی خودکار وضعیت تحویل کامل نشد؛ سفارش شما ثبت شده است.",
            );
          }
        })
        .finally(() => {
          if (active) setFulfillmentPollCount((count) => count + 1);
        });
    }, 5000);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [createdOrder, fulfillmentPollCount]);

  const availableDeliveryItems = selectedProduct?.deliveryPool?._count?.items;
  const isUnavailable =
    selectedProduct?.type === "INSTANT_DELIVERY" &&
    Boolean(selectedProduct.deliveryPool) &&
    availableDeliveryItems === 0;
  const hasInsufficientDeliveryStock =
    selectedProduct?.type === "INSTANT_DELIVERY" &&
    typeof availableDeliveryItems === "number" &&
    availableDeliveryItems > 0 &&
    quantity > availableDeliveryItems;
  const isWalletCredit = selectedProduct?.type === "SUPERIP_WALLET";
  const creditMinimum = selectedProduct?.superipMinAmount ?? 1000;
  const creditValue = creditAmount ?? String(creditMinimum);
  const creditInput = walletCreditInput(resellerUsername, creditValue, creditMinimum);
  const totalAmount = isWalletCredit ? (walletCreditInput("preview", creditValue, creditMinimum)?.amount ?? 0) : selectedProduct ? selectedProduct.price * quantity : 0;

  function updateFieldValue(key: string, value: string) {
    setFieldValues((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedProduct || submitLock.current) {
      return;
    }

    if (isUnavailable) {
      setSubmitError("این محصول ناموجود است و در حال حاضر امکان خرید آن وجود ندارد.");
      return;
    }

    if (hasInsufficientDeliveryStock) {
      setSubmitError("موجودی تحویل برای تعداد انتخاب‌شده کافی نیست.");
      return;
    }

    if (isWalletCredit && !creditInput) { setSubmitError(`نام کاربری انگلیسی و مبلغ صحیح از ${formatCurrency(creditMinimum)} تا ۲۰۰٬۰۰۰٬۰۰۰ تومان وارد کنید.`); return; }
    const normalizedQuantity = isWalletCredit ? 1 : Math.min(10, Math.max(1, quantity || 1));
    const values =
      selectedProduct.type === "CUSTOM_FORM"
        ? Object.fromEntries(
            selectedProduct.fields.map((field) => [
              field.key,
              fieldValues[field.key]?.trim() ?? "",
            ]),
          )
        : undefined;

    const missingRequired = selectedProduct.fields.filter(
      (field) => field.required && !values?.[field.key],
    );

    if (selectedProduct.type === "CUSTOM_FORM" && missingRequired.length > 0) {
      setSubmitError("فیلدهای ضروری را تکمیل کنید.");
      return;
    }

    submitLock.current = true;
    setSubmitting(true);
    setSubmitError("");
    setCreatedOrder(null);
    setFulfillmentPollCount(0);
    setFulfillmentRefreshError("");

    try {
      const latest = (await api.catalog.product(selectedProduct.slug)).product;
      if (!mounted.current) return;
      replaceProduct(latest);
      if (isWalletCredit && creditInput && creditInput.amount < (latest.superipMinAmount ?? 1000)) {
        setPriceNotice(`حداقل مبلغ شارژ به ${formatCurrency(latest.superipMinAmount ?? 1000)} تغییر کرده است. مبلغ را بررسی کنید؛ هیچ پرداختی انجام نشده است.`);
        return;
      }
      if (latest.type !== selectedProduct.type || (!isWalletCredit && latest.price !== selectedProduct.price)) {
        setPriceNotice(`قیمت واحد از ${isWalletCredit ? "مبلغ دلخواه" : formatCurrency(selectedProduct.price)} به ${formatCurrency(latest.price)} تغییر کرده است. مبلغ جدید را بررسی و دوباره تأیید کنید؛ هیچ پرداختی انجام نشده است.`);
        return;
      }
      const result = await api.orders.create({
        productId: selectedProduct.id,
        expectedUnitPrice: isWalletCredit ? totalAmount : selectedProduct.price,
        ...(isWalletCredit && creditInput ? {superip: creditInput} : {}),
        quantity: normalizedQuantity,
        paymentMethod,
        ...(values ? { fieldValues: values } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      if (!mounted.current) return;
      setPriceNotice("");

      if (result.payment) {
        window.location.assign(result.payment.redirectUrl);
        return;
      }
      setCreatedOrder(result.order);
      if (paymentMethod === "WALLET") {
        // Refresh the server balance independently of the successful order.
        // A failed balance read must not suggest retrying the purchase.
        const epoch = ++walletEpoch.current;
        setWalletStatus({ loading: true, balance: null });
        void api.wallet.summary().then((summary) => {
          if (mounted.current && epoch === walletEpoch.current) setWalletStatus({ loading: false, balance: checkoutWalletBalance(summary) });
        }).catch(() => {
          if (mounted.current && epoch === walletEpoch.current) setWalletStatus({ loading: false, balance: null });
        });
      }
    } catch (error) {
      if (!mounted.current) return;
      const changedPrice = checkoutPriceChange(error);
      if (changedPrice !== null) {
        replaceProduct({ ...selectedProduct, price: changedPrice });
        setPriceNotice(`قیمت واحد اکنون ${formatCurrency(changedPrice)} است. مبلغ جدید را بررسی و دوباره تأیید کنید؛ هنوز سفارش یا پرداختی ثبت نشده است.`);
        return;
      }
      setSubmitError(apiErrorMessage(error));
    } finally {
      submitLock.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-muted/30 text-foreground" dir="rtl">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link className="inline-flex items-center gap-3" href="/">
            <Image
              alt="ویکی اکانت"
              className="size-9 rounded-md object-contain"
              height={36}
              src="/wiki-high-resolution-logo-transparent.png"
              width={36}
            />
            <span className="font-bold">ویکی اکانت</span>
          </Link>
          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href="/orders">
                <ClipboardList className="size-4" />
                سفارش‌ها
              </Link>
            </Button>
            {authLoading ? (
              <div
                aria-hidden="true"
                className="h-9 w-16 animate-pulse rounded-md bg-muted"
              />
            ) : (
              <Button asChild size="sm">
                <Link href={user ? dashboardPath(user) : "/login"}>
                  {user ? "داشبورد" : "ورود"}
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <ReceiptText className="size-6" />
              صورت‌حساب
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              جزئیات محصول را بررسی کنید و روش پرداخت را انتخاب کنید.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href="/wallet">
              <WalletCards className="size-4" />
              کیف پول
            </Link>
          </Button>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
          <section className="space-y-4">
            {loading ? (
              <Card className="min-h-72 animate-pulse space-y-5 p-6">
                <div className="h-6 w-40 rounded-full bg-muted" />
                <div className="space-y-3">
                  <div className="h-4 w-full rounded-full bg-muted" />
                  <div className="h-4 w-3/4 rounded-full bg-muted" />
                </div>
                <div className="space-y-3 pt-3">
                  {Array.from({ length: 3 }).map((_, index) => (
                    <div className="flex items-center gap-2" key={index}>
                      <div className="size-5 rounded-full bg-muted" />
                      <div className="h-4 w-36 rounded-full bg-muted" />
                    </div>
                  ))}
                </div>
              </Card>
            ) : loadError ? (
              <Card className="flex items-center gap-2 border-rose-200 bg-rose-50 p-5 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
                <AlertCircle className="size-4" />
                {loadError}
              </Card>
            ) : selectedProduct ? (
              <Card className="overflow-hidden">
                <div className="border-b border-border bg-muted/30 p-6">
                  <p className="text-xs font-medium text-muted-foreground">محصول انتخاب‌شده</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <h2 className="text-2xl font-bold">{selectedProduct.title}</h2>
                    <span className="rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
                      {productTypeLabel(selectedProduct)}
                    </span>
                    {isUnavailable ? (
                      <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
                        ناموجود
                      </span>
                    ) : null}
                  </div>
                  {selectedProduct.description ? (
                    <p className="mt-3 max-w-2xl whitespace-pre-line text-sm/7 text-muted-foreground">
                      {selectedProduct.description}
                    </p>
                  ) : null}
                </div>
                <div className="p-6">
                  {selectedProduct.features?.length ? (
                    <div>
                      <h3 className="text-sm font-bold">ویژگی‌های محصول</h3>
                      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                        {selectedProduct.features.map((feature) => (
                          <li className="flex items-center gap-2 text-sm" key={feature.id}>
                            <CheckCircle className="size-4 shrink-0 text-emerald-500" />
                            {feature.title}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-t border-border pt-5">
                    <div>
                      <p className="text-xs text-muted-foreground">قیمت واحد</p>
                      <p className="mt-1 text-xl font-bold">{isWalletCredit ? "مبلغ دلخواه" : formatCurrency(selectedProduct.price)}</p>
                      {isWalletCredit && <p className="mt-2 text-sm">حداقل مبلغ شارژ: {formatCurrency(creditMinimum)}</p>}
                    </div>
                    <Button asChild variant="outline">
                      <Link href="/#services">
                        <ArrowRight className="size-4" />
                        انتخاب محصول دیگر
                      </Link>
                    </Button>
                  </div>
                </div>
              </Card>
            ) : (
              <Card className="p-6 text-center">
                <AlertCircle className="mx-auto size-8 text-muted-foreground" />
                <h2 className="mt-3 font-bold">محصول انتخاب‌شده پیدا نشد</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  ممکن است محصول غیرفعال شده باشد یا لینکی که باز کرده‌اید کامل نباشد.
                </p>
                <Button asChild className="mt-5">
                  <Link href="/#services">بازگشت به محصولات</Link>
                </Button>
              </Card>
            )}
          </section>

          <Card className="lg:sticky lg:top-6">
            {authLoading ? (
              <div className="space-y-4 p-5">
                <div className="h-6 w-40 animate-pulse rounded-full bg-muted" />
                <div className="h-20 animate-pulse rounded-md bg-muted" />
                <div className="h-10 animate-pulse rounded-md bg-muted" />
              </div>
            ) : isUnavailable ? (
              <div className="p-5">
                <div className="rounded-md border border-rose-200 bg-rose-50 p-4 text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="mt-0.5 size-5 shrink-0" />
                    <div>
                      <h2 className="font-bold">ناموجود</h2>
                      <p className="mt-1 text-sm/6">
                        موجودی تحویل این محصول تمام شده است. تا زمان شارژ مجدد، امکان ثبت و پرداخت سفارش وجود ندارد.
                      </p>
                    </div>
                  </div>
                </div>
                <Button asChild className="mt-4 w-full" variant="outline">
                  <Link href="/#services">انتخاب محصول دیگر</Link>
                </Button>
              </div>
            ) : !user ? (
              <div className="p-5">
                <div className="mb-5 rounded-md border border-primary/20 bg-primary/5 p-4">
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
                    <div>
                      <h2 className="font-bold">یک قدم تا نهایی کردن خرید</h2>
                      <p className="mt-1 text-sm/6 text-muted-foreground">
                        نام و شماره موبایل را وارد کنید. اگر حساب دارید وارد می‌شوید و اگر ندارید همان‌جا حساب شما ساخته می‌شود.
                      </p>
                    </div>
                  </div>
                </div>
                {selectedProduct?.purchaseLinks?.length ? (
                  <div className="mb-5"><ProductPurchaseLinks links={selectedProduct.purchaseLinks} /></div>
                ) : null}
                <OtpAuthForm
                  mode="checkout"
                  onAuthenticated={async () => {
                    await refreshUser();
                  }}
                />
                <p className="mt-4 text-center text-xs text-muted-foreground">
                  محصول انتخاب‌شده حفظ می‌شود و بعد از تأیید، همین صورت‌حساب نمایش داده خواهد شد.
                </p>
              </div>
            ) : (
              <form className="space-y-5 p-5" onSubmit={handleSubmit}>
              <fieldset disabled={submitting} className="space-y-5">
              <div>
                <h2 className="text-base font-bold">جزئیات صورت‌حساب</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {selectedProduct
                    ? selectedProduct.title
                    : loading ? "در حال آماده‌سازی..." : "محصولی انتخاب نشده است."}
                </p>
              </div>

              {selectedProduct ? (
                <>
                  {isWalletCredit && <div className="space-y-4 rounded-md border border-primary/30 p-4">
                    <label className="block text-sm">نام کاربری نمایندگی سوپر ایپی<Input className="mt-2" dir="ltr" required value={resellerUsername} maxLength={64} pattern="[A-Za-z0-9][A-Za-z0-9_.\-]{2,63}" onChange={event=>setResellerUsername(event.target.value)} /></label>
                    <label className="block text-sm">مبلغ شارژ (تومان)<Input className="mt-2" dir="ltr" inputMode="numeric" required value={creditValue} onChange={event=>setCreditAmount(event.target.value)} /></label>
                    <p className="text-sm">حداقل مبلغ شارژ: {formatCurrency(creditMinimum)}</p>
                    <p className="text-xs text-muted-foreground">همین مبلغ پس از پرداخت به کیف پول این نام کاربری اضافه می‌شود. نام کاربری را دقیق بررسی کنید؛ شارژ انجام‌شده قابل بازگشت خودکار نیست.</p>
                  </div>}
                  <div className="rounded-md border border-border bg-muted/40 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm text-muted-foreground">مبلغ واحد</span>
                      <span className="font-medium">
                        {isWalletCredit ? "مبلغ دلخواه" : formatCurrency(selectedProduct.price)}
                      </span>
                    </div>
                    <div hidden={isWalletCredit} className="mt-3 flex items-center justify-between gap-3">
                      <label className="text-sm text-muted-foreground" htmlFor="quantity">
                        تعداد
                      </label>
                      <Input
                        className="h-9 w-24 text-center"
                        id="quantity"
                        max={
                          typeof availableDeliveryItems === "number"
                            ? Math.min(10, availableDeliveryItems)
                            : 10
                        }
                        min={1}
                        type="number"
                        disabled={isWalletCredit}
                        value={isWalletCredit ? 1 : quantity}
                        onChange={(event) =>
                          setQuantity(Number.parseInt(event.target.value, 10) || 1)
                        }
                      />
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
                      <span className="text-sm text-muted-foreground">جمع کل</span>
                      <span className="text-lg font-bold">
                        {formatCurrency(totalAmount)}
                      </span>
                    </div>
                  </div>

                  <fieldset className="space-y-3">
                    <legend className="text-sm font-medium">روش پرداخت</legend>
                    <label
                      className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors ${
                        paymentMethod === "JIBIT"
                          ? "border-primary bg-primary/5"
                          : "border-border"
                      }`}
                    >
                      <input
                        checked={paymentMethod === "JIBIT"}
                        className="mt-1"
                        name="paymentMethod"
                        type="radio"
                        value="JIBIT"
                        onChange={() => setPaymentMethod("JIBIT")}
                      />
                      <CreditCard className="mt-0.5 size-5 shrink-0 text-primary" />
                      <span>
                        <span className="block text-sm font-bold">پرداخت مستقیم با جیبیت</span>
                        <span className="mt-1 block text-xs/5 text-muted-foreground">
                          انتقال امن به درگاه بانکی و تحویل پس از تأیید پرداخت
                        </span>
                      </span>
                    </label>
                    <label
                      className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors ${
                        paymentMethod === "WALLET"
                          ? "border-primary bg-primary/5"
                          : "border-border"
                      }`}
                    >
                      <input
                        checked={paymentMethod === "WALLET"}
                        className="mt-1"
                        name="paymentMethod"
                        type="radio"
                        value="WALLET"
                        onChange={() => setPaymentMethod("WALLET")}
                      />
                      <WalletCards className="mt-0.5 size-5 shrink-0 text-primary" />
                      <span>
                        <span className="block text-sm font-bold">پرداخت از کیف پول</span>
                        <span className="mt-1 block text-xs/5 text-muted-foreground">
                          موجودی فعلی: {walletStatus?.loading ? "در حال تازه‌سازی..." : walletStatus && walletStatus.balance === null ? "دریافت موجودی به‌روز انجام نشد" : formatCurrency(walletStatus?.balance ?? user.wallet?.balance ?? 0)}
                        </span>
                      </span>
                    </label>
                  </fieldset>

                  <ProductPurchaseLinks links={selectedProduct.purchaseLinks} />

                  {hasInsufficientDeliveryStock ? (
                    <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                      <AlertCircle className="mt-0.5 size-4 shrink-0" />
                      <span>موجودی تحویل برای تعداد انتخاب‌شده کافی نیست.</span>
                    </div>
                  ) : null}

                  {selectedProduct.type === "CUSTOM_FORM" ? (
                    <div className="space-y-4">
                      {selectedProduct.fields.map((field) => (
                        <ProductFieldInput
                          key={field.id}
                          field={field}
                          value={fieldValues[field.key] ?? ""}
                          onChange={(value) => updateFieldValue(field.key, value)}
                        />
                      ))}
                    </div>
                  ) : null}

                  <div className="space-y-2">
                    <label className="text-sm font-medium" htmlFor="note">
                      توضیحات
                    </label>
                    <textarea
                      className="min-h-24 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      id="note"
                      maxLength={1000}
                      placeholder="اختیاری"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                    />
                  </div>

                  {priceNotice ? <div role="status" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm leading-7 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">{priceNotice}</div> : null}

                  {submitError ? (
                    <div className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
                      <AlertCircle className="mt-0.5 size-4 shrink-0" />
                      <span>{submitError}</span>
                    </div>
                  ) : null}

                  {createdOrder ? (
                    <OrderResult
                      deliveries={orderDeliveries}
                      order={createdOrder}
                      refreshError={fulfillmentRefreshError}
                    />
                  ) : null}

                  <Button
                    className="w-full"
                    disabled={submitting || hasInsufficientDeliveryStock}
                    type="submit"
                  >
                    {submitting ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : paymentMethod === "JIBIT" ? (
                      <CreditCard className="size-4" />
                    ) : (
                      <ShoppingCart className="size-4" />
                    )}
                    {priceNotice ? "تأیید مبلغ جدید و ادامهٔ خرید" : paymentMethod === "JIBIT"
                      ? "پرداخت مستقیم با جیبیت"
                      : "ثبت و پرداخت از کیف پول"}
                  </Button>
                </>
              ) : (
                <div className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
                  از صفحهٔ اصلی محصول موردنظر را انتخاب کنید تا صورت‌حساب آن اینجا نمایش داده شود.
                </div>
              )}
              <p className="text-xs leading-6 text-muted-foreground">پیش از پرداخت، مبلغ با سرور بررسی می‌شود؛ مبلغ سفارش ثبت‌شده ثابت می‌ماند.</p>
              </fieldset>
              </form>
            )}
          </Card>
        </div>
      </div>
    </main>
  );
}

function ProductFieldInput({
  field,
  value,
  onChange,
}: {
  field: ProductField;
  value: string;
  onChange: (value: string) => void;
}) {
  const options = fieldOptions(field.optionsJson);

  return (
    <div className="space-y-2">
      <label className="text-sm font-medium" htmlFor={field.key}>
        {field.label}
        {field.required ? <span className="text-rose-500"> *</span> : null}
      </label>

      {field.type === "TEXTAREA" ? (
        <textarea
          className="min-h-24 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          id={field.key}
          maxLength={5000}
          required={field.required}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : field.type === "SELECT" ? (
        <Select
          className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          id={field.key}
          required={field.required}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">انتخاب کنید</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          id={field.key}
          maxLength={5000}
          required={field.required}
          type={fieldInputType(field.type)}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}

function OrderResult({
  order,
  deliveries,
  refreshError,
}: {
  order: Order;
  deliveries: OrderDelivery[];
  refreshError: string;
}) {
  const waitingForShareBox = orderNeedsShareBoxPolling(order);

  return (
    <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
      <div className="flex items-start gap-2">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            سفارش {orderCode(order)} ثبت و پرداخت شد.
          </p>
          <SuperipOrderStatus order={order} />
          {deliveries.length ? (
            <DeliveryContentList className="mt-3 text-foreground" deliveries={deliveries} />
          ) : waitingForShareBox ? (
            <p className="mt-1 text-emerald-700 dark:text-emerald-200">
              در حال تکمیل سفارش؛ وضعیت به‌صورت خودکار تازه می‌شود.
            </p>
          ) : (
            <p className="mt-1 text-emerald-700 dark:text-emerald-200">
              سفارش برای بررسی ادمین ارسال شد.
            </p>
          )}
          {deliveries.length && waitingForShareBox ? (
            <p className="mt-2 text-emerald-700 dark:text-emerald-200">
              تکمیل باقی سفارش ادامه دارد و وضعیت خودکار تازه می‌شود.
            </p>
          ) : null}
          {refreshError ? (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-200">
              {refreshError}
            </p>
          ) : null}
          <Button asChild className="mt-3" size="sm" variant="outline">
            <Link href="/orders">مشاهده سفارش‌ها</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
