import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import FabricPurchaseDialog from "@/components/dialogs/FabricPurchaseDialog";
import MovementTable from "@/components/MovementTable";
import { apiGet } from "@/lib/api";
import { fmt } from "@/lib/departments";
import type { Fabric, Movement } from "@/lib/types";

export default function FabricsPage() {
  const fabrics = useQuery({ queryKey: ["fabrics"], queryFn: () => apiGet<Fabric[]>("/fabrics") });
  const moves = useQuery({ queryKey: ["movements"], queryFn: () => apiGet<Movement[]>("/movements") });
  const list = fabrics.isError ? [] : (fabrics.data ?? []);
  const purchases = (moves.isError ? [] : (moves.data ?? [])).filter((m) => m.type === "purchase" || m.type === "cut");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Factory inventory</p>
          <h1 className="text-3xl font-extrabold tracking-tight mt-1">Fabric batches</h1>
        </div>
        <FabricPurchaseDialog trigger={<Button data-testid="fabrics-buy-button"><Plus className="size-4" /> New fabric batch</Button>} />
      </div>

      {fabrics.isSuccess && list.length === 0 && (
        <div className="rounded-lg border border-dashed bg-white p-10 text-center text-muted-foreground" data-testid="fabrics-empty">
          No fabric in the factory yet.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {list.map((f) => {
          const used = f.total_meters - f.available_meters;
          return (
            <div key={f.id} className="rounded-lg border bg-white p-5 animate-rise" data-testid={`fabric-card-${f.batch_no}`}>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm rounded bg-slate-900 text-white px-2 py-0.5">{f.batch_no}</span>
                <h3 className="text-lg font-bold">{f.name}</h3>
              </div>
              {f.supplier && <p className="text-xs text-muted-foreground mt-1">Supplier: {f.supplier}</p>}
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="font-mono text-3xl font-semibold" data-testid={`fabric-available-${f.batch_no}`}>{fmt(f.available_meters)}</span>
                <span className="text-sm text-muted-foreground">m available</span>
              </div>
              <div className="mt-3 h-2 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-blue-600" style={{ width: `${f.total_meters ? (f.available_meters / f.total_meters) * 100 : 0}%` }} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground font-mono">
                {fmt(f.total_meters)} m bought · {fmt(used)} m sent to cutting
              </p>
            </div>
          );
        })}
      </div>

      <section className="rounded-lg border bg-white">
        <div className="px-5 py-4 border-b">
          <h2 className="text-lg font-bold">Fabric in &amp; out</h2>
          <p className="text-sm text-muted-foreground">Purchases and lots cut from factory fabric.</p>
        </div>
        <MovementTable rows={purchases} loading={moves.isPending} />
      </section>
    </div>
  );
}
