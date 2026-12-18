import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import MoveLotDialog from "@/components/dialogs/MoveLotDialog";
import CutLotDialog from "@/components/dialogs/CutLotDialog";
import { apiGet } from "@/lib/api";
import { DEPARTMENTS, DEPT_BAR, DEPT_LABEL, DEPT_STYLE, fmt } from "@/lib/departments";
import type { Lot } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function LotsPage() {
  const q = useQuery({ queryKey: ["lots"], queryFn: () => apiGet<Lot[]>("/lots") });
  const lots = q.isError ? [] : (q.data ?? []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Cutting ledger</p>
          <h1 className="text-3xl font-extrabold tracking-tight mt-1">Production lots</h1>
        </div>
        <CutLotDialog trigger={<Button data-testid="lots-cut-lot-button">Cut new lot</Button>} />
      </div>

      {q.isSuccess && lots.length === 0 && (
        <div className="rounded-lg border border-dashed bg-white p-10 text-center text-muted-foreground" data-testid="lots-empty">
          No lots yet. Cut fabric into a lot to begin.
        </div>
      )}

      <div className="space-y-4">
        {lots.map((lot, idx) => (
          <article key={lot.id} className="rounded-lg border bg-white p-5 animate-rise" style={{ animationDelay: `${idx * 40}ms` }} data-testid={`lot-card-${lot.lot_number}`}>
            <div className="flex flex-wrap items-start gap-4">
              <div className="flex-1 min-w-[220px]">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm rounded bg-slate-900 text-white px-2 py-0.5">{lot.lot_number}</span>
                  <h3 className="text-lg font-bold">{lot.item_name}</h3>
                </div>
                <p className="text-sm text-muted-foreground mt-1">
                  {fmt(lot.meters_used)} m of {lot.fabric_name} → <span className="font-mono">{fmt(lot.total_pieces)}</span> pcs · cut {format(new Date(lot.created_at), "dd MMM yyyy")}
                </p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {lot.sizes.map((s) => (
                    <span key={s.size} className="font-mono text-xs rounded border px-2 py-0.5" data-testid={`lot-size-${lot.lot_number}-${s.size}`}>
                      {s.size}: {fmt(s.count)}
                    </span>
                  ))}
                </div>
              </div>
              <MoveLotDialog
                lotId={lot.id}
                trigger={
                  <Button variant="outline" size="sm" data-testid={`lot-move-button-${lot.lot_number}`} disabled={DEPARTMENTS.every((d) => d === "shop" || lot.stock[d] === 0)}>
                    <ArrowLeftRight className="size-4" /> Move pieces
                  </Button>
                }
              />
            </div>

            <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-slate-100">
              {DEPARTMENTS.map((d) =>
                lot.stock[d] > 0 ? <div key={d} className={DEPT_BAR[d]} style={{ width: `${(lot.stock[d] / lot.total_pieces) * 100}%` }} /> : null,
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2">
              {DEPARTMENTS.map((d) => (
                <div key={d} className={cn("rounded-md border px-3 py-2", lot.stock[d] === 0 && "opacity-50")}>
                  <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", DEPT_STYLE[d])}>{DEPT_LABEL[d]}</span>
                  <div className="font-mono font-semibold mt-1" data-testid={`lot-stock-${lot.lot_number}-${d}`}>{fmt(lot.stock[d])}</div>
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
