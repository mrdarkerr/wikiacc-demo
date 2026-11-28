"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { AdminSection } from "./admin-section";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { MAX_PURCHASE_LINKS, MAX_PURCHASE_LINK_TITLE, MAX_PURCHASE_LINK_URL } from "../../backend/src/modules/catalog/purchase-links.js";
import type { ProductPurchaseLink } from "@/types/api";

type Props = {
  value: ProductPurchaseLink[];
  onChange: (value: ProductPurchaseLink[]) => void;
  disabled?: boolean;
};

export function ProductPurchaseLinksEditor({ value, onChange, disabled = false }: Props) {
  function update(index: number, patch: Partial<ProductPurchaseLink>) {
    onChange(value.map((link, current) => current === index ? { ...link, ...patch } : link));
  }
  function move(index: number, direction: -1 | 1) {
    const next = [...value];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    onChange(next);
  }

  return (
    <AdminSection title="دکمه‌های راهنمای پیش از خرید"
      description="اختیاری؛ زیر انتخاب روش پرداخت نمایش داده می‌شوند. برای هر دکمه عنوان و لینک کامل وارد کنید."
      action={<Button type="button" variant="outline" size="sm" disabled={disabled || value.length >= MAX_PURCHASE_LINKS}
        onClick={() => onChange([...value, { title: "", url: "" }])}><Plus className="size-4" />افزودن دکمه</Button>}>
      <fieldset disabled={disabled} className="space-y-3">
        {value.length === 0 && <p className="text-sm text-muted-foreground">دکمه‌ای تعریف نشده است.</p>}
        {value.map((link, index) => (
          <div key={index} className="grid gap-3 rounded-lg border border-border bg-background p-3 sm:grid-cols-2">
            <label className="text-sm font-medium">عنوان دکمه {index + 1}
              <Input className="mt-2" required maxLength={MAX_PURCHASE_LINK_TITLE} value={link.title}
                placeholder="مثلاً آموزش و راهنما" onChange={event => update(index, { title: event.target.value })} />
            </label>
            <label className="text-sm font-medium">لینک دکمه {index + 1}
              <Input className="mt-2" dir="ltr" type="url" required maxLength={MAX_PURCHASE_LINK_URL} value={link.url}
                placeholder="https://example.com/guide" onChange={event => update(index, { url: event.target.value })} />
            </label>
            <div className="flex items-center gap-2 sm:col-span-2">
              <Button type="button" variant="ghost" size="icon" disabled={index === 0}
                aria-label={`انتقال دکمه ${index + 1} به بالا`} onClick={() => move(index, -1)}><ArrowUp /></Button>
              <Button type="button" variant="ghost" size="icon" disabled={index === value.length - 1}
                aria-label={`انتقال دکمه ${index + 1} به پایین`} onClick={() => move(index, 1)}><ArrowDown /></Button>
              <Button type="button" variant="ghost" size="sm" aria-label={`حذف دکمه ${index + 1}`}
                onClick={() => onChange(value.filter((_, current) => current !== index))}><Trash2 />حذف</Button>
            </div>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">حداکثر {MAX_PURCHASE_LINKS.toLocaleString("fa-IR")} دکمه؛ لینک‌ها با http:// یا https:// شروع شوند و در زبانه جدید باز می‌شوند.</p>
      </fieldset>
    </AdminSection>
  );
}
