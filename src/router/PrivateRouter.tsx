import { type PropsWithChildren, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useUser } from "@/store/userStore";
import { useNavigate } from "react-router-dom";
import { errorReporter } from "@/lib/error-reporter";

function PrivateRouter(props: PropsWithChildren) {
  const navigate = useNavigate();
  const { children } = props;
  const [showComponent, setShowComponent] = useState(false);
  const setSession = useUser((state) => state.setSession);

  const navigateToLogin = async () => {
    // Clear user context from error reporter
    errorReporter.clearUser();
    // Clear any stale session data to prevent "Invalid Refresh Token: Already Used" errors
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch (e) {
      // Ignore signOut errors, just clear localStorage
      console.warn('Error during signOut:', e);
    }
    // Clear the auth storage key manually as a fallback
    localStorage.removeItem('everloop-auth-token');
    navigate("/redirect", { replace: true });
  };

  useEffect(() => {
    const checkSession = async () => {
      try {
        const {
          data: { session: supaSession },
          error,
        } = await supabase.auth.getSession();
        if (supaSession) {
          if (error) {
            throw error;
          }
          if (!supaSession) {
            navigateToLogin();
            return;
          }
          setSession(supaSession);
          // Set user context for error reporting
          errorReporter.setUser({
            user_id: supaSession.user?.id,
            user_email: supaSession.user?.email,
          });
          setShowComponent(true);
        } else {
          navigateToLogin();
          return;
        }
      } catch (error) {
        console.error("Error checking session:", error);
        navigateToLogin();
      }
    };

    checkSession();

    // Set up auth state listener
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, supaSession) => {
      try {
        if (event === "SIGNED_OUT") {
          // Clear user context from error reporter on logout
          errorReporter.clearUser();
          navigateToLogin();
        } else if (supaSession) {
          setSession(supaSession);
          // Update user context for error reporting
          errorReporter.setUser({
            user_id: supaSession.user?.id,
            user_email: supaSession.user?.email,
          });
        }
      } catch (error) {
        console.error("Error handling auth state change:", error);
      }
    });

    return () => {
      subscription?.unsubscribe();
    };
  }, []);

  if (showComponent) {
    return children;
  }
  return null;
}

export { PrivateRouter };
