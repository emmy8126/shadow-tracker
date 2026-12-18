import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet, apiPost } from "@/lib/api";
import { errorText, money } from "@/lib/departments";
import type { LedgerHead, LedgerHeadCreate, LedgerKind, LedgerRow, Ledgers } from "@/lib/types";
import { cn } from "@/lib/utils";

const slug = (s: string) => s.toLowerCase().replace(/\s+/g, "-");
export const statementPath = (r: { party: string; id: string }) =>
  r.party === "customer" ? `/customers/${r.id}/statement` : `/ledgers/${r.party}/${r.id}`;

function NewHeadDialog({ kind }: { kind: LedgerKind }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [opening, setOpening] = useState("");
  const m = useMutation({
    mutationFn: (body: LedgerHeadCreate) => apiPost<LedgerHead>("/ledger-heads", body),
    onSuccess: (h) => {
      toast.success(`${h.name} added to ${h.kind === "debtor" ? "debtors" : "creditors"}`);
      qc.invalidateQueries({ queryKey: ["ledgers"] });
      setOpen(false);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const debtor = kind === "debtor";
  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o) {
          setName("");
          setPhone("");
          setOpening("");
        }
      }}
    >
      <DialogTrigger render={<Button data-testid={`ledger-new-${kind}-button`} />}>
        <Plus className="size-4" /> New {debtor ? "debtor" : "creditor"}
      </DialogTrigger>
      <DialogContent data-testid="ledger-head-dialog">
        <DialogHeader>
          <DialogTitle>New {debtor ? "debtor" : "creditor"} head</DialogTitle>
          <DialogDescription>
            {debtor ? "Someone who owes you money (not a shop customer)." : "Someone you owe money to — rent, transport, a lender, etc."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) m.mutate({ name: name.trim(), kind, phone: phone.trim(), opening_balance: Number(opening) || 0 });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="head-name">Name</Label>
            <Input id="head-name" value={name} onChange={(e) => setName(e.target.value)} data-testid="ledger-head-name-input" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="head-phone">Phone (optional)</Label>
            <Input id="head-phone" value={phone} onChange={(e) => setPhone(e.target.value)} data-testid="ledger-head-phone-input" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="head-opening">Opening balance (₹) — {debtor ? "what they owe you today" : "what you owe them today"}</Label>
            <Input id="head-opening" type="number" step="0.01" className="font-mono" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" data-testid="ledger-head-opening-input" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!name.trim() || m.isPending} data-testid="ledger-head-save-button">
              {m.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LedgerTable({ rows, kind, total }: { rows: LedgerRow[]; kind: LedgerKind; total: number }) {
  const [hideZero, setHideZero] = useState(false);
  const shown = hideZero ? rows.filter((r) => Math.abs(r.balance) >= 0.01) : rows;
  return (
    <section className="rounded-xl border bg-card overflow-hidden" data-testid={`ledger-${kind}-section`}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
        <div>
          <h2 className="text-lg font-semibold">{kind === "debtor" ? "Debtors · they owe you" : "Creditors · you owe them"}</h2>
          <p className="text-xs text-muted-foreground">
            {kind === "debtor" ? "Shop customers + heads you add" : "Fabric vendors, fabricators, cast + heads you add"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setHideZero(!hideZero)} data-testid={`ledger-${kind}-hide-zero`}>
            {hideZero ? "Show all" : "Hide settled"}
          </Button>
          <NewHeadDialog kind={kind} />
        </div>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Type</TableHead>
            <TableHead className="text-right">Balance</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="text-center text-muted-foreground py-8" data-testid={`ledger-${kind}-empty`}>Nothing here yet.</TableCell>
            </TableRow>
          )}
          {shown.map((r) => (
            <TableRow key={`${r.party}-${r.id}`} data-testid={`ledger-row-${kind}-${slug(r.name)}`}>
              <TableCell className="font-medium">{r.name}</TableCell>
              <TableCell className="text-sm text-muted-foreground">{r.subtitle}</TableCell>
              <TableCell className="text-right">
                <span className={cn("font-mono font-semibold rounded px-1.5 py-0.5", r.balance > 0 && (kind === "debtor" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"))} data-testid={`ledger-balance-${kind}-${slug(r.name)}`}>
                  {money(r.balance)}
                </span>
              </TableCell>
              <TableCell className="text-right">
                <Link to={statementPath(r)} className={buttonVariants({ variant: "outline", size: "sm" })} data-testid={`ledger-statement-${kind}-${slug(r.name)}`}>
                  Statement
                </Link>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={2} className="font-semibold">Total</TableCell>
            <TableCell className="text-right font-mono font-semibold" data-testid={`ledger-total-${kind}`}>{money(total)}</TableCell>
            <TableCell />
          </TableRow>
        </TableFooter>
      </Table>
    </section>
  );
}

export default function LedgersPage() {
  const q = useQuery({ queryKey: ["ledgers"], queryFn: () => apiGet<Ledgers>("/ledgers") });
  const d = q.data;
  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Accounts</p>
          <h1 className="text-3xl font-bold tracking-tight">Debtors & Creditors</h1>
          <p className="text-sm text-muted-foreground">Every ledger in one place. Open a statement to see each entry with a running balance.</p>
        </div>
        <div className="flex gap-3">
          <div className="rounded-xl border bg-card px-5 py-3 text-right">
            <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">To receive</p>
            <p className="font-mono text-2xl font-semibold text-emerald-700" data-testid="ledgers-total-debtors">{money(d?.total_debtors ?? 0)}</p>
          </div>
          <div className="rounded-xl border bg-card px-5 py-3 text-right">
            <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">To pay</p>
            <p className="font-mono text-2xl font-semibold text-rose-700" data-testid="ledgers-total-creditors">{money(d?.total_creditors ?? 0)}</p>
          </div>
        </div>
      </div>
      {q.isLoading && <p className="text-muted-foreground">Loading…</p>}
      {d && (
        <div className="grid gap-6 xl:grid-cols-2 items-start">
          <LedgerTable rows={d.debtors} kind="debtor" total={d.total_debtors} />
          <LedgerTable rows={d.creditors} kind="creditor" total={d.total_creditors} />
        </div>
      )}
    </div>
  );
}
