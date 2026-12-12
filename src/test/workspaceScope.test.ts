import { describe, expect, it } from "vitest";
import { chooseWorkspaceRecord, scopedFinancialRecords, scopedFilings, recordedCashFlow, formatUsdCents } from "@/lib/workspaceScope";
describe("taxpayer and tax-year isolation", () => {
  const scope = { id: "e1", entity_id: "t1", tax_year: 2025 };
  it("never silently picks a taxpayer or year from multiple or invalid selections", () => {
    const rows = [{ id: "a" }, { id: "b" }];
    expect(chooseWorkspaceRecord(rows, null)).toBeNull();
    expect(chooseWorkspaceRecord(rows, "missing")).toBeNull();
    expect(chooseWorkspaceRecord(rows, "b")).toEqual(rows[1]);
    expect(chooseWorkspaceRecord([rows[0]], null)).toEqual(rows[0]);
  });
  it("excludes other entities, years and unlinked historical rows", () => {
    const rows = [{ engagement_id: "e1", entity_id: "t1", tax_year: 2025 }, { engagement_id: "e2", entity_id: "t1", tax_year: 2025 }, { engagement_id: "e1", entity_id: "t2", tax_year: 2025 }, { engagement_id: "e1", entity_id: "t1", tax_year: 2024 }, { engagement_id: null, entity_id: "t1", tax_year: 2025 }];
    expect(scopedFinancialRecords(rows, scope)).toEqual([rows[0]]);
    expect(scopedFinancialRecords(rows, null)).toEqual([]);
    expect(scopedFilings(rows, scope)).toEqual([rows[0], rows[2]]);
  });
  it("adds exact USD cents and flags invalid or foreign currency instead of mixing", () => {
    const result = recordedCashFlow([{ amount: 0.1, currency: "USD", type: "income" }, { amount: "0.20", currency: "USD", type: "income" }, { amount: 1.25, currency: "USD", type: "expense" }, { amount: 20, currency: "GBP", type: "income" }, { amount: 1.001, currency: "USD", type: "expense" }, { amount: -2, currency: "USD", type: "income" }]);
    expect(result).toEqual({ income: 30n, expenses: 125n, net: -95n, excluded: 3 });
    expect(formatUsdCents(result.net)).toBe("-$0.95");
    expect(formatUsdCents(100020n)).toBe("$1,000.20");
  });
});
