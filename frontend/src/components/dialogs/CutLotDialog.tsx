import { useState } from "react";
import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet, apiPost } from "@/lib/api";
import { errorText, fmt } from "@/lib/departments";
import type { CutLotCreate, Fabric, Lot, Worker } from "@/lib/types";

export default function CutLotDialog({ trigger }: { trigger: ReactElement }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [cutterId, setCutterId] = useState("");
  const [itemName, setItemName] = useState("");
  const [meters, setMeters] = useState("");

  const fabrics = useQuery({ queryKey: ["fabrics"], queryFn: () => apiGet<Fabric[]>("/fabrics"), enabled: open });
  const workers = useQuery({ queryKey: ["workers"], queryFn: () => apiGet<Worker[]>("/workers"), enabled: open });
  const batches = (fabrics.data ?? []).filter((f) => f.available_meters > 0);
  const cutters = (workers.data ?? []).filter((w) => w.role === "cutting" && w.active);
  const batch = batches.find((f) => f.id === batchId);

  const m = useMutation({
    mutationFn: (body: CutLotCreate) => apiPost<Lot>("/lots", body),
    onSuccess: (lot) => {
      toast.success(`Cutting ${lot.cut_no} started`, { description: `${lot.batch_no} with ${lot.cutter_name} — enter pieces when done` });
      qc.invalidateQueries();
      setOpen(false);
      setBatchId("");
      setCutterId("");
      setItemName("");
      setMeters("");
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const valid = !!batch && !!cutterId && Number(meters) > 0 && Number(meters) <= batch.available_meters;

  return (
    <Dialog open={open} onOpenChange={(o: boolean) => setOpen(o)}>
      <DialogTrigger render={trigger} />
      <DialogContent data-testid="cut-lot-dialog" className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Send fabric for cutting</DialogTitle>
          <DialogDescription>The app gives the next cutting number (C-01, C-02…). You enter the pieces and sizes once cutting is done.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) m.mutate({ batch_id: batchId, cutter_id: cutterId, meters_used: Number(meters), item_name: itemName.trim(), notes: "" });
          }}
        >
          <div className="space-y-1.5">
            <Label>Fabric batch</Label>
            <Select value={batchId} onValueChange={(v: string) => setBatchId(v)}>
              <SelectTrigger className="w-full" data-testid="cut-batch-select">
                <SelectValue>
                  {(v) => {
                    const f = batches.find((x) => x.id === v);
                    return f ? `${f.batch_no} · ${f.name} — ${fmt(f.available_meters)} m` : "Choose batch";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {batches.map((f) => (
                  <SelectItem key={f.id} value={f.id} data-testid={`cut-batch-option-${f.batch_no}`}>
                    {f.batch_no} · {f.name} — {fmt(f.available_meters)} m left
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fabrics.isSuccess && batches.length === 0 && <p className="text-xs text-muted-foreground">No fabric left — add a fabric batch first.</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Who is cutting?</Label>
            <Select value={cutterId} onValueChange={(v: string) => setCutterId(v)}>
              <SelectTrigger className="w-full" data-testid="cut-cutter-select">
                <SelectValue>
                  {(v) => {
                    const w = cutters.find((x) => x.id === v);
                    return w ? `${w.name} (${w.code})` : "Choose cutter";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {cutters.map((w) => (
                  <SelectItem key={w.id} value={w.id} data-testid={`cut-cutter-option-${w.code}`}>
                    {w.name} ({w.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {workers.isSuccess && cutters.length === 0 && (
              <p className="text-xs text-muted-foreground">
                No cutting people yet —{" "}
                <Link to="/team" className="text-blue-700 underline" onClick={() => setOpen(false)} data-testid="cut-add-team-link">
                  add them in Team
                </Link>
                .
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cut-meters">Meters given</Label>
              <Input id="cut-meters" data-testid="cut-meters-input" type="number" min="0" step="0.01" value={meters} onChange={(e) => setMeters(e.target.value)} />
              {batch && Number(meters) > batch.available_meters && <p className="text-xs text-rose-700">Only {fmt(batch.available_meters)} m left</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cut-item">Item name (optional)</Label>
              <Input id="cut-item" data-testid="cut-item-input" placeholder={batch?.name ?? "Same as fabric"} value={itemName} onChange={(e) => setItemName(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!valid || m.isPending} data-testid="cut-lot-submit">
              {m.isPending ? "Saving…" : "Start cutting"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
