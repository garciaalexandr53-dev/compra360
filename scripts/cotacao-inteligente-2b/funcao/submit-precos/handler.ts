// Cotação Inteligente — Etapa 2B. Lógica do envio de preços com validação Zod,
// para poder ser testada com um cliente simulado. `index.ts` apenas liga o cliente real.
import { avaliarLote, VERSAO_AVALIACAO, type AlertaItem, type ReferenciaItem } from "./avaliacaoLote.ts";

import { z } from "zod";

const BodySchema = z.object({
  token: z.string().min(1),
  prices: z.array(z.object({ cotacao_produto_id: z.string().uuid(), preco: z.number().finite().nonnegative() })).min(1)
    .refine((p) => new Set(p.map((x) => x.cotacao_produto_id)).size === p.length, "Itens repetidos"),
  skip_cnpj_pendente: z.boolean().optional(),
  modo: z.enum(["enviar", "validar"]).optional(),
});

// A API pode truncar até lotes pequenos: avançar pelo número de linhas realmente retornadas,
// com ordem estável, e parar pelo count exato ou leitura vazia. Sem consultas por digitação.
// deno-lint-ignore no-explicit-any
async function lerPaginas(consulta: (inicio: number, fim: number) => any): Promise<any[]> {
  const linhas = [];
  for (;;) {
    const { data, error, count } = await consulta(linhas.length, linhas.length + 199);
    if (error) throw error;
    if (!data?.length) break;
    linhas.push(...data);
    if (count != null && linhas.length >= count) break;
  }
  return linhas;
}

// Recebe o CORS oficial do SDK no entrypoint (injetado nos testes).
// deno-lint-ignore no-explicit-any
export async function tratarEnvio(req: Request, supabase: any, cors: Record<string, string>): Promise<Response> {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  try {
    let body: unknown;
    try { body = await req.json(); } catch { return json({ error: "JSON inválido" }, 400); }
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) return json({ error: "Dados de envio inválidos", campos: parsed.error.flatten().fieldErrors }, 400);
    const { token, prices, skip_cnpj_pendente, modo } = parsed.data;
    // "validar" (Etapa 2C): confere e avalia sem gravar. Ausente = envio normal, como sempre foi.
    const somenteValidar = modo === "validar";

    const { data: supplierId, error: rpcErr } = await supabase.rpc("get_supplier_id_from_token", { _token: token });
    if (rpcErr || !supplierId) return json({ error: "Token inválido ou expirado" }, 403);

    // Itens precisam pertencer a uma cotação ativa e dentro do prazo
    // deno-lint-ignore no-explicit-any
    const cpIds = prices.map((p: any) => p.cotacao_produto_id);
    const validCps = await lerPaginas((inicio, fim) => supabase
      .from("cotacao_produtos")
      .select("id, cotacao_id, cotacoes!inner(status, prazo_resposta)", { count: "exact" })
      .in("id", cpIds)
      .eq("cotacoes.status", "ativa")
      .order("id").range(inicio, fim));

    const nowMs = Date.now();
    // deno-lint-ignore no-explicit-any
    const eligibleCps = (validCps || []).filter((cp: any) => {
      const prazo = cp.cotacoes?.prazo_resposta;
      if (!prazo) return true;
      return new Date(prazo).getTime() > nowMs;
    });

    // Autorização: o fornecedor precisa estar vinculado a cada cotação.
    // deno-lint-ignore no-explicit-any
    const cotIds = Array.from(new Set(eligibleCps.map((cp: any) => cp.cotacao_id)));
    let linkedCotIds = new Set<string>();
    if (cotIds.length > 0) {
      const links = await lerPaginas((inicio, fim) => supabase
        .from("cotacao_fornecedores")
        .select("cotacao_id", { count: "exact" })
        .eq("fornecedor_id", supplierId)
        .in("cotacao_id", cotIds)
        .order("id").range(inicio, fim));
      // deno-lint-ignore no-explicit-any
      linkedCotIds = new Set((links || []).map((l: any) => l.cotacao_id));
    }

    const validCpIds = new Set(
      // deno-lint-ignore no-explicit-any
      eligibleCps.filter((cp: any) => linkedCotIds.has(cp.cotacao_id)).map((cp: any) => cp.id),
    );
    if (validCpIds.size === 0) return json({ error: "Prazo encerrado ou cotação não está mais ativa." }, 403);

    const rows = prices
      // deno-lint-ignore no-explicit-any
      .filter((p: any) => validCpIds.has(p.cotacao_produto_id))
      // deno-lint-ignore no-explicit-any
      .map((p: any) => ({ cotacao_produto_id: p.cotacao_produto_id, fornecedor_id: supplierId, preco: p.preco }));
    if (rows.length === 0) return json({ error: "Nenhum item válido para registrar." }, 400);

    // Avaliação confidencial, em lote, uma consulta paginada por envio. Nunca bloqueia o envio:
    // se as referências não estiverem disponíveis, segue sem alertas.
    let alertas: AlertaItem[] = [];
    let avaliacaoDisponivel = true;
    // deno-lint-ignore no-explicit-any
    if (rows.some((r: any) => r.preco > 0)) {
      try {
        const refs = await lerPaginas((inicio, fim) => supabase.rpc("_ci_referencias", {
          _fornecedor_id: supplierId,
          // deno-lint-ignore no-explicit-any
          _cp_ids: rows.map((r: any) => r.cotacao_produto_id),
        }, { count: "exact" }).order("cotacao_produto_id").range(inicio, fim));
        alertas = avaliarLote(rows, refs as ReferenciaItem[]);
      } catch (_e) {
        avaliacaoDisponivel = false;
        console.error("submit-precos referencias indisponiveis");
      }
    }
    const avaliacao = { versao: VERSAO_AVALIACAO, avaliacao_disponivel: avaliacaoDisponivel, alertas };

    if (somenteValidar) return json({ success: true, validado: true, count: rows.length, ...avaliacao });

    const { error: upsertErr } = await supabase
      .from("precos")
      .upsert(rows, { onConflict: "cotacao_produto_id,fornecedor_id" });

    if (upsertErr) {
      // A finalização pode acontecer entre a validação acima e o upsert.
      // A trava do banco recusa a operação inteira; não é uma falha interna.
      if (upsertErr.code === "C360F") {
        return json({ error: "Esta cotação já foi finalizada e não está mais aceitando preços.", code: "C360F" }, 409);
      }
      console.error("submit-precos upsert error:", upsertErr.code ?? "erro");
      return json({ error: "Erro ao salvar preços. Tente novamente." }, 500);
    }

    // Conta a tentativa de "Responder depois" apenas quando a cotação foi
    // realmente concluída com pelo menos um preço informado.
    // deno-lint-ignore no-explicit-any
    if (skip_cnpj_pendente === true && rows.some((r: any) => Number(r.preco) > 0)) {
      const { error: skipErr } = await supabase.rpc("registrar_skip_cnpj", { _token: token });
      if (skipErr) console.error("registrar_skip_cnpj error:", skipErr.code ?? "erro");
    }

    return json({ success: true, count: rows.length, ...avaliacao });
  } catch (e) {
    console.error("submit-precos erro interno");
    return json({ error: "Erro interno. Tente novamente." }, 500);
  }
}
