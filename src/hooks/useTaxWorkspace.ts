import { createContext, createElement, useContext, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { chooseWorkspaceRecord } from "@/lib/workspaceScope";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import {
  ClarificationQuestion,
  DuplicateCandidate,
  filingTaxYear,
  FixedAsset,
  IntakeDocument,
  taxcenda,
  TaxEngagement,
  TaxEntity,
} from "@/integrations/supabase/taxcenda";
import { getErrorMessage } from "@/lib/errors";

export type WorkspaceSnapshot = {
  entities: TaxEntity[];
  engagements: TaxEngagement[];
  entity: TaxEntity | null;
  engagement: TaxEngagement | null;
  questions: ClarificationQuestion[];
  duplicates: DuplicateCandidate[];
  assets: FixedAsset[];
  documents: IntakeDocument[];
};
const EMPTY_WORKSPACE: WorkspaceSnapshot = {
  entities: [],
  engagements: [],
  entity: null,
  engagement: null,
  questions: [],
  duplicates: [],
  assets: [],
  documents: [],
};

const useWorkspaceState = () => {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>(EMPTY_WORKSPACE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const selection = useRef<{ entityId: string | null; engagementId: string | null }>({ entityId: null, engagementId: null });

  const fetchWorkspace = useCallback(async (): Promise<boolean> => {
    const seq = ++requestSeq.current;
    const current = () => seq === requestSeq.current;
    setLoadError(null);
    if (!user) {
      setWorkspace(EMPTY_WORKSPACE);
      setLoading(false);
      return true;
    }
    setLoading(true);

    const fail = (title: string, message: string) => {
      if (!current()) return false;
      setWorkspace(EMPTY_WORKSPACE);
      setLoadError(message);
      setLoading(false);
      toast({ title, description: message, variant: "destructive" });
      return false;
    };

    try {
      const { data: entities, error: entityError } = await taxcenda
        .from("tax_entities")
        .select("*")
        .eq("owner_user_id", user.id)
        .eq("status", "active")
        .order("created_at", { ascending: true });
      if (!current()) return false;
      if (entityError) return fail("Unable to load tax workspace", entityError.message);

      const entity = chooseWorkspaceRecord(entities ?? [], selection.current.entityId);
      if (!entity) {
        selection.current = { entityId: null, engagementId: null };
        setWorkspace({ ...EMPTY_WORKSPACE, entities: entities ?? [] });
        setLoading(false);
        return true;
      }

      const { data: engagements, error: engagementError } = await taxcenda
        .from("tax_engagements")
        .select("*")
        .eq("entity_id", entity.id)
        .eq("user_id", user.id)
        .order("tax_year", { ascending: false });
      if (!current()) return false;
      if (engagementError) return fail("Unable to load tax year", engagementError.message);

      const engagement = chooseWorkspaceRecord(engagements ?? [], selection.current.engagementId);
      selection.current = { entityId: entity.id, engagementId: engagement?.id ?? null };
      if (!engagement) {
        setWorkspace({ ...EMPTY_WORKSPACE, entities: entities ?? [], engagements: engagements ?? [], entity });
        setLoading(false);
        return true;
      }

      const [questionsResult, duplicatesResult, assetsResult, documentsResult] = await Promise.all([
        taxcenda.from("clarification_questions").select("*").eq("engagement_id", engagement.id).order("created_at", { ascending: false }),
        taxcenda.from("duplicate_candidates").select("*").eq("engagement_id", engagement.id).order("created_at", { ascending: false }),
        taxcenda.from("fixed_assets").select("*").eq("engagement_id", engagement.id).order("placed_in_service_date", { ascending: false }),
        taxcenda.from("documents").select("*").eq("engagement_id", engagement.id).order("created_at", { ascending: false }),
      ]);
      if (!current()) return false;
      const firstError = questionsResult.error || duplicatesResult.error || assetsResult.error || documentsResult.error;
      if (firstError) {
        return fail("Unable to verify all tax evidence", firstError.message);
      }

      setWorkspace({
        entities: entities ?? [],
        engagements: engagements ?? [],
        entity,
        engagement,
        questions: questionsResult.data ?? [],
        duplicates: duplicatesResult.data ?? [],
        assets: assetsResult.data ?? [],
        documents: documentsResult.data ?? [],
      });
      setLoading(false);
      return true;
    } catch (error) {
      return fail("Unable to load tax workspace", getErrorMessage(error));
    }
  }, [toast, user]);

  useEffect(() => {
    const sequence = requestSeq;
    void fetchWorkspace();
    // Ignore responses from an earlier user or a component that has unmounted.
    return () => { sequence.current++; };
  }, [fetchWorkspace]);

  const selectEntity = async (id: string) => {
    if (saving || !workspace.entities.some(e => e.id === id)) return false;
    selection.current = { entityId: id, engagementId: null };
    setWorkspace({ ...EMPTY_WORKSPACE, entities: workspace.entities });
    return fetchWorkspace();
  };
  const selectEngagement = async (id: string) => {
    if (saving || !workspace.entity || !workspace.engagements.some(e => e.id === id && e.entity_id === workspace.entity?.id)) return false;
    selection.current = { entityId: workspace.entity.id, engagementId: id };
    setWorkspace({ ...EMPTY_WORKSPACE, entities: workspace.entities, engagements: workspace.engagements, entity: workspace.entity });
    return fetchWorkspace();
  };

  const initializeWorkspace = async (input?: {
    newEntity?: boolean;
    legalName?: string;
    entityType?: string;
    accountingMethod?: string;
    taxHomeState?: string;
    taxYear?: number;
  }) => {
    if (!user || loading || saving || loadError) return false;
    if (!input?.newEntity && !workspace.entity && workspace.entities.length) return false;
    const taxYear = input?.taxYear ?? filingTaxYear();
    if (!Number.isInteger(taxYear) || taxYear < 2000 || taxYear > new Date().getFullYear()) {
      toast({ title: "Choose a valid tax year", variant: "destructive" });
      return false;
    }
    if (input?.newEntity && !input.legalName?.trim()) return false;
    setSaving(true);

    try {
      const { data: client, error: clientError } = await supabase
        .from("clients")
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (clientError) throw clientError;
      let entity = input?.newEntity ? null : workspace.entity;
      if (!entity) {
        const { data, error } = await taxcenda
          .from("tax_entities")
          .insert({
            owner_user_id: user.id,
            client_id: client?.id ?? null,
            legal_name: input?.legalName?.trim() || profile?.full_name || "Individual taxpayer",
            entity_type: input?.entityType || "individual",
            accounting_method: input?.accountingMethod || "cash",
            tax_home_state: input?.taxHomeState?.trim().toUpperCase() || null,
          })
          .select("*")
          .single();
        if (error) throw error;
        entity = data;
      }

      const { data: existing, error: existingError } = await taxcenda
        .from("tax_engagements")
        .select("*")
        .eq("entity_id", entity.id)
        .eq("user_id", user.id)
        .eq("tax_year", taxYear)
        .maybeSingle();

      if (existingError) throw existingError;
      let chosenEngagement = existing;
      if (!chosenEngagement) {
        const { data, error } = await taxcenda.from("tax_engagements").insert({
          entity_id: entity.id,
          user_id: user.id,
          tax_year: taxYear,
          scope: ["federal_income_tax"],
          workflow_status: "collecting",
          progress: 10,
          current_step: "Upload and confirm source records",
        }).select("*").single();
        if (error) throw error;
        chosenEngagement = data;
      }
      selection.current = { entityId: entity.id, engagementId: chosenEngagement.id };

      toast({ title: `Tax year ${taxYear} workspace is ready` });
      return await fetchWorkspace();
    } catch (error) {
      toast({ title: "Unable to create tax workspace", description: getErrorMessage(error), variant: "destructive" });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const answerQuestion = async (questionId: string, answer: string) => {
    setSaving(true);
    const { error } = await taxcenda.rpc("answer_clarification_question", {
      p_question_id: questionId,
      p_answer: answer,
      p_evidence_document_id: null,
    });
    setSaving(false);
    if (error) {
      toast({ title: "Answer was not saved", description: error.message, variant: "destructive" });
      return false;
    }
    toast({ title: "Answer sent for review" });
    await fetchWorkspace();
    return true;
  };

  const resolveDuplicate = async (candidateId: string, resolution: "confirmed_duplicate" | "keep_both") => {
    setSaving(true);
    const { error } = await taxcenda.rpc("resolve_duplicate_candidate", {
      p_candidate_id: candidateId,
      p_resolution: resolution,
      p_reason: resolution === "keep_both" ? "Client confirmed these are separate transactions" : "Client confirmed duplicate evidence",
    });
    setSaving(false);
    if (error) {
      toast({ title: "Duplicate decision was not saved", description: error.message, variant: "destructive" });
      return false;
    }
    toast({ title: resolution === "keep_both" ? "Both documents retained" : "Duplicate confirmed" });
    await fetchWorkspace();
    return true;
  };

  const addAsset = async (input: {
    description: string;
    assetClass: string;
    placedInServiceDate: string;
    cost: number;
    businessUsePercentage: number;
  }) => {
    if (!user || !workspace.entity || !workspace.engagement) return false;
    setSaving(true);
    const { error } = await taxcenda.from("fixed_assets").insert({
      engagement_id: workspace.engagement.id,
      entity_id: workspace.entity.id,
      user_id: user.id,
      description: input.description.trim(),
      asset_class: input.assetClass,
      placed_in_service_date: input.placedInServiceDate,
      cost: input.cost,
      business_use_percentage: input.businessUsePercentage,
      status: "needs_review",
    });
    setSaving(false);
    if (error) {
      toast({ title: "Asset was not saved", description: error.message, variant: "destructive" });
      return false;
    }
    toast({ title: "Asset added", description: "TaxCenda will ask for any facts needed to calculate depreciation." });
    await fetchWorkspace();
    return true;
  };

  return {
    ...workspace,
    loading,
    saving,
    loadError,
    initializeWorkspace,
    selectEntity,
    selectEngagement,
    answerQuestion,
    resolveDuplicate,
    addAsset,
    refetch: fetchWorkspace,
  };
};

const WorkspaceContext = createContext<ReturnType<typeof useWorkspaceState> | null>(null);
export const TaxWorkspaceProvider = ({ children }: { children: ReactNode }) => createElement(WorkspaceContext.Provider, { value: useWorkspaceState() }, children);
export const useTaxWorkspace = () => {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("TaxWorkspaceProvider is required");
  return workspace;
};
