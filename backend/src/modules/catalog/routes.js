import { z } from "zod";

import { ok } from "../../shared/http/reply.js";
import { parse } from "../../shared/validation/parse.js";
import { getCategories, getProductBySlug, getProducts } from "./service.js";

import { catalogContracts, productListQuerySchema } from "./contract.js";

export async function catalogRoutes(app) {
  app.addHook("onSend", async (_request, reply, payload) => { reply.header("Cache-Control", "no-store"); return payload; });
  app.get("/categories", async (request, reply) => {
    const categories = await getCategories(app.prisma);
    return ok(reply, { categories });
  });

  app.get("/products", catalogContracts.list, async (request, reply) => {
    const query = parse(productListQuerySchema, request.query);
    const products = await getProducts(app.prisma, {
      categorySlug: query.category,
    });
    return ok(reply, { products });
  });

  app.get("/products/:slug", catalogContracts.detail, async (request, reply) => {
    const params = parse(z.object({ slug: z.string() }), request.params);
    const product = await getProductBySlug(app.prisma, params.slug);
    return ok(reply, { product });
  });
}
