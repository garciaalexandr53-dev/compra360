import { Check } from "lucide-react";

interface Props {
  currentStep: number; // 1-4
}

const steps = ["Produtos", "Envio", "Respostas", "Análise"];

const DashboardProgress = ({ currentStep }: Props) => {
  return (
    <ol aria-label="Progresso da compra" className="mt-6 mb-2 grid grid-cols-4 gap-1">
      {steps.map((label, i) => {
        const step = i + 1;
        const done = step < currentStep;
        const active = step === currentStep;
        return (
          <li key={step} aria-current={active ? "step" : undefined} className="relative flex min-w-0 flex-col items-center gap-1.5">
            {i < steps.length - 1 && (
              <div aria-hidden="true" className={`absolute top-3.5 left-[calc(50%+1rem)] h-0.5 w-[calc(100%-1.75rem)] rounded ${done ? "bg-primary/40" : "bg-muted"}`} />
            )}
              <div aria-hidden="true" className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                done ? "bg-primary/10 text-primary"
                : active ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground"
              }`}>
                {done ? <Check className="h-4 w-4" /> : step}
              </div>
              <span className={`text-[11px] leading-4 whitespace-nowrap ${active ? "text-primary font-semibold" : "text-muted-foreground"}`}>{label}</span>
              <span className="sr-only">{done ? "Concluída" : active ? "Etapa atual" : "Pendente"}</span>
          </li>
        );
      })}
    </ol>
  );
};

export default DashboardProgress;
