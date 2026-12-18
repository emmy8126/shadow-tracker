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
import type { Fabric, FabricPurchaseCreate } from "@/lib/types";

export default function FabricPurchaseDialog({ trigger, defaultName = "" }: { trigger: ReactElement; defaultName?: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  const [meters, setMeters] = useState("");
  const [supplier, setSupplier] = useState("");

  const m = useMutation({
    mutationFn: (body: FabricPurchaseCreate) => apiPost<Fabric>("/fabrics/purchase", body),
    onSuccess: (f) => {
      toast.success(`Added ${meters} m of ${f.name}`, { description: `Now ${fmt(f.available_meters)} m in factory stock` });
      qc.invalidateQueries();
      setOpen(false);
      setName(defaultName);
      setMeters("");
      setSupplier("");
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const valid = name.trim().length > 0 && Number(meters) > 0;

  return (
    <Dialog open={open} onOpenChange={(o: boolean) => setOpen(o)}>
      <DialogTrigger render={trigger} />
      <DialogContent data-testid="fabric-purchase-dialog">
        <DialogHeader>
          <DialogTitle>Buy fabric</DialogTitle>
          <DialogDescription>Adds meters to the factory inventory. Same name adds to the existing roll stock.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) m.mutate({ name: name.trim(), meters: Number(meters), supplier: supplier.trim(), notes: "" });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="fabric-name">Fabric name</Label>
            <Input id="fabric-name" data-testid="fabric-name-input" placeholder="e.g. Shadow" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fabric-meters">Meters bought</Label>
            <Input id="fabric-meters" data-testid="fabric-meters-input" type="number" min="0" step="0.01" placeholder="500" value={meters} onChange={(e) => setMeters(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fabric-supplier">Supplier (optional)</Label>
            <Input id="fabric-supplier" data-testid="fabric-supplier-input" value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!valid || m.isPending} data-testid="fabric-purchase-submit">
              {m.isPending ? "Saving…" : "Add to factory stock"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
