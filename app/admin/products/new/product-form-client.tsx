"use client";
import { walletCreditInput } from "@/lib/superip";

import type { FormEvent, KeyboardEvent } from "react";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
  Zap,
} from "lucide-react";

import { productTypeLabel } from "@/components/admin/admin-formatters";
import { ProductAdminNav } from "@/components/admin/product-admin-nav";
import { AdminSection, AdminState } from "@/components/admin/admin-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";
import { profitInput, pricingError } from "@/lib/pricing";
import { usePricingPreview } from "@/lib/use-pricing";
import { ProductPurchaseLinksEditor } from "@/components/admin/product-purchase-links-editor";
import { purchaseLinksSchema } from "@/backend/src/modules/catalog/purchase-links.js";
import { ProductPricingSection } from "@/components/admin/product-pricing-section";
import { cn } from "@/lib/utils";
import type {
  AdminDeliveryPool,
  CreateAdminProductRequest,
  FieldType,
  AdminProduct as Product,
  PriceCurrency,
  ProductCategory,
  ProductPurchaseLink,
  ProductField,
  ProductType,
  ShareBoxCategory,
} from "@/types/api";

const fieldTypes: FieldType[] = ["TEXT", "EMAIL", "PHONE", "TEXTAREA", "SELECT"];

const fieldTypeLabels: Record<FieldType, string> = {
  EMAIL: "ایمیل",
  PHONE: "موبایل",
  SELECT: "انتخاب از گزینه ها",
  TEXT: "متن کوتاه",
  TEXTAREA: "متن بلند",
};

type ProductForm = {
  superipMinAmount: string;
  slug: string;
  title: string;
  description: string;
  type: ProductType;
  priceCurrency: PriceCurrency;
  basePrice: string;
  profit: string;
  categoryId: string;
  deliveryPoolId: string;
  shareboxCategoryId: string;
  isActive: boolean;
  sortOrder: string;
};

type FieldDraft = {
  id: string;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  options: string[];
  optionDraft: string;
};

type FeatureDraft = {
  id: string;
  title: string;
};

const initialProductForm: ProductForm = {
  superipMinAmount: "1000",
  categoryId: "",
  deliveryPoolId: "",
  shareboxCategoryId: "",
  description: "",
  isActive: true,
  priceCurrency: "TOMAN",
  basePrice: "",
  profit: "0",
  slug: "",
  sortOrder: "0",
  title: "",
  type: "CUSTOM_FORM",
};

function createDraftId() {
  return `field-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function createFeatureDraft(title = ""): FeatureDraft {
  return {
    id: `feature-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title,
  };
}

function optionalText(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function parseOptions(optionsJson?: string | null) {
  if (!optionsJson) return [];

  try {
    const parsed = JSON.parse(optionsJson) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .map((option) => String(option).trim())
        .filter(Boolean);
    }
  } catch {
    // Old values may have been saved as plain text.
  }

  return optionsJson
    .split(/\r?\n|,|،/)
    .map((option) => option.trim())
    .filter(Boolean);
}

function createFieldDraft(field?: ProductField): FieldDraft {
  return {
    id: field?.id ?? createDraftId(),
    key: field?.key ?? "",
    label: field?.label ?? "",
    optionDraft: "",
    options: parseOptions(field?.optionsJson),
    required: field?.required ?? false,
    type: field?.type ?? "TEXT",
  };
}

function normalizedFieldKey(key: string, index: number, usedKeys: Set<string>) {
  const rawKey = key.trim() || `field_${index + 1}`;
  const safeKey = rawKey.replace(/[^A-Za-z0-9_]/g, "_") || `field_${index + 1}`;
  let nextKey = safeKey;
  let suffix = 2;

  while (usedKeys.has(nextKey)) {
    nextKey = `${safeKey}_${suffix}`;
    suffix += 1;
  }

  usedKeys.add(nextKey);
  return nextKey;
}

