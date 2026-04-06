import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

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

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const loggedLoginRef = useRef(false);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setLoading(false);

      if (event === 'SIGNED_IN' && session?.user && !loggedLoginRef.current) {
        loggedLoginRef.current = true;
        setTimeout(() => {
          supabase.from('audit_logs').insert({
            user_id: session.user.id,
            action: 'user.login',
            entity_type: 'user',
            entity_id: session.user.id,
            details: { method: 'password' },
          });
        }, 0);
      }
      if (event === 'SIGNED_OUT') {
        loggedLoginRef.current = false;
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    const userId = session?.user?.id;
    if (userId) {
      await supabase.from('audit_logs').insert({
        user_id: userId,
        action: 'user.logout',
        entity_type: 'user',
        entity_id: userId,
        details: {},
      });
    }
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ session, user: session?.user ?? null, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};
