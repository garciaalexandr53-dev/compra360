import { useState, useEffect, useRef } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { formatNumber, formatHoraLocal, formatTimeRemaining } from "@/lib/format";
import { avaliarPreco, type ReferenciaFonte } from "@/lib/avaliarPreco";
import { avisoEmbalagem, unidadePreco } from "@/lib/unidadeComercial";
import { DEBOUNCE_AVALIACAO_MS } from "@/lib/precoReferencia";
import OnboardingFornecedorCard from "@/components/fornecedor/OnboardingFornecedorCard";
import { mensagemErroFuncao } from "@/lib/functionError";
import { withAssetVersion } from "@/lib/assetVersion";
import { Progress } from "@/components/ui/progress";
import { ClipboardList, Store, Package, Clock, CheckCircle2, LockKeyhole, Link2Off, Inbox, RefreshCw, CircleSlash, Send, MapPin, TriangleAlert, Loader2 } from "lucide-react";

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
  const [cabecalhoCompacto, setCabecalhoCompacto] = useState(false);

  useEffect(() => {
    const atualizar = () => setCabecalhoCompacto((atual) => window.scrollY > 80 ? true : window.scrollY < 20 ? false : atual);
    atualizar();
    window.addEventListener("scroll", atualizar, { passive: true });
    return () => window.removeEventListener("scroll", atualizar);
  }, []);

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
      if (Number.isFinite(num) && num > 0) {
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
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-md rounded-2xl border bg-card p-6 sm:p-8 text-center shadow-sm">
        <div className="relative mx-auto mb-6 h-24 w-full max-w-[300px] overflow-hidden">
          <img src={withAssetVersion("https://gkokwhkpjfozhtgfcrhz.supabase.co/storage/v1/object/public/logoatualizada//logo-completa.png")} alt="Compra360" className="absolute left-1/2 top-[-88px] w-[400px] max-w-none -translate-x-1/2" />
        </div>
        {children}
        {lojaNome && <p className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground"><Store className="h-4 w-4 shrink-0" aria-hidden="true" />{lojaNome}</p>}
        <p className="mt-6 border-t pt-4 text-xs text-muted-foreground">compra360app.com.br</p>
      </div>
    </div>
  );

  const StateIcon = ({ icon: Icon, success = false }: { icon: typeof Clock; success?: boolean }) => (
    <div className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl ${success ? "bg-success/10 text-success" : "bg-primary/10 text-primary"}`}>
      <Icon className="h-7 w-7" aria-hidden="true" />
    </div>
  );

  // ============ Screens ============
  if (screen === "loading") {
    return <Shell><Loader2 className="mx-auto mb-3 h-6 w-6 animate-spin text-primary" aria-hidden="true" /><p className="text-sm text-muted-foreground" role="status">Carregando cotação...</p></Shell>;
  }

  if (screen === "invalid") {
    return <Shell><StateIcon icon={Link2Off} /><h1 className="text-xl font-bold mb-3">Link inválido</h1><p className="text-sm text-muted-foreground leading-relaxed">Este link de cotação não é válido ou expirou.</p><p className="mt-3 text-sm text-muted-foreground">Solicite o link atualizado ao comprador.</p></Shell>;
  }

  if (screen === "closed") {
    return <Shell><StateIcon icon={LockKeyhole} /><h1 className="text-xl font-bold mb-3">Cotação encerrada</h1><p className="text-sm text-muted-foreground leading-relaxed">Olá{fornecedorNome ? `, ${fornecedorNome}` : ""}! Esta cotação já foi encerrada e não está mais aceitando preços.</p><p className="mt-3 text-sm text-muted-foreground">Obrigado pela sua participação!</p></Shell>;
  }

  if (screen === "expired") {
    return <Shell><StateIcon icon={Clock} /><h1 className="text-xl font-bold mb-3">Prazo encerrado</h1><p className="text-sm text-muted-foreground leading-relaxed">Olá{fornecedorNome ? `, ${fornecedorNome}` : ""}! Esta cotação já encerrou o prazo de recebimento de preços.</p>{prazoIso && <p className="mt-3 text-sm font-medium">Prazo: {new Date(prazoIso).toLocaleDateString("pt-BR")} às {formatHoraLocal(prazoIso)}</p>}<p className="mt-3 text-sm text-muted-foreground">Obrigado pela sua participação!</p></Shell>;
  }

  if (screen === "empty") {
    return <Shell><StateIcon icon={Inbox} /><h1 className="text-xl font-bold mb-3">Olá{fornecedorNome ? `, ${fornecedorNome}` : ""}!</h1><p className="text-sm text-muted-foreground leading-relaxed">{errorMsg}</p><Button variant="outline" className="mt-6" onClick={() => loadData()}><RefreshCw className="h-4 w-4 mr-2" aria-hidden="true" />Tentar novamente</Button></Shell>;
  }

  if (screen === "sent") {
    return <Shell><StateIcon icon={CheckCircle2} success /><h1 className="text-xl font-bold mb-3">Preços Enviados!</h1><p className="text-sm text-muted-foreground leading-relaxed">Obrigado, {fornecedorNome}! Seus preços foram recebidos.</p></Shell>;
  }

  // ============ Ready (cotação ativa) ============
  const filledCount = Object.values(prices).filter((v) => v.trim()).length;

  return (
    <div className="min-h-screen bg-muted/30 pb-[calc(env(safe-area-inset-bottom,0px)+110px)]">
      {/* Identificação e progresso permanecem acessíveis durante o preenchimento. */}
      <header className="sticky top-0 z-10 border-b bg-card shadow-sm" data-compacto={cabecalhoCompacto}>
        <div className={`max-w-3xl mx-auto px-3 sm:px-4 ${cabecalhoCompacto ? "py-2" : "py-3"}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {!cabecalhoCompacto && <p className="text-xs font-bold text-primary mb-1">Compra360</p>}
              <h1 className={`flex items-center gap-2 font-bold ${cabecalhoCompacto ? "text-sm" : "text-base"}`}><ClipboardList className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />Cotação de preços</h1>
              {!cabecalhoCompacto && <><p className="text-sm font-medium mt-1 break-words">{fornecedorNome}</p>
              {lojaNome && <p className="flex items-start gap-1.5 text-xs text-muted-foreground mt-1"><Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span className="break-words">{lojaNome}</span></p>}</>}
            </div>
            <Button variant="outline" size="sm" onClick={handleNoItems} disabled={sending || hasAnyPrice} className="shrink-0 min-h-11 text-destructive dark:text-foreground border-destructive/20">
              <CircleSlash className="h-4 w-4 mr-1.5" aria-hidden="true" />Sem itens
            </Button>
          </div>
          <div className={`${cabecalhoCompacto ? "mt-1.5" : "mt-3"} flex items-center gap-3`}>
            <p className="shrink-0 text-xs text-muted-foreground"><strong className="text-foreground">{filledCount} de {produtos.length}</strong> produtos preenchidos</p>
            <Progress value={produtos.length ? filledCount / produtos.length * 100 : 0} aria-label="Progresso do preenchimento" className="h-1.5" />
          </div>
        </div>
        {prazoIso && (() => {
          const r = formatTimeRemaining(prazoIso);
          const urgent = new Date(prazoIso).getTime() - Date.now() <= 60 * 60_000 && !r.expired;
          return (
            <div className={`border-t ${urgent ? "bg-destructive/10 text-destructive dark:text-foreground" : "bg-primary/5 text-foreground"}`}>
              <div className="max-w-3xl mx-auto px-3 sm:px-4 py-2 flex items-start gap-2 text-xs">
                <Clock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="leading-relaxed">
                  <p>{cabecalhoCompacto ? "Prazo: " : "Envie seus preços até "}<strong>{new Date(prazoIso).toLocaleDateString("pt-BR")} às {formatHoraLocal(prazoIso)}</strong></p>
                  <p className={urgent ? "font-semibold" : "text-muted-foreground"}>{urgent && "Última hora · "}faltam {r.label}</p>
                </div>
              </div>
            </div>
          );
        })()}
      </header>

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
            <div className="flex items-start gap-2 mb-1">
              <span className="flex h-5 min-w-5 items-center justify-center rounded bg-muted text-[11px] text-muted-foreground">{i + 1}</span>
              <label htmlFor={`preco-${p.cotacao_produto_id}`} className="font-semibold text-sm leading-relaxed break-words">{p.nome}</label>
            </div>
            {p.ean && (
              <div className="text-[11px] text-muted-foreground font-mono mb-1 break-all">
                EAN {p.ean}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground my-2">
              <span className="inline-flex items-start gap-1"><Package className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" /><span>{p.quantidade.toLocaleString("pt-BR")} {p.embalagem}{p.fator > 0 && p.fator !== 1 ? ` com ${p.fator.toLocaleString("pt-BR")} unidades cada · ${(p.quantidade * p.fator).toLocaleString("pt-BR")} ${p.quantidade * p.fator === 1 ? "unidade" : "unidades"}` : ""}</span></span>
            </div>
            <div id={`unidade-${p.cotacao_produto_id}`} className="text-xs text-primary font-semibold mb-2">{unidadePreco(p.embalagem).orientacao}</div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">R$</span>
              <Input
                id={`preco-${p.cotacao_produto_id}`}
                aria-describedby={`unidade-${p.cotacao_produto_id}`}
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
                className="h-12 font-mono text-right text-base font-bold bg-background"
              />
            </div>
            {(() => {
              if (!prontoParaAvaliar[p.cotacao_produto_id]) return null;
              const raw = prices[p.cotacao_produto_id];
              if (!raw || !raw.trim()) return null;
              const num = parseFloat(raw.replace(/\./g, "").replace(",", "."));
              if (!Number.isFinite(num) || num <= 0) return null;
              // Etapa 2B: só o histórico do próprio fornecedor é usado no aparelho. Referências
              // legadas (mercado/comprador) são confidenciais e ficam restritas ao desenvolvimento.
              const usarRef = p.referenciaFonte === "proprio" || import.meta.env.DEV;
              const { alerta, mensagem: mensagemPadrao, tipo, precoAjustado } = avaliarPreco(num, usarRef ? p.precoReferencia : null, usarRef ? p.referenciaFonte : null, p.fator);
              const mensagem = tipo === "embalagem" ? avisoEmbalagem(p.embalagem) : mensagemPadrao;
              if (!alerta) return null;
              return (
                <div className="mt-2 rounded-lg border border-warning/30 bg-warning/5 p-2 text-xs text-foreground flex items-start gap-1.5" role="status">
                  <TriangleAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <div className="leading-snug min-w-0 break-words"><p>{mensagem}</p>
                    {tipo === "embalagem" && precoAjustado != null && <Button type="button" variant="outline" size="sm" className="mt-2 min-h-11 h-auto whitespace-normal text-left" onClick={() => {
                      // Aceite explícito: dividir somente o digitado, mantendo a máscara de centavos.
                      if (debounceTimers.current[p.cotacao_produto_id]) clearTimeout(debounceTimers.current[p.cotacao_produto_id]);
                      setPrices((atuais) => ({ ...atuais, [p.cotacao_produto_id]: formatNumber(precoAjustado) }));
                      setProntoParaAvaliar((atuais) => ({ ...atuais, [p.cotacao_produto_id]: true }));
                    }}>Usar R$ {formatNumber(precoAjustado)} por {unidadePreco(p.embalagem).nome} (÷ {p.fator.toLocaleString("pt-BR")})</Button>}
                  </div>
                </div>
              );
            })()}
          </div>
        ))}
      </div>

      {participaRede && (
        <div className="px-3 sm:px-4 max-w-3xl mx-auto">
          {!editarCidades ? (
            <button
              type="button"
              onClick={() => setEditarCidades(true)}
              className="flex items-center gap-2 w-full text-left rounded-xl border bg-card px-4 py-3 text-sm font-medium text-primary hover:bg-muted transition-colors"
            >
              <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />Atende outras cidades? Atualizar regiões e dados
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
            className="w-full min-h-12 text-sm sm:text-base font-semibold"
          >
            {sending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4 mr-2" aria-hidden="true" />}
            {sending ? "Enviando..." : filledCount === 0 ? "Enviar preços" : filledCount === 1 ? "Enviar 1 preço" : `Enviar ${filledCount} preços`}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default FornecedorCotacaoPage;
