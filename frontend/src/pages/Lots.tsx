import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Link } from "react-router-dom";
import { ArrowLeftRight, ClipboardEdit, Printer, Scissors, ShoppingBag, Tag as TagIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import MoveStockDialog from "@/components/dialogs/MoveLotDialog";
import CutLotDialog from "@/components/dialogs/CutLotDialog";
import EnterPiecesDialog from "@/components/dialogs/EnterPiecesDialog";
import SellDialog from "@/components/dialogs/SellDialog";
import { apiGet } from "@/lib/api";
import { DEPARTMENTS, DEPT_BAR, DEPT_LABEL, DEPT_STYLE, fmt } from "@/lib/departments";
import type { Lot } from "@/lib/types";
import { cn } from "@/lib/utils";

const slug = (code: string) => code.replace(/\//g, "_");

export default function LotsPage() {
  const q = useQuery({ queryKey: ["lots"], queryFn: () => apiGet<Lot[]>("/lots") });
  const lots = q.isError ? [] : (q.data ?? []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Cutting ledger</p>
          <h1 className="text-3xl font-extrabold tracking-tight mt-1">Production lots</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Full batch code = <span className="font-mono">Fabric batch / Cut no / Fabricator / Cast</span>
          </p>
        </div>
        <CutLotDialog trigger={<Button data-testid="lots-cut-lot-button"><Scissors className="size-4" /> Send for cutting</Button>} />
      </div>

      {q.isSuccess && lots.length === 0 && (
        <div className="rounded-lg border border-dashed bg-white p-10 text-center text-muted-foreground" data-testid="lots-empty">
          No lots yet. Add a fabric batch and your cutting team, then send fabric for cutting.
        </div>
      )}

      <div className="space-y-4">
        {lots.map((lot, idx) => (
          <article key={lot.id} className="rounded-lg border bg-white p-5 animate-rise" style={{ animationDelay: `${idx * 40}ms` }} data-testid={`lot-card-${lot.cut_no}`}>
            <div className="flex flex-wrap items-start gap-4">
              <div className="flex-1 min-w-[240px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm rounded bg-slate-900 text-white px-2 py-0.5" data-testid={`lot-code-${lot.cut_no}`}>
                    {lot.batch_no}/{lot.cut_no}
                  </span>
                  <h3 className="text-lg font-bold">{lot.item_name}</h3>
                  {lot.status === "cutting" ? (
                    <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-xs font-medium" data-testid={`lot-status-${lot.cut_no}`}>
                      Cutting in progress
                    </span>
                  ) : (
                    <span className="rounded-full bg-green-100 text-green-800 px-2.5 py-0.5 text-xs font-medium" data-testid={`lot-status-${lot.cut_no}`}>
                      {fmt(lot.total_pieces)} pcs cut
                    </span>
                  )}
                  {lot.sold > 0 && (
                    <span className="rounded-full bg-emerald-700 text-white px-2.5 py-0.5 text-xs font-medium" data-testid={`lot-sold-${lot.cut_no}`}>
                      {fmt(lot.sold)} sold
                    </span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground mt-1">
                  {fmt(lot.meters_used)} m of {lot.fabric_name} (batch {lot.batch_no}) · cutter: {lot.cutter_name || "—"} · {format(new Date(lot.created_at), "dd MMM yyyy")}
                </p>
                {lot.sizes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {lot.sizes.map((s) => (
                      <span key={s.size} className="font-mono text-xs rounded border px-2 py-0.5" data-testid={`lot-size-${lot.cut_no}-${s.size}`}>
                        {s.size}: {fmt(s.count)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {lot.units.length > 0 && (
                <Link
                  to={`/print/tags?units=${lot.units.map((u) => u.id).join(",")}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                  data-testid={`lot-print-tags-${lot.cut_no}`}
                >
                  <Printer className="size-4" /> Print tags
                </Link>
              )}
              {lot.status === "cutting" && (
                <EnterPiecesDialog
                  lot={lot}
                  trigger={
                    <Button size="sm" data-testid={`lot-enter-pieces-button-${lot.cut_no}`}>
                      <ClipboardEdit className="size-4" /> Enter pieces
                    </Button>
                  }
                />
              )}
            </div>

            {lot.status === "cut" && lot.total_pieces > 0 && (
              <>
                <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-slate-100">
                  {DEPARTMENTS.map((d) =>
                    lot.stock[d] > 0 ? <div key={d} className={DEPT_BAR[d]} style={{ width: `${(lot.stock[d] / lot.total_pieces) * 100}%` }} /> : null,
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  {DEPARTMENTS.map((d) => (
                    <span key={d} className={cn(lot.stock[d] === 0 && "opacity-40")}>
                      {DEPT_LABEL[d]}: <span className="font-mono font-semibold" data-testid={`lot-stock-${lot.cut_no}-${d}`}>{fmt(lot.stock[d])}</span>
                    </span>
                  ))}
                </div>
                <div className="mt-4 rounded-md border">
                  <Table data-testid={`lot-units-table-${lot.cut_no}`}>
                    <TableHeader>
                      <TableRow className="bg-slate-50">
                        <TableHead>Full batch code</TableHead>
                        <TableHead>Department</TableHead>
                        <TableHead>Fabricator</TableHead>
                        <TableHead>Cast</TableHead>
                        <TableHead className="text-right">Pieces</TableHead>
                        <TableHead className="w-0" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lot.units.map((u) => (
                        <TableRow key={u.id} data-testid={`unit-row-${slug(u.full_code)}-${u.department}`}>
                          <TableCell className="font-mono font-semibold whitespace-nowrap">{u.full_code}</TableCell>
                          <TableCell>
                            <span className={cn("rounded px-2 py-0.5 text-xs font-medium", DEPT_STYLE[u.department])}>{DEPT_LABEL[u.department]}</span>
                          </TableCell>
                          <TableCell className="text-sm whitespace-nowrap">{u.fab_code ? `${u.fab_code} · ${u.fab_name}` : "—"}</TableCell>
                          <TableCell className="text-sm whitespace-nowrap">{u.cast_code ? `${u.cast_code} · ${u.cast_name}` : "—"}</TableCell>
                          <TableCell className="text-right font-mono font-semibold">{fmt(u.quantity)}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="flex items-center gap-1 justify-end">
                            <Link to={`/print/tags?units=${u.id}`} className={buttonVariants({ variant: "ghost", size: "sm" })} data-testid={`unit-tag-link-${slug(u.full_code)}-${u.department}`}>
                              <TagIcon className="size-3.5" /> Tag
                            </Link>
                            {u.department === "shop" && (
                              <SellDialog
                                unit={u}
                                trigger={
                                  <Button variant="outline" size="sm" data-testid={`unit-sell-button-${slug(u.full_code)}`}>
                                    <ShoppingBag className="size-3.5" /> Sell
                                  </Button>
                                }
                              />
                            )}
                            {u.department !== "shop" && (
                              <MoveStockDialog
                                unitId={u.id}
                                trigger={
                                  <Button variant="outline" size="sm" data-testid={`unit-move-button-${slug(u.full_code)}-${u.department}`}>
                                    <ArrowLeftRight className="size-3.5" /> Move
                                  </Button>
                                }
                              />
                            )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
