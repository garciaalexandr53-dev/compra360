import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { maskCNPJ } from "@/lib/masks";
import { pastasDisponiveis } from "@/lib/adminHelpers";
import CidadesAtendidasInput from "@/components/fornecedor/CidadesAtendidasInput";
import { adicionarCidade, dedupCidades } from "@/lib/cidades";
import type { Municipio } from "@/lib/cep";
import { useConsultaCNPJ } from "@/hooks/useConsultaCNPJ";
import { consultarCNPJ } from "@/lib/cnpj";
import CnpjStatus from "@/components/CnpjStatus";
import { formatNomeEmpresa } from "@/lib/masks";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Building2, ChevronDown, CheckCircle2 } from "lucide-react";

interface OnboardingState {
  pedir_cnpj: boolean;
  pedir_pasta: boolean;
  pedir_consentimento: boolean;
  permite_skip: boolean;
  pasta: string[] | null;
  tipo_fornecedor: string | null;
  pedir_cidades: boolean;
  participa_rede: boolean;
  cidades: Municipio[] | null;
  cidade_loja: string | null;
  uf_loja: string | null;
  cnpj_atual?: string | null;
}

interface Props {
  token: string;
  /** Cotação aberta — usada para sugerir a cidade da loja que enviou. */
  cotacaoId?: string | null;
  /** Informa ao pai que o representante pulou o CNPJ nesta sessão. */
  onSkipChange?: (skipped: boolean) => void;
  /** Abre o card apenas para atualizar as cidades atendidas. */
  modoCidades?: boolean;
  /** Avisa o pai que o representante participa da Rede (habilita o link de atualizar cidades). */
  onParticipaRede?: (participa: boolean) => void;
  /** Fecha o modo "somente cidades". */
  onFechar?: () => void;
}

const TEXTO_REDE =
  "Estamos desenvolvendo a Rede Compra360 para conectar fornecedores a novos supermercados da sua região.\n\nSeu contato e sua taxa de resposta poderão ser recomendados para que esses supermercados enviem cotações diretamente para você.\n\nDeseja participar e receber novas cotações?";


