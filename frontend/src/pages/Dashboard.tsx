import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Boxes, Layers, Store, Scissors, Info, ShoppingBag } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import MovementTable from "@/components/MovementTable";
import { apiDelete, apiGet } from "@/lib/api";
import { DEPARTMENTS, DEPT_LABEL, DEPT_STYLE, errorText, fmt } from "@/lib/departments";
import type { Dashboard } from "@/lib/types";
import { cn } from "@/lib/utils";

function Kpi({ label, value, unit, icon: Icon, testid }: { label: string; value: string; unit: string; icon: typeof Boxes; testid: string }) {
  return (
    <div className="rounded-lg border bg-white p-5 animate-rise">
      <div className="flex items-center justify-between text-muted-foreground">
        <span className="text-xs uppercase tracking-wider font-medium">{label}</span>
        <Icon className="size-4" />
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="font-mono text-3xl font-semibold" data-testid={testid}>{value}</span>
        <span className="text-sm text-muted-foreground">{unit}</span>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => apiGet<Dashboard>("/dashboard") });
  const sample = useQuery({ queryKey: ["sample-data"], queryFn: () => apiGet<{ has_sample: boolean }>("/sample-data") });
  const clear = useMutation({
    mutationFn: () => apiDelete<{ deleted: number }>("/sample-data"),
    onSuccess: () => {
      toast.success("Sample data removed");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const d = q.isError ? undefined : q.data;
  const dash = "—";

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Overview</p>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-1">Where is the stock right now?</h1>
        </div>
        <Link to="/history" className={buttonVariants({ variant: "outline", size: "sm" })} data-testid="dashboard-view-history-link">
          Full history <ArrowRight className="size-4" />
        </Link>
      </div>

      {sample.data?.has_sample && !sample.isError && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900" data-testid="sample-data-banner">
          <Info className="size-4" />
          <span className="flex-1">You're looking at sample data (Shadow &amp; Japanese). Clear it when you're ready to enter your real stock.</span>
          <Button size="sm" variant="outline" disabled={clear.isPending} onClick={() => clear.mutate()} data-testid="clear-sample-data-button">
            Clear sample data
          </Button>
        </div>
      )}

      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Kpi label="Fabric in factory" value={d ? fmt(d.fabric_meters) : dash} unit="m" icon={Layers} testid="kpi-fabric-meters" />
        <Kpi label="In production" value={d ? fmt(d.in_process_pieces) : dash} unit="pcs" icon={Scissors} testid="kpi-in-process" />
        <Kpi label="At shop" value={d ? fmt(d.shop_pieces) : dash} unit="pcs" icon={Store} testid="kpi-shop" />
        <Kpi label="Sold" value={d ? fmt(d.sold_pieces) : dash} unit="pcs" icon={ShoppingBag} testid="kpi-sold" />
        <Kpi label="Lots" value={d ? fmt(d.lot_count) : dash} unit={d && d.cutting_in_progress ? `lots · ${d.cutting_in_progress} cutting` : "lots"} icon={Boxes} testid="kpi-lots" />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">Department inventory</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="rounded-lg border bg-white p-4" data-testid="dept-card-factory">
            <span className={cn("rounded px-2 py-0.5 text-xs font-medium", DEPT_STYLE.factory)}>Factory · Fabric</span>
            <div className="font-mono text-2xl font-semibold mt-3">{d ? fmt(d.fabric_meters) : dash}<span className="text-sm text-muted-foreground ml-1">m</span></div>
            <ul className="mt-3 space-y-1 text-sm">
              {(d?.fabrics ?? []).map((f) => (
                <li key={f.id} className="flex justify-between gap-2">
                  <span className="truncate"><span className="font-mono text-xs">{f.batch_no}</span> {f.name}</span>
                  <span className="font-mono">{fmt(f.available_meters)} m</span>
                </li>
              ))}
            </ul>
          </div>
          {DEPARTMENTS.map((dep) => {
            const s = d?.departments.find((x) => x.department === dep);
            return (
              <Link key={dep} to={`/department/${dep}`} className="rounded-lg border bg-white p-4 hover:border-blue-400 hover:shadow-sm transition-[border-color,box-shadow] duration-150" data-testid={`dept-card-${dep}`}>
                <span className={cn("rounded px-2 py-0.5 text-xs font-medium", DEPT_STYLE[dep])}>{DEPT_LABEL[dep]}</span>
                <div className="font-mono text-2xl font-semibold mt-3" data-testid={`dept-total-${dep}`}>
                  {s ? fmt(s.total) : dash}
                  <span className="text-sm text-muted-foreground ml-1">pcs</span>
                </div>
                <ul className="mt-3 space-y-1 text-sm">
                  {(s?.items ?? []).map((it) => (
                    <li key={it.item_name} className="flex justify-between gap-2">
                      <span className="truncate">{it.item_name}</span>
                      <span className="font-mono">{fmt(it.pieces)}</span>
                    </li>
                  ))}
                  {s && s.items.length === 0 && <li className="text-muted-foreground text-xs">Empty</li>}
                </ul>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="rounded-lg border bg-white">
        <div className="px-5 py-4 border-b">
          <h2 className="text-lg font-bold">Stock by item</h2>
          <p className="text-sm text-muted-foreground">Pieces of each item sitting in every department.</p>
        </div>
        <Table data-testid="stock-matrix-table">
          <TableHeader>
            <TableRow className="bg-slate-50">
              <TableHead>Item</TableHead>
              {DEPARTMENTS.map((dep) => (
                <TableHead key={dep} className="text-right">{DEPT_LABEL[dep]}</TableHead>
              ))}
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(d?.rows ?? []).map((r) => (
              <TableRow key={r.item_name} className="hover:bg-slate-50 transition-colors duration-100" data-testid={`stock-row-${r.item_name.toLowerCase().replace(/\s+/g, "-")}`}>
                <TableCell className="font-semibold">{r.item_name}</TableCell>
                {DEPARTMENTS.map((dep) => (
                  <TableCell key={dep} className={cn("text-right font-mono", r.stock[dep] === 0 && "text-slate-300")}>
                    {fmt(r.stock[dep])}
                  </TableCell>
                ))}
                <TableCell className="text-right font-mono font-semibold">{fmt(r.total)}</TableCell>
              </TableRow>
            ))}
            {d && d.rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8" data-testid="stock-matrix-empty">
                  No lots yet. Add a fabric batch, then send it for cutting.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>

      <section className="rounded-lg border bg-white">
        <div className="px-5 py-4 border-b flex items-center justify-between">
          <h2 className="text-lg font-bold">Recent movements</h2>
        </div>
        <MovementTable rows={d?.recent ?? []} compact loading={q.isPending} />
      </section>
    </div>
  );
}
