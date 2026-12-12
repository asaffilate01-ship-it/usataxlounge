import { describe, expect, it } from "vitest";
import { clientTabs, staffTabs, resolveWorkspaceTab, workspaceReturnTo } from "@/lib/workspaceNavigation";

describe("workspace navigation", () => {
  it("uses only known role-appropriate tab identifiers", () => {
    expect(resolveWorkspaceTab("documents", clientTabs)).toBe("documents");
    expect(resolveWorkspaceTab("review", clientTabs)).toBe("overview");
    expect(resolveWorkspaceTab("review", staffTabs)).toBe("review");
    expect(resolveWorkspaceTab(null, staffTabs)).toBe("overview");
  });
  it("preserves safe deep links without retaining client identifiers", () => {
    expect(workspaceReturnTo("/client?tab=documents&client_id=123", false)).toBe("/client?tab=documents");
    expect(workspaceReturnTo("/admin?tab=review", true)).toBe("/admin?tab=review");
  });
  it("rejects other roles and external destinations", () => {
    expect(workspaceReturnTo("/admin?tab=review", false)).toBe("/client");
    expect(workspaceReturnTo("https://example.com/client?tab=documents", false)).toBe("/client");
    expect(workspaceReturnTo("//example.com", true)).toBe("/admin");
    expect(workspaceReturnTo("/client?tab=../../admin", false)).toBe("/client");
  });
});
