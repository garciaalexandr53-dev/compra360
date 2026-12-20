import { supabase } from "@/integrations/supabase/client";
import { avisoPedidoAtualizado } from "./mensagemPedido";
import { CotacaoEncerradaError, exigirCotacaoAtiva } from "./protecaoCotacao";

export interface PedidoItemSnapshot {
  produto: string;
  embalagem: string;
  fator: number;
  quantidade: number;
  preco: number;
  total: number;
}

type ItemLike = { produto: string; embalagem?: string; fator?: number; quantidade: number; preco: number; total: number };

/** Foto exata dos itens enviados ao fornecedor (o que a loja vai conferir). */
export const snapshotItens = (items: ItemLike[]): PedidoItemSnapshot[] =>
  [...items]
    .sort((a, b) => a.produto.localeCompare(b.produto))
    .map((it) => ({
      produto: it.produto,
      embalagem: it.embalagem || "UNI",
      fator: Number(it.fator) || 1,
      quantidade: Number(it.quantidade) || 0,
      preco: Number(it.preco) || 0,
      total: Number(it.total) || 0,
    }));

/** Condições comerciais que acompanham o pedido enviado. */
export interface CondicoesPedido { pagamento: string }

const texto = (valor: unknown) => String(valor ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
const numero = (valor: unknown, casas: number) => (Number(valor) || 0).toFixed(casas);

/**
 * Assinatura comercial dos itens: produto, embalagem, fator, quantidade, preço e total.
 * Não depende da ordem dos campos (o banco reorganiza o JSON) nem da ordem dos itens.
 */
export function assinaturaItens(itens: unknown): string {
  if (!Array.isArray(itens)) return "";
  return itens
    .map((it: any) => [
      texto(it?.produto), texto(it?.embalagem || "UNI"), numero(it?.fator || 1, 3),
      numero(it?.quantidade, 3), numero(it?.preco, 4), numero(it?.total, 2),
    ].join("|"))
    .sort()
    .join("\n");
}

export const condicoesPedido = (pagamento?: string | null): CondicoesPedido => ({
  pagamento: String(pagamento ?? "").normalize("NFC").replace(/\s+/g, " ").trim(),
});

/** Pedido antigo, sem condições gravadas, não conta como alteração: não há com o que comparar. */
export function condicoesMudaram(anteriores: unknown, novas: CondicoesPedido): boolean {
  if (!anteriores || typeof anteriores !== "object" || Array.isArray(anteriores)) return false;
  return texto((anteriores as any).pagamento) !== texto(novas.pagamento);
}

export interface PedidoSalvo {
  id: string;
  numero: number | null;
  /** Data original de criação, nunca a data do reenvio. */
  createdAt: string;
  /** true quando substitui um pedido já enviado com itens ou condições comerciais diferentes */
  atualizado: boolean;
  versao: number;
}

export const MENSAGEM_WHATSAPP_NAO_ABRIU =
  "O WhatsApp não abriu, por isso este envio não foi registrado. Permita a abertura de novas janelas e tente novamente.";
export const MENSAGEM_ENVIO_NAO_CONFIRMADO =
  "O WhatsApp foi aberto, mas o envio não ficou registrado. Verifique a conexão e envie novamente para registrar o pedido.";
export const MENSAGEM_PEDIDO_MUDOU_NO_ENVIO =
  "Este pedido foi alterado em outro aparelho enquanto o WhatsApp era aberto. O envio não foi registrado: atualize a tela e confira antes de reenviar.";
/** A passagem ao WhatsApp falhou: nada foi registrado como enviado. */
export class WhatsAppNaoAbriuError extends Error {
  constructor() { super(MENSAGEM_WHATSAPP_NAO_ABRIU); this.name = "WhatsAppNaoAbriuError"; }
}

const esperar = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/**
 * Envio do pedido em duas etapas, com o WhatsApp no meio:
 *  1. preparação: sem pedido enviado, reserva o número em um rascunho (primeiro envio). Um pedido
 *     já enviado não é tocado antes de o WhatsApp abrir;
 *  2. abrirWhatsApp recebe número, emissão e aviso de atualização para montar a mensagem;
 *  3. só com o WhatsApp aberto o pedido é gravado como enviado, com a lista exata de itens.
 * Se o WhatsApp não abrir, lança WhatsAppNaoAbriuError: o primeiro envio continua rascunho e um
 * reenvio deixa o pedido anterior intacto. Abrir o WhatsApp é a passagem ao aplicativo, não a
 * comprovação de que a mensagem foi entregue.
 * Retorna null se o usuário cancelar a alteração de um pedido já conferido.
 */
export async function salvarPedidoEnviado(params: {
  cotacaoId: string;
  fornecedorId: string;
  fornecedorNome?: string;
  items: ItemLike[];
  /** Condição de pagamento informada ao fornecedor neste envio. */
  pagamento?: string | null;
  userId?: string | null;
  lojaId?: string | null;
  /** Monta a mensagem e abre o WhatsApp; devolve false quando a janela não abriu. */
  abrirWhatsApp: (pedido: PedidoSalvo) => boolean | Promise<boolean>;
  /** Intervalos (ms) das novas tentativas de registro quando a conexão falha após abrir o WhatsApp. */
  esperasConfirmacao?: number[];
}): Promise<PedidoSalvo | null> {
  const itens = snapshotItens(params.items);
  const total = itens.reduce((s, it) => s + it.total, 0);
  const condicoes = condicoesPedido(params.pagamento);
  await exigirCotacaoAtiva(params.cotacaoId);

  const buscarPedido = () => supabase
    .from("pedidos")
    .select("id, numero, status, enviado_at, itens, versao, created_at, condicoes")
    .eq("cotacao_id", params.cotacaoId)
    .eq("fornecedor_id", params.fornecedorId);
  const { data: existing, error: erroBusca } = await buscarPedido()
    .in("status", ["enviado", "confirmado", "recebido"])
    .order("enviado_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .order("id")
    .limit(1)
    .maybeSingle();
  // Sem saber se o pedido já existe, não gravar: evitaria um pedido duplicado.
  if (erroBusca) throw erroBusca;
  let rascunho: any = null;
  if (!existing) {
    const { data, error } = await buscarPedido().eq("status", "rascunho")
      .order("enviado_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).order("id").limit(1).maybeSingle();
    if (error) throw error;
    rascunho = data;
  }

  const chamar = async (base: any, preparar: boolean, atualizado: boolean, mudou: boolean) => {
    try {
      const { data, error } = await supabase.rpc("enviar_pedido" as never, {
        _cotacao_id: params.cotacaoId, _fornecedor_id: params.fornecedorId,
        _total: total, _itens: itens, _condicoes: condicoes, _loja_id: params.lojaId ?? null,
        _pedido_id: base?.id ?? null, _base_status: base?.status ?? null, _base_enviado_at: base?.enviado_at ?? null,
        _atualizado: atualizado, _itens_mudaram: mudou, _preparar: preparar,
      } as never);
      return { r: data as any, error: error as any };
    } catch (e: any) {
      return { r: null, error: { message: e?.message || "Falha de conexão" } as any };
    }
  };
  const recusar = (error: any): never => {
    if (error.code === "PGRST202") throw new Error("A proteção de envio ainda não foi ativada. Nenhum pedido foi enviado.");
    throw error;
  };

  // 1. Preparação. Recalcula a decisão se outro aparelho enviou/conferiu entre a leitura e a gravação.
  let ex = (existing ?? rascunho) as any;
  let base: any = null;
  let mudou = false;
  let atualizado = false;
  for (let tentativa = 0; tentativa < 3 && !base; tentativa++) {
    mudou = false;
    atualizado = false;
    if (ex) {
      const jaEnviado = ex.status !== "rascunho" && !!ex.enviado_at;
      // A conferência da loja só é reaberta quando os itens mudam de fato.
      mudou = assinaturaItens(ex.itens) !== assinaturaItens(itens);
      if (ex.status === "recebido" && mudou) {
        const ok = window.confirm(
          `O pedido #${ex.numero} (${params.fornecedorNome || "fornecedor"}) já foi conferido na loja.\n\nEnviar uma versão corrigida vai reabrir a conferência desse pedido. Continuar?`,
        );
        if (!ok) return null;
      }
      atualizado = jaEnviado && !!ex.itens && (mudou || condicoesMudaram(ex.condicoes, condicoes));
      // Pedido já enviado: nada muda no banco antes de o WhatsApp abrir.
      if (ex.status !== "rascunho") { base = ex; break; }
    }
    const { r, error } = await chamar(ex, true, false, mudou);
    if (error) recusar(error);
    if (r?.motivo === "cotacao_encerrada") throw new CotacaoEncerradaError();
    if (r?.motivo === "pedido_alterado") { ex = r.atual; continue; }
    if (r?.preparado !== true || !r.id || !r.created_at) {
      throw new Error("Não foi possível preparar o pedido. Atualize a tela antes de enviar.");
    }
    base = { id: r.id, numero: r.numero ?? null, created_at: r.created_at, versao: r.versao, status: r.status, enviado_at: r.enviado_at ?? null };
    if (r.status !== "rascunho") atualizado = false;
  }
  if (!base) throw new Error("Este pedido está sendo atualizado em outro aparelho. Atualize a tela antes de reenviar.");

  // 2. Passagem ao WhatsApp: sem ela, nada é registrado como enviado.
  const versao = (Number(base.versao) || 1) + (atualizado ? 1 : 0);
  const pedido: PedidoSalvo = { id: base.id, numero: base.numero ?? null, createdAt: base.created_at, atualizado, versao };
  if (!await params.abrirWhatsApp(pedido)) throw new WhatsAppNaoAbriuError();

  // 3. Registro do envio, na operação única que confere a cotação e o pedido lido.
  const esperas = params.esperasConfirmacao ?? [800, 2500];
  for (let tentativa = 0; ; tentativa++) {
    const { r, error } = await chamar(base, false, atualizado, mudou);
    if (error) {
      // Falha de conexão (sem código do banco): comum quando o celular troca de aplicativo.
      if (!error.code && tentativa < esperas.length) { await esperar(esperas[tentativa]); continue; }
      if (!error.code) throw new Error(MENSAGEM_ENVIO_NAO_CONFIRMADO);
      recusar(error);
    }
    if (r?.motivo === "cotacao_encerrada") throw new CotacaoEncerradaError();
    if (r?.gravado === true && r.id && r.created_at) {
      return { id: r.id, numero: r.numero ?? null, atualizado: r.atualizado === true, versao: Number(r.versao) || 1, createdAt: r.created_at };
    }
    if (r?.motivo === "pedido_alterado") {
      // Resposta perdida de uma tentativa que gravou (ou envio idêntico em outro aparelho):
      // o pedido já está registrado como enviado exatamente com este conteúdo.
      const a = r.atual;
      if (a?.id === base.id && a.status !== "rascunho" && assinaturaItens(a.itens) === assinaturaItens(itens)
        && !condicoesMudaram(a.condicoes, condicoes)) {
        return { id: a.id, numero: a.numero ?? null, atualizado, versao: Number(a.versao) || versao, createdAt: a.created_at };
      }
      throw new Error(MENSAGEM_PEDIDO_MUDOU_NO_ENVIO);
    }
    throw new Error("Não foi possível confirmar a gravação do pedido. Atualize a tela antes de enviar.");
  }
}

/** Aviso das mensagens geradas pela IA; o número do pedido não é repetido no aviso. */
export const cabecalhoAtualizado = (_numero?: number | null) => `${avisoPedidoAtualizado()}\n`;
