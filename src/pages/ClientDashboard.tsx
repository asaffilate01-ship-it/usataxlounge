import { useState, useEffect, useRef, useCallback } from "react";
import DashboardBottomNav from "@/components/DashboardBottomNav";
import { useWorkspaceTab, clientTabs } from "@/lib/workspaceNavigation";
import { useNavigate } from "react-router-dom";
import {
  Home,
  FileText,
  FolderOpen,
  DollarSign,
  MessageSquare,
  Download,
  PenLine,
  LogOut,
  Plus,
  Settings,
  Send,
  CheckCircle2,
  Clock,
  AlertCircle,
  ChevronDown,
  Trash2,
  Loader2,
  TrendingUp,
  TrendingDown,
  BarChart3,
  Paperclip,
  File,
  Menu,
  X,
  ListChecks,
} from "lucide-react";
import SecureAttachment from "@/components/SecureAttachment";
import { openSigned } from "@/lib/storage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useIncomeExpenses } from "@/hooks/useIncomeExpenses";
import { TaxWorkspaceProvider, useTaxWorkspace } from "@/hooks/useTaxWorkspace";
import WorkspaceSelector from "@/components/client/WorkspaceSelector";
import { scopedFinancialRecords, scopedFilings, recordedCashFlow, formatUsdCents } from "@/lib/workspaceScope";
import { canEditEngagementEntries, validateFinancialEntry } from "@/lib/financialEntry";
import { useFilings } from "@/hooks/useFilings";
import { usePresence } from "@/hooks/usePresence";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import NotificationDropdown from "@/components/client/NotificationDropdown";
import ProfileSettings from "@/components/client/ProfileSettings";
import ExportButtons from "@/components/client/ExportButtons";
import OnboardingQuestionnaire from "@/components/client/OnboardingQuestionnaire";
import { useMessages } from "@/hooks/useMessages";
import { supabase } from "@/integrations/supabase/client";
import DocumentsSection from "@/components/admin/DocumentsSection";
import ClientESignSection from "@/components/client/ClientESignSection";
import MFASettings from "@/components/client/MFASettings";
import GDPRDataRights from "@/components/client/GDPRDataRights";
import ReceiptScanner from "@/components/client/ReceiptScanner";
import DashboardCharts from "@/components/client/DashboardCharts";
import TaxWorkspace from "@/components/client/TaxWorkspace";
import { useInactivityTimeout } from "@/hooks/useInactivityTimeout";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const formatTimeAgo = (dateStr: string) => {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
};

const statusIcon = (status: string) => {
  switch (status) {
    case "filed":
    case "accepted": return <CheckCircle2 className="h-4 w-4 text-success" />;
    case "in_review":
    case "submitted":
    case "pending": return <Clock className="h-4 w-4 text-warning" />;
    default: return <AlertCircle className="h-4 w-4 text-muted-foreground" />;
  }
};

