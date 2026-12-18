import { useState } from "react";
import type { ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet, apiPost } from "@/lib/api";
import { errorText, fmt } from "@/lib/departments";
import type { CutLotCreate, Fabric, Lot } from "@/lib/types";

const DEFAULT_SIZES = ["M", "L", "XL", "XXL"];

export default function CutLotDialog({ trigger }: { trigger: ReactElement }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [fabricId, setFabricId] = useState("");
  const [itemName, setItemName] = useState("");
  const [meters, setMeters] = useState("");
  const [sizes, setSizes] = useState(DEFAULT_SIZES.map((s) => ({ size: s, count: "" })));

  const fabrics = useQuery({ queryKey: ["fabrics"], queryFn: () => apiGet<Fabric[]>("/fabrics"), enabled: open });
  const fabric = fabrics.data?.find((f) => f.id === fabricId);
  const total = sizes.reduce((a, s) => a + (Number(s.count) || 0), 0);

  const reset = () => {
    setFabricId("");
    setItemName("");
    setMeters("");
    setSizes(DEFAULT_SIZES.map((s) => ({ size: s, count: "" })));
  };

  const m = useMutation({
    mutationFn: (body: CutLotCreate) => apiPost<Lot>("/lots", body),
    onSuccess: (lot) => {
      toast.success(`Lot ${lot.lot_number} created`, { description: `${fmt(lot.total_pieces)} pcs of ${lot.item_name} now at Cutting` });
      qc.invalidateQueries();
      setOpen(false);
      reset();
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const valid = !!fabric && Number(meters) > 0 && Number(meters) <= fabric.available_meters && total > 0;

  return (
    <Dialog open={open} onOpenChange={(o: boolean) => setOpen(o)}>
      <DialogTrigger render={trigger} />
      <DialogContent data-testid="cut-lot-dialog" className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cut a new lot</DialogTitle>
          <DialogDescription>Uses fabric meters from the factory and puts the pieces into the Cutting department.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            m.mutate({
              fabric_id: fabricId,
              item_name: itemName.trim(),
              meters_used: Number(meters),
              sizes: sizes.filter((s) => s.size.trim() && Number(s.count) > 0).map((s) => ({ size: s.size.trim(), count: Number(s.count) })),
              notes: "",
            });
          }}
        >
          <div className="space-y-1.5">
            <Label>Fabric</Label>
            <Select value={fabricId} onValueChange={(v: string) => setFabricId(v)}>
              <SelectTrigger className="w-full" data-testid="cut-fabric-select">
                <SelectValue>
                  {(v) => {
                    const f = fabrics.data?.find((x) => x.id === v);
                    return f ? `${f.name} — ${fmt(f.available_meters)} m available` : "Choose fabric";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(fabrics.data ?? []).map((f) => (
                  <SelectItem key={f.id} value={f.id} data-testid={`cut-fabric-option-${f.name.toLowerCase().replace(/\s+/g, "-")}`}>
                    {f.name} — {fmt(f.available_meters)} m available
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fabrics.data && fabrics.data.length === 0 && (
              <p className="text-xs text-muted-foreground">No fabric yet — buy fabric first.</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cut-meters">Meters used</Label>
              <Input id="cut-meters" data-testid="cut-meters-input" type="number" min="0" step="0.01" value={meters} onChange={(e) => setMeters(e.target.value)} />
              {fabric && Number(meters) > fabric.available_meters && (
                <p className="text-xs text-rose-700">Only {fmt(fabric.available_meters)} m available</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cut-item">Item name (optional)</Label>
              <Input id="cut-item" data-testid="cut-item-input" placeholder={fabric?.name ?? "Same as fabric"} value={itemName} onChange={(e) => setItemName(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Pieces by size</Label>
              <span className="font-mono text-sm" data-testid="cut-total-pieces">Total: {fmt(total)} pcs</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {sizes.map((s, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <Input
                    className="w-20 font-mono"
                    data-testid={`cut-size-label-${i}`}
                    value={s.size}
                    onChange={(e) => setSizes(sizes.map((x, j) => (j === i ? { ...x, size: e.target.value } : x)))}
                  />
                  <Input
                    type="number"
                    min="0"
                    placeholder="0"
                    className="font-mono"
                    data-testid={`cut-size-count-${i}`}
                    value={s.count}
                    onChange={(e) => setSizes(sizes.map((x, j) => (j === i ? { ...x, count: e.target.value } : x)))}
                  />
                  <Button type="button" variant="ghost" size="icon-sm" data-testid={`cut-size-remove-${i}`} onClick={() => setSizes(sizes.filter((_, j) => j !== i))} aria-label="Remove size">
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" data-testid="cut-add-size-button" onClick={() => setSizes([...sizes, { size: "", count: "" }])}>
              <Plus className="size-3.5" /> Add size
            </Button>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!valid || m.isPending} data-testid="cut-lot-submit">
              {m.isPending ? "Saving…" : `Create lot (${fmt(total)} pcs)`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
