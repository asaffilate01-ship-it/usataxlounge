import { Navigate, useLocation } from "react-router-dom";
import { isStaffRole, useAuth } from "@/contexts/AuthContext";
import MFAEnroll from "@/components/auth/MFAEnroll";
import MFAChallenge from "@/components/auth/MFAChallenge";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: "admin" | "client";
}

const ProtectedRoute = ({ children, requiredRole }: ProtectedRouteProps) => {
  const { user, loading, userRole, mfaStatus, refreshMFAStatus, signOut } = useAuth();

  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin h-8 w-8 border-4 border-accent border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace state={{ returnTo: location.pathname + location.search }} />;
  }

  if (mfaStatus === "error") {
    return <div role="alert" className="min-h-screen flex items-center justify-center bg-background p-6"><div className="max-w-md space-y-4 rounded-xl border border-border bg-card p-6"><h1 className="text-xl font-semibold">Unable to verify access</h1><p className="text-sm text-muted-foreground">Your role or multi-factor authentication could not be confirmed. Retry securely or sign out.</p><div className="flex gap-2"><Button onClick={() => void refreshMFAStatus()}>Retry</Button><Button variant="outline" onClick={() => void signOut().catch(() => toast({ title: "Unable to sign out", variant: "destructive" }))}>Sign out</Button></div></div></div>;
  }

  if (!userRole) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin h-8 w-8 border-4 border-accent border-t-transparent rounded-full" />
      </div>
    );
  }

  // MFA enforcement
  if (mfaStatus === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin h-8 w-8 border-4 border-accent border-t-transparent rounded-full" />
      </div>
    );
  }

  if (mfaStatus === "not_enrolled") {
    return <MFAEnroll onEnrolled={() => refreshMFAStatus()} onCancelled={() => signOut()} />;
  }

  if (mfaStatus === "enrolled") {
    return <MFAChallenge onVerified={() => refreshMFAStatus()} onSignOut={() => signOut()} />;
  }

  // Keep staff operations separate from the client-owned taxpayer workspace.
  if (requiredRole === "admin" && !isStaffRole(userRole)) {
    return <Navigate to="/client" replace />;
  }

  if (requiredRole === "client" && userRole !== "client") {
    return <Navigate to="/admin" replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
