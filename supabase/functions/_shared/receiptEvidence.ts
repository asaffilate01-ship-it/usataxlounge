// Provider-independent evidence parsing. Never infer a missing tax fact.
const entryKinds = new Set([
  "gross_income", "sales", "salary_wages", "interest_income", "rental_income",
  "sundry_income", "operating_expense", "cost_of_goods", "capital_asset",
  "owner_contribution", "owner_draw", "loan_proceeds", "loan_repayment", "other",
]);
const documentTypes = new Set(["receipt", "invoice", "bill", "credit_note", "other"]);
const maxAmount = 999_999_999_999.99;

export function decimalInRange(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !/^-?\d+(?:\.\d{1,2})?$/.test(value.trim()))) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) return null;
  return n;
}

export function validEvidenceDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

export function normalizeReceiptEvidence(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid evidence suggestion");
  const row = input as Record<string, unknown>;
  const date = validEvidenceDate(row.date);
  const amount = decimalInRange(row.amount, 0.01, maxAmount);
  const businessUsePercentage = decimalInRange(row.businessUsePercentage, 0, 100);
  const confirmations = Array.isArray(row.needsConfirmation)
    ? row.needsConfirmation.filter((v): v is string => typeof v === "string").slice(0, 12).map(v => v.slice(0, 240))
    : [];
  if (date === null) confirmations.push("Confirm the actual source-document date.");
  if (amount === null) confirmations.push("Confirm the gross total and whether the document is a credit or refund.");
  if (businessUsePercentage === null) confirmations.push("Confirm actual business use; no percentage has been inferred.");
  if (row.type !== "income" && row.type !== "expense") confirmations.push("Confirm the record type.");
  if (!entryKinds.has(String(row.entryKind))) confirmations.push("Confirm the accounting classification with your reviewer.");
  const confidence = typeof row.confidence === "number" && Number.isFinite(row.confidence) && row.confidence >= 0 && row.confidence <= 1 ? row.confidence : 0;
  const items: { name: string; amount: number }[] = [];
  if (Array.isArray(row.items)) {
    for (const item of row.items.slice(0, 100)) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      const value = decimalInRange(record.amount, -maxAmount, maxAmount);
      if (value !== null) items.push({ name: text(record.name, 240) || "Item", amount: value });
    }
  }
  return {
    type: row.type === "income" ? "income" : "expense",
    documentType: documentTypes.has(String(row.documentType)) ? String(row.documentType) : "other",
    entryKind: entryKinds.has(String(row.entryKind)) ? String(row.entryKind) : "other",
    category: text(row.category, 160),
    vendorName: text(row.vendorName, 240),
    description: text(row.description, 500),
    amount, date, businessUsePercentage, confidence, items,
    needsConfirmation: [...new Set(confirmations)],
  };
}

// Call only AFTER Supabase Auth has verified the exact token via getUser(token).
// This helper does not verify JWT signatures; it checks the verified token's claims.
export function verifiedAal2Claim(token: string, authenticatedUserId: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3 || !parts[1]) return false;
    const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "=")));
    return decoded.sub === authenticatedUserId && decoded.aal === "aal2";
  } catch { return false; }
}

export function resolveReceiptProvider(env: (name: string) => string | undefined) {
  // Operator approval is a deployment gate, NOT a substitute for any required taxpayer consent.
  if (env("TAXCENDA_RECEIPT_PROVIDER_APPROVED") !== "true") return null;
  const name = env("TAXCENDA_RECEIPT_PROVIDER");
  const model = env("TAXCENDA_RECEIPT_MODEL")?.trim();
  if (!model || !/^[A-Za-z0-9._:/-]{1,120}$/.test(model)) return null;
  if (name === "openai") {
    const key = env("TAXCENDA_RECEIPT_API_KEY");
    return key ? { name, model, key, url: "https://api.openai.com/v1/chat/completions" } as const : null;
  }
  if (name === "lovable") {
    const key = env("LOVABLE_API_KEY");
    return key ? { name, model, key, url: "https://ai.gateway.lovable.dev/v1/chat/completions" } as const : null;
  }
  return null;
}

export function imageByteLength(base64: string, mime: string): number | null {
  if (!base64 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  const length = base64.length / 4 * 3 - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
  try {
    const header = atob(base64.slice(0, 16));
    const jpg = header.charCodeAt(0) === 255 && header.charCodeAt(1) === 216 && header.charCodeAt(2) === 255;
    const png = header.startsWith("\x89PNG\r\n\x1a\n");
    const webp = header.startsWith("RIFF") && header.slice(8, 12) === "WEBP";
    if ((mime === "image/jpeg" && jpg) || (mime === "image/png" && png) || (mime === "image/webp" && webp)) return length;
    return null;
  } catch { return null; }
}
