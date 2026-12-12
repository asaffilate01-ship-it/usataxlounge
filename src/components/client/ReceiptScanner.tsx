import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, CheckCircle2, Loader2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useTaxWorkspace } from "@/hooks/useTaxWorkspace";
import type { NewFinancialEntry } from "@/hooks/useIncomeExpenses";
import { supabase } from "@/integrations/supabase/client";
import { taxcenda } from "@/integrations/supabase/taxcenda";
import { safeStorageFilename, sha256File, validateIntakeFile } from "@/lib/documentIntake";
import { isValidReceiptDate, normalizeReceiptFields } from "@/lib/receiptExtraction";
import { getErrorMessage } from "@/lib/errors";
import { canEditEngagementEntries } from "@/lib/financialEntry";
import { takeNativeDocumentPhoto } from "@/lib/native";
import { useToast } from "@/hooks/use-toast";

interface ReceiptScannerProps {
  onExtracted: (data: NewFinancialEntry) => Promise<boolean> | boolean;
}

type ExtractedReceipt = {
  type: "income" | "expense";
  documentType: string;
  entryKind: string;
  category: string;
  vendorName: string;
  description: string;
  amount: number;
  date: string;
  businessUsePercentage: number | null;
  confidence: number;
  items: Array<{ name: string; amount: number }>;
  needsConfirmation: string[];
};

const emptyResult = (): ExtractedReceipt => ({
  type: "expense",
  documentType: "receipt",
  entryKind: "operating_expense",
  category: "Uncategorized",
  vendorName: "",
  description: "",
  amount: 0,
  date: "",
  businessUsePercentage: null,
  confidence: 0,
  items: [],
  needsConfirmation: [],
});

