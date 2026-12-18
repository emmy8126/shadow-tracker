import { useState } from "react";
import type { ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet, apiPost } from "@/lib/api";
import { DEPARTMENTS, DEPT_LABEL, DEPT_STYLE, errorText, fmt, nextDept } from "@/lib/departments";
import type { Department, Lot, MoveCreate } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  trigger: ReactElement;
  lotId?: string;
  from?: Department;
}

function firstMovable(lot: Lot | undefined): Department | "" {
  if (!lot) return "";
  return DEPARTMENTS.find((d) => d !== "shop" && lot.stock[d] > 0) ?? "";
}

export default function MoveLotDialog({ trigger, lotId: presetLot, from: presetFrom }: Props) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [lotId, setLotId] = useState(presetLot ?? "");
  const [from, setFrom] = useState<Department | "">(presetFrom ?? "");
  const [qty, setQty] = useState("");
  const [notes, setNotes] = useState("");

  const lots = useQuery({ queryKey: ["lots"], queryFn: () => apiGet<Lot[]>("/lots"), enabled: open });
  const lot = lots.data?.find((l) => l.id === lotId);
  const src = from || firstMovable(lot);
  const dst = src ? nextDept(src) : null;
  const available = lot && src ? lot.stock[src] : 0;
  const n = Number(qty) || 0;

  const m = useMutation({
    mutationFn: (body: MoveCreate) => apiPost<Lot>(`/lots/${lotId}/move`, body),
    onSuccess: (l) => {
      toast.success(`${fmt(n)} pcs received at ${DEPT_LABEL[dst ?? ""]}`, {
        description: `${fmt(l.stock[src as Department])} pcs left at ${DEPT_LABEL[src]}`,
      });
      qc.invalidateQueries();
      setOpen(false);
      setQty("");
      setNotes("");
      if (!presetLot) setLotId("");
      if (!presetFrom) setFrom("");
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const valid = !!lot && !!src && !!dst && n > 0 && n <= available;
  const movableDepts = lot ? DEPARTMENTS.filter((d) => d !== "shop" && lot.stock[d] > 0) : [];

  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o && presetLot) setLotId(presetLot);
        if (o && presetFrom) setFrom(presetFrom);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent data-testid="move-lot-dialog" className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Move pieces to next department</DialogTitle>
          <DialogDescription>Enter how many pieces the next department received. Anything not received stays at the sending department.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) m.mutate({ from_department: src as Department, quantity: n, notes: notes.trim() });
          }}
        >
          <div className="space-y-1.5">
            <Label>Lot</Label>
            <Select
              value={lotId}
              onValueChange={(v: string) => {
                setLotId(v);
                setFrom("");
              }}
            >
              <SelectTrigger className="w-full" data-testid="move-lot-select">
                <SelectValue>
                  {(v) => {
                    const l = lots.data?.find((x) => x.id === v);
                    return l ? `${l.lot_number} · ${l.item_name}` : "Choose lot";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(lots.data ?? []).map((l) => (
                  <SelectItem key={l.id} value={l.id} data-testid={`move-lot-option-${l.lot_number}`}>
                    {l.lot_number} · {l.item_name} ({fmt(l.total_pieces)} pcs)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {lot && (
            <div className="space-y-1.5">
              <Label>From department</Label>
              {movableDepts.length === 0 ? (
                <p className="text-sm text-muted-foreground" data-testid="move-nothing-to-move">All pieces of this lot are at the Shop.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {movableDepts.map((d) => (
                    <button
                      type="button"
                      key={d}
                      data-testid={`move-from-${d}`}
                      onClick={() => setFrom(d)}
                      className={cn(
                        "rounded-md border px-3 py-2 text-left transition-colors duration-150",
                        src === d ? "border-blue-600 ring-2 ring-blue-600/20 bg-blue-50" : "hover:bg-slate-50",
                      )}
                    >
                      <div className="text-xs text-muted-foreground">{DEPT_LABEL[d]}</div>
                      <div className="font-mono font-semibold">{fmt(lot.stock[d])} pcs</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {lot && src && dst && (
            <>
              <div className="flex items-center gap-3 rounded-md bg-slate-50 border p-3">
                <span className={cn("rounded px-2 py-0.5 text-xs font-medium", DEPT_STYLE[src])}>{DEPT_LABEL[src]}</span>
                <ArrowRight className="size-4 text-muted-foreground" />
                <span className={cn("rounded px-2 py-0.5 text-xs font-medium", DEPT_STYLE[dst])}>{DEPT_LABEL[dst]}</span>
                <span className="ml-auto font-mono text-sm text-muted-foreground">{fmt(available)} pcs available</span>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="move-qty">Pieces received at {DEPT_LABEL[dst]}</Label>
                <div className="flex gap-2">
                  <Input id="move-qty" data-testid="move-quantity-input" type="number" min="1" max={available} className="font-mono" value={qty} onChange={(e) => setQty(e.target.value)} />
                  <Button type="button" variant="outline" data-testid="move-all-button" onClick={() => setQty(String(available))}>
                    All
                  </Button>
                </div>
                {n > available && <p className="text-xs text-rose-700">Only {fmt(available)} pcs available</p>}
              </div>
              {n > 0 && n <= available && (
                <div className={cn("rounded-md p-3 text-sm", available - n > 0 ? "bg-rose-50 text-rose-900" : "bg-green-50 text-green-900")} data-testid="move-remaining-preview">
                  {available - n > 0
                    ? `${fmt(available - n)} pcs will stay at ${DEPT_LABEL[src]}`
                    : `All pieces move — nothing left at ${DEPT_LABEL[src]}`}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="move-notes">Note (optional)</Label>
                <Input id="move-notes" data-testid="move-notes-input" placeholder="e.g. Challan no." value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </>
          )}
          <DialogFooter>
            <Button type="submit" disabled={!valid || m.isPending} data-testid="move-submit-button">
              {m.isPending ? "Saving…" : "Record movement"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
