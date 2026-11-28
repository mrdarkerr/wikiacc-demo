import { ExternalLink } from "lucide-react";
import { Button } from "../ui/button";
import { purchaseLinksSchema } from "../../backend/src/modules/catalog/purchase-links.js";
import type { ProductPurchaseLink } from "@/types/api";

export function ProductPurchaseLinks({ links }: { links?: ProductPurchaseLink[] }) {
  // Defense in depth for stale/corrupt API or cached data: never render an unsafe href.
  const parsed = purchaseLinksSchema.safeParse(links ?? []);
  if (!parsed.success || parsed.data.length === 0) return null;
  return (
    <nav aria-label="راهنمای پیش از خرید" className="space-y-2">
      <p className="text-xs text-muted-foreground">پیش از خرید مطالعه کنید</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {parsed.data.map((link, index) => (
          <Button asChild variant="outline" className="h-auto min-h-10 justify-between whitespace-normal text-right" key={index}>
            <a href={link.url} target="_blank" rel="noopener noreferrer">
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">{link.title}</span>
              <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
              <span className="sr-only">(در زبانه جدید)</span>
            </a>
          </Button>
        ))}
      </div>
    </nav>
  );
}
