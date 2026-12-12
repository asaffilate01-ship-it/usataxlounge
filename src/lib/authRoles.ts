export type AppRole = "admin" | "preparer" | "reviewer" | "compliance" | "client";
export const isStaffRole = (role: AppRole | null): boolean =>
  role === "admin" || role === "preparer" || role === "reviewer" || role === "compliance";
export function resolveRole(roles: readonly string[]): AppRole | null {
  const priority: AppRole[] = ["admin", "compliance", "reviewer", "preparer", "client"];
  return priority.find(role => roles.includes(role)) ?? null;
}
