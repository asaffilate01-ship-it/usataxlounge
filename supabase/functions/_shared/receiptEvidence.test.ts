import { normalizeReceiptEvidence, resolveReceiptProvider, verifiedAal2Claim, imageByteLength } from "./receiptEvidence.ts";

function equal(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error("Expected " + String(expected) + ", got " + String(actual));
}
Deno.test("unknown and invalid evidence is not fabricated", () => {
  const data = normalizeReceiptEvidence({ amount: -42, date: "2026-02-30", businessUsePercentage: null });
  equal(data.amount, null); equal(data.date, null); equal(data.businessUsePercentage, null);
  equal(data.needsConfirmation.length >= 3, true);
  equal(normalizeReceiptEvidence({ amount: true, businessUsePercentage: true }).amount, null);
  equal(normalizeReceiptEvidence({ amount: " ", businessUsePercentage: 101 }).businessUsePercentage, null);
});
Deno.test("zero business use and signed line amounts are preserved", () => {
  const data = normalizeReceiptEvidence({ amount: "19.99", date: "2024-02-29", businessUsePercentage: 0, items: [{ name: "credit", amount: -2.25 }] });
  equal(data.amount, 19.99); equal(data.date, "2024-02-29"); equal(data.businessUsePercentage, 0);
  equal(data.items[0].amount, -2.25);
});
Deno.test("provider activation is explicit; never fall back to an unapproved endpoint", () => {
  const env: Record<string,string> = { TAXCENDA_RECEIPT_PROVIDER: "openai", TAXCENDA_RECEIPT_MODEL: "test-model", TAXCENDA_RECEIPT_API_KEY: "fixture-key" };
  const get = (key: string) => env[key];
  equal(resolveReceiptProvider(get), null);
  env.TAXCENDA_RECEIPT_PROVIDER_APPROVED = "true";
  equal(resolveReceiptProvider(get)?.url, "https://api.openai.com/v1/chat/completions");
  env.TAXCENDA_RECEIPT_PROVIDER = "https://untrusted.example";
  equal(resolveReceiptProvider(get), null);
  env.TAXCENDA_RECEIPT_PROVIDER = "lovable";
  equal(resolveReceiptProvider(get), null);
});
Deno.test("only aal2 for the authenticated subject is allowed after token verification", () => {
  const token = (sub: string, aal: string) => "header." + btoa(JSON.stringify({sub,aal})).replace(/=/g,"") + ".signature";
  equal(verifiedAal2Claim(token("client-a","aal2"),"client-a"), true);
  equal(verifiedAal2Claim(token("client-b","aal2"),"client-a"), false);
  equal(verifiedAal2Claim(token("client-a","aal1"),"client-a"), false);
  equal(verifiedAal2Claim("malformed","client-a"), false);
});
Deno.test("image MIME must match the decoded header", () => {
  const png = btoa("\x89PNG\r\n\x1a\n\x00\x00\x00\x00");
  equal(imageByteLength(png,"image/png"), 12);
  equal(imageByteLength(png,"image/jpeg"), null);
  equal(imageByteLength("not-valid","image/png"), null);
});
