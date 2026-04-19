// Shared CORS headers and JSON response helper for all edge functions.
// Keep `Access-Control-Allow-Headers` aligned with what clients send.

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function corsPreflight(): Response {
  return new Response("ok", { headers: corsHeaders });
}
