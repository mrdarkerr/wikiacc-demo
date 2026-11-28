import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import initSqlJs from "sql.js";
import { beforeAll, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const backendDir = fileURLToPath(new URL("..", import.meta.url));
const migration = readFileSync(new URL("../prisma/migrations/20261128000000_product_purchase_links/migration.sql", import.meta.url), "utf8");
let SQL;
beforeAll(async () => {
  SQL = await initSqlJs({ locateFile: () => require.resolve("sql.js/dist/sql-wasm.wasm") });
});
const rows = (db, query) => db.exec(query)[0]?.values ?? [];
const quote = (name) => `"${name.replaceAll('"', '""')}"`;
function priorDatabase() {
  const db = new SQL.Database();
  db.run("PRAGMA foreign_keys=ON");
  // Fixed historical fixture, not derived from the new purchase-link implementation.
  db.run(readFileSync(new URL("./fixtures/pre-pricing-schema.sql", import.meta.url), "utf8"));
  for (const name of [
    "20261008080000_add_dynamic_pricing",
    "20261008142000_add_ticket_message_history_index",
    "20261108233000_add_superip_wallet",
    "20261109002000_superip_product_minimum",
  ]) {
    db.run(readFileSync(new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url), "utf8"));
  }
  db.run(`
    INSERT INTO User(id,name,role,updatedAt) VALUES ('buyer','Synthetic buyer','USER',CURRENT_TIMESTAMP);
    INSERT INTO Wallet(id,userId,balance,updatedAt) VALUES ('wallet','buyer',987654,CURRENT_TIMESTAMP);
    INSERT INTO DeliveryPool(id,slug,title,updatedAt) VALUES ('pool','legacy-pool','Legacy pool',CURRENT_TIMESTAMP);
    INSERT INTO Product(id,slug,title,type,price,basePrice,updatedAt) VALUES ('custom','legacy-custom','Legacy form','CUSTOM_FORM',123456,'123456',CURRENT_TIMESTAMP);
    INSERT INTO Product(id,slug,title,type,price,basePrice,deliveryPoolId,updatedAt) VALUES ('instant','legacy-instant','Legacy inventory','INSTANT_DELIVERY',654321,'654321','pool',CURRENT_TIMESTAMP);
    INSERT INTO Product(id,slug,title,type,price,basePrice,shareboxCategoryId,shareboxCategoryName,updatedAt) VALUES ('sharebox','legacy-sharebox','Legacy ShareBox','SHAREBOX',222,'222','836cabbe-413d-4c97-a00a-d2f66b36c354','Synthetic category',CURRENT_TIMESTAMP);
    INSERT INTO Product(id,slug,title,type,price,basePrice,superipMinAmount,updatedAt) VALUES ('superip','legacy-superip','Legacy wallet','SUPERIP_WALLET',0,'0',2000000,CURRENT_TIMESTAMP);
    INSERT INTO ProductFeature(id,productId,title,sortOrder,updatedAt) VALUES ('feature','custom','Keep feature',0,CURRENT_TIMESTAMP);
    INSERT INTO ProductField(id,productId,key,label,type,required,updatedAt) VALUES ('field','custom','email','Keep email','EMAIL',1,CURRENT_TIMESTAMP);
    INSERT INTO "Order"(id,userId,totalAmount,paymentStatus,paymentMethod,updatedAt) VALUES ('order','buyer',246912,'PAID','JIBIT',CURRENT_TIMESTAMP);
    INSERT INTO OrderItem(id,orderId,productId,titleSnapshot,priceSnapshot,productTypeSnapshot,quantity,basePriceSnapshot,exchangeRateSnapshot) VALUES ('item','order','custom','Historical title',123456,'CUSTOM_FORM',2,'123456',270000);
    INSERT INTO PaymentAttempt(id,orderId,clientReferenceNumber,providerAmountRial,reconcileAfter,updatedAt) VALUES ('payment','order','synthetic-reference',2469120,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
    INSERT INTO DeliveryItem(id,poolId,content,updatedAt) VALUES ('inventory','pool','KEEP-LICENSE',CURRENT_TIMESTAMP);
    INSERT INTO OrderDelivery(id,orderItemId,deliveryItemId,contentSnapshot) VALUES ('delivery','item','inventory','KEEP-LICENSE');
    INSERT INTO Ticket(id,userId,subject,updatedAt) VALUES ('ticket','buyer','Keep ticket',CURRENT_TIMESTAMP);
    INSERT INTO TelegramSettings(id,updatedAt) VALUES ('default',CURRENT_TIMESTAMP);
    INSERT INTO ExchangeRate(id,rateToman) VALUES ('rate',271234);
    INSERT INTO SuperipSettings(id,enabled,endpoint,updatedAt) VALUES ('default',0,'https://example.test/offline',CURRENT_TIMESTAMP);
  `);
  return db;
}
function linkMetadata(db) {
  return {
    columns: rows(db, 'PRAGMA table_info("ProductPurchaseLink")'),
    foreignKeys: rows(db, 'PRAGMA foreign_key_list("ProductPurchaseLink")'),
    indexes: rows(db, 'PRAGMA index_list("ProductPurchaseLink")')
      .map(([, name, unique, origin, partial]) => ({
        name, unique, origin, partial,
        columns: rows(db, `PRAGMA index_info(${quote(name)})`).map((row) => row[2]),
      })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

describe("product purchase-link additive migration", () => {
  it("preserves every existing table, column, row and schema object while adding an empty link table", () => {
    const db = priorDatabase();
    try {
      expect(rows(db, "PRAGMA foreign_key_check")).toEqual([]);
      const tables = rows(db, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").flat();
      expect(tables).not.toContain("ProductPurchaseLink");
      const snapshots = tables.map((table) => {
        const columns = rows(db, `PRAGMA table_info(${quote(table)})`).map((row) => row[1]);
        const query = `SELECT ${columns.map(quote).join(",")} FROM ${quote(table)} ORDER BY ${columns.map(quote).join(",")}`;
        return { table, columns: rows(db, `PRAGMA table_info(${quote(table)})`), query, data: rows(db, query) };
      });
      const originalObjects = rows(db, "SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name");
      db.run(migration);
      for (const snapshot of snapshots) {
        expect(rows(db, `PRAGMA table_info(${quote(snapshot.table)})`), snapshot.table).toEqual(snapshot.columns);
        expect(rows(db, snapshot.query), snapshot.table).toEqual(snapshot.data);
      }
      const afterObjects = rows(db, "SELECT type,name,tbl_name,sql FROM sqlite_master WHERE tbl_name != 'ProductPurchaseLink' ORDER BY type,name");
      expect(afterObjects).toEqual(originalObjects);
      expect(rows(db, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").flat()).toEqual(
        [...tables, "ProductPurchaseLink"].sort(),
      );
      expect(rows(db, 'SELECT COUNT(*) FROM "ProductPurchaseLink"')).toEqual([[0]]);
      // All legacy types are still present and have zero child links after upgrade.
      expect(rows(db, `SELECT p.type, COUNT(l.id) FROM Product p LEFT JOIN ProductPurchaseLink l ON l.productId=p.id GROUP BY p.id ORDER BY p.type`)).toEqual([
        ["CUSTOM_FORM", 0], ["INSTANT_DELIVERY", 0], ["SHAREBOX", 0], ["SUPERIP_WALLET", 0],
      ]);
      expect(rows(db, "PRAGMA foreign_key_check")).toEqual([]);
      expect(rows(db, "PRAGMA integrity_check")).toEqual([["ok"]]);
    } finally { db.close(); }
  });

  it("matches the actual Prisma schema's columns, required fields, primary key, foreign key and unique ordering index", () => {
    const migrated = priorDatabase();
    const schema = new SQL.Database();
    try {
      migrated.run(migration);
      // Local CLI schema compilation only: no database URL, network or production access.
      const generated = execFileSync(process.execPath, [
        require.resolve("prisma/build/index.js"), "migrate", "diff", "--from-empty",
        "--to-schema-datamodel", "prisma/schema.prisma", "--script",
      ], { cwd: backendDir, env: { ...process.env, DATABASE_URL: "file:./not-used-purchase-links-test.db" }, encoding: "utf8", stdio: "pipe" });
      schema.run(generated);
      const metadata = linkMetadata(migrated);
      expect(metadata).toEqual(linkMetadata(schema));
      expect(metadata.columns.map(([, name, type, notNull, defaultValue, primaryKey]) => ({ name, type, notNull, defaultValue, primaryKey }))).toEqual([
        { name: "id", type: "TEXT", notNull: 1, defaultValue: null, primaryKey: 1 },
        { name: "productId", type: "TEXT", notNull: 1, defaultValue: null, primaryKey: 0 },
        { name: "title", type: "TEXT", notNull: 1, defaultValue: null, primaryKey: 0 },
        { name: "url", type: "TEXT", notNull: 1, defaultValue: null, primaryKey: 0 },
        { name: "sortOrder", type: "INTEGER", notNull: 1, defaultValue: null, primaryKey: 0 },
      ]);
      expect(metadata.foreignKeys).toEqual([[0, 0, "Product", "productId", "id", "CASCADE", "CASCADE", "NONE"]]);
      expect(metadata.indexes.find((index) => index.name === "ProductPurchaseLink_productId_sortOrder_key")).toEqual({
        name: "ProductPurchaseLink_productId_sortOrder_key", unique: 1, origin: "c", partial: 0, columns: ["productId", "sortOrder"],
      });
    } finally { migrated.close(); schema.close(); }
  });

  it("enforces required fields, per-product unique order, referential integrity and isolated update/delete cascades", () => {
    const db = priorDatabase();
    try {
      db.run(migration);
      const insert = (values) => db.run("INSERT INTO ProductPurchaseLink(id,productId,title,url,sortOrder) VALUES (?,?,?,?,?)", values);
      insert(["first", "custom", "Guide", "https://example.test/guide", 0]);
      insert(["second", "custom", "Guide", "https://example.test/guide", 1]);
      // Identical URLs/titles and sortOrder on another product are intentionally allowed.
      insert(["unrelated", "instant", "Guide", "https://example.test/guide", 0]);
      expect(() => insert(["duplicate-order", "custom", "Other", "https://example.test/other", 0])).toThrow(/UNIQUE constraint failed/);
      expect(() => insert(["first", "sharebox", "Other", "https://example.test/other", 0])).toThrow(/UNIQUE constraint failed/);
      expect(() => insert(["orphan", "missing-product", "Other", "https://example.test/other", 0])).toThrow(/FOREIGN KEY constraint failed/);
      const values = ["not-null", "sharebox", "Guide", "https://example.test/guide", 0];
      for (let index = 0; index < values.length; index++) {
        const invalid = [...values];
        invalid[index] = null;
        expect(() => insert(invalid)).toThrow(/NOT NULL constraint failed/);
      }
      const unrelatedBefore = rows(db, "SELECT * FROM ProductPurchaseLink WHERE productId='instant'");
      // No orders reference this synthetic ShareBox product, so its PK can change.
      insert(["cascade", "sharebox", "ShareBox help", "https://example.test/sharebox", 0]);
      db.run("UPDATE Product SET id='sharebox-renamed' WHERE id='sharebox'");
      expect(rows(db, "SELECT productId FROM ProductPurchaseLink WHERE id='cascade'")).toEqual([["sharebox-renamed"]]);
      db.run("DELETE FROM Product WHERE id='sharebox-renamed'");
      expect(rows(db, "SELECT id FROM ProductPurchaseLink WHERE id='cascade'")).toEqual([]);
      expect(rows(db, "SELECT * FROM ProductPurchaseLink WHERE productId='instant'")).toEqual(unrelatedBefore);
      expect(rows(db, "SELECT id FROM ProductPurchaseLink WHERE productId='custom' ORDER BY sortOrder")).toEqual([["first"], ["second"]]);
      expect(rows(db, "PRAGMA foreign_key_check")).toEqual([]);
      expect(rows(db, "PRAGMA integrity_check")).toEqual([["ok"]]);
    } finally { db.close(); }
  });
});
