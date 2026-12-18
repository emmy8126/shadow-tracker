import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Copy, Plus, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet, apiPost } from "@/lib/api";
import { errorText, fmt, money } from "@/lib/departments";
import type { Fabric, FabricBulkCreate, Vendor } from "@/lib/types";

interface Row {
  name: string;
  vendor_id: string;
  meters: string;
  rate: string;
  batch_no: string;
}

const blank = (): Row => ({ name: "", vendor_id: "", meters: "", rate: "", batch_no: "" });

export default function BulkFabricsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: 10 }, blank));
  const vendors = useQuery({ queryKey: ["vendors"], queryFn: () => apiGet<Vendor[]>("/vendors") });
  const vendorList = vendors.isError ? [] : (vendors.data ?? []);

  const filled = rows.filter((r) => r.name.trim() || r.meters.trim());
  const invalid = filled.filter((r) => !r.name.trim() || !(Number(r.meters) > 0));
  const ready = filled.filter((r) => r.name.trim() && Number(r.meters) > 0);
  const totalM = ready.reduce((a, r) => a + Number(r.meters), 0);
  const totalV = ready.reduce((a, r) => a + (Number(r.rate) || 0) * Number(r.meters), 0);

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const copyDown = (i: number) =>
    setRows((rs) => rs.map((r, j) => (j === i + 1 ? { ...r, name: rs[i].name, vendor_id: rs[i].vendor_id, rate: rs[i].rate } : r)));

  const save = useMutation({
    mutationFn: (body: FabricBulkCreate) => apiPost<Fabric[]>("/fabrics/purchase-bulk", body),
    onSuccess: (list) => {
      toast.success(`${list.length} batches added`, { description: list.map((f) => f.batch_no).join(", ").slice(0, 120) });
      qc.invalidateQueries();
      navigate("/fabrics");
    },
    onError: (e) => toast.error(errorText(e)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to="/fabrics" className={buttonVariants({ variant: "ghost", size: "sm" })} data-testid="bulk-back-link">
            <ArrowLeft className="size-4" /> Fabric batches
          </Link>
          <h1 className="text-3xl font-extrabold tracking-tight mt-1">Add many batches</h1>
          <p className="text-sm text-muted-foreground mt-1">
            One row per delivery. Leave batch no. empty to get it automatically. Use <Copy className="inline size-3" /> to copy fabric, vendor and rate to the next row.
          </p>
        </div>
        <div className="rounded-lg border bg-white px-5 py-3 text-right">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Ready to save</div>
          <div className="font-mono text-xl font-semibold" data-testid="bulk-summary">
            {ready.length} rows · {fmt(totalM)} m{totalV ? ` · ${money(totalV)}` : ""}
          </div>
        </div>
      </div>

      <section className="rounded-lg border bg-white">
        <Table data-testid="bulk-table">
          <TableHeader>
            <TableRow className="bg-slate-50">
              <TableHead className="w-10">#</TableHead>
              <TableHead>Fabric name</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead className="w-32">Meters</TableHead>
              <TableHead className="w-32">Rate ₹/m</TableHead>
              <TableHead className="w-36">Batch no.</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => {
              const bad = (r.name.trim() || r.meters.trim()) && (!r.name.trim() || !(Number(r.meters) > 0));
              return (
                <TableRow key={i} className={bad ? "bg-rose-50" : ""} data-testid={`bulk-row-${i}`}>
                  <TableCell className="font-mono text-xs text-muted-foreground">{i + 1}</TableCell>
                  <TableCell>
                    <Input value={r.name} placeholder="e.g. Shadow" onChange={(e) => set(i, { name: e.target.value })} data-testid={`bulk-name-${i}`} />
                  </TableCell>
                  <TableCell>
                    <Select value={r.vendor_id} onValueChange={(v: string) => set(i, { vendor_id: v === "none" ? "" : v })}>
                      <SelectTrigger className="w-40" data-testid={`bulk-vendor-${i}`}>
                        <SelectValue>{(v) => vendorList.find((x) => x.id === v)?.name ?? "—"}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No vendor</SelectItem>
                        {vendorList.map((v) => (
                          <SelectItem key={v.id} value={v.id} data-testid={`bulk-vendor-${i}-option-${v.name.toLowerCase().replace(/\s+/g, "-")}`}>
                            {v.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Input type="number" min="0" step="0.01" className="font-mono" value={r.meters} onChange={(e) => set(i, { meters: e.target.value })} data-testid={`bulk-meters-${i}`} />
                  </TableCell>
                  <TableCell>
                    <Input type="number" min="0" step="0.01" className="font-mono" placeholder="optional" value={r.rate} onChange={(e) => set(i, { rate: e.target.value })} data-testid={`bulk-rate-${i}`} />
                  </TableCell>
                  <TableCell>
                    <Input className="font-mono uppercase" placeholder="Auto" value={r.batch_no} onChange={(e) => set(i, { batch_no: e.target.value.toUpperCase() })} data-testid={`bulk-batch-${i}`} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Button variant="ghost" size="icon-sm" disabled={i === rows.length - 1} onClick={() => copyDown(i)} aria-label="Copy to next row" data-testid={`bulk-copy-${i}`}>
                      <Copy className="size-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon-sm" disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label="Remove row" data-testid={`bulk-remove-${i}`}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <div className="flex flex-wrap items-center gap-2 p-4 border-t">
          <Button variant="outline" onClick={() => setRows((rs) => [...rs, ...Array.from({ length: 10 }, blank)])} disabled={rows.length >= 200} data-testid="bulk-add-rows">
            <Plus className="size-4" /> Add 10 rows
          </Button>
          {invalid.length > 0 && <span className="text-sm text-rose-700" data-testid="bulk-invalid-note">{invalid.length} row(s) need both a fabric name and meters</span>}
          <span className="flex-1" />
          <Button
            disabled={ready.length === 0 || invalid.length > 0 || save.isPending}
            onClick={() =>
              save.mutate({
                rows: ready.map((r) => ({
                  name: r.name.trim(),
                  meters: Number(r.meters),
                  vendor_id: r.vendor_id,
                  rate_per_meter: r.rate.trim() ? Number(r.rate) : null,
                  batch_no: r.batch_no.trim(),
                  notes: "",
                })),
              })
            }
            data-testid="bulk-save-button"
          >
            {save.isPending ? "Saving…" : `Save ${ready.length} batches`}
          </Button>
        </div>
      </section>
    </div>
  );
}
