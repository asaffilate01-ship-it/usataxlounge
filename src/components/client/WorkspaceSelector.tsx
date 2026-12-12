import { useState } from "react";
import { useTaxWorkspace } from "@/hooks/useTaxWorkspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { filingTaxYear } from "@/integrations/supabase/taxcenda";

const selectStyle = "w-full rounded-md border border-input bg-background p-2.5 text-sm text-foreground";
export default function WorkspaceSelector({ disabled = false }: { disabled?: boolean }) {
  const w = useTaxWorkspace();
  const [year, setYear] = useState(String(filingTaxYear()));
  const [newEntity, setNewEntity] = useState(false);
  const [name, setName] = useState("");
  const [entityType, setEntityType] = useState("individual");
  const busy = disabled || w.loading || w.saving;
  return <section className="mb-6 space-y-3 rounded-2xl border border-border bg-card p-4" aria-label="Taxpayer and year selection">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-semibold">Active tax workspace</h2><p className="text-xs text-muted-foreground">Keep evidence, financial records and approvals scoped to one taxpayer and year.</p></div><Button size="sm" variant="outline" disabled={busy || !!w.loadError} onClick={() => setNewEntity(v => !v)}>{newEntity ? "Cancel new taxpayer" : "Add taxpayer"}</Button></div>
    {w.loadError && <p role="alert" className="text-sm text-destructive">Unable to verify workspace access. <Button variant="link" onClick={w.refetch}>Retry</Button></p>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-xs font-medium">Taxpayer<select className={selectStyle} value={w.entity?.id ?? ""} disabled={busy || !!w.loadError || newEntity} onChange={e => void w.selectEntity(e.target.value)}><option value="" disabled>Choose taxpayer</option>{w.entities.map(entity => <option key={entity.id} value={entity.id}>{entity.legal_name}</option>)}</select></label>
      <label className="space-y-1 text-xs font-medium">Tax year<select className={selectStyle} value={w.engagement?.id ?? ""} disabled={busy || !w.entity || !!w.loadError || newEntity} onChange={e => void w.selectEngagement(e.target.value)}><option value="" disabled>Choose year</option>{w.engagements.map(engagement => <option key={engagement.id} value={engagement.id}>{engagement.tax_year} · {engagement.workflow_status.replace(/_/g, " ")}</option>)}</select></label>
    </div>
    {(newEntity || w.entity) && !w.loadError && <form className="flex flex-wrap items-end gap-3 border-t border-border pt-3" onSubmit={async e => { e.preventDefault(); const ok = await w.initializeWorkspace({ taxYear: Number(year), ...(newEntity ? { newEntity: true, legalName: name, entityType } : {}) }); if (ok) { setNewEntity(false); setName(""); } }}>
      {newEntity && <><label className="min-w-[150px] flex-1 space-y-1 text-xs font-medium">Legal name<Input required value={name} onChange={e => setName(e.target.value)} maxLength={200} disabled={busy} /></label><label className="space-y-1 text-xs font-medium">Entity type<select className={selectStyle} value={entityType} disabled={busy} onChange={e => setEntityType(e.target.value)}>{["individual","sole_proprietor","single_member_llc","partnership","s_corporation","c_corporation","trust","exempt_organization","other"].map(type => <option key={type} value={type}>{type.replace(/_/g, " ")}</option>)}</select></label></>}
      <label className="space-y-1 text-xs font-medium">Open or create tax year<Input type="number" required min={2000} max={new Date().getFullYear()} step={1} value={year} onChange={e => setYear(e.target.value)} disabled={busy} className="w-28" /></label>
      <Button type="submit" disabled={busy || (newEntity && !name.trim())}>{w.saving ? "Saving…" : newEntity ? "Create taxpayer workspace" : "Open year"}</Button>
    </form>}
  </section>;
}
