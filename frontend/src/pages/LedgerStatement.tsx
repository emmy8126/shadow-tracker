import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { ArrowLeft, Plus } from "lucide-react";
import PaidDateField from "@/components/PaidDateField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import PdfButtons from "@/components/PdfButtons";
import { apiGet, apiPost } from "@/lib/api";
import { errorText, money } from "@/lib/departments";
import type { LedgerEntry, LedgerEntryCreate, LedgerStatement } from "@/lib/types";
import { cn } from "@/lib/utils";

function EntryDialog({ st, type }: { st: LedgerStatement; type: "charge" | "payment" }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState("");
  const label = type === "charge" ? st.plus_label : st.minus_label;
  const m = useMutation({
    mutationFn: (body: LedgerEntryCreate) => apiPost<LedgerEntry>(`/ledger-heads/${st.id}/entries`, body),
    onSuccess: (e) => {
      toast.success(`${money(e.amount)} added`);
      qc.invalidateQueries();
      setOpen(false);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const n = Number(amount) || 0;
  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o) {
          setAmount("");
          setNotes("");
          setDate("");
        }
      }}
    >
      <DialogTrigger render={<Button variant={type === "charge" ? "outline" : "default"} data-testid={`ledger-entry-${type}-button`} />}>
        <Plus className="size-4" /> {label}
      </DialogTrigger>
      <DialogContent data-testid="ledger-entry-dialog">
        <DialogHeader>
          <DialogTitle>{label} · {st.name}</DialogTitle>
          <DialogDescription>Balance now {money(st.closing_balance)}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (n > 0) m.mutate({ type, amount: n, notes: notes.trim(), date });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="entry-amount">Amount (₹)</Label>
            <Input id="entry-amount" type="number" min="0" step="0.01" className="font-mono" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="ledger-entry-amount-input" />
          </div>
          <PaidDateField value={date} onChange={setDate} testid="ledger-entry-date-input" label="Date" />
          <div className="space-y-1.5">
            <Label htmlFor="entry-notes">Details</Label>
            <Input id="entry-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. December rent, paid in cash" data-testid="ledger-entry-notes-input" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={n <= 0 || m.isPending} data-testid="ledger-entry-save-button">
              {m.isPending ? "Saving…" : `Save ${money(n)}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function LedgerStatementPage() {
  const { party = "", id = "" } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ledger-statement", party, id], queryFn: () => apiGet<LedgerStatement>(`/ledgers/${party}/${id}/statement`) });
  const voidE = useMutation({
    mutationFn: (eid: string) => apiPost<LedgerEntry>(`/ledger-entries/${eid}/void`, {}),
    onSuccess: () => {
      toast.success("Entry cancelled");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const st = q.data;
  const owe = st?.kind === "debtor" ? "They owe you" : "You owe";

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to="/ledgers" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="ledger-back-link">
            <ArrowLeft className="size-4" /> Debtors & Creditors
          </Link>
          <h1 className="text-3xl font-bold tracking-tight mt-1" data-testid="ledger-statement-title">{st ? st.name : "Statement"}</h1>
          {st && <p className="text-sm text-muted-foreground">{st.kind === "debtor" ? "Debtor" : "Creditor"}{st.subtitle ? ` · ${st.subtitle}` : ""}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-xl border bg-card px-5 py-3 text-right mr-1">
            <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">{owe}</p>
            <p className="font-mono text-2xl font-semibold" data-testid="ledger-statement-closing">{money(st?.closing_balance ?? 0)}</p>
          </div>
          {st?.party === "head" && (
            <>
              <EntryDialog st={st} type="charge" />
              <EntryDialog st={st} type="payment" />
            </>
          )}
          {st && <PdfButtons path={`/ledgers/${st.party}/${st.id}/statement.pdf`} name={`Statement-${st.name}.pdf`} testid="ledger-statement" size="default" />}
        </div>
      </div>

      {st && st.party !== "head" && (
        <p className="text-xs text-muted-foreground">
          {st.party === "vendor" ? "Fabric batches with a rate add to what you owe; payments on the Vendors page reduce it." : "Pieces returned × rate add to what you owe; payments on the Payments page reduce it."}
        </p>
      )}

      <section className="rounded-xl border bg-card overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Ref</TableHead>
              <TableHead>Details</TableHead>
              <TableHead className="text-right">{st?.plus_label ?? "+"} (+)</TableHead>
              <TableHead className="text-right">{st?.minus_label ?? "−"} (−)</TableHead>
              <TableHead className="text-right">Balance</TableHead>
              {st?.party === "head" && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow className="bg-muted/40">
              <TableCell colSpan={5} className="font-medium">Opening balance</TableCell>
              <TableCell className="text-right font-mono" data-testid="ledger-statement-opening">{money(st?.opening_balance ?? 0)}</TableCell>
              {st?.party === "head" && <TableCell />}
            </TableRow>
            {(st?.lines ?? []).map((l, i) => (
              <TableRow key={i} data-testid={`ledger-line-${i}`}>
                <TableCell className="font-mono text-xs whitespace-nowrap">{format(new Date(l.date), "d MMM yyyy")}</TableCell>
                <TableCell className="font-mono text-xs">{l.ref}</TableCell>
                <TableCell className="text-sm">{l.description}</TableCell>
                <TableCell className="text-right font-mono">{l.plus ? money(l.plus) : ""}</TableCell>
                <TableCell className="text-right font-mono text-emerald-700">{l.minus ? money(l.minus) : ""}</TableCell>
                <TableCell className={cn("text-right font-mono font-medium")} data-testid={`ledger-line-balance-${i}`}>{money(l.balance)}</TableCell>
                {st?.party === "head" && (
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" disabled={voidE.isPending} onClick={() => voidE.mutate(l.entry_id)} data-testid={`ledger-line-cancel-${i}`}>Cancel</Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
            {st && st.lines.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8" data-testid="ledger-statement-empty">No entries yet.</TableCell>
              </TableRow>
            )}
          </TableBody>
          {st && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3} className="font-semibold">Closing balance</TableCell>
                <TableCell className="text-right font-mono">{money(st.total_plus)}</TableCell>
                <TableCell className="text-right font-mono">{money(st.total_minus)}</TableCell>
                <TableCell className="text-right font-mono font-semibold">{money(st.closing_balance)}</TableCell>
                {st.party === "head" && <TableCell />}
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </section>
    </div>
  );
}
