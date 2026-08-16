import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export function useHasPermission(permissionCode: string): { allowed: boolean; loading: boolean } {
  const { user, loading: authLoading } = useAuth();
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setAllowed(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    (async () => {
      try {
        const { data } = await supabase.rpc(
          "has_permission" as never,
          { _user_id: user.id, _permission: permissionCode } as never,
        );
        setAllowed(!!data);
      } catch {
        setAllowed(false);
      } finally {
        setLoading(false);
      }
    })();
  }, [user, authLoading, permissionCode]);

  return { allowed, loading };
}
