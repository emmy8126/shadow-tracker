import { useState } from "react";
import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { Check, IndianRupee, Pencil, Plus } from "lucide-react";
import OverdueCustomers from "@/components/OverdueCustomers";
import PaidDateField from "@/components/PaidDateField";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import SplitPayments, { MODE_LABEL, newPart, partsProblem, partsTotal, toPayments } from "@/components/PaymentFields";
import type { PartRow } from "@/components/PaymentFields";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { errorText, money } from "@/lib/departments";
import type { CustomerCreate, CustomerView, MoneyAccount, MoneyAccountCreate, Receipt, ReceiveCreate } from "@/lib/types";
import { cn } from "@/lib/utils";

const slug = (s: string) => s.toLowerCase().replace(/\s+/g, "-");

export function CustomerDialog({ trigger, customer, onSaved }: { trigger: ReactElement; customer?: CustomerView; onSaved?: (c: CustomerView) => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [opening, setOpening] = useState("");
  const m = useMutation({
    mutationFn: (body: CustomerCreate) =>
      customer ? apiPatch<CustomerView>(`/customers/${customer.id}`, body) : apiPost<CustomerView>("/customers", body),
    onSuccess: (c) => {
      toast.success(customer ? `${c.name} updated` : `${c.name} added`);
      qc.invalidateQueries({ queryKey: ["customers"] });
      setOpen(false);
      onSaved?.(c);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o) {
          setName(customer?.name ?? "");
          setPhone(customer?.phone ?? "");
          setOpening(customer ? String(customer.opening_balance) : "");
        }
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent data-testid="customer-dialog">
        <DialogHeader>
          <DialogTitle>{customer ? `Edit ${customer.name}` : "New customer"}</DialogTitle>
          <DialogDescription>Opening balance is what they already owed you before using this app.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) m.mutate({ name: name.trim(), phone: phone.trim(), opening_balance: Number(opening) || 0 });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="cust-name">Name</Label>
            <Input id="cust-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Gupta Garments" data-testid="customer-name-input" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cust-phone">Phone (optional)</Label>
            <Input id="cust-phone" value={phone} onChange={(e) => setPhone(e.target.value)} data-testid="customer-phone-input" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cust-opening">Opening balance (₹)</Label>
            <Input id="cust-opening" type="number" step="0.01" className="font-mono" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" data-testid="customer-opening-input" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!name.trim() || m.isPending} data-testid="customer-save-button">
              {m.isPending ? "Saving…" : "Save customer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReceiveDialog({ customer }: { customer: CustomerView }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [parts, setParts] = useState<PartRow[]>([newPart()]);
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState("");
  const total = partsTotal(parts);
  const m = useMutation({
    mutationFn: (body: ReceiveCreate) => apiPost<Receipt[]>(`/customers/${customer.id}/receipts`, body),
    onSuccess: (rs) => {
      toast.success(`${money(rs.reduce((s, r) => s + r.amount, 0))} received from ${customer.name}`);
      qc.invalidateQueries();
      setOpen(false);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const problem = total <= 0 ? "Enter the amount" : partsProblem(parts);
  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o) {
          const due = customer.closing_balance > 0 ? customer.closing_balance : 0;
          setParts([newPart("upi", due ? String(due) : "")]);
          setNotes("");
          setDate("");
        }
      }}
    >
      <DialogTrigger render={<Button size="sm" variant={customer.closing_balance > 0 ? "default" : "outline"} data-testid={`customer-receive-button-${slug(customer.name)}`} />}>
        <IndianRupee className="size-3.5" /> Receive
      </DialogTrigger>
      <DialogContent data-testid="receive-dialog">
        <DialogHeader>
          <DialogTitle>Receive from {customer.name}</DialogTitle>
          <DialogDescription>Balance now {money(customer.closing_balance)}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!problem) m.mutate({ payments: toPayments(parts), notes: notes.trim(), date });
          }}
        >
          <SplitPayments prefix="receive" rows={parts} onChange={setParts} />
          <PaidDateField value={date} onChange={setDate} testid="receive-date-input" />
          <div className="space-y-1.5">
            <Label htmlFor="receive-notes">Note (optional)</Label>
            <Input id="receive-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. UPI ref" data-testid="receive-notes-input" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!!problem || m.isPending} data-testid="receive-submit-button">
              {m.isPending ? "Saving…" : `Record ${money(total)}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AccountRow({ a }: { a: MoneyAccount }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(a.name);
  const m = useMutation({
    mutationFn: (body: MoneyAccountCreate) => apiPatch<MoneyAccount>(`/money-accounts/${a.id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["money-accounts"] });
      setEdit(false);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <li className="flex items-center gap-2 py-1.5" data-testid={`account-row-${a.id}`}>
      {edit ? (
        <>
          <Input value={name} onChange={(e) => setName(e.target.value)} className="h-8" data-testid={`account-name-input-${a.id}`} />
          <Button size="icon-sm" disabled={!name.trim() || m.isPending} onClick={() => m.mutate({ name: name.trim() })} data-testid={`account-save-${a.id}`} aria-label="Save">
            <Check className="size-4" />
          </Button>
        </>
      ) : (
        <>
          <span className="flex-1 text-sm" data-testid={`account-name-${a.id}`}>{a.name}</span>
          <Button size="icon-sm" variant="ghost" onClick={() => { setName(a.name); setEdit(true); }} data-testid={`account-rename-${a.id}`} aria-label="Rename">
            <Pencil className="size-3.5" />
          </Button>
        </>
      )}
    </li>
  );
}

