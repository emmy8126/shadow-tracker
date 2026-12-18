import { useState } from "react";
import type { ReactElement } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";
import { errorText, fmt } from "@/lib/departments";
import type { Lot, PiecesCreate } from "@/lib/types";

const DEFAULT_SIZES = ["M", "L", "XL", "XXL"];

export default function EnterPiecesDialog({ trigger, lot }: { trigger: ReactElement; lot: Lot }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [sizes, setSizes] = useState(DEFAULT_SIZES.map((s) => ({ size: s, count: "" })));
  const total = sizes.reduce((a, s) => a + (Number(s.count) || 0), 0);

  const m = useMutation({
    mutationFn: (body: PiecesCreate) => apiPost<Lot>(`/lots/${lot.id}/pieces`, body),
    onSuccess: (l) => {
      toast.success(`${fmt(l.total_pieces)} pcs cut in ${l.cut_no}`, { description: `Code ${l.batch_no}/${l.cut_no} now at Cutting` });
      qc.invalidateQueries();
      setOpen(false);
    },
    onError: (e) => toast.error(errorText(e)),
  });

  return (
    <Dialog open={open} onOpenChange={(o: boolean) => setOpen(o)}>
      <DialogTrigger render={trigger} />
      <DialogContent data-testid="enter-pieces-dialog" className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            Pieces cut · <span className="font-mono">{lot.batch_no}/{lot.cut_no}</span>
          </DialogTitle>
          <DialogDescription>
            {fmt(lot.meters_used)} m of {lot.fabric_name} cut by {lot.cutter_name || "—"}. Enter the count for each size.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (total > 0)
              m.mutate({ sizes: sizes.filter((s) => s.size.trim() && Number(s.count) > 0).map((s) => ({ size: s.size.trim(), count: Number(s.count) })) });
          }}
        >
          <div className="flex items-center justify-between">
            <Label>Pieces by size</Label>
            <span className="font-mono text-sm" data-testid="pieces-total">Total: {fmt(total)} pcs</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {sizes.map((s, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <Input className="w-20 font-mono" data-testid={`pieces-size-label-${i}`} value={s.size} onChange={(e) => setSizes(sizes.map((x, j) => (j === i ? { ...x, size: e.target.value } : x)))} />
                <Input type="number" min="0" placeholder="0" className="font-mono" data-testid={`pieces-size-count-${i}`} value={s.count} onChange={(e) => setSizes(sizes.map((x, j) => (j === i ? { ...x, count: e.target.value } : x)))} />
                <Button type="button" variant="ghost" size="icon-sm" data-testid={`pieces-size-remove-${i}`} onClick={() => setSizes(sizes.filter((_, j) => j !== i))} aria-label="Remove size">
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" data-testid="pieces-add-size-button" onClick={() => setSizes([...sizes, { size: "", count: "" }])}>
            <Plus className="size-3.5" /> Add size
          </Button>
          <DialogFooter>
            <Button type="submit" disabled={total <= 0 || m.isPending} data-testid="pieces-submit">
              {m.isPending ? "Saving…" : `Save ${fmt(total)} pcs`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
