import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { ArrowLeftRight, ClipboardEdit, Printer, Search, ShoppingBag, Tag as TagIcon } from "lucide-react";
import LowStockPanel from "@/components/LowStockPanel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import MoveStockDialog from "@/components/dialogs/MoveLotDialog";
import EnterPiecesDialog from "@/components/dialogs/EnterPiecesDialog";
import { apiGet } from "@/lib/api";
import { DEPARTMENTS, DEPT_LABEL, DEPT_STYLE, fmt, nextDept } from "@/lib/departments";
import type { Department, Lot, StockUnit } from "@/lib/types";
import { cn } from "@/lib/utils";

const slug = (code: string) => code.replace(/\//g, "_");

export default function DepartmentPage() {
  const { dept = "cutting" } = useParams();
  const department = (DEPARTMENTS.includes(dept as Department) ? dept : "cutting") as Department;
  const [search, setSearch] = useState("");
  const units = useQuery({ queryKey: ["stock-units", department], queryFn: () => apiGet<StockUnit[]>(`/stock-units?department=${department}`) });
  const lots = useQuery({ queryKey: ["lots"], queryFn: () => apiGet<Lot[]>("/lots"), enabled: department === "cutting" });
  const inProgress = department === "cutting" ? (lots.isError ? [] : (lots.data ?? [])).filter((l) => l.status === "cutting") : [];
  const lotById = useMemo(() => new Map((lots.data ?? []).map((l) => [l.id, l])), [lots.data]);

  const all = units.isError ? [] : (units.data ?? []);
  const q = search.trim().toLowerCase();
  const rows = all.filter((u) => !q || `${u.full_code} ${u.item_name} ${u.fab_name} ${u.cast_name}`.toLowerCase().includes(q));
  const total = all.reduce((a, u) => a + u.quantity, 0);
  const byItem = Object.entries(all.reduce<Record<string, number>>((a, u) => ({ ...a, [u.item_name]: (a[u.item_name] ?? 0) + u.quantity }), {})).sort();
  const next = nextDept(department);
  const personCol = department === "fabrication" ? "Fabricator" : department === "cast" ? "Cast unit" : department === "cutting" ? "Cutter" : "Fabricator / Cast";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Department</p>
          <h1 className="text-3xl font-extrabold tracking-tight mt-1 flex items-center gap-3">
            <span className={cn("rounded px-2.5 py-1 text-base", DEPT_STYLE[department])}>{DEPT_LABEL[department]}</span>
            <span className="font-mono" data-testid="dept-page-total">{fmt(total)}</span>
            <span className="text-lg text-muted-foreground font-medium">pcs</span>
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {next ? `Pieces here now. Use Move to send them to ${DEPT_LABEL[next]}.` : "Pieces at the shop. Use Bill when they are sold."}
          </p>
        </div>
        {rows.length > 0 && (
          <Link to={`/print/tags?units=${rows.map((u) => u.id).join(",")}`} className={buttonVariants({ variant: "outline", size: "sm" })} data-testid="dept-print-all-tags">
            <Printer className="size-4" /> Print tags ({rows.length})
          </Link>
        )}
      </div>

      {byItem.length > 0 && (
        <div className="flex flex-wrap gap-2" data-testid="dept-item-summary">
          {byItem.map(([item, pcs]) => (
            <span key={item} className="rounded-full border bg-white px-3 py-1 text-sm">
              {item} <span className="font-mono font-semibold ml-1">{fmt(pcs)}</span>
            </span>
          ))}
        </div>
      )}

      {department === "shop" && <LowStockPanel />}

      {department === "cutting" && inProgress.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50/60" data-testid="dept-cutting-in-progress">
          <div className="px-5 py-3 border-b border-amber-200 font-semibold text-amber-900">Cutting in progress — pieces not entered yet ({inProgress.length})</div>
          <ul className="divide-y divide-amber-100">
            {inProgress.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-3" data-testid={`dept-inprogress-${l.cut_no}`}>
                <span className="font-mono font-semibold">{l.batch_no}/{l.cut_no}</span>
                <span className="text-sm">{l.item_name} · {fmt(l.meters_used)} m · {l.cutter_name || "—"}</span>
                <span className="text-xs text-muted-foreground">{formatDistanceToNowStrict(new Date(l.created_at), { addSuffix: true })}</span>
                <span className="flex-1" />
                <EnterPiecesDialog lot={l} trigger={<Button size="sm" data-testid={`dept-enter-pieces-${l.cut_no}`}><ClipboardEdit className="size-4" /> Enter pieces</Button>} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="relative max-w-md">
        <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9 bg-white" placeholder="Search code, item or person" value={search} onChange={(e) => setSearch(e.target.value)} data-testid="dept-search-input" />
      </div>

      <section className="rounded-lg border bg-white">
        <Table data-testid="dept-units-table">
          <TableHeader>
            <TableRow className="bg-slate-50">
              <TableHead>Full batch code</TableHead>
              <TableHead>Item</TableHead>
              <TableHead>{personCol}</TableHead>
              <TableHead className="text-right">Pieces</TableHead>
              <TableHead>Last change</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((u) => {
              const person =
                department === "cutting"
                  ? (lotById.get(u.lot_id)?.cutter_name ?? "")
                  : department === "fabrication"
                    ? [u.fab_code, u.fab_name].filter(Boolean).join(" · ")
                    : department === "cast"
                      ? [u.cast_code, u.cast_name].filter(Boolean).join(" · ")
                      : [u.fab_code, u.cast_code].filter(Boolean).join(" / ");
              return (
                <TableRow key={u.id} className="hover:bg-slate-50 transition-colors duration-100" data-testid={`dept-unit-row-${slug(u.full_code)}`}>
                  <TableCell className="font-mono font-semibold whitespace-nowrap">{u.full_code}</TableCell>
                  <TableCell>{u.item_name}</TableCell>
                  <TableCell className="text-sm whitespace-nowrap">{person || "—"}</TableCell>
                  <TableCell className="text-right font-mono font-semibold">{fmt(u.quantity)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{formatDistanceToNowStrict(new Date(u.updated_at), { addSuffix: true })}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    <div className="flex items-center gap-1 justify-end">
                      <Link to={`/print/tags?units=${u.id}`} className={buttonVariants({ variant: "ghost", size: "sm" })} data-testid={`dept-unit-tag-${slug(u.full_code)}`}>
                        <TagIcon className="size-3.5" /> Tag
                      </Link>
                      {department === "shop" ? (
                        <Link to={`/bills/new?unit=${u.id}`} className={buttonVariants({ variant: "outline", size: "sm" })} data-testid={`dept-unit-sell-${slug(u.full_code)}`}><ShoppingBag className="size-3.5" /> Bill</Link>
                      ) : (
                        <MoveStockDialog unitId={u.id} trigger={<Button variant="outline" size="sm" data-testid={`dept-unit-move-${slug(u.full_code)}`}><ArrowLeftRight className="size-3.5" /> Move</Button>} />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {units.isSuccess && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground py-8" data-testid="dept-empty">
                  {all.length === 0 ? `No pieces at ${DEPT_LABEL[department]} right now.` : "No codes match your search."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
