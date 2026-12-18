import { useState } from "react";
import type { ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiGet, apiPost } from "@/lib/api";
import { errorText, fmt } from "@/lib/departments";
import type { Fabric, FabricPurchaseCreate, NextCode } from "@/lib/types";

export default function FabricPurchaseDialog({ trigger }: { trigger: ReactElement }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [meters, setMeters] = useState("");
  const [supplier, setSupplier] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [batchTouched, setBatchTouched] = useState(false);

  const suggestion = useQuery({
    queryKey: ["next-batch-no", name.trim().toUpperCase()],
    queryFn: () => apiGet<NextCode>(`/fabrics/next-batch-no?name=${encodeURIComponent(name.trim())}`),
    enabled: open && name.trim().length > 0,
  });
  const shownBatch = batchTouched ? batchNo : (suggestion.data?.code ?? "");

  const m = useMutation({
    mutationFn: (body: FabricPurchaseCreate) => apiPost<Fabric>("/fabrics/purchase", body),
    onSuccess: (f) => {
      toast.success(`Batch ${f.batch_no} added`, { description: `${fmt(f.total_meters)} m of ${f.name} in factory stock` });
      qc.invalidateQueries();
      setOpen(false);
      setName("");
      setMeters("");
      setSupplier("");
      setBatchNo("");
      setBatchTouched(false);
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const valid = name.trim().length > 0 && Number(meters) > 0;

  return (
    <Dialog open={open} onOpenChange={(o: boolean) => setOpen(o)}>
      <DialogTrigger render={trigger} />
      <DialogContent data-testid="fabric-purchase-dialog">
        <DialogHeader>
          <DialogTitle>New fabric batch</DialogTitle>
          <DialogDescription>Every fabric arrival gets its own batch number. It stays with the pieces all the way to the shop.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) m.mutate({ name: name.trim(), meters: Number(meters), batch_no: shownBatch.trim(), supplier: supplier.trim(), notes: "" });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="fabric-name">Fabric name</Label>
            <Input id="fabric-name" data-testid="fabric-name-input" placeholder="e.g. Shadow" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="fabric-batch">Batch number</Label>
              <Input
                id="fabric-batch"
                data-testid="fabric-batch-input"
                className="font-mono uppercase"
                placeholder="Auto"
                value={shownBatch}
                onChange={(e) => {
                  setBatchTouched(true);
                  setBatchNo(e.target.value.toUpperCase());
                }}
              />
              <p className="text-[11px] text-muted-foreground">Suggested from the name — change it if you like.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fabric-meters">Meters</Label>
              <Input id="fabric-meters" data-testid="fabric-meters-input" type="number" min="0" step="0.01" placeholder="500" value={meters} onChange={(e) => setMeters(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fabric-supplier">Supplier (optional)</Label>
            <Input id="fabric-supplier" data-testid="fabric-supplier-input" value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!valid || m.isPending} data-testid="fabric-purchase-submit">
              {m.isPending ? "Saving…" : "Add batch"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
