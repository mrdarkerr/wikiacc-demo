-- Additive: existing products have no purchase links; no product/order rebuild.
CREATE TABLE "ProductPurchaseLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "productId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    CONSTRAINT "ProductPurchaseLink_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ProductPurchaseLink_productId_sortOrder_key" ON "ProductPurchaseLink"("productId", "sortOrder");
