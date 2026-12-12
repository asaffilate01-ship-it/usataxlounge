import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { User, Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

type MFAStatus = "loading" | "enrolled" | "not_enrolled" | "verified" | "error";
import { resolveRole, type AppRole } from "@/lib/authRoles";
export { isStaffRole, type AppRole } from "@/lib/authRoles";
type Profile = { full_name: string; avatar_url: string | null; phone: string | null };


interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  userRole: AppRole | null;
  profile: Profile | null;
  mfaStatus: MFAStatus;
  refreshMFAStatus: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null, session: null, loading: true, userRole: null, profile: null,
  mfaStatus: "loading", refreshMFAStatus: async () => {}, signOut: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState<AppRole | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [mfaStatus, setMfaStatus] = useState<MFAStatus>("loading");
  const sessionRef = useRef<Session | null>(null);
  const generation = useRef(0);

  const refreshMFAStatus = useCallback(async () => {
    const current = sessionRef.current;
    if (!current) return;
    const ticket = ++generation.current;
    setMfaStatus("loading");
    try {
      const [roles, assurance, details] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", current.user.id),
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.from("profiles").select("full_name, avatar_url, phone").eq("user_id", current.user.id).maybeSingle(),
      ]);
      // A superseded request cannot install permissions or profile data for another account.
      if (ticket !== generation.current || sessionRef.current?.access_token !== current.access_token) return;
      const role = roles.error ? null : resolveRole((roles.data ?? []).map(row => row.role));
      if (!role || assurance.error || !assurance.data) {
        setUserRole(null);
        setProfile(null);
        setMfaStatus("error");
        return;
      }
      setUserRole(role);
      setProfile(details.error ? null : details.data);
      setMfaStatus(assurance.data.currentLevel === "aal2" ? "verified" : assurance.data.nextLevel === "aal2" ? "enrolled" : "not_enrolled");
    } catch {
      if (ticket !== generation.current) return;
      setUserRole(null);
      setProfile(null);
      setMfaStatus("error");
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // INITIAL_SESSION provides the initial session. Never race it with a second getSession request.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      const previous = sessionRef.current;
      sessionRef.current = next;
      setSession(next);
      setUser(next?.user ?? null);
      setLoading(false);
      if (previous?.access_token === next?.access_token && next) return;
      generation.current++;
      clearTimeout(timer);
      setUserRole(null);
      setProfile(null);
      setMfaStatus("loading");
      if (previous?.user.id !== next?.user.id) queryClient.clear();
      if (next) timer = setTimeout(() => { void refreshMFAStatus(); }, 0);
    });
    return () => {
      clearTimeout(timer);
      generation.current++;
      sessionRef.current = null;
      subscription.unsubscribe();
    };
  }, [queryClient, refreshMFAStatus]);

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    // SIGNED_OUT clears account state; avoid clearing a different session that arrives meanwhile.
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, userRole, profile, mfaStatus, refreshMFAStatus, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};
