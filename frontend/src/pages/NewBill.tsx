import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import SplitPayments, { newPart, partsProblem, partsTotal, toPayments } from "@/components/PaymentFields";
import type { PartRow } from "@/components/PaymentFields";
import { CustomerDialog } from "@/pages/Customers";
import { apiDownload, apiGet, apiPost } from "@/lib/api";
import { errorText, fmt, money } from "@/lib/departments";
import type { Bill, BillCreate, CustomerView, StockUnit } from "@/lib/types";

interface Row {
  item: string;
  qty: string;
  rate: string;
}
const blank = (item = ""): Row => ({ item, qty: "", rate: "" });

export default function NewBillPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [customerId, setCustomerId] = useState(params.get("customer") ?? "");
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [parts, setParts] = useState<PartRow[]>([newPart()]);
  const received = partsTotal(parts);
  const [notes, setNotes] = useState("");

  const customers = useQuery({ queryKey: ["customers"], queryFn: () => apiGet<CustomerView[]>("/customers") });
  const shop = useQuery({ queryKey: ["stock-units", "shop"], queryFn: () => apiGet<StockUnit[]>("/stock-units?department=shop") });
  // Bills work by item name only (no production codes); pieces are taken from that item's shop lots, oldest first.
  const items = useMemo(() => {
    const m = new Map<string, { total: number; units: StockUnit[] }>();
    for (const u of [...(shop.data ?? [])].sort((a, b) => a.updated_at.localeCompare(b.updated_at))) {
      if (u.quantity <= 0) continue;
      const e = m.get(u.item_name) ?? { total: 0, units: [] };
      e.total += u.quantity;
      e.units.push(u);
      m.set(u.item_name, e);
    }
    return m;
  }, [shop.data]);
  const unitParam = params.get("unit");
  useEffect(() => {
    const u = shop.data?.find((x) => x.id === unitParam);
    if (u) setRows((rs) => (rs.length === 1 && !rs[0].item ? [blank(u.item_name)] : rs));
  }, [shop.data, unitParam]);
  const cust = customers.data?.find((c) => c.id === customerId);

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const usedQty = (item: string) => rows.filter((r) => r.item === item).reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const lines = rows.map((r) => {
    const it = items.get(r.item);
    const q = Number(r.qty) || 0;
    const rate = Number(r.rate) || 0;
    const over = it ? usedQty(r.item) > it.total : false;
    return { r, it, q, rate, amount: q * rate, over, ok: !!it && q > 0 && r.rate !== "" && rate >= 0 && !over };
  });
  const filled = lines.filter((l) => l.r.item || l.r.qty || l.r.rate);
  const total = filled.reduce((s, l) => s + l.amount, 0);
  const pieces = filled.reduce((s, l) => s + l.q, 0);
  const balanceAfter = (cust?.closing_balance ?? 0) + total - received;
  const problem = !customerId
    ? "Choose a customer"
    : filled.length === 0
      ? "Add at least one item"
      : filled.some((l) => !l.ok)
        ? "Each item needs pieces and a rate, within the Shop stock"
        : partsProblem(parts);

  const m = useMutation({
    mutationFn: (body: BillCreate) => apiPost<Bill>("/bills", body),
    onSuccess: (b) => {
      toast.success(`Bill ${b.bill_no} saved`, {
        description: `${fmt(b.total_pieces)} pcs · ${money(b.total)} · ${b.customer_name}`,
        action: { label: "Save PDF", onClick: () => apiDownload(`/bills/${b.id}/pdf`, `Bill-${b.bill_no}.pdf`).catch((e) => toast.error(errorText(e))) },
        duration: 10000,
      });
      qc.invalidateQueries();
      nav("/bills");
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const allocate = () => {
    const left = new Map<string, number>();
    const out: { unit_id: string; quantity: number; rate: number }[] = [];
    for (const l of filled) {
      let need = l.q;
      for (const u of l.it?.units ?? []) {
        if (need <= 0) break;
        const avail = left.get(u.id) ?? u.quantity;
        const take = Math.min(avail, need);
        if (take <= 0) continue;
        left.set(u.id, avail - take);
        out.push({ unit_id: u.id, quantity: take, rate: l.rate });
        need -= take;
      }
    }
    return out;
  };

  const submit = () => {
    if (problem) return;
    m.mutate({
      customer_id: customerId,
      items: allocate(),
      payments: toPayments(parts),
      notes: notes.trim(),
    });
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <Link to="/bills" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="new-bill-back-link">
          <ArrowLeft className="size-4" /> Bills
        </Link>
        <h1 className="text-3xl font-bold tracking-tight mt-1">New bill</h1>
        <p className="text-sm text-muted-foreground">Pick the shop items, type your selling rate, then note what was received.</p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_420px] items-start">
        <div className="space-y-6">
          <section className="rounded-xl border bg-card p-5 space-y-2" data-testid="new-bill-customer-section">
            <Label>Customer</Label>
            <div className="flex gap-2">
              <Select value={customerId} onValueChange={(v: string) => setCustomerId(v)}>
                <SelectTrigger className="w-full max-w-sm" data-testid="new-bill-customer-select">
                  <SelectValue>{(v) => customers.data?.find((c) => c.id === v)?.name ?? "Choose customer"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(customers.data ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id} data-testid={`new-bill-customer-option-${c.name.toLowerCase().replace(/\s+/g, "-")}`}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <CustomerDialog onSaved={(c) => setCustomerId(c.id)} trigger={<Button variant="outline" data-testid="new-bill-add-customer-button"><Plus className="size-4" /> New customer</Button>} />
            </div>
            {cust && (
              <p className="text-sm text-muted-foreground" data-testid="new-bill-customer-balance">
                Current balance: <span className="font-mono font-medium text-foreground">{money(cust.closing_balance)}</span>
              </p>
            )}
          </section>

          <section className="rounded-xl border bg-card overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8">#</TableHead>
                  <TableHead>Item at Shop</TableHead>
                  <TableHead className="w-32">Pieces</TableHead>
                  <TableHead className="w-36">Rate ₹/pc</TableHead>
                  <TableHead className="text-right w-32">Amount</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l, i) => (
                  <TableRow key={i} data-testid={`bill-row-${i}`}>
                    <TableCell className="font-mono text-xs text-muted-foreground">{i + 1}</TableCell>
                    <TableCell>
                      <Select value={l.r.item} onValueChange={(v: string) => set(i, { item: v })}>
                        <SelectTrigger className="w-full min-w-48 h-11 text-base" data-testid={`bill-item-select-${i}`}>
                          <SelectValue>{(v) => (v ? String(v) : "Choose item")}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {[...items.entries()].map(([name, it]) => (
                            <SelectItem key={name} value={name} data-testid={`bill-item-${i}-option-${name.toLowerCase().replace(/\s+/g, "-")}`}>
                              {name} · {fmt(it.total)} pcs
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {l.it && (
                        <p className={l.over ? "text-xs text-rose-700 mt-1" : "text-xs text-muted-foreground mt-1"} data-testid={`bill-item-stock-${i}`}>
                          {fmt(l.it.total)} pcs at the Shop{l.over ? " — not enough" : ""}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <Input type="number" min="1" className="font-mono h-11 text-base md:text-base" value={l.r.qty} onChange={(e) => set(i, { qty: e.target.value })} data-testid={`bill-qty-${i}`} />
                    </TableCell>
                    <TableCell>
                      <Input type="number" min="0" step="0.01" className="font-mono h-11 text-base md:text-base" value={l.r.rate} onChange={(e) => set(i, { rate: e.target.value })} data-testid={`bill-rate-${i}`} />
                    </TableCell>
                    <TableCell className="text-right font-mono" data-testid={`bill-amount-${i}`}>{money(l.amount)}</TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon-sm" disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} data-testid={`bill-remove-${i}`} aria-label="Remove item">
                        <Trash2 className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex items-center justify-between gap-3 border-t p-4">
              <Button variant="outline" onClick={() => setRows((rs) => [...rs, blank()])} data-testid="bill-add-item-button">
                <Plus className="size-4" /> Add item
              </Button>
              {shop.data && shop.data.length === 0 && <span className="text-sm text-muted-foreground">No pieces at the Shop yet.</span>}
            </div>
          </section>

          <div className="space-y-1.5 max-w-md">
            <Label htmlFor="bill-notes">Note (optional)</Label>
            <Input id="bill-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. delivery by Ramesh" data-testid="bill-notes-input" />
          </div>
        </div>

        <aside className="rounded-xl border bg-card p-5 space-y-4 xl:sticky xl:top-20" data-testid="bill-summary">
          <div className="space-y-1">
            <div className="flex justify-between text-sm"><span className="text-muted-foreground">Pieces</span><span className="font-mono" data-testid="bill-total-pieces">{fmt(pieces)}</span></div>
            <div className="flex justify-between items-baseline"><span className="text-sm text-muted-foreground">Bill total</span><span className="font-mono text-2xl font-semibold" data-testid="bill-total">{money(total)}</span></div>
          </div>
          <div className="border-t pt-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">Money received</span>
              <Button type="button" variant="link" className="px-0 h-auto" onClick={() => setParts(parts.length === 1 ? [{ ...parts[0], amount: String(total) }] : parts)} disabled={parts.length > 1} data-testid="bill-pay-full-button">
                Full amount
              </Button>
            </div>
            <SplitPayments prefix="bill-pay" rows={parts} onChange={setParts} />
            <p className="text-xs text-muted-foreground mt-2">Leave empty if the whole bill is on credit.</p>
          </div>
          {cust && (
            <div className="border-t pt-3 flex justify-between text-sm">
              <span className="text-muted-foreground">{cust.name}'s balance after</span>
              <span className="font-mono font-medium" data-testid="bill-balance-after">{money(balanceAfter)}</span>
            </div>
          )}
          {problem && filled.length > 0 && <p className="text-xs text-rose-700" data-testid="bill-problem">{problem}</p>}
          <Button className="w-full" disabled={!!problem || m.isPending} onClick={submit} data-testid="bill-save-button">
            {m.isPending ? "Saving…" : `Save bill · ${money(total)}`}
          </Button>
        </aside>
      </div>
    </div>
  );
}
