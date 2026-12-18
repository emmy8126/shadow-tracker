import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet } from "@/lib/api";
import type { MoneyAccount, PayMode, PaymentIn, Vendor } from "@/lib/types";
import { cn } from "@/lib/utils";

export const MODE_LABEL: Record<PayMode, string> = {
  upi: "UPI",
  cash: "Cash",
  bank: "Bank transfer",
  creditor: "Creditor's account",
};
const MODES: PayMode[] = ["upi", "cash", "bank", "creditor"];

export const emptyPayment = (): PaymentIn => ({ amount: 0, mode: "upi", account_id: "", vendor_id: "", notes: "" });

/** Returns an error message if the payment is incomplete, else "". */
export function paymentProblem(p: PaymentIn): string {
  if (p.amount <= 0) return "";
  if ((p.mode === "upi" || p.mode === "bank") && !p.account_id) return "Choose which account the money came into";
  if (p.mode === "creditor" && !p.vendor_id) return "Choose which creditor was paid";
  return "";
}

export default function PaymentFields({
  value,
  onChange,
  amountText,
  onAmountText,
  prefix,
}: {
  value: PaymentIn;
  onChange: (p: PaymentIn) => void;
  amountText: string;
  onAmountText: (t: string) => void;
  prefix: string;
}) {
  const accounts = useQuery({ queryKey: ["money-accounts"], queryFn: () => apiGet<MoneyAccount[]>("/money-accounts") });
  const vendors = useQuery({ queryKey: ["vendors"], queryFn: () => apiGet<Vendor[]>("/vendors") });
  const set = (patch: Partial<PaymentIn>) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-amount`}>Amount received (₹)</Label>
        <Input
          id={`${prefix}-amount`}
          type="number"
          min="0"
          step="0.01"
          placeholder="0"
          className="font-mono"
          value={amountText}
          onChange={(e) => {
            onAmountText(e.target.value);
            set({ amount: Number(e.target.value) || 0 });
          }}
          data-testid={`${prefix}-amount-input`}
        />
      </div>
      <div className="space-y-1.5">
        <Label>Received by</Label>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup">
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={value.mode === m}
              onClick={() => set({ mode: m })}
              className={cn(
                "rounded-md border px-3 py-2 text-sm text-left transition-colors duration-150",
                value.mode === m ? "border-primary bg-primary/10 text-primary font-medium" : "hover:bg-muted",
              )}
              data-testid={`${prefix}-mode-${m}`}
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
      </div>
      {(value.mode === "upi" || value.mode === "bank") && (
        <div className="space-y-1.5">
          <Label>Into which account</Label>
          <Select value={value.account_id} onValueChange={(v: string) => set({ account_id: v })}>
            <SelectTrigger className="w-full" data-testid={`${prefix}-account-select`}>
              <SelectValue>{(v) => accounts.data?.find((a) => a.id === v)?.name ?? "Choose account"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(accounts.data ?? []).map((a) => (
                <SelectItem key={a.id} value={a.id} data-testid={`${prefix}-account-option-${a.id}`}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {value.mode === "creditor" && (
        <div className="space-y-1.5">
          <Label>Which creditor was paid</Label>
          <Select value={value.vendor_id} onValueChange={(v: string) => set({ vendor_id: v })}>
            <SelectTrigger className="w-full" data-testid={`${prefix}-creditor-select`}>
              <SelectValue>{(v) => vendors.data?.find((a) => a.id === v)?.name ?? "Choose vendor"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(vendors.data ?? []).map((v) => (
                <SelectItem key={v.id} value={v.id} data-testid={`${prefix}-creditor-option-${v.name.toLowerCase().replace(/\s+/g, "-")}`}>
                  {v.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Also counts as a payment to this vendor, so you owe them less.</p>
        </div>
      )}
      {value.mode === "cash" && <p className="text-xs text-muted-foreground">Recorded as cash in hand.</p>}
    </div>
  );
}
