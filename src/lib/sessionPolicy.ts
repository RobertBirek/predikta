import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const sessionPolicy = z
  .object({
    enabled: z.boolean(),
    required: z.boolean(),
    verified: z.boolean(),
    age_required: z.boolean(),
  })
  .strict()
  .refine((p) => !p.required || p.enabled);

export type SessionPolicy = z.infer<typeof sessionPolicy>;

export async function readSessionPolicy(): Promise<SessionPolicy> {
  const { data, error } = await supabase.rpc("get_session_policy");
  if (error) throw error;
  return sessionPolicy.parse(data);
}

export const policyChanged = "predikta:session-policy-changed";
