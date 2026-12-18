import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiGet } from "@/lib/api";
import type { Today } from "@/lib/types";

export function useToday(): string {
  const q = useQuery({ queryKey: ["today"], queryFn: () => apiGet<Today>("/today"), staleTime: 60_000, refetchInterval: 60_000 });
  return q.data?.date ?? "";
}

/** Date the money was actually received / paid. Empty = today. Future dates are blocked. */
export default function PaidDateField({ value, onChange, testid, label = "Date received" }: { value: string; onChange: (d: string) => void; testid: string; label?: string }) {
  const today = useToday();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={testid}>{label}</Label>
      <Input id={testid} type="date" max={today || undefined} className="font-mono w-48" value={value || today} onChange={(e) => onChange(e.target.value)} data-testid={testid} />
      {value && today && value !== today && <p className="text-xs text-amber-700">Recorded as an earlier date: {value}</p>}
    </div>
  );
}
