import { describe, expect, it } from "vitest";
import { isStaffRole, resolveRole } from "@/lib/authRoles";

describe("role resolution", () => {
  it("never invents a client role when the role record is missing or unknown", () => {
    expect(resolveRole([])).toBeNull();
    expect(resolveRole(["unknown"])).toBeNull();
    expect(resolveRole(["client"])).toBe("client");
  });
  it("recognises staff and resolves explicit priority", () => {
    expect(resolveRole(["client", "reviewer"])).toBe("reviewer");
    expect(isStaffRole("reviewer")).toBe(true);
    expect(isStaffRole("preparer")).toBe(true);
    expect(isStaffRole("compliance")).toBe(true);
    expect(isStaffRole("client")).toBe(false);
  });
});
