// PREPARADO PARA REVISÃO (Etapa 2B). Só passa a valer quando esta pasta for copiada para
// supabase/functions/submit-precos/, com autorização.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { tratarEnvio } from "./handler.ts";

Deno.serve((req) =>
  tratarEnvio(req, createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!))
);
