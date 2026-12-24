// PREPARADO PARA REVISÃO (Etapa 2B). Só passa a valer quando esta pasta for copiada para
// supabase/functions/submit-precos/, com autorização.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { tratarEnvio } from "./handler.ts";

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  return tratarEnvio(req, createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!), corsHeaders);
});
