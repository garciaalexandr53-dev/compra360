import { Button } from "@/components/ui/button";

export function isoToDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function datetimeLocalToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function addHoursIsoFromNow(hours: number): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() + hours * 60, 0, 0);
  return d.toISOString();
}

interface Props {
  value: string;
  semPrazo: boolean;
  onChange: (value: string) => void;
  onSemPrazoChange: (value: boolean) => void;
}

export default function PrazoRespostaSelector({ value, semPrazo, onChange, onSemPrazoChange }: Props) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-2">
        {[4, 8, 24, 48].map(h => (
          <Button key={h} type="button" variant="outline" size="sm" className="h-9 px-2 text-sm" onClick={() => {
            onSemPrazoChange(false);
            onChange(isoToDatetimeLocal(addHoursIsoFromNow(h)));
          }}>+{h}h</Button>
        ))}
      </div>
      <input type="datetime-local" value={value} disabled={semPrazo} onChange={e => onChange(e.target.value)} className="w-full min-w-0 h-10 px-3 rounded-md border border-input bg-background text-base sm:text-sm disabled:opacity-50" aria-label="Data e hora limite para resposta" />
      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <input type="checkbox" checked={semPrazo} onChange={e => onSemPrazoChange(e.target.checked)} className="accent-primary" />
        Sem prazo definido
      </label>
    </div>
  );
}