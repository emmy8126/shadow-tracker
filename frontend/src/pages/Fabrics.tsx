import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowDown, ArrowUp, Plus, Rows3, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import FabricPurchaseDialog from "@/components/dialogs/FabricPurchaseDialog";
import { apiGet } from "@/lib/api";
import { fmt, money } from "@/lib/departments";
import type { Fabric, Vendor } from "@/lib/types";
import { cn } from "@/lib/utils";

type SortKey = "created_at" | "batch_no" | "name" | "supplier" | "total_meters" | "used" | "available_meters" | "rate_per_meter" | "value";

const COLS: { key: SortKey; label: string; right?: boolean }[] = [
  { key: "created_at", label: "Date" },
  { key: "batch_no", label: "Batch" },
  { key: "name", label: "Fabric" },
  { key: "supplier", label: "Vendor" },
  { key: "total_meters", label: "Bought (m)", right: true },
  { key: "used", label: "Used (m)", right: true },
  { key: "available_meters", label: "Left (m)", right: true },
  { key: "rate_per_meter", label: "Rate / m", right: true },
  { key: "value", label: "Value", right: true },
];

const STATUS_LABEL: Record<string, string> = { all: "All batches", left: "With fabric left", finished: "Finished" };

function sortValue(f: Fabric, k: SortKey): string | number {
  if (k === "used") return f.total_meters - f.available_meters;
  if (k === "value") return (f.rate_per_meter ?? 0) * f.total_meters;
  if (k === "rate_per_meter") return f.rate_per_meter ?? -1;
  const v = f[k];
  return typeof v === "number" ? v : String(v ?? "").toLowerCase();
}

