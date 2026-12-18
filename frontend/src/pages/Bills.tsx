import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MODE_LABEL } from "@/components/PaymentFields";
import PdfButtons from "@/components/PdfButtons";
import ShopSettingsDialog from "@/components/dialogs/ShopSettingsDialog";
import { apiGet, apiPost } from "@/lib/api";
import { errorText, fmt, money } from "@/lib/departments";
import type { Bill } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Same item + rate shown as one line; production codes are never shown on bills. */
function mergeItems(items: Bill["items"]) {
  const m = new Map<string, { item_name: string; rate: number; quantity: number }>();
  for (const i of items) {
    const k = `${i.item_name}|${i.rate}`;
    const e = m.get(k) ?? { item_name: i.item_name, rate: i.rate, quantity: 0 };
    e.quantity += i.quantity;
    m.set(k, e);
  }
  return [...m.values()];
}

export default function BillsPage() {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const customerId = params.get("customer") ?? "";
  const [confirm, setConfirm] = useState("");
  const bills = useQuery({
    queryKey: ["bills", customerId],
    queryFn: () => apiGet<Bill[]>(`/bills${customerId ? `?customer_id=${customerId}` : ""}`),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => apiPost<Bill>(`/bills/${id}/cancel`, {}),
    onSuccess: (b) => {
      toast.success(`Bill ${b.bill_no} cancelled`, { description: `${fmt(b.total_pieces)} pcs back at the Shop` });
      qc.invalidateQueries();
      setConfirm("");
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const list = bills.data ?? [];
  const active = list.filter((b) => !b.cancelled);
  const custName = customerId ? list[0]?.customer_name : "";

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Shop</p>
          <h1 className="text-3xl font-bold tracking-tight">Bills{custName ? ` · ${custName}` : ""}</h1>
          <p className="text-sm text-muted-foreground">
            {fmt(active.length)} bills · {fmt(active.reduce((s, b) => s + b.total_pieces, 0))} pcs · {money(active.reduce((s, b) => s + b.total, 0))}
            {customerId && <> · <Link to="/bills" className="underline" data-testid="bills-show-all-link">show all</Link></>}
          </p>
        </div>
        <div className="flex gap-2">
          <ShopSettingsDialog />
          <Link to={`/bills/new${customerId ? `?customer=${customerId}` : ""}`} className={buttonVariants()} data-testid="bills-new-button">
            <Plus className="size-4" /> New bill
          </Link>
        </div>
      </div>

      <section className="rounded-xl border bg-card overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Bill</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Items</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Received</TableHead>
              <TableHead>How</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground py-10" data-testid="bills-empty">
                  {bills.isLoading ? "Loading…" : "No bills yet."}
                </TableCell>
              </TableRow>
            )}
            {list.map((b) => (
              <TableRow key={b.id} className={cn(b.cancelled && "opacity-50 line-through")} data-testid={`bill-list-row-${b.bill_no}`}>
                <TableCell className="font-mono font-medium">{b.bill_no}</TableCell>
                <TableCell className="font-mono text-xs whitespace-nowrap">{format(new Date(b.created_at), "d MMM yyyy, HH:mm")}</TableCell>
                <TableCell>
                  <Link to={`/bills?customer=${b.customer_id}`} className="hover:underline" data-testid={`bill-customer-link-${b.bill_no}`}>{b.customer_name}</Link>
                </TableCell>
                <TableCell className="text-sm">
                  {mergeItems(b.items).map((i, k) => (
                    <div key={k}>
                      {fmt(i.quantity)} pcs {i.item_name} <span className="text-muted-foreground font-mono text-xs">@ ₹{i.rate}</span>
                    </div>
                  ))}
                </TableCell>
                <TableCell className="text-right font-mono font-medium" data-testid={`bill-list-total-${b.bill_no}`}>{money(b.total)}</TableCell>
                <TableCell className="text-right font-mono" data-testid={`bill-list-received-${b.bill_no}`}>{money(b.received)}</TableCell>
                <TableCell className="text-sm whitespace-nowrap">
                  {b.received > 0 ? (
                    (b.paid_by.length ? b.paid_by : [{ mode: b.mode, account_name: b.account_name, amount: b.received }]).map((p, k) => (
                      <div key={k} data-testid={`bill-paidby-${b.bill_no}-${k}`}>
                        {MODE_LABEL[p.mode]} <span className="font-mono text-xs">{money(p.amount)}</span>
                        {p.account_name && p.mode !== "cash" && <div className="text-xs text-muted-foreground">{p.account_name}</div>}
                      </div>
                    ))
                  ) : (
                    <span className="text-muted-foreground">On credit</span>
                  )}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {!b.cancelled && confirm !== b.id && <PdfButtons path={`/bills/${b.id}/pdf`} name={`Bill-${b.bill_no}.pdf`} testid={`bill-${b.bill_no}`} />}
                  {b.cancelled ? (
                    <span className="text-xs">Cancelled</span>
                  ) : confirm === b.id ? (
                    <span className="inline-flex gap-1">
                      <Button size="sm" variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate(b.id)} data-testid={`bill-cancel-confirm-${b.bill_no}`}>Yes, cancel</Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirm("")} data-testid={`bill-cancel-keep-${b.bill_no}`}>Keep</Button>
                    </span>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => setConfirm(b.id)} data-testid={`bill-cancel-button-${b.bill_no}`}>Cancel</Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <p className="text-xs text-muted-foreground">Cancelling a bill puts its pieces back at the Shop and cancels the money received on it.</p>
    </div>
  );
}
