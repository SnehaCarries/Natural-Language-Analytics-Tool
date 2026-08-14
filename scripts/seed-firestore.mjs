import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createRequire } from "node:module";
import path from "node:path";
import os from "node:os";

const require = createRequire(import.meta.url);
const firebaseAuth = require("C:/Users/Admin/AppData/Roaming/npm/node_modules/firebase-tools/lib/auth.js");

const projectId = "natural-language-analyti-c6b08";
const firestoreBaseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
const csvPath = new URL("../Sales Dataset (3).csv", import.meta.url);
const firebaseConfigStorePath = path.join(os.homedir(), ".config", "configstore", "firebase-tools.json");

function toFirestoreValue(value) {
  if (value === null) return { nullValue: null };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toFirestoreValue) } };

  switch (typeof value) {
    case "boolean":
      return { booleanValue: value };
    case "number":
      return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
    case "string":
      return /^\d{4}-\d{2}-\d{2}(T.*)?$/.test(value)
        ? { timestampValue: value.includes("T") ? value : `${value}T00:00:00Z` }
        : { stringValue: value };
    case "object":
      return { mapValue: { fields: toFirestoreFields(value) } };
    default:
      throw new Error(`Unsupported Firestore value: ${String(value)}`);
  }
}

function toFirestoreFields(data) {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, toFirestoreValue(value)]));
}

function parseCsvLine(line) {
  const cells = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    const next = line[i + 1];

    if (char === '"' && inQuotes && next === '"') {
      current += '"';
      i += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === "," && !inQuotes) {
      cells.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  cells.push(current);
  return cells.map((cell) => cell.trim());
}

async function readCsvRows(pathname) {
  const rows = [];
  const stream = createReadStream(pathname, { encoding: "utf8" });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  let headers = null;

  for await (const line of rl) {
    if (!line.trim()) continue;

    if (!headers) {
      headers = parseCsvLine(line);
      continue;
    }

    const values = parseCsvLine(line);
    const row = Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""]));
    rows.push(row);
  }

  return rows;
}

function normalizeRow(row, index) {
  const amount = Number(row.Amount);
  const profit = Number(row.Profit);
  const quantity = Number(row.Quantity);
  const orderDate = row["Order Date"];
  const yearMonth = row["Year-Month"];
  const orderId = row["Order ID"];

  return {
    rowId: `${orderId}-${String(index + 1).padStart(5, "0")}`,
    orderId,
    customerName: row.CustomerName,
    paymentMode: row.PaymentMode,
    category: row.Category,
    subCategory: row["Sub-Category"],
    amount,
    profit,
    quantity,
    orderDate,
    yearMonth,
    state: row.State,
    city: row.City,
    location: {
      state: row.State,
      city: row.City
    }
  };
}

function buildStructuredDataset(rows) {
  const lineItems = rows.map(normalizeRow);
  const orders = new Map();
  const customers = new Map();
  const monthlySummary = new Map();

  for (const item of lineItems) {
    const order = orders.get(item.orderId) ?? {
      orderId: item.orderId,
      customerName: item.customerName,
      paymentMode: item.paymentMode,
      orderDate: item.orderDate,
      yearMonth: item.yearMonth,
      state: item.state,
      city: item.city,
      items: [],
      totalAmount: 0,
      totalProfit: 0,
      totalQuantity: 0
    };

    order.items.push({
      category: item.category,
      subCategory: item.subCategory,
      quantity: item.quantity,
      amount: item.amount,
      profit: item.profit
    });
    order.totalAmount += item.amount;
    order.totalProfit += item.profit;
    order.totalQuantity += item.quantity;
    orders.set(item.orderId, order);

    const customer = customers.get(item.customerName) ?? {
      customerName: item.customerName,
      cities: [],
      states: [],
      orderCount: 0,
      totalAmount: 0,
      totalProfit: 0,
      totalQuantity: 0,
      categories: new Set(),
      paymentModes: new Set()
    };

    customer.orderCount += 1;
    customer.totalAmount += item.amount;
    customer.totalProfit += item.profit;
    customer.totalQuantity += item.quantity;
    customer.cities.push(item.city);
    customer.states.push(item.state);
    customer.categories.add(item.category);
    customer.paymentModes.add(item.paymentMode);
    customers.set(item.customerName, customer);

    const monthKey = item.yearMonth || item.orderDate.slice(0, 7);
    const month = monthlySummary.get(monthKey) ?? {
      yearMonth: monthKey,
      orderCount: 0,
      totalAmount: 0,
      totalProfit: 0,
      totalQuantity: 0
    };

    month.orderCount += 1;
    month.totalAmount += item.amount;
    month.totalProfit += item.profit;
    month.totalQuantity += item.quantity;
    monthlySummary.set(monthKey, month);
  }

  return {
    salesOrders: Object.fromEntries(orders.entries()),
    salesCustomers: Object.fromEntries(
      Array.from(customers.entries()).map(([customerName, customer]) => [customerName, {
        ...customer,
        cities: [...new Set(customer.cities)],
        states: [...new Set(customer.states)],
        categories: [...customer.categories],
        paymentModes: [...customer.paymentModes]
      }])
    ),
    salesOrderLines: Object.fromEntries(lineItems.map((item) => [item.rowId, item])),
    salesMonthlySummary: Object.fromEntries(monthlySummary.entries())
  };
}

async function readCachedAccessToken() {
  try {
    const raw = await readFile(firebaseConfigStorePath, "utf8");
    const config = JSON.parse(raw);
    const expiresAt = Number(config?.tokens?.expires_at ?? 0);
    const accessToken = config?.tokens?.access_token;

    if (accessToken && expiresAt > Date.now() + 60_000) {
      return accessToken;
    }
  } catch {
    // Fall through to refresh-token flow.
  }

  return null;
}

async function getCliAccessToken() {
  const cachedAccessToken = await readCachedAccessToken();
  if (cachedAccessToken) return cachedAccessToken;

  const account = firebaseAuth.getGlobalDefaultAccount();
  if (!account?.tokens?.refresh_token) throw new Error("No Firebase CLI login found. Run `firebase login` first.");

  const token = await firebaseAuth.getAccessToken(account.tokens.refresh_token, [
    "https://www.googleapis.com/auth/cloud-platform",
    "https://www.googleapis.com/auth/datastore"
  ]);

  if (!token?.access_token) throw new Error("Firebase CLI did not return a usable access token.");
  return token.access_token;
}

async function commitDocuments(accessToken, dataset) {
  const writes = Object.entries(dataset).flatMap(([collectionName, documents]) =>
    Object.entries(documents).map(([documentId, documentData]) => ({
      update: {
        name: `projects/${projectId}/databases/(default)/documents/${collectionName}/${documentId}`,
        fields: toFirestoreFields(documentData)
      }
    }))
  );

  const response = await fetch(`${firestoreBaseUrl}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ writes })
  });

  if (!response.ok) throw new Error(`Firestore seed failed: ${response.status} ${await response.text()}`);
  return writes.length;
}

const rows = await readCsvRows(csvPath);
if (rows.length === 0) {
  throw new Error("CSV file did not contain any data rows.");
}

const dataset = buildStructuredDataset(rows);
const accessToken = await getCliAccessToken();
const documentCount = await commitDocuments(accessToken, dataset);

console.log(`Seeded ${documentCount} Firestore documents from ${rows.length} CSV rows.`);
console.log("Collections: salesOrders, salesCustomers, salesOrderLines, salesMonthlySummary");