export default function FabricsPage() {
  const fabrics = useQuery({ queryKey: ["fabrics"], queryFn: () => apiGet<Fabric[]>("/fabrics") });
  const vendors = useQuery({ queryKey: ["vendors"], queryFn: () => apiGet<Vendor[]>("/vendors") });
  const [search, setSearch] = useState("");
  const [vendor, setVendor] = useState("all");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "created_at", dir: -1 });
  const vendorList = vendors.isError ? [] : (vendors.data ?? []);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (fabrics.isError ? [] : (fabrics.data ?? []))
      .filter((f) => !q || `${f.batch_no} ${f.name} ${f.supplier}`.toLowerCase().includes(q))
      .filter((f) => vendor === "all" || (vendor === "none" ? !f.vendor_id : f.vendor_id === vendor))
      .filter((f) => status === "all" || (status === "left" ? f.available_meters > 0 : f.available_meters <= 0))
      .sort((a, b) => {
        const x = sortValue(a, sort.key);
        const y = sortValue(b, sort.key);
        return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
      });
  }, [fabrics.data, fabrics.isError, search, vendor, status, sort]);

  const tot = rows.reduce(
    (a, f) => ({ bought: a.bought + f.total_meters, left: a.left + f.available_meters, value: a.value + (f.rate_per_meter ?? 0) * f.total_meters }),
    { bought: 0, left: 0, value: 0 },
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Factory inventory</p>
          <h1 className="text-3xl font-extrabold tracking-tight mt-1">Fabric batches</h1>
          <p className="text-sm text-muted-foreground mt-1">All fabric in one place. Search, filter by vendor and click a column to sort.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/fabrics/bulk" className={buttonVariants({ variant: "outline" })} data-testid="fabrics-bulk-link">
            <Rows3 className="size-4" /> Add many
          </Link>
          <FabricPurchaseDialog trigger={<Button data-testid="fabrics-buy-button"><Plus className="size-4" /> New fabric batch</Button>} />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border bg-white px-4 py-3">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Batches shown</div>
          <div className="font-mono text-2xl font-semibold" data-testid="fabrics-count">{fmt(rows.length)}</div>
        </div>
        <div className="rounded-lg border bg-white px-4 py-3">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Bought</div>
          <div className="font-mono text-2xl font-semibold">{fmt(tot.bought)} m</div>
        </div>
        <div className="rounded-lg border bg-white px-4 py-3">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Left in factory</div>
          <div className="font-mono text-2xl font-semibold" data-testid="fabrics-left-total">{fmt(tot.left)} m</div>
        </div>
        <div className="rounded-lg border bg-white px-4 py-3">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Value (where rate given)</div>
          <div className="font-mono text-2xl font-semibold">{money(tot.value)}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9 bg-white" placeholder="Search batch, fabric or vendor" value={search} onChange={(e) => setSearch(e.target.value)} data-testid="fabrics-search-input" />
        </div>
        <Select value={vendor} onValueChange={(v: string) => setVendor(v)}>
          <SelectTrigger className="w-44 bg-white" data-testid="fabrics-vendor-filter">
            <SelectValue>{(v) => (v === "all" ? "All vendors" : v === "none" ? "No vendor" : (vendorList.find((x) => x.id === v)?.name ?? "All vendors"))}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All vendors</SelectItem>
            {vendorList.map((v) => (
              <SelectItem key={v.id} value={v.id} data-testid={`fabrics-vendor-filter-${v.name.toLowerCase().replace(/\s+/g, "-")}`}>
                {v.name} ({v.batches})
              </SelectItem>
            ))}
            <SelectItem value="none">No vendor</SelectItem>
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v: string) => setStatus(v)}>
          <SelectTrigger className="w-44 bg-white" data-testid="fabrics-status-filter">
            <SelectValue>{(v) => STATUS_LABEL[v as string]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(STATUS_LABEL).map(([k, l]) => (
              <SelectItem key={k} value={k} data-testid={`fabrics-status-${k}`}>{l}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <section className="rounded-lg border bg-white">
        <Table data-testid="fabrics-table">
          <TableHeader>
            <TableRow className="bg-slate-50">
              {COLS.map((c) => (
                <TableHead key={c.key} className={cn(c.right && "text-right")}>
                  <button
                    className={cn("inline-flex items-center gap-1 hover:text-foreground transition-colors duration-150", sort.key === c.key && "text-foreground font-semibold")}
                    onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? ((-s.dir) as 1 | -1) : c.right || c.key === "created_at" ? -1 : 1 }))}
                    data-testid={`fabrics-sort-${c.key}`}
                  >
                    {c.label}
                    {sort.key === c.key && (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                  </button>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((f) => {
              const used = f.total_meters - f.available_meters;
              return (
                <TableRow key={f.id} className={cn("hover:bg-slate-50 transition-colors duration-100", f.available_meters <= 0 && "text-muted-foreground")} data-testid={`fabric-row-${f.batch_no}`}>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{format(new Date(f.created_at), "dd MMM yyyy")}</TableCell>
                  <TableCell className="font-mono font-semibold whitespace-nowrap">{f.batch_no}</TableCell>
                  <TableCell className="font-medium">{f.name}</TableCell>
                  <TableCell>{f.supplier || "—"}</TableCell>
                  <TableCell className="text-right font-mono">{fmt(f.total_meters)}</TableCell>
                  <TableCell className="text-right font-mono">{fmt(used)}</TableCell>
                  <TableCell className="text-right">
                    <span className={cn("font-mono font-semibold", f.available_meters > 0 ? "text-blue-700" : "text-slate-400")} data-testid={`fabric-available-${f.batch_no}`}>
                      {f.available_meters > 0 ? fmt(f.available_meters) : "Finished"}
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono">{f.rate_per_meter != null ? money(f.rate_per_meter) : "—"}</TableCell>
                  <TableCell className="text-right font-mono">{f.rate_per_meter != null ? money(f.rate_per_meter * f.total_meters) : "—"}</TableCell>
                </TableRow>
              );
            })}
            {fabrics.isSuccess && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="text-center text-muted-foreground py-8" data-testid="fabrics-empty">
                  No batches match.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
          {rows.length > 0 && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={4} className="font-semibold">Total ({fmt(rows.length)} batches)</TableCell>
                <TableCell className="text-right font-mono font-semibold">{fmt(tot.bought)}</TableCell>
                <TableCell className="text-right font-mono font-semibold">{fmt(tot.bought - tot.left)}</TableCell>
                <TableCell className="text-right font-mono font-semibold">{fmt(tot.left)}</TableCell>
                <TableCell />
                <TableCell className="text-right font-mono font-semibold">{money(tot.value)}</TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </section>
    </div>
  );
}
