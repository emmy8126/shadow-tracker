import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { IndianRupee, Plus } from "lucide-react";
import PaidDateField from "@/components/PaidDateField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet, apiPost } from "@/lib/api";
import { errorText, fmt, money } from "@/lib/departments";
import type { Vendor, VendorCreate, VendorPayment, VendorPaymentCreate, VendorReportRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const thisMonth = () => format(new Date(), "yyyy-MM");

function invalidateVendor(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["vendor-report"] });
  qc.invalidateQueries({ queryKey: ["vendor-payments"] });
  qc.invalidateQueries({ queryKey: ["vendors"] });
}

function PayVendorDialog({ row }: { row: VendorReportRow }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState("");
  const n = Number(amount) || 0;
  const m = useMutation({
    mutationFn: (body: VendorPaymentCreate) => apiPost<VendorPayment>("/vendor-payments", body),
    onSuccess: (p) => {
      toast.success(`${money(p.amount)} paid to ${p.vendor_name}`);
      invalidateVendor(qc);
      setOpen(false);
      setNotes("");
      setDate("");
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o) setAmount(row.balance > 0 ? String(row.balance) : "");
      }}
    >
      <DialogTrigger render={<Button size="sm" variant={row.balance > 0 ? "default" : "outline"} data-testid={`vendor-pay-button-${row.name.toLowerCase().replace(/\s+/g, "-")}`} />}>
        <IndianRupee className="size-3.5" /> Pay
      </DialogTrigger>
      <DialogContent data-testid="vendor-pay-dialog">
        <DialogHeader>
          <DialogTitle>Pay {row.name}</DialogTitle>
          <DialogDescription>
            Fabric value {money(row.total_value)} · already paid {money(row.paid)} · owed <strong>{money(row.balance)}</strong>
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (n > 0) m.mutate({ vendor_id: row.vendor_id, amount: n, notes: notes.trim(), date });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="vpay-amount">Amount (₹)</Label>
            <Input id="vpay-amount" type="number" min="0" step="0.01" className="font-mono" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="vendor-pay-amount-input" />
          </div>
          <PaidDateField value={date} onChange={setDate} testid="vendor-pay-date-input" label="Date paid" />
          <div className="space-y-1.5">
            <Label htmlFor="vpay-notes">Note (optional)</Label>
            <Input id="vpay-notes" placeholder="e.g. Cheque no., UPI ref" value={notes} onChange={(e) => setNotes(e.target.value)} data-testid="vendor-pay-notes-input" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={n <= 0 || m.isPending} data-testid="vendor-pay-submit-button">
              {m.isPending ? "Saving…" : `Record ${money(n)} payment`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function VendorsPage() {
  const qc = useQueryClient();
  const [month, setMonth] = useState(thisMonth());
  const [newName, setNewName] = useState("");
  const report = useQuery({ queryKey: ["vendor-report", month], queryFn: () => apiGet<VendorReportRow[]>(`/vendors/report?month=${month}`), enabled: /^\d{4}-\d{2}$/.test(month) });
  const payments = useQuery({ queryKey: ["vendor-payments"], queryFn: () => apiGet<VendorPayment[]>("/vendor-payments") });
  const rows = report.isError ? [] : (report.data ?? []);
  const history = payments.isError ? [] : (payments.data ?? []);
  const maxMeters = Math.max(1, ...rows.map((r) => r.month_meters));
  const tot = rows.reduce(
    (a, r) => ({ m: a.m + r.month_meters, v: a.v + r.month_value, b: a.b + r.month_batches, owed: a.owed + Math.max(0, r.balance) }),
    { m: 0, v: 0, b: 0, owed: 0 },
  );

  const add = useMutation({
    mutationFn: (body: VendorCreate) => apiPost<Vendor>("/vendors", body),
    onSuccess: (v) => {
      toast.success(`Vendor ${v.name} added`);
      setNewName("");
      invalidateVendor(qc);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const voidPay = useMutation({
    mutationFn: (id: string) => apiPost<VendorPayment>(`/vendor-payments/${id}/void`),
    onSuccess: () => {
      toast.success("Payment cancelled");
      invalidateVendor(qc);
    },
    onError: (e) => toast.error(errorText(e)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Fabric suppliers</p>
          <h1 className="text-3xl font-extrabold tracking-tight mt-1">Vendors</h1>
          <p className="text-sm text-muted-foreground mt-1">Compare what you bought from each vendor and track what you owe them.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-lg border bg-white px-5 py-3 text-right">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Total owed to vendors</div>
            <div className="font-mono text-2xl font-semibold" data-testid="vendors-total-owed">{money(tot.owed)}</div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor="vendor-month">Month</Label>
        <Input id="vendor-month" type="month" className="w-44 bg-white font-mono" value={month} onChange={(e) => setMonth(e.target.value)} data-testid="vendor-month-input" />
        <span className="flex-1" />
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) add.mutate({ name: newName.trim() });
          }}
        >
          <Input className="w-48 bg-white" placeholder="New vendor name" value={newName} onChange={(e) => setNewName(e.target.value)} data-testid="vendor-new-name-input" />
          <Button type="submit" variant="outline" disabled={!newName.trim() || add.isPending} data-testid="vendor-add-button">
            <Plus className="size-4" /> Add vendor
          </Button>
        </form>
      </div>

      <section className="rounded-lg border bg-white">
        <Table data-testid="vendor-report-table">
          <TableHeader>
            <TableRow className="bg-slate-50">
              <TableHead>Vendor</TableHead>
              <TableHead className="text-right">Batches (month)</TableHead>
              <TableHead className="w-[28%]">Meters (month)</TableHead>
              <TableHead className="text-right">Value (month)</TableHead>
              <TableHead className="text-right">Avg ₹/m</TableHead>
              <TableHead className="text-right">Paid (all time)</TableHead>
              <TableHead className="text-right">Owed</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const priced = r.month_priced_meters ? r.month_value / r.month_priced_meters : 0;
              const slug = r.name.toLowerCase().replace(/\s+/g, "-");
              return (
                <TableRow key={r.vendor_id} data-testid={`vendor-row-${slug}`}>
                  <TableCell className="font-semibold">{r.name}</TableCell>
                  <TableCell className="text-right font-mono">{fmt(r.month_batches)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-blue-600 transition-[width] duration-300" style={{ width: `${(r.month_meters / maxMeters) * 100}%` }} />
                      </div>
                      <span className="font-mono text-sm w-20 text-right" data-testid={`vendor-month-meters-${slug}`}>{fmt(r.month_meters)} m</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-mono" data-testid={`vendor-month-value-${slug}`}>
                    {money(r.month_value)}
                    {r.month_unpriced > 0 && <div className="text-[11px] text-amber-700">{r.month_unpriced} without rate</div>}
                  </TableCell>
                  <TableCell className="text-right font-mono">{priced ? money(Math.round(priced * 100) / 100) : "—"}</TableCell>
                  <TableCell className="text-right font-mono">{money(r.paid)}</TableCell>
                  <TableCell className="text-right">
                    <span className={cn("font-mono font-semibold rounded px-2 py-0.5", r.balance > 0 ? "bg-rose-100 text-rose-800" : r.balance < 0 ? "bg-sky-100 text-sky-800" : "text-slate-400")} data-testid={`vendor-balance-${slug}`}>
                      {r.balance < 0 ? `${money(-r.balance)} advance` : money(r.balance)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <PayVendorDialog row={r} />
                  </TableCell>
                </TableRow>
              );
            })}
            {report.isSuccess && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground py-8" data-testid="vendor-report-empty">No vendors yet.</TableCell>
              </TableRow>
            )}
          </TableBody>
          {rows.length > 0 && (
            <TableFooter>
              <TableRow>
                <TableCell className="font-semibold">Total</TableCell>
                <TableCell className="text-right font-mono font-semibold">{fmt(tot.b)}</TableCell>
                <TableCell className="text-right font-mono font-semibold">{fmt(tot.m)} m</TableCell>
                <TableCell className="text-right font-mono font-semibold">{money(tot.v)}</TableCell>
                <TableCell colSpan={2} />
                <TableCell className="text-right font-mono font-semibold">{money(tot.owed)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </section>
      <p className="text-xs text-muted-foreground">Owed = value of all batches that have a rate − payments. Batches without a rate are not counted in owed.</p>

      <section className="rounded-lg border bg-white">
        <div className="px-5 py-4 border-b">
          <h2 className="text-lg font-bold">Vendor payment history</h2>
        </div>
        <Table data-testid="vendor-payments-table">
          <TableHeader>
            <TableRow className="bg-slate-50">
              <TableHead>Date</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {history.map((p) => (
              <TableRow key={p.id} className={cn(p.voided && "opacity-50 line-through")} data-testid={`vendor-payment-row-${p.id}`}>
                <TableCell className="font-mono text-xs whitespace-nowrap">{format(new Date(p.created_at), "dd MMM yyyy, HH:mm")}</TableCell>
                <TableCell>{p.vendor_name}</TableCell>
                <TableCell className="text-right font-mono font-semibold">{money(p.amount)}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{p.voided ? "Cancelled · " : ""}{p.notes || (p.voided ? "" : "—")}</TableCell>
                <TableCell>
                  {!p.voided && (
                    <Button variant="ghost" size="xs" disabled={voidPay.isPending} onClick={() => voidPay.mutate(p.id)} data-testid={`vendor-payment-void-${p.id}`}>
                      Cancel
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {payments.isSuccess && history.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-6" data-testid="vendor-payments-empty">No vendor payments yet.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