const MessageTicks = ({ status }: { status: "sending" | "sent" | "delivered" | "read" }) => {
  if (status === "sending") {
    return <Clock className="h-3 w-3 text-muted-foreground/40 shrink-0" />;
  }
  const tickClass = status === "read" ? "text-accent" : "text-muted-foreground/60";
  if (status === "sent") {
    return (
      <svg viewBox="0 0 16 11" className={`h-3.5 w-4 ${tickClass} shrink-0`}>
        <path fill="currentColor" d="M11.071.653a.457.457 0 0 0-.304-.102.493.493 0 0 0-.381.178L6.044 6.36 3.614 3.98a.457.457 0 0 0-.686 0 .48.48 0 0 0 0 .673l2.74 2.682a.474.474 0 0 0 .686-.017L11.128 1.31a.48.48 0 0 0-.057-.657Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 11" className={`h-3.5 w-4 ${tickClass} shrink-0`}>
      <path fill="currentColor" d="M11.071.653a.457.457 0 0 0-.304-.102.493.493 0 0 0-.381.178L6.044 6.36 3.614 3.98a.457.457 0 0 0-.686 0 .48.48 0 0 0 0 .673l2.74 2.682a.474.474 0 0 0 .686-.017L11.128 1.31a.48.48 0 0 0-.057-.657Z" />
      <path fill="currentColor" d="M14.071.653a.457.457 0 0 0-.304-.102.493.493 0 0 0-.381.178L9.044 6.36l-.429-.42-.686.673.429.42a.474.474 0 0 0 .686-.017L14.128 1.31a.48.48 0 0 0-.057-.657Z" />
    </svg>
  );
};

const ClientDashboard = () => {
  const [activeTab, setActiveTab] = useWorkspaceTab(clientTabs);
  const [newMessage, setNewMessage] = useState("");
  const [sendingMessages, setSendingMessages] = useState<Set<string>>(new Set());
  const { toast } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const { user, profile, signOut } = useAuth();
  const navigate = useNavigate();
  const { items: incomeExpenses, loading: ieLoading, loadError: financialLoadError, addItem, deleteItem, refetch: refetchIncomeExpenses } = useIncomeExpenses();
  const taxWorkspace = useTaxWorkspace();
  const { filings, loading: filingsLoading, loadError: filingsLoadError, refetch: refetchFilings } = useFilings(user?.id);
  const { isOnline: checkOnline, fetchPresence } = usePresence();

  // Onboarding check
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(null);
  useEffect(() => {
    const checkOnboarding = async () => {
      if (!user) return;
      const { data } = await supabase
        .from("profiles")
        .select("onboarding_completed")
        .eq("user_id", user.id)
        .single();
      setOnboardingDone(data?.onboarding_completed ?? false);
    };
    checkOnboarding();
  }, [user]);

  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [showFilingArchive, setShowFilingArchive] = useState(false);
  const [newEntry, setNewEntry] = useState({
    type: "income" as "income" | "expense",
    entryKind: "gross_income",
    category: "",
    vendorName: "",
    description: "",
    amount: "",
    transactionDate: "",
    businessUsePercentage: "",
  });
  useEffect(() => {
    setAddDialogOpen(false);
    setShowFilingArchive(false);
    setNewEntry({ type: "income", entryKind: "gross_income", category: "", vendorName: "", description: "", amount: "", transactionDate: "", businessUsePercentage: "" });
  }, [taxWorkspace.engagement?.id]);

  // Real-time messaging
  const [adminId, setAdminId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const findAdmin = async () => {
      const { data } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "admin")
        .limit(1);
      if (data && data.length > 0) {
        setAdminId(data[0].user_id);
        fetchPresence([data[0].user_id]);
      }
    };
    findAdmin();
  }, []);

  const { messages, loading: messagesLoading, sendMessage, markConversationRead } = useMessages(adminId || undefined);
  const unreadMessageCount = messages.filter((m) => !m.read && m.sender_id !== user?.id).length;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    if (adminId && activeTab === "messages") {
      markConversationRead(adminId);
    }
  }, [messages, activeTab]);

  const handleAddEntry = async () => {
    if (taxWorkspace.loading || taxWorkspace.loadError) {
      toast({ title: "Tax workspace unavailable", description: "Reload the workspace before saving financial records.", variant: "destructive" });
      return;
    }
    if (!taxWorkspace.engagement) {
      toast({ title: "Create your tax workspace first", description: "Select Tax Workspace to begin your tax year.", variant: "destructive" });
      return;
    }
    const validationError = validateFinancialEntry({
      type: newEntry.type,
      category: newEntry.category,
      amount: Number(newEntry.amount),
      transactionDate: newEntry.transactionDate,
      businessUsePercentage: newEntry.businessUsePercentage.trim() === "" ? NaN : Number(newEntry.businessUsePercentage),
    });
    if (validationError) {
      toast({ title: "Check your entry", description: validationError, variant: "destructive" });
      return;
    }
    const saved = await addItem({
      type: newEntry.type,
      category: newEntry.category,
      description: newEntry.description,
      amount: parseFloat(newEntry.amount),
      entryKind: newEntry.entryKind,
      transactionDate: newEntry.transactionDate,
      vendorName: newEntry.vendorName,
      businessUsePercentage: Number(newEntry.businessUsePercentage),
      createdSource: "manual",
      engagementId: taxWorkspace.engagement.id,
    });
    if (!saved) return;
    setNewEntry({
      type: "income",
      entryKind: "gross_income",
      category: "",
      vendorName: "",
      description: "",
      amount: "",
      transactionDate: "",
      businessUsePercentage: "",
    });
    setAddDialogOpen(false);
  };

  const handleSendMessage = async (receiverId: string, content: string, attachment?: { url: string; name: string; type: string }) => {
    const tempId = `sending-${Date.now()}`;
    setSendingMessages((prev) => new Set(prev).add(tempId));
    const error = await sendMessage(receiverId, content, attachment);
    setSendingMessages((prev) => {
      const next = new Set(prev);
      next.delete(tempId);
      return next;
    });
    return error;
  };

  const handleSignOut = useCallback(async () => {
    await signOut();
    navigate("/");
  }, [signOut, navigate]);

  // 15-minute inactivity timeout (IRS Pub 4557)
  useInactivityTimeout(handleSignOut, !!user);

  // Show onboarding if not completed
  if (onboardingDone === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin h-8 w-8 border-4 border-accent border-t-transparent rounded-full" />
      </div>
    );
  }
  if (!onboardingDone) {
    return <OnboardingQuestionnaire onComplete={() => setOnboardingDone(true)} />;
  }

  const initials = profile?.full_name
    ? profile.full_name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)
    : "U";

  const navItems = [
    { id: "overview", label: "Overview", icon: Home },
    { id: "workspace", label: "Tax Workspace", icon: ListChecks },
    { id: "income", label: "Income & Expenses", icon: DollarSign },
    { id: "documents", label: "Documents", icon: FolderOpen },
    { id: "filings", label: "My Filings", icon: FileText },
    { id: "sign", label: "E-Sign & Approve", icon: PenLine },
    { id: "messages", label: "Messages", icon: MessageSquare, badge: unreadMessageCount > 0 ? unreadMessageCount : undefined },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const scope = taxWorkspace.loading || taxWorkspace.loadError ? null : taxWorkspace.engagement;
  const selectedYearEntries = scopedFinancialRecords(incomeExpenses, scope);
  const selectedFilings = scopedFilings(filings, scope);
  const visibleFilings = showFilingArchive ? filings : selectedFilings;
  const totals = recordedCashFlow(selectedYearEntries);
  const totalsUnavailable = financialLoadError || ieLoading || !scope || totals.excluded > 0;
  const clientScope = user && scope ? { userId: user.id, entityId: scope.entity_id, engagementId: scope.id, taxYear: scope.tax_year, editable: canEditEngagementEntries(scope.workflow_status) } : undefined;

  const incomeExpenseColumns = [
    { key: "category", label: "Category" },
    { key: "type", label: "Type" },
    { key: "description", label: "Description" },
    { key: "amount", label: "Amount" },
    { key: "currency", label: "Currency" },
    { key: "tax_year", label: "Tax year" },
    { key: "entity_id", label: "Entity ID" },
    { key: "engagement_id", label: "Engagement ID" },
    { key: "transaction_date", label: "Transaction date" },
  ];

  const filingColumns = [
    { key: "form_type", label: "Form" },
    { key: "tax_year", label: "Year" },
    { key: "engagement_id", label: "Engagement ID" },
    { key: "status", label: "Status" },
    { key: "submitted_at", label: "Recorded submission date" },
    { key: "irs_confirmation", label: "Recorded provider reference" },
  ];

  const SidebarContent = () => (
    <>
      <div className="p-5 border-b border-white/10">
        <Logo size="md" />
      </div>
      <nav aria-label="Workspace sections" className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => (
          <button
            key={item.id}
            aria-current={activeTab === item.id ? "page" : undefined}
            onClick={() => { setActiveTab(item.id); setMobileSidebarOpen(false); }}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
              activeTab === item.id
                ? "bg-white/15 text-white shadow-sm"
                : "text-white/60 hover:bg-white/8 hover:text-white/90"
            }`}
          >
            <span className="flex items-center gap-3">
              <item.icon className="h-4 w-4" />
              {item.label}
            </span>
            {item.badge && (
              <span className="bg-accent text-accent-foreground text-xs font-bold px-2 py-0.5 rounded-full">
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="p-3 border-t border-white/10">
        <div className="flex items-center gap-3 px-3 py-2 mb-2">
          <div className="w-8 h-8 rounded-full bg-accent flex items-center justify-center text-accent-foreground font-semibold text-xs">
            {initials}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-white truncate">{profile?.full_name || "Client"}</p>
            <p className="text-xs text-white/50">Client Portal</p>
          </div>
        </div>
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-white/60 hover:bg-white/8 hover:text-white/90 transition-all"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* Mobile sidebar overlay */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileSidebarOpen(false)} />
          <aside className="relative w-64 h-full flex flex-col" style={{ background: "var(--gradient-hero)" }}>
            <button
              aria-label="Close workspace menu"
              onClick={() => setMobileSidebarOpen(false)}
              className="absolute top-4 right-4 text-white/60 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className={`hidden lg:flex ${sidebarOpen ? "w-64" : "w-0 overflow-hidden"} transition-all duration-300 flex-col shrink-0`}
        style={{ background: "var(--gradient-hero)" }}>
        <SidebarContent />
      </aside>

      {/* Main */}
      <main className="flex-1 flex flex-col min-w-0 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <header className="h-14 border-b border-border bg-card flex items-center justify-between px-4 sm:px-6 shrink-0">
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Open workspace menu" aria-expanded={mobileSidebarOpen} onClick={() => setMobileSidebarOpen(true)} className="lg:hidden text-muted-foreground hover:text-foreground">
              <Menu className="h-5 w-5" />
            </button>
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="hidden lg:block text-muted-foreground hover:text-foreground">
              <ChevronDown className={`h-5 w-5 transition-transform ${sidebarOpen ? "rotate-90" : "-rotate-90"}`} />
            </button>
            <h1 className="font-display text-lg font-semibold text-foreground">
              {navItems.find(n => n.id === activeTab)?.label || "Dashboard"}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <NotificationDropdown />
          </div>
        </header>

        <div className="flex-1 p-4 sm:p-6 overflow-auto">
          {["overview", "workspace", "income", "documents", "filings", "sign"].includes(activeTab) && <WorkspaceSelector disabled={addDialogOpen} />}
          {["overview", "income"].includes(activeTab) && totals.excluded > 0 && <p role="alert" className="mb-4 rounded-lg border border-warning/30 p-3 text-sm">Some amounts or currencies require review. USD totals are withheld rather than mixing currencies or invalid records.</p>}
          {/* Overview */}
          {activeTab === "overview" && (
            <div className="space-y-6 animate-fade-in">
              {(financialLoadError || filingsLoadError) && (
                <div role="alert" className="rounded-xl border border-destructive/30 bg-card p-4 text-sm text-foreground">
                  Some dashboard records could not be loaded. Financial totals or filing counts may be incomplete.
                  <Button size="sm" variant="outline" className="ml-3" onClick={() => { void refetchIncomeExpenses(); void refetchFilings(); }}>Retry loading</Button>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                <div className="p-5 rounded-2xl border border-border bg-card shadow-elegant">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-medium text-muted-foreground">Recorded inflows</p>
                    <div className="w-10 h-10 rounded-xl bg-success/10 flex items-center justify-center">
                      <TrendingUp className="h-5 w-5 text-success" />
                    </div>
                  </div>
                  <p className="text-2xl font-display font-bold text-foreground">{totalsUnavailable ? "—" : formatUsdCents(totals.income)}</p>
                  <p className="text-xs text-muted-foreground mt-1">{selectedYearEntries.filter(i => i.type === "income").length} entries</p>
                </div>
                <div className="p-5 rounded-2xl border border-border bg-card shadow-elegant">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-medium text-muted-foreground">Recorded outflows</p>
                    <div className="w-10 h-10 rounded-xl bg-destructive/10 flex items-center justify-center">
                      <TrendingDown className="h-5 w-5 text-destructive" />
                    </div>
                  </div>
                  <p className="text-2xl font-display font-bold text-foreground">{totalsUnavailable ? "—" : formatUsdCents(totals.expenses)}</p>
                  <p className="text-xs text-muted-foreground mt-1">{selectedYearEntries.filter(i => i.type === "expense").length} entries</p>
                </div>
                <div className="p-5 rounded-2xl border border-border bg-card shadow-elegant">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-medium text-muted-foreground">Net recorded</p>
                    <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center">
                      <BarChart3 className="h-5 w-5 text-accent" />
                    </div>
                  </div>
                  <p className="text-2xl font-display font-bold text-gradient-accent">{totalsUnavailable ? "—" : formatUsdCents(totals.net)}</p>
                  <p className="text-xs text-muted-foreground mt-1">Not taxable income or tax liability · {taxWorkspace.engagement ? `tax year ${taxWorkspace.engagement.tax_year}` : "start a tax workspace"}</p>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-card shadow-elegant p-5">
                <h3 className="font-display text-lg font-semibold text-foreground mb-4">Recent Filings</h3>
                {filingsLoading ? (
                  <div className="flex items-center justify-center py-10">
                    <Loader2 className="h-6 w-6 animate-spin text-accent" />
                  </div>
                ) : filingsLoadError ? (
                  <p role="alert" className="text-sm text-destructive py-4">Filing records could not be loaded. Please retry from the dashboard.</p>
                ) : selectedFilings.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4">No filings for the selected tax year. Select a workspace or open the account archive.</p>
                ) : (
                  <div className="space-y-3">
                    {selectedFilings.slice(0, 5).map((f) => (
                      <div key={f.id} className="flex items-center justify-between py-3 border-b border-border last:border-0">
                        <div className="flex items-center gap-3">
                          {statusIcon(f.status || "draft")}
                          <div>
                            <p className="font-medium text-sm text-foreground">{f.form_type} — {f.tax_year}</p>
                            <p className="text-xs text-muted-foreground">{f.submitted_at ? new Date(f.submitted_at).toLocaleDateString() : "Pending"}</p>
                          </div>
                        </div>
                        <Badge variant="secondary" className={
                          f.status === "filed" || f.status === "accepted" ? "bg-success/10 text-success border-success/20" :
                          f.status === "in_review" || f.status === "submitted" ? "bg-warning/10 text-warning border-warning/20" : ""
                        }>
                          {f.status || "draft"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Charts */}
              {!totalsUnavailable && !filingsLoading && !filingsLoadError && <DashboardCharts incomeExpenses={selectedYearEntries} filings={selectedFilings} />}
            </div>
          )}

          {/* Tax workspace */}
          {activeTab === "workspace" && <TaxWorkspace key={scope?.id ?? "unselected"} onNavigate={setActiveTab} />}

          {/* Income & Expenses */}
          {activeTab === "income" && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <h2 className="font-display text-xl font-bold text-foreground">Income & Expenses</h2>
                <div className="flex gap-2 flex-wrap">
                  <ReceiptScanner key={scope?.id ?? "unselected"} onExtracted={(data) => addItem(data)} />
                  <ExportButtons data={selectedYearEntries} filename={`income-expenses-${scope?.tax_year ?? "unselected"}`} columns={incomeExpenseColumns} />
                  <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
                    <DialogTrigger asChild>
                      <Button disabled={taxWorkspace.loading || !!taxWorkspace.loadError || !!financialLoadError || !taxWorkspace.engagement || !canEditEngagementEntries(taxWorkspace.engagement.workflow_status)} className="bg-accent text-accent-foreground hover:bg-brand-green-dark">
                        <Plus className="h-4 w-4 mr-2" /> Add Entry
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Add a financial record</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4 pt-2">
                        <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
                          {taxWorkspace.engagement
                            ? `Recording against ${taxWorkspace.entity?.legal_name ?? "your taxpayer"} · tax year ${taxWorkspace.engagement.tax_year}`
                            : "Create a Tax Workspace before entering financial transactions."}
                        </p>
                        <div>
                          <Label>Type</Label>
                          <Select value={newEntry.type} onValueChange={(v) => setNewEntry({ ...newEntry, type: v as "income" | "expense", entryKind: v === "income" ? "gross_income" : "operating_expense" })}>
                            <SelectTrigger className="mt-1.5">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="income">Income</SelectItem>
                              <SelectItem value="expense">Expense</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label>Accounting treatment</Label>
                          <Select value={newEntry.entryKind} onValueChange={(value) => setNewEntry({ ...newEntry, entryKind: value })}>
                            <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="gross_income">Gross income</SelectItem>
                              <SelectItem value="sales">Sales revenue</SelectItem>
                              <SelectItem value="salary_wages">Salary / wages</SelectItem>
                              <SelectItem value="interest_income">Interest income</SelectItem>
                              <SelectItem value="rental_income">Rental income</SelectItem>
                              <SelectItem value="sundry_income">Sundry income</SelectItem>
                              <SelectItem value="operating_expense">Operating expense</SelectItem>
                              <SelectItem value="cost_of_goods">Cost of goods sold</SelectItem>
                              <SelectItem value="capital_asset">Capital asset</SelectItem>
                              <SelectItem value="owner_contribution">Owner contribution</SelectItem>
                              <SelectItem value="owner_draw">Owner draw</SelectItem>
                              <SelectItem value="loan_proceeds">Loan proceeds</SelectItem>
                              <SelectItem value="loan_repayment">Loan repayment</SelectItem>
                              <SelectItem value="other">Other / reviewer to classify</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label htmlFor="entry-category">Category</Label>
                          <Input className="mt-1.5" id="entry-category" placeholder="e.g. Consulting revenue, Software, Equipment" value={newEntry.category} onChange={(e) => setNewEntry({ ...newEntry, category: e.target.value })} />
                        </div>
                        <div>
                          <Label htmlFor="entry-vendor">Vendor, customer or payer</Label>
                          <Input className="mt-1.5" id="entry-vendor" placeholder="e.g. Acme Corp" value={newEntry.vendorName} onChange={(e) => setNewEntry({ ...newEntry, vendorName: e.target.value })} />
                        </div>
                        <div>
                          <Label htmlFor="entry-description">Description (optional)</Label>
                          <Input className="mt-1.5" id="entry-description" placeholder="e.g. Acme Corp" value={newEntry.description} onChange={(e) => setNewEntry({ ...newEntry, description: e.target.value })} />
                        </div>
                        <div>
                          <Label htmlFor="entry-amount">Amount ($)</Label>
                          <Input className="mt-1.5" id="entry-amount" type="number" min="0.01" step="0.01" placeholder="0.00" value={newEntry.amount} onChange={(e) => setNewEntry({ ...newEntry, amount: e.target.value })} />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <Label htmlFor="entry-date">Transaction date</Label>
                            <Input className="mt-1.5" id="entry-date" type="date" value={newEntry.transactionDate} onChange={(e) => setNewEntry({ ...newEntry, transactionDate: e.target.value })} />
                          </div>
                          <div>
                            <Label htmlFor="entry-business-use">Business use (%)</Label>
                            <Input className="mt-1.5" id="entry-business-use" type="number" min="0" max="100" step="0.01" value={newEntry.businessUsePercentage} onChange={(e) => setNewEntry({ ...newEntry, businessUsePercentage: e.target.value })} />
                          </div>
                        </div>
                        <Button onClick={handleAddEntry} disabled={!taxWorkspace.engagement || !!validateFinancialEntry({
                          type: newEntry.type,
                          category: newEntry.category,
                          amount: Number(newEntry.amount),
                          transactionDate: newEntry.transactionDate,
                          businessUsePercentage: newEntry.businessUsePercentage.trim() === "" ? NaN : Number(newEntry.businessUsePercentage),
                        })} className="w-full bg-accent text-accent-foreground hover:bg-brand-green-dark">
                          Add Entry
                        </Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>
              {taxWorkspace.loadError && (
                <div className="rounded-xl border border-destructive/30 bg-card p-4 text-sm">
                  <p role="alert" className="font-semibold text-foreground">Unable to verify your tax workspace</p>
                  <p className="mt-1 text-muted-foreground">{taxWorkspace.loadError}</p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => taxWorkspace.refetch()}>Retry loading records</Button>
                </div>
              )}
              {!taxWorkspace.engagement && !taxWorkspace.loading && !taxWorkspace.loadError && (
                <div className="rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm">
                  <p className="font-semibold text-foreground">Start a tax-year workspace first</p>
                  <p className="mt-1 text-muted-foreground">Income and expense entries must be connected to the correct taxpayer and filing year.</p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => setActiveTab("workspace")}>Open Tax Workspace</Button>
                </div>
              )}
              {taxWorkspace.engagement && !canEditEngagementEntries(taxWorkspace.engagement.workflow_status) && (
                <p className="rounded-lg border border-border p-3 text-sm text-muted-foreground">
                  Tax year {taxWorkspace.engagement.tax_year} is in {taxWorkspace.engagement.workflow_status.replace(/_/g, " ")}. New client entries are locked pending professional review.
                </p>
              )}

              {ieLoading ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="h-8 w-8 animate-spin text-accent" />
                </div>
              ) : financialLoadError ? (
                <div role="alert" className="rounded-xl border border-destructive/30 bg-card p-5 text-sm">
                  <p className="font-semibold text-foreground">Financial records unavailable</p>
                  <p className="mt-2 text-muted-foreground">{financialLoadError}</p>
                  <Button variant="outline" className="mt-3" onClick={() => refetchIncomeExpenses()}>Retry</Button>
                </div>
              ) : selectedYearEntries.length === 0 ? (
                <div className="text-center py-20 text-muted-foreground">
                  <DollarSign className="h-12 w-12 mx-auto mb-4 opacity-30" />
                  <p className="font-display text-lg">No entries yet</p>
                  <p className="text-sm mt-1">Click "Add Entry" to start tracking your income and expenses.</p>
                </div>
              ) : (
                <div className="rounded-2xl border border-border bg-card shadow-elegant overflow-x-auto">
                  <table className="w-full min-w-[600px]">
                    <thead>
                      <tr className="border-b border-border bg-muted/50">
                        <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-3">Category</th>
                        <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-3">Type</th>
                        <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-3">Treatment</th>
                        <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-3">Vendor / description</th>
                        <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-3">Date</th>
                        <th className="text-right text-xs font-semibold text-muted-foreground px-5 py-3">Amount</th>
                        <th className="text-right text-xs font-semibold text-muted-foreground px-5 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedYearEntries.map((item) => (
                        <tr key={item.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                          <td className="px-5 py-3 text-sm font-medium text-foreground">{item.category}</td>
                          <td className="px-5 py-3">
                            <Badge variant="secondary" className={item.type === "income" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}>
                              {item.type === "income" ? "Income" : "Expense"}
                            </Badge>
                          </td>
                          <td className="px-5 py-3 text-sm text-muted-foreground capitalize">{item.entry_kind.replace(/_/g, " ")}</td>
                          <td className="px-5 py-3 text-sm text-muted-foreground"><span className="block text-foreground">{item.vendor_name || "—"}</span>{item.description || ""}</td>
                          <td className="px-5 py-3 text-sm text-muted-foreground">{item.transaction_date ? new Date(`${item.transaction_date}T00:00:00`).toLocaleDateString() : "—"}</td>
                          <td className="px-5 py-3 text-sm font-semibold text-foreground text-right">
                            {item.currency} {Number(item.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" disabled={!scope || !canEditEngagementEntries(scope.workflow_status)} onClick={() => deleteItem(item.id)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {!ieLoading && !financialLoadError && incomeExpenses.length > 0 && <div className="rounded-xl border border-border p-4"><p className="text-sm font-medium">Account-wide record archive</p><p className="mb-3 text-xs text-muted-foreground">Includes other years and unassigned historical records. Export for professional reconciliation; never automatically included in this year’s totals.</p><ExportButtons data={incomeExpenses} filename="all-financial-records-archive" columns={incomeExpenseColumns} /></div>}
              {selectedYearEntries.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl border border-success/20 bg-success/5">
                    <p className="text-xs text-muted-foreground">Recorded inflows</p>
                    <p className="text-lg font-semibold text-success">{totalsUnavailable ? "—" : formatUsdCents(totals.income)}</p>
                  </div>
                  <div className="p-4 rounded-xl border border-destructive/20 bg-destructive/5">
                    <p className="text-xs text-muted-foreground">Recorded outflows</p>
                    <p className="text-lg font-semibold text-destructive">{totalsUnavailable ? "—" : formatUsdCents(totals.expenses)}</p>
                  </div>
                  <div className="p-4 rounded-xl border border-accent/20 bg-accent/5">
                    <p className="text-xs text-muted-foreground">Net</p>
                    <p className="text-lg font-semibold text-foreground">{totalsUnavailable ? "—" : formatUsdCents(totals.net)}</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Documents */}
          {activeTab === "documents" && <DocumentsSection key={scope?.id ?? "unselected"} clientScope={clientScope} clientUserId={user?.id} onDocumentChange={taxWorkspace.refetch} />}

          {/* Filings */}
          {activeTab === "filings" && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <h2 className="font-display text-xl font-bold text-foreground">My Filings</h2>
                <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setShowFilingArchive(v => !v)}>{showFilingArchive ? "Selected tax year" : "All my filings (archive)"}</Button>{visibleFilings.length > 0 && <ExportButtons data={visibleFilings} filename={showFilingArchive ? "filings-archive" : `filings-${scope?.tax_year ?? "unselected"}`} columns={filingColumns} />}</div>
              </div>
              {showFilingArchive && <p className="text-sm text-muted-foreground">Read-only account archive, including records that have not been linked to a tax workspace.</p>}
              {filingsLoading ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="h-8 w-8 animate-spin text-accent" />
                </div>
              ) : filingsLoadError ? (
                <div role="alert" className="rounded-xl border border-destructive/30 bg-card p-5 text-sm">
                  <p className="font-semibold text-foreground">Filing records unavailable</p>
                  <p className="mt-2 text-muted-foreground">{filingsLoadError}</p>
                  <Button variant="outline" className="mt-3" onClick={() => refetchFilings()}>Retry</Button>
                </div>
              ) : visibleFilings.length === 0 ? (
                <div className="text-center py-20 text-muted-foreground">
                  <FileText className="h-12 w-12 mx-auto mb-4 opacity-30" />
                  <p className="font-display text-lg">No filings yet</p>
                  <p className="text-sm mt-1">Select a taxpayer and tax year, or use the account archive to view historical records.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {visibleFilings.map((f) => (
                    <div key={f.id} className="p-5 rounded-2xl border border-border bg-card shadow-elegant flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center">
                          <FileText className="h-5 w-5 text-accent" />
                        </div>
                        <div>
                          <p className="font-medium text-foreground">{f.form_type} — Tax Year {f.tax_year}</p>
                          <p className="text-sm text-muted-foreground">
                            {f.submitted_at ? `Recorded submission: ${new Date(f.submitted_at).toLocaleDateString()}` : "No submission recorded"}
                            {f.irs_confirmation ? ` • Recorded reference: ${f.irs_confirmation}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge variant="secondary" className={
                          f.status === "filed" || f.status === "accepted" ? "bg-success/10 text-success border-success/20" :
                          f.status === "rejected" ? "bg-destructive/10 text-destructive border-destructive/20" :
                          f.status === "in_review" || f.status === "submitted" ? "bg-warning/10 text-warning border-warning/20" : ""
                        }>
                          {statusIcon(f.status || "draft")}
                          <span className="ml-1">{f.status || "draft"}</span>
                        </Badge>
                        {f.file_url && (
                          <Button variant="outline" size="sm" onClick={async () => {
                             const opened = await openSigned("documents", f.file_url);
                             if (!opened) toast({
                               title: "Unable to open final package",
                               description: "The private filing document could not be accessed. Contact your tax professional.",
                               variant: "destructive",
                             });
                           }}>
                            <Download className="h-4 w-4 mr-1" /> Download
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* E-Sign */}
          {activeTab === "sign" && (scope ? <ClientESignSection key={scope.id} userId={user?.id} engagementId={scope.id} taxYear={scope.tax_year} /> : <p className="rounded-xl border border-border p-6 text-sm text-muted-foreground">Choose a taxpayer and tax year to see filing authorizations.</p>)}

          {/* Messages */}
          {activeTab === "messages" && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex items-center gap-3">
                <h2 className="font-display text-xl font-bold text-foreground">Messages</h2>
                {adminId && (
                  <div className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${checkOnline(adminId) ? "bg-success animate-pulse" : "bg-muted-foreground/40"}`} />
                    <span className="text-xs text-muted-foreground">{checkOnline(adminId) ? "Online" : "Offline"}</span>
                  </div>
                )}
              </div>
              <div className="rounded-2xl border border-border bg-card shadow-elegant flex flex-col" style={{ height: "calc(100vh - 200px)" }}>
                <div className="flex-1 p-5 overflow-auto space-y-4">
                  {messagesLoading ? (
                    <div className="flex items-center justify-center py-20">
                      <Loader2 className="h-8 w-8 animate-spin text-accent" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="text-center py-20 text-muted-foreground">
                      <MessageSquare className="h-12 w-12 mx-auto mb-4 opacity-30" />
                      <p className="font-display text-lg">No messages yet</p>
                      <p className="text-sm mt-1">Send a message to your tax agent.</p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isMe = msg.sender_id === user?.id;
                      const timeAgo = formatTimeAgo(msg.created_at);
                      const status: "sending" | "sent" | "delivered" | "read" = msg.read ? "read" : "delivered";
                      return (
                        <div key={msg.id} className={`flex ${isMe ? "justify-end" : "justify-start"}`}>
                          <div className={`max-w-[85%] sm:max-w-md px-4 py-3 rounded-2xl ${isMe ? "bg-accent/10 text-foreground" : "bg-muted text-foreground"}`}>
                            <p className="text-xs font-semibold text-muted-foreground mb-1">{isMe ? "You" : "Tax Agent"}</p>
                            {msg.attachment_url && (
                              <div className="mb-2">
                                <SecureAttachment url={msg.attachment_url} name={msg.attachment_name} type={msg.attachment_type} />
                              </div>
                            )}
                            {msg.content && !msg.content.startsWith("📎 ") && <p className="text-sm">{msg.content}</p>}
                            <div className="flex items-center justify-end gap-1 mt-1">
                              <span className="text-[10px] text-muted-foreground/60">{timeAgo}</span>
                              {isMe && <MessageTicks status={status} />}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>
                <div className="border-t border-border p-3 sm:p-4 flex gap-2 sm:gap-3">
                  <label className="cursor-pointer flex items-center">
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*,.pdf,.doc,.docx,.txt,.csv,.xlsx"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file || !adminId || !user) return;
                        const filePath = `${user.id}/${Date.now()}_${file.name}`;
                        const { data, error } = await supabase.storage.from("message-attachments").upload(filePath, file);
                        if (error) {
                          toast({ title: "Upload Error", description: error.message, variant: "destructive" });
                          return;
                        }

                        handleSendMessage(adminId, newMessage, { url: data.path, name: file.name, type: file.type });
                        setNewMessage("");
                        e.target.value = "";
                      }}
                    />
                    <div className="h-10 w-10 rounded-md border border-input bg-background flex items-center justify-center hover:bg-muted transition-colors">
                      <Paperclip className="h-4 w-4 text-muted-foreground" />
                    </div>
                  </label>
                  <Input
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    placeholder="Type a message..."
                    className="flex-1"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && adminId) {
                        e.preventDefault();
                        handleSendMessage(adminId, newMessage);
                        setNewMessage("");
                      }
                    }}
                  />
                  <Button
                    className="bg-accent text-accent-foreground hover:bg-brand-green-dark"
                    disabled={!adminId || !newMessage.trim()}
                    onClick={() => {
                      if (adminId) {
                        handleSendMessage(adminId, newMessage);
                        setNewMessage("");
                      }
                    }}
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Settings */}
          {activeTab === "settings" && (
            <div className="space-y-6 animate-fade-in">
              <h2 className="font-display text-xl font-bold text-foreground">Settings</h2>
              <ProfileSettings />
              <MFASettings />
              <GDPRDataRights />
            </div>
          )}
        </div>
      </main>
      <DashboardBottomNav items={navItems} primaryIds={["overview","workspace","documents","messages"]} activeTab={activeTab} moreOpen={mobileSidebarOpen} onSelect={setActiveTab} onMore={() => setMobileSidebarOpen(true)} />
    </div>
  );
};

const ClientDashboardWithWorkspace = () => {
  const { user } = useAuth();
  return <TaxWorkspaceProvider key={user?.id ?? "signed-out"}><ClientDashboard /></TaxWorkspaceProvider>;
};
export default ClientDashboardWithWorkspace;
