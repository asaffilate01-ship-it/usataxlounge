import { useSearchParams } from "react-router-dom";

export const clientTabs = ["overview", "workspace", "income", "documents", "filings", "sign", "messages", "settings"] as const;
export const staffTabs = ["overview", "clients", "review", "filings", "contracts", "esign", "documents", "messages", "inquiries", "settings"] as const;

export function resolveWorkspaceTab(value: string | null, allowed: readonly string[]): string {
  return value && allowed.includes(value) ? value : "overview";
}

// Only workspace paths and allowlisted tab identifiers survive sign-in.
// Do not carry arbitrary query parameters, client IDs, or external destinations.
export function workspaceReturnTo(value: unknown, staff: boolean): string {
  const base = staff ? "/admin" : "/client";
  if (typeof value !== "string") return base;
  const [path, query = ""] = value.split("?");
  if (path !== base) return base;
  const tab = resolveWorkspaceTab(new URLSearchParams(query).get("tab"), staff ? staffTabs : clientTabs);
  return tab === "overview" ? base : base + "?tab=" + tab;
}

export function useWorkspaceTab(allowed: readonly string[]) {
  const [params, setParams] = useSearchParams();
  const activeTab = resolveWorkspaceTab(params.get("tab"), allowed);
  function setActiveTab(next: string) {
    const tab = resolveWorkspaceTab(next, allowed);
    if (tab === activeTab) return;
    // Retain only the allowlisted workspace tab in newly authored URLs.
    setParams(tab === "overview" ? {} : { tab });
  }
  return [activeTab, setActiveTab] as const;
}
