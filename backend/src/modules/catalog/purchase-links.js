import { z } from "zod";

// Browser-safe contract: shared by API validation, inferred TS types and the editor.
export const MAX_PURCHASE_LINKS = 10;
export const MAX_PURCHASE_LINK_TITLE = 80;
export const MAX_PURCHASE_LINK_URL = 2048;
export const purchaseLinkSchema = z.object({
  title: z.string().trim().min(1).max(MAX_PURCHASE_LINK_TITLE),
  url: z.string().trim().max(MAX_PURCHASE_LINK_URL).url()
    .regex(/^https?:\/\/[^/?#@\s\\]+(?:[/?#][^\s\\]*)?$/i,
      "Use an absolute HTTP(S) URL without credentials or whitespace"),
});
export const purchaseLinksSchema = z.array(purchaseLinkSchema).max(MAX_PURCHASE_LINKS);
