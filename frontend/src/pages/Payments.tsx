import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { IndianRupee } from "lucide-react";
import { Link } from "react-router-dom";
import PaidDateField from "@/components/PaidDateField";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet, apiPost } from "@/lib/api";
import { errorText, fmt, money } from "@/lib/departments";
import type { Payment, PaymentCreate, PaymentSummaryRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const TABS = [
  { role: "fabrication", label: "Fabricators" },
  { role: "cast", label: "Cast units" },
] as const;

function PayDialog({ row }: { row: PaymentSummaryRow }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState("");
  const m = useMutation({
    mutationFn: (body: PaymentCreate) => apiPost<Payment>("/payments", body),
    onSuccess: (p) => {
      toast.success(`${money(p.amount)} paid to ${p.worker_name}`);
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["payment-summary"] });
      setOpen(false);
      setNotes("");
      setDate("");
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const n = Number(amount) || 0;
  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o) setAmount(row.balance > 0 ? String(row.balance) : "");
      }}
    >
      <DialogTrigger render={<Button size="sm" variant={row.balance > 0 ? "default" : "outline"} data-testid={`pay-button-${row.code}`} />}>
        <IndianRupee className="size-3.5" /> Pay
      </DialogTrigger>
      <DialogContent data-testid="pay-dialog">
        <DialogHeader>
          <DialogTitle>
            Pay {row.code} · {row.name}
          </DialogTitle>
          <DialogDescription>
            Earned {money(row.earned)} for {fmt(row.returned)} pcs returned · already paid {money(row.paid)} · owed{" "}
            <strong>{money(row.balance)}</strong>
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (n > 0) m.mutate({ worker_id: row.worker_id, amount: n, notes: notes.trim(), date });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="pay-amount">Amount (₹)</Label>
            <Input id="pay-amount" type="number" min="0" step="0.01" className="font-mono" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="pay-amount-input" />
          </div>
          <PaidDateField value={date} onChange={setDate} testid="pay-date-input" label="Date paid" />
          <div className="space-y-1.5">
            <Label htmlFor="pay-notes">Note (optional)</Label>
            <Input id="pay-notes" placeholder="e.g. Cash, week 12" value={notes} onChange={(e) => setNotes(e.target.value)} data-testid="pay-notes-input" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={n <= 0 || m.isPending} data-testid="pay-submit-button">
              {m.isPending ? "Saving…" : `Record ${money(n)} payment`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function PaymentsPage() {
  const qc = useQueryClient();
  const [role, setRole] = useState<"fabrication" | "cast">("fabrication");
  const summary = useQuery({ queryKey: ["payment-summary", role], queryFn: () => apiGet<PaymentSummaryRow[]>(`/payments/summary?role=${role}`) });
  const payments = useQuery({ queryKey: ["payments"], queryFn: () => apiGet<Payment[]>("/payments") });
  const rows = summary.isError ? [] : (summary.data ?? []);
  const ids = new Set(rows.map((r) => r.worker_id));
  const history = (payments.isError ? [] : (payments.data ?? [])).filter((p) => ids.has(p.worker_id));
  const totalOwed = rows.reduce((a, r) => a + Math.max(0, r.balance), 0);
  const noRates = rows.length > 0 && rows.every((r) => r.rate === 0);

  const voidPay = useMutation({
    mutationFn: (id: string) => apiPost<Payment>(`/payments/${id}/void`),
    onSuccess: () => {
      toast.success("Payment cancelled");
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["payment-summary"] });
    },
    onError: (e) => toast.error(errorText(e)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Piece-rate pay</p>
          <h1 className="text-3xl font-extrabold tracking-tight mt-1">Payments</h1>
          <p className="text-sm text-muted-foreground mt-1">Earned = pieces returned to the next step × rate per piece. Pieces still with them are not paid yet.</p>
        </div>
        <div className="rounded-lg border bg-white px-5 py-3 text-right">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Total owed</div>
          <div className="font-mono text-2xl font-semibold" data-testid="payments-total-owed">{money(totalOwed)}</div>
        </div>
      </div>

      <div className="flex rounded-md border p-0.5 bg-white w-fit">
        {TABS.map((t) => (
          <button
            key={t.role}
            onClick={() => setRole(t.role)}
            data-testid={`payments-tab-${t.role}`}
            className={cn("px-3 py-1.5 text-sm rounded transition-colors duration-150", role === t.role ? "bg-slate-900 text-white font-semibold" : "text-muted-foreground hover:text-foreground")}
          >
            {t.label}
          </button>
        ))}
      </div>

      {noRates && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="payments-no-rates">
          No rates set yet. Set a rate per piece for each person on the{" "}
          <Link to="/team" className="underline font-medium">Team page</Link> (Edit).
        </div>
      )}

      <section className="rounded-lg border bg-white">
        <Table data-testid="payments-summary-table">
          <TableHeader>
            <TableRow className="bg-slate-50">
              <TableHead>Person</TableHead>
              <TableHead className="text-right">Rate / pc</TableHead>
              <TableHead className="text-right">Pcs returned</TableHead>
              <TableHead className="text-right">Earned</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Owed</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.worker_id} className={cn(!r.active && "opacity-60")} data-testid={`payments-row-${r.code}`}>
                <TableCell className="whitespace-nowrap">
                  <span className="font-mono text-xs font-semibold mr-2">{r.code}</span>
                  <span className="font-medium">{r.name}</span>
                </TableCell>
                <TableCell className="text-right font-mono">{r.rate ? money(r.rate) : <span className="text-slate-400">not set</span>}</TableCell>
                <TableCell className="text-right font-mono">{fmt(r.returned)}</TableCell>
                <TableCell className="text-right font-mono" data-testid={`payments-earned-${r.code}`}>{money(r.earned)}</TableCell>
                <TableCell className="text-right font-mono" data-testid={`payments-paid-${r.code}`}>{money(r.paid)}</TableCell>
                <TableCell className="text-right">
                  <span className={cn("font-mono font-semibold rounded px-2 py-0.5", r.balance > 0 ? "bg-rose-100 text-rose-800" : r.balance < 0 ? "bg-sky-100 text-sky-800" : "text-slate-400")} data-testid={`payments-balance-${r.code}`}>
                    {r.balance < 0 ? `${money(-r.balance)} advance` : money(r.balance)}
                  </span>
                </TableCell>
                <TableCell>
                  <PayDialog row={r} />
                </TableCell>
              </TableRow>
            ))}
            {summary.isSuccess && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8" data-testid="payments-empty">
                  No one here yet — add people on the <Link to="/team" className={buttonVariants({ variant: "link", size: "sm" })}>Team page</Link>.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>

      <section className="rounded-lg border bg-white">
        <div className="px-5 py-4 border-b">
          <h2 className="text-lg font-bold">Payment history</h2>
        </div>
        <Table data-testid="payments-history-table">
          <TableHeader>
            <TableRow className="bg-slate-50">
              <TableHead>Date</TableHead>
              <TableHead>Person</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {history.map((p) => (
              <TableRow key={p.id} className={cn(p.voided && "opacity-50 line-through")} data-testid={`payment-row-${p.id}`}>
                <TableCell className="font-mono text-xs whitespace-nowrap">{format(new Date(p.created_at), "dd MMM yyyy, HH:mm")}</TableCell>
                <TableCell className="whitespace-nowrap">
                  <span className="font-mono text-xs font-semibold mr-2">{p.worker_code}</span>
                  {p.worker_name}
                </TableCell>
                <TableCell className="text-right font-mono font-semibold">{money(p.amount)}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{p.voided ? "Cancelled · " : ""}{p.notes || (p.voided ? "" : "—")}</TableCell>
                <TableCell>
                  {!p.voided && (
                    <Button variant="ghost" size="xs" disabled={voidPay.isPending} onClick={() => voidPay.mutate(p.id)} data-testid={`payment-void-${p.id}`}>
                      Cancel
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {payments.isSuccess && history.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-6" data-testid="payments-history-empty">
                  No payments recorded yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
