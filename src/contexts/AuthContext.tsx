import React, { createContext, useContext, useEffect, useState, useRef } from "react";
import { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { logAuditEvent } from "@/lib/auditLog";
import { markProfileLastLogin } from "@/lib/profileLastLogin";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

type AuthContextType = {
  session: Session | null;
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  loading: true,
  signOut: async () => {},
});

export const useAuth = () => useContext(AuthContext);

// Wyłącznie opis zdarzenia. Uprawnienia weryfikuje serwer.
function loginMethod(token: string) {
  try {
    const { amr } = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const method = amr.find((entry: { method: string }) =>
      ["password", "oauth", "otp", "sso/saml", "magiclink"].includes(entry.method),
    )?.method;
    return method ?? "unknown";
  } catch {
    return "unknown";
  }
}

function SessionQueries({ children }: React.PropsWithChildren) {
  const [client] = useState(() => new QueryClient());
  useEffect(() => () => client.clear(), [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const loggedLoginTokenRef = useRef<string | null>(null);

  useEffect(() => {
    let acceptInitialSession = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      acceptInitialSession = false;
      setSession(session);
      setLoading(false);

      if (event === "SIGNED_IN" && session?.user && session.access_token !== loggedLoginTokenRef.current) {
        loggedLoginTokenRef.current = session.access_token;
        void markProfileLastLogin().catch(() => {
          // Login timestamp failure must not block auth state flow.
        });
        setTimeout(async () => {
          try {
            await logAuditEvent({
              action: "user.login",
              entityType: "user",
              entityId: session.user.id,
              details: { method: loginMethod(session.access_token) },
            });
          } catch {
            // Audit failure must not block auth state flow.
          }
        }, 0);
      }
      if (event === "SIGNED_OUT") {
        loggedLoginTokenRef.current = null;
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!acceptInitialSession) return;
      setSession(session);
      setLoading(false);
    });

    return () => {
      acceptInitialSession = false;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    const userId = session?.user?.id;
    if (userId) {
      try {
        await logAuditEvent({
          action: "user.logout",
          entityType: "user",
          entityId: userId,
        });
      } catch {
        // Audit failure must not block sign-out.
      }
    }
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ session, user: session?.user ?? null, loading, signOut }}>
      <SessionQueries key={session?.user.id ?? "anonymous"}>{children}</SessionQueries>
    </AuthContext.Provider>
  );
};
