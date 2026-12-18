import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPut } from "@/lib/api";
import { errorText, fmt } from "@/lib/departments";
import type { LowStock, LowStockItem, LowStockUpdate } from "@/lib/types";
import { cn } from "@/lib/utils";

const slug = (s: string) => s.toLowerCase().replace(/\s+/g, "-");

function useSave() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LowStockUpdate) => apiPut<LowStock>("/shop/low-stock", body),
    onSuccess: (d) => qc.setQueryData(["low-stock"], d),
    onError: (e) => toast.error(errorText(e)),
  });
}

function ThresholdEdit({ item, value, testid }: { item: string; value: number; testid: string }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(String(value));
  const m = useSave();
  if (!edit)
    return (
      <button className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors duration-150" onClick={() => { setV(String(value)); setEdit(true); }} data-testid={`${testid}-edit`}>
        warn below <span className="font-mono font-semibold">{value ? fmt(value) : "off"}</span> <Pencil className="size-3" />
      </button>
    );
  return (
    <form
      className="inline-flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate({ item_name: item, threshold: Math.max(0, Math.floor(Number(v) || 0)) }, { onSuccess: () => setEdit(false) });
      }}
    >
      <Input type="number" min="0" autoFocus value={v} onChange={(e) => setV(e.target.value)} className="h-7 w-20 font-mono text-xs" data-testid={`${testid}-input`} />
      <Button size="icon-sm" type="submit" disabled={m.isPending} aria-label="Save" data-testid={`${testid}-save`}>
        <Check className="size-3.5" />
      </Button>
    </form>
  );
}

export default function LowStockPanel() {
  const q = useQuery({ queryKey: ["low-stock"], queryFn: () => apiGet<LowStock>("/shop/low-stock") });
  const d = q.data;
  if (!d) return null;
  const low = d.items.filter((i) => i.low);
  const card = (i: LowStockItem) => (
    <div
      key={i.item_name}
      className={cn("rounded-lg border px-3.5 py-2.5 bg-white min-w-48", i.low && "border-amber-300 bg-amber-50")}
      data-testid={`low-stock-item-${slug(i.item_name)}`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold text-sm">{i.item_name}</span>
        <span className={cn("font-mono font-bold", i.low ? "text-amber-800" : "")} data-testid={`low-stock-shop-${slug(i.item_name)}`}>{fmt(i.shop)}</span>
      </div>
      <div className="flex items-center justify-between gap-3 mt-0.5">
        <ThresholdEdit item={i.item_name} value={i.threshold} testid={`low-stock-threshold-${slug(i.item_name)}`} />
        <span className="text-xs text-muted-foreground">Pressing {fmt(i.pressing)}</span>
      </div>
    </div>
  );
  return (
    <section className="space-y-3" data-testid="low-stock-panel">
      {low.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex items-start gap-3" data-testid="low-stock-alert">
          <AlertTriangle className="size-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-900">
            <strong>{low.length} item{low.length === 1 ? "" : "s"} running low at the Shop:</strong>{" "}
            {low.map((i) => `${i.item_name} (${fmt(i.shop)} left${i.pressing ? `, ${fmt(i.pressing)} ready at Pressing` : ""})`).join(" · ")}. Send more from Pressing.
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>Shop stock by item · default warning level</span>
        <ThresholdEdit item="" value={d.default_threshold} testid="low-stock-default" />
      </div>
      <div className="flex flex-wrap gap-2">{d.items.map(card)}</div>
    </section>
  );
}
