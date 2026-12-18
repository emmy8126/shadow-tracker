import { useState } from "react";
import type { ReactElement } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";
import { errorText, fmt } from "@/lib/departments";
import type { SellCreate, StockUnit } from "@/lib/types";

export default function SellDialog({ trigger, unit }: { trigger: ReactElement; unit: StockUnit }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState("");
  const [notes, setNotes] = useState("");
  const n = Number(qty) || 0;

  const m = useMutation({
    mutationFn: (body: SellCreate) => apiPost<StockUnit>(`/stock-units/${unit.id}/sell`, body),
    onSuccess: (u) => {
      toast.success(`${fmt(n)} pcs sold`, { description: `${fmt(u.quantity)} pcs of ${u.full_code} left at the Shop` });
      qc.invalidateQueries();
      setOpen(false);
      setQty("");
      setNotes("");
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const valid = n > 0 && n <= unit.quantity;

  return (
    <Dialog open={open} onOpenChange={(o: boolean) => setOpen(o)}>
      <DialogTrigger render={trigger} />
      <DialogContent data-testid="sell-dialog">
        <DialogHeader>
          <DialogTitle>Record sale · <span className="font-mono">{unit.full_code}</span></DialogTitle>
          <DialogDescription>
            {unit.item_name} — {fmt(unit.quantity)} pcs at the Shop.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) m.mutate({ quantity: n, notes: notes.trim() });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="sell-qty">Pieces sold</Label>
            <div className="flex gap-2">
              <Input id="sell-qty" type="number" min="1" max={unit.quantity} className="font-mono" value={qty} onChange={(e) => setQty(e.target.value)} data-testid="sell-quantity-input" />
              <Button type="button" variant="outline" onClick={() => setQty(String(unit.quantity))} data-testid="sell-all-button">All</Button>
            </div>
            {n > unit.quantity && <p className="text-xs text-rose-700">Only {fmt(unit.quantity)} pcs at the Shop</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sell-notes">Note (optional)</Label>
            <Input id="sell-notes" placeholder="e.g. Bill no." value={notes} onChange={(e) => setNotes(e.target.value)} data-testid="sell-notes-input" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!valid || m.isPending} data-testid="sell-submit-button">
              {m.isPending ? "Saving…" : "Record sale"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
