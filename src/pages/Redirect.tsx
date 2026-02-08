import { supabase } from "@/lib/supabase";
import { useUser } from "@/store/userStore";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
// import { Spinner } from "@/components/ui/spinner";
import { CheckCircle2, XCircle, LogIn } from "lucide-react";

type AuthStatus = "loading" | "success" | "error" | "session_expired";

// Get the portal login URL from VITE_APP_URL
const getPortalLoginUrl = () => {
  const appUrl = import.meta.env.VITE_APP_URL || "http://localhost:5173";
  return `${appUrl}/auth/login`;
};

export const Redirect = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { setSession } = useUser();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [error, setError] = useState<string | null>(null);

  const handleLoginRedirect = () => {
    // Redirect to the portal login page
    window.location.href = getPortalLoginUrl();
  };

  useEffect(() => {
    let isMounted = true;

    const authenticate = async () => {
      try {
        const searchParams = new URLSearchParams(location.search);
        const org_id = searchParams.get("organization_id");
        const access_token = searchParams.get("access_token");
        const refresh_token = searchParams.get("refresh_token");
        const projectId = searchParams.get("projectId");
        const pageId = searchParams.get("pageId");
        // If no tokens in URL, this is a session timeout/expired scenario
        if (!org_id || !access_token || !refresh_token) {
          console.log("No authentication tokens in URL - session expired or invalid link");
          if (isMounted) {
            setStatus("session_expired");
          }
          return;
        }

        // Clear any stale session data before setting new session
        // This prevents "Invalid Refresh Token: Already Used" errors
        try {
          await supabase.auth.signOut({ scope: "local" });
        } catch (e) {
          // Ignore signOut errors
          console.warn("Error clearing old session:", e);
        }
        localStorage.removeItem("everloop-auth-token");

        // Set the Supabase session
        const { data, error: sessionError } = await supabase.auth.setSession({
          access_token,
          refresh_token,
        });

        if (sessionError) throw sessionError;

        if (data.session && isMounted) {
          setSession(data.session);
          localStorage.setItem("organization_id", org_id);
          localStorage.setItem("project_id", projectId);
          localStorage.setItem("current_page_id", pageId);
          setStatus("success");

          // Small delay to show success state before redirect
          setTimeout(() => {
            if (isMounted) {
              navigate("/", { replace: true });
            }
          }, 1000);
        }
      } catch (err) {
        if (isMounted) {
          const errorMessage =
            err instanceof Error ? err.message : "Authentication failed";
          setError(errorMessage);
          setStatus("error");
          await supabase.auth.signOut({ scope: "local" });
          // Don't auto-redirect, let user click the button
        }
      }
    };

    setTimeout(() => {
      authenticate();
    }, 100); // slight delay to show loading spinner

    return () => {
      isMounted = false;
    };
  }, [location.search, navigate, setSession]);

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="w-full max-w-md">
        <CardContent className="p-6">
          {status === "loading" && (
            <div className="flex flex-col items-center text-center space-y-4">
              {/* <Spinner className="size-12 text-primary" /> */}
              <div className="space-y-2">
                <h2 className="text-xl font-semibold">Signing you in...</h2>
                <p className="text-muted-foreground text-sm">
                  Please wait while we authenticate your account
                </p>
              </div>
            </div>
          )}

          {status === "success" && (
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="rounded-full bg-green-100 dark:bg-green-900/20 p-3">
                <CheckCircle2 className="size-12 text-green-600 dark:text-green-500" />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-semibold">Welcome back!</h2>
                <p className="text-muted-foreground text-sm">
                  Redirecting to your projects...
                </p>
              </div>
            </div>
          )}

          {status === "session_expired" && (
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="rounded-full bg-amber-100 dark:bg-amber-900/20 p-3">
                <LogIn className="size-12 text-amber-600 dark:text-amber-500" />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-semibold">Session Expired</h2>
                <p className="text-muted-foreground text-sm">
                  Your session has expired or you need to sign in again. Please
                  log in through the Everloop portal to continue.
                </p>
              </div>
              <Button onClick={handleLoginRedirect} className="w-full mt-4">
                <LogIn className="size-4 mr-2" />
                Sign in to Everloop
              </Button>
            </div>
          )}

          {status === "error" && (
            <div className="space-y-4">
              <Alert variant="destructive">
                <XCircle className="size-4" />
                <AlertTitle>Authentication Failed</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
              <Button onClick={handleLoginRedirect} className="w-full">
                <LogIn className="size-4 mr-2" />
                Sign in to Everloop
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