const OnboardingFornecedorCard = ({
  token,
  cotacaoId,
  onSkipChange,
  modoCidades = false,
  onParticipaRede,
  onFechar,
}: Props) => {
  const [state, setState] = useState<OnboardingState | null>(null);
  const [cnpj, setCnpj] = useState("");
  const [duplicado, setDuplicado] = useState(false);
  const [pastas, setPastas] = useState<string[]>([]);
  const [consentimento, setConsentimento] = useState<"sim" | "nao" | null>(null);
  const [selecionado, setSelecionado] = useState<number | null>(null);
  const [cidades, setCidades] = useState<Municipio[]>([]);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [expanded, setExpanded] = useState(modoCidades);
  const [cnpjIrregular, setCnpjIrregular] = useState(false);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await supabase.rpc("get_supplier_onboarding_state", {
        _token: token,
        _cotacao_id: cotacaoId ?? null,
      });
      if (!alive || error) return;
      const row = (Array.isArray(data) ? data[0] : data) as unknown as OnboardingState | undefined;
      if (!row) return;
      setState(row);
      onParticipaRede?.(row.participa_rede === true);
      const salvas = dedupCidades(Array.isArray(row.cidades) ? row.cidades : []);
      if (salvas.length > 0) {
        setCidades(salvas);
      } else if (row.cidade_loja) {
        setCidades(adicionarCidade([], { cidade: row.cidade_loja, uf: row.uf_loja ?? "" }));
      }
    })();
    return () => {
      alive = false;
      if (checkTimer.current) clearTimeout(checkTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, cotacaoId]);

  // Revalida o CNPJ já salvo na Receita. Se estiver inexistente ou irregular,
  // o pedido de CNPJ volta a aparecer nesta cotação, sem mensagem extra.
  useEffect(() => {
    const salvo = state?.cnpj_atual;
    if (!salvo || state?.pedir_cnpj) return;
    let vivo = true;
    (async () => {
      try {
        const d = await consultarCNPJ(salvo);
        if (vivo && (!d || !d.ativa)) setCnpjIrregular(true);
      } catch {
        // Receita fora do ar: mantém o cadastro como está.
      }
    })();
    return () => { vivo = false; };
  }, [state?.cnpj_atual, state?.pedir_cnpj]);

  const digits = cnpj.replace(/\D/g, "");
  const receita = useConsultaCNPJ(cnpj);
  const cnpjCompleto = digits.length === 14 && !receita.bloqueia;

  // Checa duplicidade do CNPJ com debounce para revelar as linhas de produto.
  useEffect(() => {
    if (checkTimer.current) clearTimeout(checkTimer.current);
    if (!cnpjCompleto) {
      setDuplicado(false);
      return;
    }
    checkTimer.current = setTimeout(async () => {
      const { data } = await supabase.rpc("checar_cnpj_duplicado", {
        _token: token,
        _cnpj: digits,
      });
      setDuplicado(data === true);
    }, 500);
  }, [digits, cnpjCompleto, token]);

  if (!state || hidden) return null;

  // Pede o CNPJ quando ainda não foi informado ou quando o salvo não confere na Receita.
  const pedirCnpj = state.pedir_cnpj || cnpjIrregular;

  // Cidades: aparecem quando ele já participa e ainda não declarou nenhuma,
  // quando ele acabou de aceitar nesta sessão, ou no modo de atualização.
  const mostrarCidades =
    modoCidades || state.pedir_cidades || consentimento === "sim";

  if (!modoCidades && !pedirCnpj && !state.pedir_consentimento && !state.pedir_cidades && !done) {
    return null;
  }

  if (done) {
    return (
      <div className="mx-3 sm:mx-4 md:mx-auto max-w-3xl mt-3 rounded-xl border bg-success/10 p-3 text-sm text-foreground flex items-center gap-2">
        <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />Obrigado! Dados atualizados.
      </div>
    );
  }

  const mostrarPasta = pedirCnpj && state.pedir_pasta && duplicado;
  // Some assim que ele começa a preencher algo, evitando toque acidental.
  const nadaPreenchido = digits.length === 0 && consentimento === null && pastas.length === 0;
  const mostrarSkip =
    !modoCidades && pedirCnpj && state.permite_skip && nadaPreenchido;
  const opcoesPasta = pastasDisponiveis(state.tipo_fornecedor);

  const togglePasta = (p: string) =>
    setPastas((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));

  const podeSalvar = modoCidades
    ? cidades.length > 0 || cnpjCompleto
    : (pedirCnpj && cnpjCompleto) || consentimento !== null || cidades.length > 0;

  const salvar = async () => {
    setSaving(true);
    try {
      const { error } = await supabase.rpc("salvar_dados_fornecedor", {
        _token: token,
        _cnpj: cnpjCompleto ? digits : null,
        _pasta: mostrarPasta && pastas.length > 0 ? pastas : null,
        _consentimento: modoCidades ? null : consentimento,
        _razao_social: cnpjCompleto && receita.dados?.razao_social ? formatNomeEmpresa(receita.dados.razao_social) : null,
        _cidades: mostrarCidades
          ? cidades.map((m) => ({ cidade: m.cidade, uf: m.uf }))
          : null,
      });

      if (error) throw error;
      if (cnpjCompleto) onSkipChange?.(false);
      setDone(true);
      onFechar?.();
    } catch (e: any) {
      toast.error("Não foi possível salvar: " + (e?.message ?? "erro"));
    }
    setSaving(false);
  };

  const responderDepois = () => {
    onSkipChange?.(true);
    setHidden(true);
  };

  return (
    <Collapsible open={expanded} onOpenChange={setExpanded} className="mx-3 sm:mx-4 mt-3 rounded-xl border bg-card max-w-3xl md:mx-auto">
      <CollapsibleTrigger className="flex w-full items-center gap-2 p-3 sm:p-4 text-left min-h-12">
        <Building2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold">
        {modoCidades
          ? pedirCnpj
            ? "Seus dados e as cidades que você atende"
            : "Cidades que você atende"
          : "Complete o cadastro da sua empresa"}
          </span>
          <span className="block text-xs text-muted-foreground mt-0.5">{modoCidades ? "Regiões atendidas e dados da empresa" : "Dados da empresa e Rede Compra360"}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
      </CollapsibleTrigger>
      <CollapsibleContent className="px-3 pb-3 sm:px-4 sm:pb-4 space-y-4">
      {pedirCnpj && (
        <div className="space-y-2">
          <label className="text-xs sm:text-sm font-medium" htmlFor="onb-cnpj">
            CNPJ da empresa que você representa
          </label>
          <Input
            id="onb-cnpj"
            inputMode="numeric"
            placeholder="00.000.000/0000-00"
            value={cnpj}
            onChange={(e) => setCnpj(maskCNPJ(e.target.value))}
            className="w-full text-base"
          />
          <CnpjStatus status={receita.status} dados={receita.dados} />
          {cnpjIrregular && (
            <p className="text-xs text-foreground">
              O CNPJ informado antes não consta como ativo na Receita. Informe o CNPJ correto da empresa que você atende.
            </p>
          )}
          {!state.permite_skip && (
            <p className="text-xs text-foreground">
              Para continuar recebendo cotações, complete o cadastro da sua empresa.
            </p>
          )}
        </div>
      )}

      {mostrarPasta && (

        <div className="space-y-2">
          <p className="text-xs sm:text-sm font-medium">
            Quais linhas de produtos você atende?
          </p>
          <div className="flex flex-wrap gap-2">
            {opcoesPasta.map((p) => {
              const on = pastas.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => togglePasta(p)}
                  className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                    on
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {p}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!modoCidades && state.pedir_consentimento && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs sm:text-sm leading-relaxed text-muted-foreground whitespace-pre-line">{TEXTO_REDE}</p>
          <div className="flex flex-wrap gap-2">
            {([
              { v: "sim", label: "Sim" },
              { v: "nao", label: "Não" },
              { v: "nao", label: "Preciso pensar" },
            ] as const).map((op, i) => {
              const on =
                (i === 0 && consentimento === "sim") ||
                (i > 0 && consentimento === "nao" && selecionado === i);
              return (
                <button
                  key={op.label}
                  type="button"
                  onClick={() => {
                    setConsentimento(op.v);
                    setSelecionado(i);
                  }}
                  className={`text-xs sm:text-sm px-4 py-2 rounded-lg border font-medium transition-colors ${
                    on
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background hover:bg-muted"
                  }`}
                >
                  {op.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mostrarCidades && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs sm:text-sm font-medium">Quais cidades você atende?</p>
          <p className="text-xs text-muted-foreground">
            Você pode adicionar quantas cidades quiser — inclua todas as cidades que você
            atende para receber cotações de novos supermercados nessas regiões.
          </p>
          <CidadesAtendidasInput cidades={cidades} onChange={setCidades} />
        </div>
      )}

      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <Button onClick={salvar} disabled={!podeSalvar || saving} className="w-full sm:w-auto">
            {saving ? "Salvando..." : "Salvar"}
          </Button>
          {modoCidades && onFechar && (
            <Button variant="outline" onClick={onFechar} className="w-full sm:w-auto">
              Cancelar
            </Button>
          )}
        </div>
        {mostrarSkip && (
          <button
            type="button"
            onClick={responderDepois}
            className="block w-full text-center text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Responder depois e ir para os preços
          </button>
        )}
      </div>
      </CollapsibleContent>
    </Collapsible>
  );
};

export default OnboardingFornecedorCard;
