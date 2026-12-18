import { useState } from "react";
import type { ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiGet, apiPost } from "@/lib/api";
import { errorText, fmt, money } from "@/lib/departments";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Fabric, FabricPurchaseCreate, NextCode, Vendor, VendorCreate } from "@/lib/types";

export default function FabricPurchaseDialog({ trigger }: { trigger: ReactElement }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [meters, setMeters] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [newVendor, setNewVendor] = useState<string | null>(null);
  const [rate, setRate] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [batchTouched, setBatchTouched] = useState(false);

  const suggestion = useQuery({
    queryKey: ["next-batch-no", name.trim().toUpperCase()],
    queryFn: () => apiGet<NextCode>(`/fabrics/next-batch-no?name=${encodeURIComponent(name.trim())}`),
    enabled: open && name.trim().length > 0,
  });
  const shownBatch = batchTouched ? batchNo : (suggestion.data?.code ?? "");
  const vendors = useQuery({ queryKey: ["vendors"], queryFn: () => apiGet<Vendor[]>("/vendors"), enabled: open });
  const addVendor = useMutation({
    mutationFn: (body: VendorCreate) => apiPost<Vendor>("/vendors", body),
    onSuccess: (v) => {
      toast.success(`Vendor ${v.name} added`);
      qc.invalidateQueries({ queryKey: ["vendors"] });
      setVendorId(v.id);
      setNewVendor(null);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const value = (Number(rate) || 0) * (Number(meters) || 0);

  const m = useMutation({
    mutationFn: (body: FabricPurchaseCreate) => apiPost<Fabric>("/fabrics/purchase", body),
    onSuccess: (f) => {
      toast.success(`Batch ${f.batch_no} added`, { description: `${fmt(f.total_meters)} m of ${f.name} in factory stock` });
      qc.invalidateQueries();
      setOpen(false);
      setName("");
      setMeters("");
      setRate("");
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
            if (valid)
              m.mutate({
                name: name.trim(),
                meters: Number(meters),
                batch_no: shownBatch.trim(),
                vendor_id: vendorId,
                rate_per_meter: rate.trim() ? Number(rate) : null,
                notes: "",
              });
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
            <Label>Vendor</Label>
            {newVendor === null ? (
              <div className="flex gap-2">
                <Select value={vendorId} onValueChange={(v: string) => setVendorId(v)}>
                  <SelectTrigger className="w-full" data-testid="fabric-vendor-select">
                    <SelectValue>{(v) => (vendors.data ?? []).find((x) => x.id === v)?.name ?? "Choose vendor"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {(vendors.data ?? []).map((v) => (
                      <SelectItem key={v.id} value={v.id} data-testid={`fabric-vendor-option-${v.name.toLowerCase().replace(/\s+/g, "-")}`}>
                        {v.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button type="button" variant="outline" onClick={() => setNewVendor("")} data-testid="fabric-new-vendor-button">
                  + New
                </Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Input autoFocus placeholder="Vendor name" value={newVendor} onChange={(e) => setNewVendor(e.target.value)} data-testid="fabric-new-vendor-input" />
                <Button
                  type="button"
                  disabled={!newVendor.trim() || addVendor.isPending}
                  onClick={() => addVendor.mutate({ name: newVendor.trim() })}
                  data-testid="fabric-new-vendor-save"
                >
                  Add
                </Button>
                <Button type="button" variant="ghost" onClick={() => setNewVendor(null)} data-testid="fabric-new-vendor-cancel">
                  Cancel
                </Button>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fabric-rate">Rate per meter (optional)</Label>
            <div className="flex items-center gap-3">
              <Input id="fabric-rate" type="number" min="0" step="0.01" placeholder="₹" className="w-32 font-mono" value={rate} onChange={(e) => setRate(e.target.value)} data-testid="fabric-rate-input" />
              {value > 0 && <span className="text-sm text-muted-foreground" data-testid="fabric-value-preview">Value: {money(value)}</span>}
            </div>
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
