import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet } from "@/lib/api";
import { money } from "@/lib/departments";
import type { MoneyAccount, PayMode, PaymentIn, Vendor } from "@/lib/types";

export const MODE_LABEL: Record<PayMode, string> = {
  upi: "UPI",
  cash: "Cash",
  bank: "Bank transfer",
  creditor: "Creditor's account",
};
const MODES: PayMode[] = ["upi", "cash", "bank", "creditor"];

export interface PartRow {
  amount: string;
  mode: PayMode;
  account_id: string;
  vendor_id: string;
}

export const newPart = (mode: PayMode = "upi", amount = ""): PartRow => ({ amount, mode, account_id: "", vendor_id: "" });
export const partsTotal = (rows: PartRow[]) => rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
export const toPayments = (rows: PartRow[]): PaymentIn[] =>
  rows
    .filter((r) => (Number(r.amount) || 0) > 0)
    .map((r) => ({ amount: Number(r.amount), mode: r.mode, account_id: r.account_id, vendor_id: r.vendor_id, notes: "" }));

/** Error text for the first incomplete part, else "". */
export function partsProblem(rows: PartRow[]): string {
  for (const r of rows) {
    if ((Number(r.amount) || 0) <= 0) continue;
    if ((r.mode === "upi" || r.mode === "bank") && !r.account_id) return `Choose which account the ${MODE_LABEL[r.mode]} money came into`;
    if (r.mode === "creditor" && !r.vendor_id) return "Choose which creditor was paid";
  }
  return "";
}

/** Money received, split across any mix of UPI / cash / bank / creditor's account. */
export default function SplitPayments({ rows, onChange, prefix }: { rows: PartRow[]; onChange: (r: PartRow[]) => void; prefix: string }) {
  const accounts = useQuery({ queryKey: ["money-accounts"], queryFn: () => apiGet<MoneyAccount[]>("/money-accounts") });
  const vendors = useQuery({ queryKey: ["vendors"], queryFn: () => apiGet<Vendor[]>("/vendors") });
  const set = (i: number, patch: Partial<PartRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const unusedMode = MODES.find((m) => !rows.some((r) => r.mode === m)) ?? "cash";

  return (
    <div className="space-y-2" data-testid={`${prefix}-parts`}>
      {rows.map((r, i) => (
        <div key={i} className="rounded-lg border p-3 space-y-2 bg-background" data-testid={`${prefix}-part-${i}`}>
          <div className="flex gap-2">
            <Input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              placeholder="₹ amount"
              className="font-mono h-12 text-xl md:text-xl font-semibold flex-1 min-w-0"
              value={r.amount}
              onChange={(e) => set(i, { amount: e.target.value })}
              data-testid={`${prefix}-part-${i}-amount`}
            />
            <Button type="button" variant="ghost" size="icon" className="h-12 w-10" disabled={rows.length === 1} onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove part" data-testid={`${prefix}-part-${i}-remove`}>
              <Trash2 className="size-4" />
            </Button>
          </div>
          <Select value={r.mode} onValueChange={(v: string) => set(i, { mode: v as PayMode })}>
            <SelectTrigger className="w-full h-10" data-testid={`${prefix}-part-${i}-mode`}>
              <SelectValue>{(v) => MODE_LABEL[v as PayMode]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {MODES.map((m) => (
                <SelectItem key={m} value={m} data-testid={`${prefix}-part-${i}-mode-${m}`}>
                  {MODE_LABEL[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {(r.mode === "upi" || r.mode === "bank") && (
            <Select value={r.account_id} onValueChange={(v: string) => set(i, { account_id: v })}>
              <SelectTrigger className="w-full h-10" data-testid={`${prefix}-part-${i}-account`}>
                <SelectValue>{(v) => accounts.data?.find((a) => a.id === v)?.name ?? "Into which account?"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(accounts.data ?? []).map((a) => (
                  <SelectItem key={a.id} value={a.id} data-testid={`${prefix}-part-${i}-account-${a.id}`}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {r.mode === "creditor" && (
            <Select value={r.vendor_id} onValueChange={(v: string) => set(i, { vendor_id: v })}>
              <SelectTrigger className="w-full h-10" data-testid={`${prefix}-part-${i}-creditor`}>
                <SelectValue>{(v) => vendors.data?.find((x) => x.id === v)?.name ?? "Which creditor was paid?"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(vendors.data ?? []).map((v) => (
                  <SelectItem key={v.id} value={v.id} data-testid={`${prefix}-part-${i}-creditor-${v.name.toLowerCase().replace(/\s+/g, "-")}`}>
                    {v.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      ))}
      <div className="flex items-center justify-between">
        <Button type="button" variant="outline" size="sm" disabled={rows.length >= 8} onClick={() => onChange([...rows, newPart(unusedMode)])} data-testid={`${prefix}-add-part`}>
          <Plus className="size-3.5" /> Add another way
        </Button>
        {rows.length > 1 && <span className="text-sm font-mono" data-testid={`${prefix}-parts-total`}>Total {money(partsTotal(rows))}</span>}
      </div>
      {rows.some((r) => r.mode === "creditor") && <p className="text-xs text-muted-foreground">Creditor's account also counts as your payment to that vendor.</p>}
    </div>
  );
}
