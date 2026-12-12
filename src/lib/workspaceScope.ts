/** Client presentation guards. Server-side RLS and workflow constraints remain authoritative. */
export type WorkspaceScope = { id: string; entity_id: string; tax_year: number };
export const chooseWorkspaceRecord = <T extends { id: string }>(records: T[], requested: string | null): T | null =>
  requested ? records.find(r => r.id === requested) ?? null : records.length === 1 ? records[0] : null;
export const scopedFinancialRecords = <T extends { engagement_id: string | null; entity_id: string | null; tax_year: number | null }>(records: T[], scope: WorkspaceScope | null): T[] =>
  scope ? records.filter(r => r.engagement_id === scope.id && r.entity_id === scope.entity_id && r.tax_year === scope.tax_year) : [];
export const scopedFilings = <T extends { engagement_id: string | null; tax_year: number }>(records: T[], scope: WorkspaceScope | null): T[] =>
  scope ? records.filter(r => r.engagement_id === scope.id && r.tax_year === scope.tax_year) : [];
const cents = (amount: number | string): bigint | null => {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(amount));
  if (!match || !Number.isFinite(Number(amount)) || Number(amount) > 999999999999.99) return null;
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
};
export const recordedCashFlow = (rows: { amount: number | string; type: string; currency: string }[]) => {
  let income = 0n, expenses = 0n, excluded = 0;
  for (const row of rows) {
    const amount = cents(row.amount);
    if (row.currency !== "USD" || amount === null || amount <= 0n) { excluded++; continue; }
    if (row.type === "income") income += amount;
    else if (row.type === "expense") expenses += amount;
    else excluded++;
  }
  return { income, expenses, net: income - expenses, excluded };
};
export const formatUsdCents = (value: bigint): string => {
  const abs = value < 0n ? -value : value;
  return (value < 0n ? "-$" : "$") + (abs / 100n).toLocaleString("en-US") + "." + String(abs % 100n).padStart(2, "0");
};