const ReceiptScanner = ({ onExtracted }: ReceiptScannerProps) => {
  const [open, setOpen] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileHash, setFileHash] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<ExtractedReceipt | null>(null);
  const [duplicateTitle, setDuplicateTitle] = useState<string | null>(null);
  const [keepBoth, setKeepBoth] = useState(false);
  const [fieldsConfirmed, setFieldsConfirmed] = useState(false);
  const [useAi, setUseAi] = useState(false);
  const [extractionMode, setExtractionMode] = useState<"manual" | "ai">("manual");
  const fileRef = useRef<HTMLInputElement>(null);
  const { user } = useAuth();
  const workspace = useTaxWorkspace();
  const { toast } = useToast();

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const reset = () => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setFileHash(null);
    setPreview(null);
    setResult(null);
    setDuplicateTitle(null);
    setKeepBoth(false);
    setFieldsConfirmed(false);
    setExtracting(false);
    setSaving(false);
    setUseAi(false);
    setExtractionMode("manual");
  };

  const processFile = async (selected: File) => {
    setExtracting(true);
    setResult(null);
    setDuplicateTitle(null);
    setKeepBoth(false);
    setFieldsConfirmed(false);
    setExtractionMode("manual");
    let evidencePrepared = false;

    try {
      validateIntakeFile(selected);
      if (!selected.type.startsWith("image/")) throw new Error("Receipt extraction currently accepts image files. Upload PDFs in Documents.");
      if (!workspace.engagement || workspace.loading || workspace.loadError || !canEditEngagementEntries(workspace.engagement.workflow_status)) throw new Error("Choose an editable taxpayer and tax year before capturing evidence.");
      if (!user) throw new Error("Sign in before uploading financial records.");

      const hash = await sha256File(selected);
      const { data: existing, error: duplicateError } = await taxcenda
        .from("documents")
        .select("*")
        .eq("user_id", user.id)
        .eq("engagement_id", workspace.engagement.id)
        .eq("content_sha256", hash)
        .limit(1);
      if (duplicateError) throw new Error("Unable to verify existing evidence. Please retry.");

      if (preview) URL.revokeObjectURL(preview);
      setFile(selected);
      setFileHash(hash);
      setPreview(URL.createObjectURL(selected));
      setDuplicateTitle(existing?.[0]?.title ?? null);
      evidencePrepared = true;
      if (!useAi) {
        setResult({ ...emptyResult(), needsConfirmation: ["Enter the source-document details manually."] });
        return;
      }

      const reader = new FileReader();
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () => reject(new Error("The file could not be read."));
        reader.readAsDataURL(selected);
      });

      const { data, error } = await supabase.functions.invoke("extract-receipt", {
        body: { imageBase64: base64, mimeType: selected.type, aiRequested: true },
      });
      if (error) throw error;
      if (data?.error) throw new Error(String(data.error));

      const fallback = emptyResult();
      const safeFields = normalizeReceiptFields(data);
      setExtractionMode("ai");
      setResult({
        type: data?.type === "income" ? "income" : "expense",
        documentType: String(data?.documentType || fallback.documentType),
        entryKind: String(data?.entryKind || (data?.type === "income" ? "gross_income" : "operating_expense")),
        category: String(data?.category || fallback.category),
        vendorName: String(data?.vendorName || data?.description || ""),
        description: String(data?.description || ""),
        amount: safeFields.amount,
        date: safeFields.date,
        businessUsePercentage: safeFields.businessUsePercentage,
        confidence: safeFields.confidence,
        items: Array.isArray(data?.items) ? data.items : [],
        needsConfirmation: safeFields.needsConfirmation,
      });
    } catch (error) {
      if (evidencePrepared) {
        setExtractionMode("manual");
        setResult({ ...emptyResult(), needsConfirmation: ["AI extraction was unavailable. Enter the details directly from the original document."] });
        toast({ title: "Manual entry available", description: "The original image is ready. No extracted values will be assumed." });
      } else {
        toast({ title: "Unable to prepare evidence", description: getErrorMessage(error), variant: "destructive" });
      }
    } finally {
      setExtracting(false);
    }
  };

  const updateResult = (changes: Partial<ExtractedReceipt>) => {
    setResult((previous) => previous ? { ...previous, ...changes } : previous);
    setFieldsConfirmed(false);
  };

  const saveConfirmed = async () => {
    if (!file || !fileHash || !result || !user) return;
    if (workspace.loading || workspace.loadError) {
      toast({ title: "Tax evidence is not available", description: "Reload the tax workspace and confirm access before saving.", variant: "destructive" });
      return;
    }
    if (!workspace.engagement || !workspace.entity) {
      toast({ title: "Create your tax workspace first", description: "Open Tax Workspace and start the current filing year before saving records.", variant: "destructive" });
      return;
    }
    if (!canEditEngagementEntries(workspace.engagement.workflow_status)) {
      toast({ title: "Selected tax year is locked", variant: "destructive" });
      return;
    }
    if (duplicateTitle && !keepBoth) {
      toast({ title: "Confirm the duplicate decision", description: "Choose whether this is a separate transaction before saving.", variant: "destructive" });
      return;
    }
    if (!result.vendorName.trim() || !result.category.trim() || !Number.isFinite(result.amount) || result.amount <= 0 || !isValidReceiptDate(result.date)) {
      toast({ title: "Check the extracted details", description: "Vendor, category, date and a positive amount are required.", variant: "destructive" });
      return;
    }
    if (result.businessUsePercentage === null || !Number.isFinite(result.businessUsePercentage) || result.businessUsePercentage < 0 || result.businessUsePercentage > 100) {
      toast({ title: "Enter the business-use percentage", description: "Use the verified figure between 0% and 100%, including 0% if applicable.", variant: "destructive" });
      return;
    }
    if (!fieldsConfirmed) {
      toast({ title: "Confirm the source document", description: "Review the extracted fields against the original image before saving.", variant: "destructive" });
      return;
    }

    setSaving(true);
    const storagePath = `${user.id}/${workspace.engagement.tax_year}/${crypto.randomUUID()}-${safeStorageFilename(file.name)}`;
    let savedDocumentId: string | null = null;

    try {
      const { data: current, error: scopeError } = await taxcenda.from("tax_engagements").select("id, workflow_status").eq("id", workspace.engagement.id).eq("user_id", user.id).eq("entity_id", workspace.entity.id).maybeSingle();
      if (scopeError || !current || !canEditEngagementEntries(current.workflow_status)) throw new Error("The selected tax year is no longer editable.");
      const { error: uploadError } = await supabase.storage.from("documents").upload(storagePath, file, {
        contentType: file.type,
        upsert: false,
      });
      if (uploadError) throw uploadError;

      const { data: document, error: documentError } = await taxcenda
        .from("documents")
        .insert({
          user_id: user.id,
          entity_id: workspace.entity.id,
          engagement_id: workspace.engagement.id,
          title: `${result.documentType.replace(/_/g, " ")}: ${result.vendorName}`,
          type: result.documentType,
          category: result.category,
          file_url: storagePath,
          status: "client_confirmed",
          original_filename: file.name,
          mime_type: file.type,
          size_bytes: file.size,
          content_sha256: fileHash,
          document_date: result.date,
          amount: result.amount,
          vendor_name: result.vendorName.trim(),
          extraction_status: extractionMode === "ai" ? "completed" : "not_started",
          extraction_confidence: extractionMode === "ai" ? result.confidence : null,
          duplicate_status: duplicateTitle ? "candidate" : "unchecked",
          metadata: {
            extracted: {
              ...result,
              extractionMode,
              clientConfirmedAt: new Date().toISOString(),
              duplicateOverride: duplicateTitle ? keepBoth : false,
            },
          },
        })
        .select("*")
        .single();
      if (documentError) throw documentError;
      savedDocumentId = document.id;

      const entrySaved = await Promise.resolve(onExtracted({
        type: result.type,
        category: result.category,
        description: result.description || result.vendorName,
        amount: result.amount,
        entryKind: result.entryKind,
        transactionDate: result.date,
        vendorName: result.vendorName,
        businessUsePercentage: result.businessUsePercentage,
        sourceDocumentId: document.id,
        documentUrl: storagePath,
        createdSource: extractionMode === "ai" ? "document_ai" : "manual",
        engagementId: workspace.engagement.id,
      }));
      if (!entrySaved) throw new Error("The financial entry could not be linked to the uploaded evidence.");

      toast({
        title: "Document and entry saved",
        description: duplicateTitle ? "Both records were retained and flagged for reviewer confirmation." : "The original evidence is linked to the financial entry.",
      });
      setOpen(false);
      reset();
      await workspace.refetch();
    } catch (error) {
      if (savedDocumentId) await taxcenda.from("documents").delete().eq("id", savedDocumentId);
      await supabase.storage.from("documents").remove([storagePath]);
      toast({ title: "Unable to save document", description: getErrorMessage(error), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(value) => { setOpen(value); if (!value) reset(); }}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={!workspace.engagement || workspace.loading || !!workspace.loadError || !canEditEngagementEntries(workspace.engagement.workflow_status)} className="gap-2"><Camera className="h-4 w-4" /> Scan receipt</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Capture and confirm financial evidence</DialogTitle></DialogHeader>
        <div className="space-y-5 pt-2">
          <p className="text-sm text-muted-foreground">Capture the original evidence and check every field. Manual entry is the default; optional AI assistance only provides suggestions.</p>

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={(event) => {
              const selected = event.target.files?.[0];
              if (selected) processFile(selected);
              event.target.value = "";
            }}
          />

          {!file && !extracting && (
            <label className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm"><Checkbox checked={useAi} onCheckedChange={value => setUseAi(value === true)} aria-label="Request optional AI extraction" /><span><span className="font-medium">Use optional AI extraction</span><span className="block text-xs text-muted-foreground mt-1">If enabled by the practice, a copy of the image is sent to its configured extraction provider. Manual entry does not use an external AI service. Follow the practice’s applicable privacy notice and consent process.</span></span></label>
          )}
          {!file && !extracting && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Button
                onClick={async () => {
                  try {
                    const nativeFile = await takeNativeDocumentPhoto();
                    if (nativeFile) await processFile(nativeFile);
                    else fileRef.current?.click();
                  } catch (error) {
                    toast({ title: "Camera unavailable", description: getErrorMessage(error), variant: "destructive" });
                  }
                }}
                className="gap-2 bg-accent text-accent-foreground hover:bg-brand-green-dark"
              ><Camera className="h-4 w-4" /> Take photo</Button>
              <Button variant="outline" onClick={() => fileRef.current?.click()} className="gap-2"><Upload className="h-4 w-4" /> Choose image</Button>
            </div>
          )}

          {preview && (
            <div className="relative rounded-xl border border-border bg-muted/20 p-3">
              <img src={preview} alt="Document awaiting confirmation" className="mx-auto max-h-64 rounded-lg object-contain" />
              {!extracting && !saving && <button type="button" onClick={reset} aria-label="Remove selected document" className="absolute right-4 top-4 rounded-full bg-background/90 p-1.5 shadow"><X className="h-4 w-4" /></button>}
            </div>
          )}

          {extracting && (
            <div className="flex flex-col items-center gap-3 py-8"><Loader2 className="h-8 w-8 animate-spin text-accent" /><p className="text-sm text-muted-foreground">Reading the document and checking existing evidence…</p></div>
          )}

          {duplicateTitle && result && (
            <div className="rounded-xl border border-warning/30 bg-warning/5 p-4">
              <div className="flex gap-3"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" /><div><p className="text-sm font-semibold text-foreground">This exact file already exists</p><p className="mt-1 text-sm text-muted-foreground">Existing record: {duplicateTitle}</p></div></div>
              <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm text-foreground"><Checkbox checked={keepBoth} onCheckedChange={(value) => setKeepBoth(Boolean(value))} /><span>These are separate transactions. Keep both and send them to the reviewer.</span></label>
            </div>
          )}

          {result && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground"><span>{extractionMode === "ai" ? "Extraction confidence" : "Manual source entry"}</span><span>{extractionMode === "ai" ? Math.round(result.confidence * 100) + "%" : "No AI result"} — client confirmation required</span></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><Label>Record type</Label><Select value={result.type} onValueChange={(value: "income" | "expense") => updateResult({ type: value })}><SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="income">Income</SelectItem><SelectItem value="expense">Expense</SelectItem></SelectContent></Select></div>
                <div><Label>Accounting treatment</Label><Select value={result.entryKind} onValueChange={(value) => updateResult({ entryKind: value })}><SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="gross_income">Gross income</SelectItem><SelectItem value="sales">Sales revenue</SelectItem><SelectItem value="salary_wages">Salary / wages</SelectItem><SelectItem value="interest_income">Interest income</SelectItem><SelectItem value="rental_income">Rental income</SelectItem><SelectItem value="sundry_income">Sundry income</SelectItem><SelectItem value="operating_expense">Operating expense</SelectItem><SelectItem value="cost_of_goods">Cost of goods</SelectItem><SelectItem value="capital_asset">Capital asset</SelectItem><SelectItem value="owner_contribution">Owner contribution</SelectItem><SelectItem value="owner_draw">Owner draw</SelectItem><SelectItem value="loan_proceeds">Loan proceeds</SelectItem><SelectItem value="loan_repayment">Loan repayment</SelectItem><SelectItem value="other">Other / ask reviewer</SelectItem></SelectContent></Select></div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><Label htmlFor="scan-vendor">Vendor or payer</Label><Input id="scan-vendor" className="mt-1.5" value={result.vendorName} onChange={(event) => updateResult({ vendorName: event.target.value })} /></div>
                <div><Label htmlFor="scan-category">Category</Label><Input id="scan-category" className="mt-1.5" value={result.category} onChange={(event) => updateResult({ category: event.target.value })} /></div>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div><Label htmlFor="scan-amount">Amount ($)</Label><Input id="scan-amount" className="mt-1.5" type="number" min="0.01" step="0.01" value={result.amount} onChange={(event) => updateResult({ amount: Number(event.target.value) })} /></div>
                <div><Label htmlFor="scan-date">Document date</Label><Input id="scan-date" className="mt-1.5" type="date" value={result.date} onChange={(event) => updateResult({ date: event.target.value })} /></div>
                <div><Label htmlFor="scan-use">Business use (%)</Label><Input id="scan-use" className="mt-1.5" type="number" min="0" max="100" step="0.01" value={result.businessUsePercentage ?? ""} onChange={(event) => updateResult({ businessUsePercentage: event.target.value === "" ? null : Number(event.target.value) })} /></div>
              </div>
              <div><Label htmlFor="scan-description">Description</Label><Input id="scan-description" className="mt-1.5" value={result.description} onChange={(event) => updateResult({ description: event.target.value })} /></div>
              {result.needsConfirmation.length > 0 && <div className="rounded-xl border border-warning/20 bg-warning/5 p-3"><p className="text-xs font-semibold text-foreground">Please check</p><ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">{result.needsConfirmation.map((item) => <li key={item}>{item}</li>)}</ul></div>}
              <label className="flex items-start gap-3 rounded-lg border border-border bg-muted/20 p-3 text-sm text-foreground">
                <Checkbox checked={fieldsConfirmed} onCheckedChange={(value) => setFieldsConfirmed(value === true)} aria-label="I checked the financial details against the original source document" />
                <span>I checked the vendor, amount, date, accounting category and business-use percentage against the original document. I understand that any AI suggestions can be wrong.</span>
              </label>
              <Button onClick={saveConfirmed} disabled={saving || !fieldsConfirmed || (Boolean(duplicateTitle) && !keepBoth) || result.businessUsePercentage === null || !isValidReceiptDate(result.date)} className="w-full bg-accent text-accent-foreground hover:bg-brand-green-dark">
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />} Confirm and save evidence
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ReceiptScanner;
