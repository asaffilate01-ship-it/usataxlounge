import { Menu, type LucideIcon } from "lucide-react";

type Item = { id: string; label: string; icon: LucideIcon; badge?: number };

export default function DashboardBottomNav({ items, primaryIds, activeTab, moreOpen, onSelect, onMore }: {
  items: Item[];
  primaryIds: readonly string[];
  activeTab: string;
  moreOpen: boolean;
  onSelect: (id: string) => void;
  onMore: () => void;
}) {
  const labels: Record<string, string> = {
    overview: "Home", workspace: "Tax", income: "Books", documents: "Files",
    messages: "Inbox", clients: "Clients", review: "Review", filings: "Filings",
  };
  return (
    <nav aria-label="Mobile workspace navigation" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-card/95 px-1 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      {primaryIds.map(id => {
        const item = items.find(candidate => candidate.id === id);
        if (!item) return null;
        const Icon = item.icon;
        return (
          <button key={id} type="button" aria-label={item.badge ? item.label + ", " + item.badge + " unread" : item.label} aria-pressed={activeTab === id} onClick={() => onSelect(id)}
            className={"relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] " + (activeTab === id ? "bg-accent/10 text-foreground" : "text-muted-foreground hover:bg-muted")}>
            <span className="relative">
              <Icon aria-hidden="true" className="h-5 w-5" />
              {!!item.badge && <span className="absolute -right-2 -top-1 rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">{item.badge > 9 ? "9+" : item.badge}</span>}
            </span>
            <span className="truncate">{labels[id] || item.label}</span>
          </button>
        );
      })}
      <button type="button" aria-label="More workspace sections" aria-expanded={moreOpen} onClick={onMore}
        className={"flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] " + (!primaryIds.includes(activeTab) || moreOpen ? "bg-accent/10 text-foreground" : "text-muted-foreground hover:bg-muted")}>
        <Menu aria-hidden="true" className="h-5 w-5" />
        More
      </button>
    </nav>
  );
}