function errorMessage(error: unknown) {
  if (!(error instanceof ApiError)) return "عملیات محصول انجام نشد.";
  const code = error.payload?.error?.code;
  const messages: Record<string, string> = {
    SHAREBOX_CATEGORY_NOT_FOUND: "دسته انتخاب‌شده دیگر در شیر‌باکس وجود ندارد.",
    SHAREBOX_CATEGORY_REQUIRED: "برای محصول شیر‌باکس یک دسته انتخاب کنید.",
    SHAREBOX_CREDENTIAL_REJECTED: "کلید ثبت‌شده شیر‌باکس پذیرفته نشد.",
    SHAREBOX_NOT_CONFIGURED: "اتصال شیر‌باکس کامل پیکربندی نشده است.",
    SHAREBOX_UPSTREAM_ERROR: "ارتباط با شیر‌باکس کامل نشد. دوباره تلاش کنید.",
  };
  return (code && messages[code]) || pricingError(error);
}

type ShareBoxCategoriesState =
  | "loading"
  | "ready"
  | "empty"
  | "unavailable"
  | "error";

function shareBoxCategoryError(error: unknown) {
  if (!(error instanceof ApiError)) {
    return {
      message: "دریافت دسته‌های شیر‌باکس انجام نشد.",
      state: "error" as const,
    };
  }

  const code = error.payload?.error?.code;
  if (
    code === "SHAREBOX_DISABLED" ||
    code === "SHAREBOX_CREDENTIAL_REJECTED" ||
    code === "SHAREBOX_NOT_CONFIGURED" ||
    code === "SHAREBOX_API_KEY_REQUIRED"
  ) {
    return {
      message: "اتصال شیر‌باکس فعال و آماده استفاده نیست.",
      state: "unavailable" as const,
    };
  }

  return {
    message:
      code === "SHAREBOX_UNAVAILABLE" ||
      code === "SHAREBOX_REQUEST_FAILED" ||
      code === "SHAREBOX_UPSTREAM_ERROR"
        ? "شیر‌باکس موقتاً در دسترس نیست. دوباره تلاش کنید."
        : error.message,
    state: "error" as const,
  };
}

