import { useState, useEffect, useRef } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { formatNumber, formatHoraLocal, formatTimeRemaining } from "@/lib/format";
import { withAssetVersion } from "@/lib/assetVersion";
import { avaliarPreco, type ReferenciaFonte } from "@/lib/avaliarPreco";
import { PRECO_FALLBACK_MIN, DEBOUNCE_AVALIACAO_MS } from "@/lib/precoReferencia";
import OnboardingFornecedorCard from "@/components/fornecedor/OnboardingFornecedorCard";
import { mensagemErroFuncao } from "@/lib/functionError";

interface ProdutoItem {
  cotacao_produto_id: string;
  nome: string;
  ean: string | null;
  embalagem: string;
  quantidade: number;
  fator: number;
  precoReferencia: number | null;
  referenciaFonte: ReferenciaFonte;
}

type ScreenState = "loading" | "invalid" | "closed" | "expired" | "empty" | "ready" | "sent";

const FornecedorCotacaoPage = () => {
  const { token } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const lojaParam = searchParams.get("loja");
  const [screen, setScreen] = useState<ScreenState>("loading");
  const [fornecedorNome, setFornecedorNome] = useState("");
  const [fornecedorId, setFornecedorId] = useState("");
  const [lojaNome, setLojaNome] = useState("");
  const [produtos, setProdutos] = useState<ProdutoItem[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [prontoParaAvaliar, setProntoParaAvaliar] = useState<Record<string, boolean>>({});
  const debounceTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [prazoIso, setPrazoIso] = useState<string | null>(null);
  const [cotacaoId, setCotacaoId] = useState<string | null>(null);
  const [, forceTick] = useState(0);
  const visualizadoMarcado = useRef(false);
  const [skipCnpjPendente, setSkipCnpjPendente] = useState(false);
  const [participaRede, setParticipaRede] = useState(false);
  const [editarCidades, setEditarCidades] = useState(false);

  useEffect(() => {
    return () => {
      Object.values(debounceTimers.current).forEach(clearTimeout);
    };
  }, []);

  const hasAnyPrice = Object.values(prices).some((v) => v.trim().length > 0);

  // Tick every 60s to refresh countdown / detect expiration
  useEffect(() => {
    if (screen !== "ready" || !prazoIso) return;
    const i = setInterval(() => {
      forceTick((t) => t + 1);
      if (new Date(prazoIso).getTime() <= Date.now()) setScreen("expired");
    }, 60_000);
    return () => clearInterval(i);
  }, [screen, prazoIso]);

  // O fornecedor não pode assinar mudanças privadas. Revalida pelo seu link,
  // sem apagar os preços digitados, ao voltar do WhatsApp ou do segundo plano.
  const verificarAtiva = async () => {
    const { data, error } = await supabase.rpc("get_cotacao_status_for_supplier", { _token: token!, _loja_id: lojaParam || null });
    if (error) throw error;
    const atual = data?.[0];
    if (!atual || atual.cotacao_id !== cotacaoId || atual.status !== "ativa") { setScreen("closed"); return false; }
    if (atual.prazo_resposta && new Date(atual.prazo_resposta).getTime() <= Date.now()) { setScreen("expired"); return false; }
    setPrazoIso(atual.prazo_resposta || null);
    return true;
  };
  useEffect(() => {
    if (screen !== "ready" || !cotacaoId) return;
    const conferir = () => { void verificarAtiva().catch(() => {}); };
    const visivel = () => { if (document.visibilityState === "visible") conferir(); };
    window.addEventListener("focus", conferir);
    document.addEventListener("visibilitychange", visivel);
    return () => { window.removeEventListener("focus", conferir); document.removeEventListener("visibilitychange", visivel); };
  }, [screen, cotacaoId, token, lojaParam]);

  useEffect(() => {
    if (!token) return;
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const log = (...args: any[]) => {
    // Keeps a trail in mobile remote devtools to debug "0 produtos" issues
    // eslint-disable-next-line no-console
    console.log("[FornecedorCotacao]", ...args);
  };

  const loadData = async () => {
    setScreen("loading");
    setErrorMsg("");
    try {
      // 1. Validate token → supplier
      const { data: supplierInfo, error: fErr } = await supabase.rpc("get_supplier_info", {
        _token: token!,
      });
      const supplier = supplierInfo?.[0];
      log("supplier", { supplier, fErr });
      if (fErr || !supplier) {
        setScreen("invalid");
        return;
      }
      setFornecedorId(supplier.id);
      setFornecedorNome(supplier.nome);

      // 2. Use SECURITY DEFINER RPC to find the right cotação for this supplier,
      //    bypassing RLS so we can correctly detect 'finalizada'/'cancelada' status.
      const { data: statusRows, error: statusErr } = await supabase.rpc(
        "get_cotacao_status_for_supplier",
        { _token: token!, _loja_id: lojaParam || null }
      );
      log("status rows", { statusRows, statusErr });

      const row = statusRows?.[0];

      if (!row) {
        setErrorMsg(
          "Nenhuma cotação foi encontrada para você no momento. Se acredita que isso é um erro, entre em contato com o solicitante."
        );
        setScreen("empty");
        return;
      }

      if (row.loja_nome) setLojaNome(row.loja_nome);
      setCotacaoId(row.cotacao_id);
      setPrazoIso(row.prazo_resposta || null);

      if (row.status !== "ativa") {
        setScreen("closed");
        return;
      }

      // Auto-expire when prazo passed
      if (row.prazo_resposta && new Date(row.prazo_resposta).getTime() <= Date.now()) {
        setScreen("expired");
        return;
      }

      const cotacaoId = row.cotacao_id;

      // Mark visualization (idempotent, fire-and-forget)
      if (!visualizadoMarcado.current) {
        visualizadoMarcado.current = true;
        supabase.rpc("marcar_cotacao_visualizada", { _token: token!, _cotacao_id: cotacaoId })
          .then(({ error }) => { if (error) log("marcar_visualizada err", error); });
      }

      // 3. Load products via SECURITY DEFINER RPC (token-scoped, no anon table access).
      // Retry once on transient mobile network errors.
      const fetchProdutos = async () =>
        await supabase.rpc("get_supplier_cotacao_produtos", {
          _token: token!,
          _cotacao_id: cotacaoId,
        });

      let { data: cpData, error: cpErr } = await fetchProdutos();
      if (cpErr || !cpData) {
        log("retry cotacao_produtos", cpErr);
        await new Promise((r) => setTimeout(r, 600));
        const retry = await fetchProdutos();
        cpData = retry.data;
        cpErr = retry.error;
      }
      log("produtos loaded", { count: cpData?.length, cpErr });

      if (!cpData || cpData.length === 0) {
        setErrorMsg(
          "A cotação está ativa, mas nenhum produto foi adicionado a ela ainda. Tente novamente em alguns minutos."
        );
        setScreen("empty");
        return;
      }

      const items: ProdutoItem[] = (cpData as any[])
        .map((cp: any) => ({
          cotacao_produto_id: cp.id,
          nome: cp.produto_nome || "?",
          ean: cp.produto_ean || null,
          embalagem: cp.produto_embalagem || "un",
          quantidade: cp.quantidade || 1,
          fator: cp.fator_embalagem ?? 1,
          precoReferencia:
            cp.preco_referencia != null ? Number(cp.preco_referencia) : null,
          referenciaFonte: (cp.referencia_fonte ?? null) as ReferenciaFonte,
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      setProdutos(items);

      // 4. Load existing prices via SECURITY DEFINER RPC (token-scoped)
      const cpIds = items.map((it) => it.cotacao_produto_id);
      const { data: existingPrices } = await supabase.rpc("get_supplier_existing_prices", {
        _token: token!,
        _cp_ids: cpIds,
      });

      if (existingPrices) {
        const p: Record<string, string> = {};
        (existingPrices as any[]).forEach((ep: any) => {
          if (ep.preco !== null && ep.preco > 0) p[ep.cotacao_produto_id] = formatNumber(ep.preco);
        });
        setPrices(p);
      }

      setScreen("ready");
    } catch (e: any) {
      log("fatal", e);
      setErrorMsg("Erro ao carregar a cotação. Verifique sua conexão e tente novamente.");
      setScreen("empty");
    }
  };

  const formatCurrency = (raw: string): string => {
    const digits = raw.replace(/\D/g, "");
    if (!digits) return "";
    const cents = parseInt(digits, 10);
    const value = (cents / 100).toFixed(2);
    const [int, dec] = value.split(".");
    const formattedInt = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return `${formattedInt},${dec}`;
  };

  const handlePriceChange = (cpId: string, raw: string) => {
    setPrices({ ...prices, [cpId]: formatCurrency(raw) });
    setProntoParaAvaliar((p) => ({ ...p, [cpId]: false }));

    if (debounceTimers.current[cpId]) clearTimeout(debounceTimers.current[cpId]);
    debounceTimers.current[cpId] = setTimeout(() => {
      const formatted = formatCurrency(raw);
      const num = parseFloat(formatted.replace(/\./g, "").replace(",", "."));
      if (Number.isFinite(num) && num >= PRECO_FALLBACK_MIN) {
        setProntoParaAvaliar((p) => ({ ...p, [cpId]: true }));
      }
    }, DEBOUNCE_AVALIACAO_MS);
  };

  const handleSend = async () => {
    setSending(true);
    try {
      if (!await verificarAtiva()) return;
      const priceEntries = Object.entries(prices)
        .filter(([, val]) => val.trim())
        .map(([cpId, val]) => ({
          cotacao_produto_id: cpId,
          preco: parseFloat(val.replace(/\./g, "").replace(",", ".")),
        }))
        .filter((p) => Number.isFinite(p.preco) && p.preco >= 0);

      if (priceEntries.length === 0) {
        toast.error("Preencha pelo menos um preço válido antes de enviar.");
        setSending(false);
        return;
      }

      const { data, error } = await supabase.functions.invoke("submit-precos", {
        body: { token, prices: priceEntries, skip_cnpj_pendente: skipCnpjPendente },
      });

      if (error || data?.error) {
        throw new Error(data?.error || await mensagemErroFuncao(error, "Não foi possível enviar os preços. Tente novamente."));
      }

      setScreen("sent");
      toast.success("Preços enviados com sucesso!");
    } catch (e: any) {
      if (/finalizada|não está mais ativa|não está mais aceitando|cotação não está mais ativa/i.test(e.message)) setScreen("closed");
      toast.error(e.message);
    } finally { setSending(false); }
  };

  const handleNoItems = async () => {
    setSending(true);
    try {
      if (!await verificarAtiva()) return;
      const priceEntries = produtos.map((p) => ({
        cotacao_produto_id: p.cotacao_produto_id,
        preco: 0,
      }));

      const { data, error } = await supabase.functions.invoke("submit-precos", {
        body: { token, prices: priceEntries },
      });

      if (error || data?.error) {
        throw new Error(data?.error || await mensagemErroFuncao(error, "Não foi possível enviar a resposta. Tente novamente."));
      }

      setScreen("sent");
      toast.success("Resposta enviada! Obrigado.");
    } catch (e: any) {
      if (/finalizada|não está mais ativa|não está mais aceitando|cotação não está mais ativa/i.test(e.message)) setScreen("closed");
      toast.error(e.message);
    } finally { setSending(false); }
  };

  // ============ Shared shells ============
  const Shell = ({ children }: { children: React.ReactNode }) => (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md text-center">{children}</div>
    </div>
  );

  const BrandLogo = ({ spacious = false }: { spacious?: boolean } = {}) => (
    <div className={`${spacious ? "mb-10" : "mb-6"} flex justify-center`}>
      <img
        src={withAssetVersion("https://compra360app.com.br/compra360-logo.png")}
        alt="Compra360"
        className="w-[220px] max-w-full h-auto object-contain"
      />
    </div>
  );

  // ============ Screens ============
  if (screen === "loading") {
    return (
      <Shell>
        <div className="animate-pulse text-muted-foreground">Carregando...</div>
      </Shell>
    );
  }

  if (screen === "invalid") {
    return (
      <Shell>
        <BrandLogo />
        <div className="text-4xl mb-4">❌</div>
        <h1 className="text-xl font-bold mb-2">Link inválido</h1>
        <p className="text-muted-foreground">Este link de cotação não é válido ou expirou.</p>
        <p className="text-xs text-muted-foreground mt-6">Compra360</p>
      </Shell>
    );
  }

  if (screen === "closed") {
    return (
      <Shell>
        <BrandLogo />
        <div className="text-5xl mb-4">🔒</div>
        <h1 className="text-xl font-bold mb-3">Cotação encerrada</h1>
        <p className="text-muted-foreground leading-relaxed">
          Olá{fornecedorNome ? `, ${fornecedorNome}` : ""}! Esta cotação já foi encerrada e não está
          mais aceitando preços.
        </p>
        <p className="text-muted-foreground mt-3">Obrigado pela sua participação! 🙌</p>
        {lojaNome && (
          <p className="text-xs text-muted-foreground mt-4">🏪 {lojaNome}</p>
        )}
        <p className="text-xs text-muted-foreground mt-8 opacity-70">Compra360 · compra360app.com.br</p>
      </Shell>
    );
  }

  if (screen === "expired") {
    return (
      <Shell>
        <BrandLogo />
        <div className="text-5xl mb-4">⏰</div>
        <h1 className="text-xl font-bold mb-3">Prazo encerrado</h1>
        <p className="text-muted-foreground leading-relaxed">
          Olá{fornecedorNome ? `, ${fornecedorNome}` : ""}! Esta cotação já encerrou o prazo de
          recebimento de preços.
        </p>
        <p className="text-muted-foreground mt-3">Obrigado pela sua participação! 🙌</p>
        {lojaNome && <p className="text-xs text-muted-foreground mt-4">🏪 {lojaNome}</p>}
        <p className="text-xs text-muted-foreground mt-8 opacity-70">Compra360 · compra360app.com.br</p>
      </Shell>
    );
  }

  if (screen === "empty") {
    return (
      <Shell>
        <BrandLogo />
        <div className="text-4xl mb-4">📭</div>
        <h1 className="text-xl font-bold mb-2">Olá{fornecedorNome ? `, ${fornecedorNome}` : ""}!</h1>
        <p className="text-muted-foreground">{errorMsg}</p>
        <Button
          variant="outline"
          className="mt-6"
          onClick={() => loadData()}
        >
          🔄 Tentar novamente
        </Button>
        <p className="text-xs text-muted-foreground mt-8 opacity-70">Compra360</p>
      </Shell>
    );
  }

  if (screen === "sent") {
    return (
      <Shell>
        <BrandLogo spacious />
        <div className="text-5xl mb-4">✅</div>
        <h1 className="text-xl font-bold mb-2">Preços Enviados!</h1>
        <p className="text-muted-foreground">
          Obrigado, {fornecedorNome}! Seus preços foram recebidos.
        </p>
        <p className="text-xs text-muted-foreground mt-8 opacity-70">Compra360</p>
      </Shell>
    );
  }

  // ============ Ready (cotação ativa) ============
  const filledCount = Object.values(prices).filter((v) => v.trim()).length;

  return (
    <div className="min-h-screen bg-background pb-28">
      {/* Header */}
      <div className="bg-gradient-to-r from-[hsl(var(--brand-dark))] via-[hsl(var(--brand))] to-[hsl(var(--brand-light))] text-white p-4 sm:p-5 sticky top-0 z-10 shadow-lg">
        <div className="max-w-3xl mx-auto flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold truncate">📋 Cotação de Preços</h1>
            <p className="text-xs sm:text-sm opacity-80 truncate">
              {fornecedorNome} · {produtos.length} produtos
            </p>
            {lojaNome && (
              <p className="text-[11px] sm:text-xs opacity-70 mt-0.5 truncate">🏪 {lojaNome}</p>
            )}
          </div>
          <button
            onClick={handleNoItems}
            disabled={sending || hasAnyPrice}
            className={`text-[11px] sm:text-xs px-2.5 sm:px-3 py-1.5 rounded-lg font-semibold transition-colors shrink-0 mt-0.5 whitespace-nowrap ${
              hasAnyPrice || sending
                ? "bg-white/10 text-white/30 cursor-not-allowed"
                : "bg-white text-red-600 hover:bg-red-50 shadow-sm"
            }`}
          >
            ❌ Sem itens
          </button>
        </div>
      </div>

      {/* Banner de prazo */}
      {prazoIso && (() => {
        const r = formatTimeRemaining(prazoIso);
        const urgent = r.totalMinutes <= 60 && !r.expired;
        return (
          <div className={`px-4 py-2.5 border-b text-xs sm:text-sm font-medium flex items-center gap-2 ${
            urgent
              ? "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200"
              : "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-100"
          }`}>
            <span className="text-base shrink-0">⏰</span>
            <span className="flex-1 leading-tight">
              Envie seus preços até as <strong>{formatHoraLocal(prazoIso)}</strong> de hoje
              <span className="opacity-80"> · faltam <strong>{r.label}</strong></span>
            </span>
          </div>
        );
      })()}

      {/* Cadastro da empresa + consentimento da Rede + cidades atendidas */}
      {token && !editarCidades && (
        <OnboardingFornecedorCard
          token={token}
          cotacaoId={cotacaoId}
          onSkipChange={setSkipCnpjPendente}
          onParticipaRede={setParticipaRede}
        />
      )}


      {/* Products */}
      <div className="p-3 sm:p-4 space-y-3 max-w-3xl mx-auto">
        {produtos.map((p, i) => (
          <div
            key={p.cotacao_produto_id}
            className="bg-card border rounded-xl p-3 sm:p-4 shadow-sm"
          >
            <div className="flex items-center justify-between mb-2 gap-2">
              <span className="text-xs text-muted-foreground shrink-0">{i + 1}.</span>
            </div>
            <div className="font-semibold text-sm mb-1 break-words">{p.nome}</div>
            {p.ean && (
              <div className="text-[11px] text-muted-foreground font-mono mb-1 break-all">
                EAN {p.ean}
              </div>
            )}
            <div className="text-xs text-primary font-medium mb-3">
              Informe o preço por unidade
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">R$</span>
              <Input
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={prices[p.cotacao_produto_id] || ""}
                onChange={(e) => handlePriceChange(p.cotacao_produto_id, e.target.value)}
                onFocus={(e) => e.target.select()}
                onBlur={() => {
                  if (debounceTimers.current[p.cotacao_produto_id]) {
                    clearTimeout(debounceTimers.current[p.cotacao_produto_id]);
                  }
                  setProntoParaAvaliar((prev) => ({ ...prev, [p.cotacao_produto_id]: true }));
                }}
                className="font-mono text-right text-base font-bold"
              />
            </div>
            {(() => {
              if (!prontoParaAvaliar[p.cotacao_produto_id]) return null;
              const raw = prices[p.cotacao_produto_id];
              if (!raw || !raw.trim()) return null;
              const num = parseFloat(raw.replace(/\./g, "").replace(",", "."));
              if (!Number.isFinite(num) || num <= 0) return null;
              const { alerta, mensagem } = avaliarPreco(num, p.precoReferencia, p.referenciaFonte);
              if (!alerta) return null;
              return (
                <div className="mt-2 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
                  <span className="shrink-0">⚠️</span>
                  <span className="leading-snug min-w-0 break-words">{mensagem}</span>
                </div>
              );
            })()}
          </div>
        ))}
      </div>

      {participaRede && (
        <div className="px-3 sm:px-4 pb-28 max-w-3xl mx-auto">
          {!editarCidades ? (
            <button
              type="button"
              onClick={() => setEditarCidades(true)}
              className="w-full text-left rounded-xl border-2 border-emerald-500/70 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors shadow-sm"
            >
              📍 Atende outras cidades? Atualizar regiões e dados
            </button>
          ) : (
            <div className="-mx-3 sm:-mx-4">
              <OnboardingFornecedorCard
                key="cidades"
                token={token!}
                cotacaoId={cotacaoId}
                onSkipChange={setSkipCnpjPendente}
                modoCidades
                onFechar={() => setEditarCidades(false)}
              />
            </div>
          )}
        </div>
      )}


      {/* Footer */}
      <div className="fixed bottom-0 left-0 right-0 bg-card border-t p-3 sm:p-4 shadow-lg pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto">
          <Button
            onClick={handleSend}
            disabled={sending || filledCount === 0}
            className="w-full bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white text-sm sm:text-base py-5 sm:py-6 font-bold"
          >
            {sending ? "Enviando..." : `✅ Enviar ${filledCount} Preços`}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default FornecedorCotacaoPage;