function AccountsCard() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const accounts = useQuery({ queryKey: ["money-accounts"], queryFn: () => apiGet<MoneyAccount[]>("/money-accounts") });
  const add = useMutation({
    mutationFn: (body: MoneyAccountCreate) => apiPost<MoneyAccount>("/money-accounts", body),
    onSuccess: (a) => {
      toast.success(`${a.name} added`);
      qc.invalidateQueries({ queryKey: ["money-accounts"] });
      setName("");
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <section className="rounded-xl border bg-card p-5" data-testid="accounts-card">
      <h2 className="font-semibold">Receiving accounts</h2>
      <p className="text-xs text-muted-foreground mb-2">Where UPI and bank money comes in. Rename the samples to your real accounts.</p>
      <ul className="divide-y">{(accounts.data ?? []).map((a) => <AccountRow key={a.id} a={a} />)}</ul>
      <form
        className="flex gap-2 mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add.mutate({ name: name.trim() });
        }}
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Tarun HDFC" className="h-8" data-testid="account-new-input" />
        <Button size="sm" variant="outline" type="submit" disabled={!name.trim() || add.isPending} data-testid="account-add-button">
          <Plus className="size-3.5" /> Add
        </Button>
      </form>
    </section>
  );
}

export default function CustomersPage() {
  const qc = useQueryClient();
  const customers = useQuery({ queryKey: ["customers"], queryFn: () => apiGet<CustomerView[]>("/customers") });
  const receipts = useQuery({ queryKey: ["receipts"], queryFn: () => apiGet<Receipt[]>("/receipts") });
  const voidR = useMutation({
    mutationFn: (id: string) => apiPost<Receipt>(`/receipts/${id}/void`, {}),
    onSuccess: (r) => {
      toast.success(`${money(r.amount)} receipt cancelled`);
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const list = customers.data ?? [];
  const sum = (k: "opening_balance" | "billed" | "received" | "closing_balance") => list.reduce((s, c) => s + c[k], 0);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Shop</p>
          <h1 className="text-3xl font-bold tracking-tight">Customers</h1>
          <p className="text-sm text-muted-foreground">Closing balance = opening balance + bills − money received.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-xl border bg-card px-5 py-3 text-right">
            <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">To collect</p>
            <p className="font-mono text-2xl font-semibold" data-testid="customers-total-due">{money(sum("closing_balance"))}</p>
          </div>
          <CustomerDialog trigger={<Button data-testid="customers-add-button"><Plus className="size-4" /> New customer</Button>} />
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_300px] items-start">
        <section className="rounded-xl border bg-card overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead className="text-right">Opening</TableHead>
                <TableHead className="text-right">Bills</TableHead>
                <TableHead className="text-right">Received</TableHead>
                <TableHead className="text-right">Closing</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-10" data-testid="customers-empty">
                    {customers.isLoading ? "Loading…" : "No customers yet — add your first one."}
                  </TableCell>
                </TableRow>
              )}
              {list.map((c) => (
                <TableRow key={c.id} data-testid={`customer-row-${slug(c.name)}`}>
                  <TableCell>
                    <div className="font-medium">{c.name}</div>
                    {c.phone && <div className="text-xs text-muted-foreground font-mono">{c.phone}</div>}
                  </TableCell>
                  <TableCell className="text-right font-mono" data-testid={`customer-opening-${slug(c.name)}`}>{money(c.opening_balance)}</TableCell>
                  <TableCell className="text-right font-mono">
                    <Link to={`/bills?customer=${c.id}`} className="hover:underline" data-testid={`customer-bills-link-${slug(c.name)}`}>
                      {money(c.billed)} <span className="text-xs text-muted-foreground">({c.bills})</span>
                    </Link>
                  </TableCell>
                  <TableCell className="text-right font-mono" data-testid={`customer-received-${slug(c.name)}`}>{money(c.received)}</TableCell>
                  <TableCell className="text-right">
                    <span className={cn("font-mono font-semibold rounded px-1.5 py-0.5", c.closing_balance > 0 && "bg-rose-50 text-rose-700")} data-testid={`customer-closing-${slug(c.name)}`}>
                      {money(c.closing_balance)}
                    </span>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <div className="inline-flex gap-1">
                      <Link to={`/customers/${c.id}/statement`} className={buttonVariants({ variant: "ghost", size: "sm" })} data-testid={`customer-statement-${slug(c.name)}`}>Statement</Link>
                      <Link to={`/bills/new?customer=${c.id}`} className={buttonVariants({ variant: "outline", size: "sm" })} data-testid={`customer-new-bill-${slug(c.name)}`}>Bill</Link>
                      <ReceiveDialog customer={c} />
                      <CustomerDialog customer={c} trigger={<Button size="icon-sm" variant="ghost" data-testid={`customer-edit-${slug(c.name)}`} aria-label="Edit"><Pencil className="size-3.5" /></Button>} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            {list.length > 0 && (
              <TableFooter>
                <TableRow>
                  <TableCell className="font-semibold">Total</TableCell>
                  <TableCell className="text-right font-mono">{money(sum("opening_balance"))}</TableCell>
                  <TableCell className="text-right font-mono">{money(sum("billed"))}</TableCell>
                  <TableCell className="text-right font-mono">{money(sum("received"))}</TableCell>
                  <TableCell className="text-right font-mono font-semibold">{money(sum("closing_balance"))}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </section>
        <AccountsCard />
      </div>

      <OverdueCustomers />

      <section className="rounded-xl border bg-card overflow-x-auto">
        <h2 className="font-semibold p-5 pb-3">Money received</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Bill</TableHead>
              <TableHead>How</TableHead>
              <TableHead>Account</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {(receipts.data ?? []).length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8" data-testid="receipts-empty">No money received yet.</TableCell>
              </TableRow>
            )}
            {(receipts.data ?? []).map((r) => (
              <TableRow key={r.id} className={cn(r.voided && "opacity-50 line-through")} data-testid={`receipt-row-${r.id}`}>
                <TableCell className="font-mono text-xs whitespace-nowrap">{format(new Date(r.created_at), "d MMM yyyy, HH:mm")}</TableCell>
                <TableCell>{r.customer_name}</TableCell>
                <TableCell className="font-mono text-xs">{r.bill_no || "—"}</TableCell>
                <TableCell className="text-sm">{MODE_LABEL[r.mode]}</TableCell>
                <TableCell className="text-sm">{r.account_name || "—"}</TableCell>
                <TableCell className="text-right font-mono font-medium">{money(r.amount)}</TableCell>
                <TableCell className="text-right">
                  {r.voided ? (
                    <span className="text-xs">Cancelled</span>
                  ) : r.bill_id ? (
                    <span className="text-xs text-muted-foreground">via bill</span>
                  ) : (
                    <Button size="sm" variant="ghost" disabled={voidR.isPending} onClick={() => voidR.mutate(r.id)} data-testid={`receipt-cancel-${r.id}`}>Cancel</Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