export function AdminProductFormClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editProductId = searchParams.get("edit") ?? "";
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [pools, setPools] = useState<AdminDeliveryPool[]>([]);
  const [shareBoxCategories, setShareBoxCategories] = useState<ShareBoxCategory[]>([]);
  const [shareBoxCategoriesState, setShareBoxCategoriesState] =
    useState<ShareBoxCategoriesState>("loading");
  const [shareBoxCategoriesError, setShareBoxCategoriesError] = useState("");
  const [savedShareBoxCategory, setSavedShareBoxCategory] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [productForm, setProductForm] =
    useState<ProductForm>(initialProductForm);
  const [fieldDrafts, setFieldDrafts] = useState<FieldDraft[]>([
    createFieldDraft(),
  ]);
  const [featureDrafts, setFeatureDrafts] = useState<FeatureDraft[]>([
    createFeatureDraft(),
  ]);
  const [purchaseLinks, setPurchaseLinks] = useState<ProductPurchaseLink[]>([]);
  const [editingProductId, setEditingProductId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const isWalletCredit = productForm.type === "SUPERIP_WALLET";
  const preview = usePricingPreview(isWalletCredit ? {...productForm,priceCurrency:"TOMAN",basePrice:"0",profit:"0"} : productForm);


  function resetForm() {
    setProductForm(initialProductForm);
    setFieldDrafts([createFieldDraft()]);
    setFeatureDrafts([createFeatureDraft()]);
    setPurchaseLinks([]);
    setEditingProductId("");
    setSavedShareBoxCategory(null);
  }

  function populateProduct(product: Product) {
    setEditingProductId(product.id);
    setPurchaseLinks(product.purchaseLinks ?? []);
    setProductForm({
      superipMinAmount: String(product.superipMinAmount ?? 1000),
      categoryId: product.category?.id ?? "",
      deliveryPoolId: product.deliveryPool?.id ?? "",
      shareboxCategoryId: product.shareboxCategoryId ?? "",
      description: product.description ?? "",
      isActive: product.isActive,
      priceCurrency: product.priceCurrency,
      basePrice: product.basePrice ?? (product.priceCurrency === "TOMAN" ? String(product.price) : ""),
      profit: profitInput(product),
      slug: product.slug,
      sortOrder: String(product.sortOrder),
      title: product.title,
      type: product.type,
    });
    setSavedShareBoxCategory(
      product.shareboxCategoryId
        ? {
            id: product.shareboxCategoryId,
            name: product.shareboxCategoryName ?? "دسته ذخیره‌شده",
          }
        : null,
    );
    setFieldDrafts(
      product.fields.length
        ? product.fields.map(createFieldDraft)
        : [createFieldDraft()],
    );
    setFeatureDrafts(
      product.features?.length
        ? product.features.map((feature) => createFeatureDraft(feature.title))
        : [createFeatureDraft()],
    );
  }

  const loadShareBoxCategories = useCallback(async () => {
    setShareBoxCategoriesState("loading");
    setShareBoxCategoriesError("");

    try {
      const collected = new Map<string, ShareBoxCategory>();
      let page = 1;
      let totalPages = 1;

      do {
        const result = await api.admin.sharebox.categories({ page, perPage: 100 });
        result.data.categories.forEach((category) =>
          collected.set(category.id, category),
        );

        totalPages =
          result.meta?.totalPages ??
          (result.data.categories.length === 100 ? page + 1 : page);
        page += 1;
      } while (page <= totalPages);

      const nextCategories = Array.from(collected.values());
      setShareBoxCategories(nextCategories);
      setShareBoxCategoriesState(nextCategories.length ? "ready" : "empty");
    } catch (loadError) {
      const resolved = shareBoxCategoryError(loadError);
      setShareBoxCategoriesState(resolved.state);
      setShareBoxCategoriesError(resolved.message);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadShareBoxCategories();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadShareBoxCategories]);

  useEffect(() => {
    let active = true;

    async function loadData() {
      const [productsResult, categoriesResult, poolsResult] = await Promise.all([
        api.admin.products.list(),
        api.admin.categories.list(),
        api.admin.deliveryPools.list(),
      ]);

      if (!active) return;

      setCategories(categoriesResult.categories);
      setPools(poolsResult.pools);

      if (editProductId) {
        const product = productsResult.products.find(
          (currentProduct) => currentProduct.id === editProductId,
        );

        if (product) {
          populateProduct(product);
          setError("");
        } else {
          resetForm();
          setError("محصول مورد نظر پیدا نشد.");
        }
      } else {
        resetForm();
        setError("");
      }
    }

    loadData()
      .catch((loadError) => {
        if (active) setError(errorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [editProductId]);

  function updateFieldDraft(id: string, patch: Partial<FieldDraft>) {
    setFieldDrafts((current) =>
      current.map((fieldDraft) =>
        fieldDraft.id === id ? { ...fieldDraft, ...patch } : fieldDraft,
      ),
    );
  }

  function removeFieldDraft(id: string) {
    setFieldDrafts((current) =>
      current.length > 1
        ? current.filter((fieldDraft) => fieldDraft.id !== id)
        : [createFieldDraft()],
    );
  }

  function addFieldOption(id: string) {
    setFieldDrafts((current) =>
      current.map((fieldDraft) => {
        if (fieldDraft.id !== id) return fieldDraft;

        const option = fieldDraft.optionDraft.trim();
        if (!option || fieldDraft.options.includes(option)) {
          return { ...fieldDraft, optionDraft: "" };
        }

        return {
          ...fieldDraft,
          optionDraft: "",
          options: [...fieldDraft.options, option],
        };
      }),
    );
  }

  function removeFieldOption(id: string, option: string) {
    setFieldDrafts((current) =>
      current.map((fieldDraft) =>
        fieldDraft.id === id
          ? {
              ...fieldDraft,
              options: fieldDraft.options.filter(
                (currentOption) => currentOption !== option,
              ),
            }
          : fieldDraft,
      ),
    );
  }

  function handleOptionKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    fieldId: string,
  ) {
    if (event.key !== "Enter") return;

    event.preventDefault();
    addFieldOption(fieldId);
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loading) return;
    const parsedLinks = purchaseLinksSchema.safeParse(purchaseLinks);
    if (!parsedLinks.success) {
      const issue = parsedLinks.error.issues[0];
      const index = typeof issue.path[0] === "number" ? issue.path[0] + 1 : null;
      setError(index ? `عنوان و لینک دکمه ${index} را بررسی کنید؛ عنوان الزامی و لینک باید کامل و با http:// یا https:// باشد.` : "تعداد دکمه‌ها بیش از حد مجاز است.");
      return;
    }
    if (isWalletCredit && !walletCreditInput("minimum", productForm.superipMinAmount)) {
      setError("حداقل مبلغ باید عدد صحیح بین ۱٬۰۰۰ تا ۲۰۰٬۰۰۰٬۰۰۰ تومان باشد.");
      return;
    }
    if (!preview.input || !preview.pricing || preview.pending || preview.error) {
      setError(preview.error || "ابتدا پیش‌نمایش معتبر قیمت را دریافت کنید.");
      return;
    }
    setSaving(true);

    const visibleFieldDrafts = fieldDrafts.filter((fieldDraft) =>
      fieldDraft.label.trim(),
    );
    const invalidSelectField = visibleFieldDrafts.find(
      (fieldDraft) => fieldDraft.type === "SELECT" && !fieldDraft.options.length,
    );

    if (productForm.type === "CUSTOM_FORM" && invalidSelectField) {
      setSaving(false);
      setError(`برای فیلد «${invalidSelectField.label}» حداقل یک گزینه وارد کنید.`);
      setMessage("");
      return;
    }

    const deliveryPoolId =
      productForm.type === "INSTANT_DELIVERY"
        ? optionalText(productForm.deliveryPoolId)
        : undefined;

    if (productForm.type === "INSTANT_DELIVERY" && !deliveryPoolId) {
      setSaving(false);
      setError("برای محصول تحویل فوری، استخر تحویل را انتخاب کنید.");
      setMessage("");
      return;
    }

    const shareboxCategoryId =
      productForm.type === "SHAREBOX"
        ? optionalText(productForm.shareboxCategoryId)
        : undefined;

    if (productForm.type === "SHAREBOX" && !shareboxCategoryId) {
      setSaving(false);
      setError("برای محصول شیر‌باکس، دسته لایسنس را انتخاب کنید.");
      setMessage("");
      return;
    }

    const usedKeys = new Set<string>();
    const features = featureDrafts
      .map((featureDraft) => featureDraft.title.trim())
      .filter(Boolean)
      .map((title, index) => ({ title, sortOrder: index }));
    const fields =
      productForm.type === "CUSTOM_FORM"
        ? visibleFieldDrafts.map((fieldDraft, index) => ({
            key: normalizedFieldKey(fieldDraft.key, index, usedKeys),
            label: fieldDraft.label.trim(),
            optionsJson:
              fieldDraft.type === "SELECT" && fieldDraft.options.length
                ? JSON.stringify(fieldDraft.options)
                : undefined,
            required: fieldDraft.required,
            sortOrder: index,
            type: fieldDraft.type,
          }))
        : undefined;

    try {
      const body: CreateAdminProductRequest = {
        categoryId: optionalText(productForm.categoryId),
        description: optionalText(productForm.description),
        features,
        purchaseLinks: parsedLinks.data,
        isActive: productForm.isActive,
        priceCurrency: preview.input.priceCurrency,
        basePrice: preview.input.basePrice,
        profit: preview.input.profit,
        slug: productForm.slug.trim(),
        sortOrder: Number(productForm.sortOrder || 0),
        title: productForm.title.trim(),
        type: productForm.type,
        ...(isWalletCredit ? {superipMinAmount: walletCreditInput("minimum", productForm.superipMinAmount)!.amount} : {}),
        ...(deliveryPoolId ? { deliveryPoolId } : {}),
        ...(shareboxCategoryId &&
        (!editingProductId || shareboxCategoryId !== savedShareBoxCategory?.id)
          ? { shareboxCategoryId }
          : {}),
        ...(fields ? { fields } : {}),
      };

      if (editingProductId) {
        await api.admin.products.update(editingProductId, body);
      } else {
        await api.admin.products.create(body);
      }

      setMessage(editingProductId ? "محصول به روز شد." : "محصول ایجاد شد.");
      setError("");
      router.push("/admin/products");
      router.refresh();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setMessage("");
    } finally {
      setSaving(false);
    }
  }

  const isCustomForm = productForm.type === "CUSTOM_FORM";
  const isInstantDelivery = productForm.type === "INSTANT_DELIVERY";
  const isShareBox = productForm.type === "SHAREBOX";
  const selectedShareBoxCategory =
    shareBoxCategories.find(
      (category) => category.id === productForm.shareboxCategoryId,
    ) ?? null;
  const showSavedShareBoxCategory =
    savedShareBoxCategory &&
    !shareBoxCategories.some(
      (category) => category.id === savedShareBoxCategory.id,
    );

  return (
    <div className="space-y-6">
      <ProductAdminNav />

      {message ? <AdminState tone="success">{message}</AdminState> : null}
      {error ? <AdminState tone="danger">{error}</AdminState> : null}

      <form className="space-y-6" onSubmit={saveProduct}>
        <AdminSection
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/admin/products">
                <ArrowRight className="size-4" />
                بازگشت به لیست
              </Link>
            </Button>
          }
          description={
            editingProductId
              ? "ویرایش مشخصات، قیمت و فیلدهای محصول"
              : "ثبت محصول جدید برای نمایش در فروشگاه"
          }
          title={editingProductId ? "ویرایش محصول" : "ایجاد محصول"}
        >
          {loading ? (
            <AdminState>در حال دریافت اطلاعات محصول...</AdminState>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <label className="block text-sm font-medium">
                عنوان
                <Input
                  className="mt-2"
                  required
                  value={productForm.title}
                  onChange={(event) =>
                    setProductForm((current) => ({
                      ...current,
                      title: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="block text-sm font-medium">
                اسلاگ
                <Input
                  className="mt-2"
                  dir="ltr"
                  pattern="[a-z0-9-]+"
                  required
                  value={productForm.slug}
                  onChange={(event) =>
                    setProductForm((current) => ({
                      ...current,
                      slug: event.target.value,
                    }))
                  }
                />
              </label>

              <label className="block text-sm font-medium">
                دسته بندی
                <Select
                  className="mt-2"
                  value={productForm.categoryId}
                  onChange={(event) =>
                    setProductForm((current) => ({
                      ...current,
                      categoryId: event.target.value,
                    }))
                  }
                >
                  <option value="">بدون دسته بندی</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.title}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="block text-sm font-medium">
                ترتیب نمایش
                <Input
                  className="mt-2"
                  type="number"
                  value={productForm.sortOrder}
                  onChange={(event) =>
                    setProductForm((current) => ({
                      ...current,
                      sortOrder: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="flex items-center gap-2 pt-8 text-sm font-medium">
                <input
                  checked={productForm.isActive}
                  className="size-4"
                  type="checkbox"
                  onChange={(event) =>
                    setProductForm((current) => ({
                      ...current,
                      isActive: event.target.checked,
                    }))
                  }
                />
                محصول فعال باشد
              </label>
              <label className="block text-sm font-medium lg:col-span-2">
                توضیح
                <textarea
                  className="mt-2 min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
                  value={productForm.description}
                  onChange={(event) =>
                    setProductForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                />
              </label>
            </div>
          )}
        </AdminSection>

        {!loading && !isWalletCredit ? <ProductPricingSection form={productForm} preview={preview} disabled={saving} onChange={(patch) => setProductForm((current) => ({ ...current, ...patch }))} /> : null}

        {isWalletCredit && <AdminSection title="مبلغ دلخواه">
          <p>مشتری نام کاربری و مبلغ شارژ را وارد می‌کند. مبلغ پرداخت و شارژ یکسان است و قیمت ثابت یا سود اضافه ندارد.</p>
          <label className="mt-4 block text-sm" htmlFor="superip-minimum">حداقل مبلغ شارژ (تومان)</label>
          <Input id="superip-minimum" className="mt-2" dir="ltr" inputMode="numeric" required value={productForm.superipMinAmount} onChange={event=>setProductForm(current=>({...current,superipMinAmount:event.target.value}))} />
          <p className="mt-2 text-xs text-muted-foreground">خرید با مبلغ کمتر از این حداقل مجاز نیست. سفارش‌های قبلی تغییر نمی‌کنند.</p>
          <Link href="/admin/superip" className="text-primary">تنظیم اتصال سوپر ایپی</Link>
        </AdminSection>}
        <AdminSection title="نوع محصول">
          <div className="grid gap-3 md:grid-cols-3">
            {(["CUSTOM_FORM", "INSTANT_DELIVERY", "SHAREBOX", "SUPERIP_WALLET"] as ProductType[]).map(
              (type) => {
                const active = productForm.type === type;
                const Icon =
                  type === "CUSTOM_FORM"
                    ? FileText
                    : type === "INSTANT_DELIVERY"
                      ? Zap
                      : KeyRound;

                return (
                  <button
                    className={cn(
                      "flex min-h-24 items-start gap-3 rounded-lg border border-border bg-background p-4 text-right transition hover:border-primary/60",
                      active && "border-primary bg-primary/5 ring-1 ring-primary/20",
                    )}
                    key={type}
                    type="button"
                    onClick={() =>
                      setProductForm((current) => ({
                        ...current,
                        type,
                      }))
                    }
                  >
                    <span
                      className={cn(
                        "mt-1 inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground",
                        active && "bg-primary text-primary-foreground",
                      )}
                    >
                      <Icon className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 font-bold">
                        {productTypeLabel(type)}
                        {active ? <CheckCircle2 className="size-4 text-primary" /> : null}
                      </span>
                      <span className="mt-2 block text-sm text-muted-foreground">
                        {type === "CUSTOM_FORM"
                          ? "دریافت اطلاعات سفارش با فیلدهای قابل تنظیم"
                          : type === "INSTANT_DELIVERY"
                            ? "تحویل خودکار محتوای آماده بعد از خرید"
                            : type === "SUPERIP_WALLET" ? "شارژ کیف پول نماینده با نام کاربری و مبلغ دلخواه" : "صدور خودکار لایسنس از دسته انتخابی شیر‌باکس"}
                      </span>
                    </span>
                  </button>
                );
              },
            )}
          </div>
          {isInstantDelivery ? (
            pools.length ? (
              <div className="mt-4 rounded-lg border border-border bg-background p-4">
                <label className="block text-sm font-medium">
                  استخر تحویل
                  <Select
                    className="mt-2"
                    required
                    value={productForm.deliveryPoolId}
                    onChange={(event) =>
                      setProductForm((current) => ({
                        ...current,
                        deliveryPoolId: event.target.value,
                      }))
                    }
                  >
                    <option value="">انتخاب استخر تحویل</option>
                    {pools.map((pool) => (
                      <option key={pool.id} value={pool.id}>
                        {pool.title}
                      </option>
                    ))}
                  </Select>
                </label>
                <p className="mt-2 text-xs text-muted-foreground">
                  موجودی آماده این استخر بعد از پرداخت به سفارش تحویل داده می شود.
                </p>
              </div>
            ) : (
              <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                برای ثبت محصول تحویل فوری، ابتدا در بخش تحویل فوری یک استخر تحویل بسازید.
              </div>
            )
          ) : null}
          {isShareBox ? (
            <div className="mt-4 rounded-lg border border-border bg-background p-4">
              {shareBoxCategories.length || savedShareBoxCategory ? (
                <label className="block text-sm font-medium">
                  دسته لایسنس شیر‌باکس
                  <Select
                    className="mt-2"
                    required
                    value={productForm.shareboxCategoryId}
                    onChange={(event) =>
                      setProductForm((current) => ({
                        ...current,
                        shareboxCategoryId: event.target.value,
                      }))
                    }
                  >
                    <option value="">انتخاب دسته شیر‌باکس</option>
                    {showSavedShareBoxCategory ? (
                      <option value={savedShareBoxCategory.id}>
                        {savedShareBoxCategory.name} (انتخاب ذخیره‌شده)
                      </option>
                    ) : null}
                    {shareBoxCategories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name} — {category.validity_days.toLocaleString("fa-IR")} روز
                      </option>
                    ))}
                  </Select>
                </label>
              ) : null}

              {selectedShareBoxCategory ? (
                <div className="mt-3 rounded-md bg-muted/50 p-3 text-xs leading-6 text-muted-foreground">
                  <p>
                    اعتبار لایسنس: {selectedShareBoxCategory.validity_days.toLocaleString("fa-IR")} روز
                  </p>
                  {selectedShareBoxCategory.description ? (
                    <p>{selectedShareBoxCategory.description}</p>
                  ) : null}
                </div>
              ) : null}

              {shareBoxCategoriesState === "loading" ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  در حال دریافت همه دسته‌های شیر‌باکس...
                </p>
              ) : null}
              {shareBoxCategoriesState === "empty" ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  هیچ دسته قابل انتخابی در شیر‌باکس وجود ندارد.
                </p>
              ) : null}
              {shareBoxCategoriesState === "unavailable" ||
              shareBoxCategoriesState === "error" ? (
                <div
                  className={cn(
                    "mt-3 rounded-md border p-3 text-xs",
                    shareBoxCategoriesState === "unavailable"
                      ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                      : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200",
                  )}
                >
                  <p>{shareBoxCategoriesError}</p>
                  {savedShareBoxCategory ? (
                    <p className="mt-1">
                      انتخاب ذخیره‌شده محصول حفظ شده است؛ تا دریافت موفق دسته‌ها آن را تغییر ندهید.
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  disabled={shareBoxCategoriesState === "loading"}
                  size="sm"
                  type="button"
                  variant="outline"
                  onClick={() => void loadShareBoxCategories()}
                >
                  <RefreshCw
                    className={
                      shareBoxCategoriesState === "loading" ? "animate-spin" : ""
                    }
                  />
                  دریافت دوباره دسته‌ها
                </Button>
                {shareBoxCategoriesState === "unavailable" ? (
                  <Button asChild size="sm" type="button" variant="outline">
                    <Link href="/admin/sharebox">تنظیم اتصال شیر‌باکس</Link>
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
        </AdminSection>

        <AdminSection
          action={
            <Button
              disabled={featureDrafts.length >= 12}
              size="sm"
              type="button"
              variant="outline"
              onClick={() =>
                setFeatureDrafts((current) => [...current, createFeatureDraft()])
              }
            >
              <Plus className="size-4" />
              افزودن ویژگی
            </Button>
          }
          description="موارد کوتاهی که همراه آیکن تیک روی کارت محصول در صفحه اصلی نمایش داده می‌شوند"
          title="ویژگی‌های نمایشی"
        >
          <div className="space-y-3">
            {featureDrafts.map((featureDraft, index) => (
              <div
                className="flex items-center gap-3 rounded-lg border border-border bg-background p-3"
                key={featureDraft.id}
              >
                <CheckCircle2 className="size-5 shrink-0 text-primary" />
                <Input
                  aria-label={`ویژگی ${index + 1}`}
                  maxLength={160}
                  placeholder={index === 0 ? "مثلاً فعال‌سازی سریع" : "عنوان ویژگی"}
                  value={featureDraft.title}
                  onChange={(event) =>
                    setFeatureDrafts((current) =>
                      current.map((item) =>
                        item.id === featureDraft.id
                          ? { ...item, title: event.target.value }
                          : item,
                      ),
                    )
                  }
                />
                <Button
                  aria-label={`حذف ویژگی ${index + 1}`}
                  size="icon"
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    setFeatureDrafts((current) =>
                      current.length > 1
                        ? current.filter((item) => item.id !== featureDraft.id)
                        : [createFeatureDraft()],
                    )
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        </AdminSection>

        {!loading && <ProductPurchaseLinksEditor value={purchaseLinks} onChange={setPurchaseLinks} disabled={saving} />}

        {isCustomForm ? (
          <AdminSection
            action={
              <Button
                size="sm"
                type="button"
                variant="outline"
                onClick={() =>
                  setFieldDrafts((current) => [...current, createFieldDraft()])
                }
              >
                <Plus className="size-4" />
                افزودن فیلد
              </Button>
            }
            description="فیلدهایی که کاربر هنگام ثبت سفارش تکمیل می کند"
            title="فیلدهای فرم سفارش"
          >
            <div className="space-y-4">
              {fieldDrafts.map((fieldDraft, index) => (
                <div
                  className="rounded-lg border border-border bg-background p-4"
                  key={fieldDraft.id}
                >
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <p className="text-sm font-bold">فیلد {index + 1}</p>
                    <Button
                      size="sm"
                      type="button"
                      variant="ghost"
                      onClick={() => removeFieldDraft(fieldDraft.id)}
                    >
                      <Trash2 className="size-4" />
                      حذف
                    </Button>
                  </div>
                  <div className="grid gap-4 lg:grid-cols-[1fr_240px_160px]">
                    <label className="block text-sm font-medium">
                      عنوان قابل نمایش
                      <Input
                        className="mt-2"
                        value={fieldDraft.label}
                        onChange={(event) =>
                          updateFieldDraft(fieldDraft.id, {
                            label: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="block text-sm font-medium">
                      نوع فیلد
                      <Select
                        className="mt-2"
                        value={fieldDraft.type}
                        onChange={(event) =>
                          updateFieldDraft(fieldDraft.id, {
                            type: event.target.value as FieldType,
                          })
                        }
                      >
                        {fieldTypes.map((type) => (
                          <option key={type} value={type}>
                            {fieldTypeLabels[type]}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label className="flex items-center gap-2 pt-8 text-sm font-medium">
                      <input
                        checked={fieldDraft.required}
                        className="size-4"
                        type="checkbox"
                        onChange={(event) =>
                          updateFieldDraft(fieldDraft.id, {
                            required: event.target.checked,
                          })
                        }
                      />
                      اجباری باشد
                    </label>
                  </div>

                  {fieldDraft.type === "SELECT" ? (
                    <div className="mt-4 rounded-md border border-border bg-muted/30 p-3">
                      <label className="block text-sm font-medium">
                        گزینه های انتخابی
                        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                          <Input
                            value={fieldDraft.optionDraft}
                            onChange={(event) =>
                              updateFieldDraft(fieldDraft.id, {
                                optionDraft: event.target.value,
                              })
                            }
                            onKeyDown={(event) =>
                              handleOptionKeyDown(event, fieldDraft.id)
                            }
                          />
                          <Button
                            className="sm:w-auto"
                            type="button"
                            variant="outline"
                            onClick={() => addFieldOption(fieldDraft.id)}
                          >
                            <Plus className="size-4" />
                            افزودن گزینه
                          </Button>
                        </div>
                      </label>
                      {fieldDraft.options.length ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {fieldDraft.options.map((option) => (
                            <span
                              className="inline-flex h-8 items-center gap-2 rounded-md border border-border bg-background px-2 text-sm"
                              key={option}
                            >
                              {option}
                              <button
                                className="inline-flex size-5 items-center justify-center rounded-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
                                type="button"
                                onClick={() =>
                                  removeFieldOption(fieldDraft.id, option)
                                }
                              >
                                <X className="size-3.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-3 text-xs text-muted-foreground">
                          هنوز گزینه ای ثبت نشده است.
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </AdminSection>
        ) : null}

        <div className="sticky bottom-20 z-20 flex flex-col gap-2 rounded-lg border border-border bg-background/95 p-3 shadow-lg backdrop-blur sm:bottom-4 sm:flex-row sm:justify-end lg:bottom-4">
          <Button asChild type="button" variant="outline">
            <Link href="/admin/products">انصراف</Link>
          </Button>
          <Button disabled={saving || loading || preview.pending || !preview.pricing || Boolean(preview.error)} type="submit">
            <Save className="size-4" />
            {editingProductId ? "ذخیره تغییرات" : "ایجاد محصول"}
          </Button>
        </div>
      </form>
    </div>
  );
}
