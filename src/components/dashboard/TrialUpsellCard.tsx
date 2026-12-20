import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSubscription } from "@/hooks/useSubscription";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Gift, AlertTriangle, ArrowRight, Check } from "lucide-react";
import PlanosModal from "@/components/PlanosModal";
import { formatBRL } from "@/lib/format";

interface Props {
  totalProdutos: number;
  economiaTotal: number;
}

export default function TrialUpsellCard({ totalProdutos, economiaTotal }: Props) {
  const { user } = useAuth();
  const { isTrial, trialDaysLeft } = useSubscription();
  const { primeiroNome } = useProfile();
  const [showPlanos, setShowPlanos] = useState(false);
  const [showModal, setShowModal] = useState(false);

  const { data: isAdmin = false } = useQuery({
    queryKey: ["is-admin", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user!.id)
        .eq("role", "admin")
        .maybeSingle();
      return !!data;
    },
  });

  // Modal trigger on days 20-25 of trial (5 < days_left <= 10), one shot per day
  useEffect(() => {
    if (!isTrial || isAdmin) return;
    if (trialDaysLeft > 5 && trialDaysLeft <= 10) {
      const key = `upsell-modal-dia-${trialDaysLeft}`;
      try {
        if (!localStorage.getItem(key)) {
          setShowModal(true);
          localStorage.setItem(key, "1");
        }
      } catch {
        /* ignore */
      }
    }
  }, [isTrial, trialDaysLeft, isAdmin]);

  if (!isTrial || isAdmin || trialDaysLeft <= 0) return null;

  const moderate = trialDaysLeft > 5 && trialDaysLeft <= 10;
  const high = trialDaysLeft > 0 && trialDaysLeft <= 5;
  // Cartão só na reta final (últimos 7 dias); antes disso o TrialBanner já informa o teste.
  const mostrarCartao = trialDaysLeft <= 7;

  return (
    <>
      {!mostrarCartao ? null : high ? (
        <Card className="mb-4 border-destructive/30 bg-destructive/5">
          <CardContent className="space-y-3 p-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <p className="text-sm font-semibold leading-snug text-destructive">
                {primeiroNome ? `${primeiroNome}, seu` : "Seu"} teste termina em {trialDaysLeft}{" "}
                {trialDaysLeft === 1 ? "dia" : "dias"}
              </p>
            </div>
            {economiaTotal > 0 && (
              <div className="rounded-md border border-green-500/20 bg-green-500/5 px-3 py-2">
                <p className="text-xs text-muted-foreground">Economia vs. média cotada</p>
                <p className="text-base font-bold text-green-700 dark:text-green-400">
                  {formatBRL(economiaTotal)}
                </p>
              </div>
            )}
            <Button size="sm" className="w-full gap-2" onClick={() => setShowPlanos(true)}>
              Ativar agora para não perder o acesso
              <ArrowRight className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="mb-4 border-green-500/30 bg-green-500/5">
          <CardContent className="space-y-3 p-4">
            <div className="flex items-start gap-2.5">
              <Gift className="mt-0.5 h-4 w-4 shrink-0 text-green-600 dark:text-green-400" />
              <p className="text-sm font-semibold leading-snug">
                {primeiroNome ? `${primeiroNome}, seu` : "Seu"} Business grátis termina em {trialDaysLeft}{" "}
                {trialDaysLeft === 1 ? "dia" : "dias"}
              </p>
            </div>
            {totalProdutos > 0 && (
              <p className="text-xs text-muted-foreground">
                Você já comparou <span className="font-semibold text-foreground">{totalProdutos}</span> produtos
              </p>
            )}
            {economiaTotal > 0 && (
              <div className="rounded-md border border-green-500/20 bg-background/60 px-3 py-2">
                <p className="text-xs text-muted-foreground">Economia vs. média cotada</p>
                <p className="text-base font-bold text-green-700 dark:text-green-400">
                  {formatBRL(economiaTotal)}
                </p>
              </div>
            )}
            <Button
              size="sm"
              variant="outline"
              className="w-full gap-2"
              onClick={() => setShowPlanos(true)}
            >
              Ativar plano agora
              <ArrowRight className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      )}

      <Dialog open={showModal && moderate} onOpenChange={setShowModal}>
        <DialogContent className="max-w-md">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle className="leading-snug">
              {economiaTotal > 0
                ? `${primeiroNome ? `${primeiroNome}, sua` : "Sua"} economia vs. média cotada: ${formatBRL(economiaTotal)}`
                : `${primeiroNome ? `${primeiroNome}, continue` : "Continue"} aproveitando o Compra360`}
            </DialogTitle>
            <DialogDescription>
              {economiaTotal > 0 ? "Esse valor já foi economizado com o Compra360. " : ""}Continue sem interrupções:
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2 text-sm">
            {["Histórico completo", "Automação de pedidos", "Produtos ilimitados"].map((beneficio) => (
              <li key={beneficio} className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-primary" />
                {beneficio}
              </li>
            ))}
          </ul>
          <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
            <Button variant="outline" onClick={() => setShowModal(false)}>
              Agora não
            </Button>
            <Button
              onClick={() => {
                setShowModal(false);
                setShowPlanos(true);
              }}
            >
              Ativar Business
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PlanosModal open={showPlanos} onClose={() => setShowPlanos(false)} />
    </>
  );
}
