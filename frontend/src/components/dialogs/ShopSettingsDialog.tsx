import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiGet, apiPut } from "@/lib/api";
import { errorText } from "@/lib/departments";
import type { ShopSettings, ShopSettingsUpdate } from "@/lib/types";

const FIELDS: { key: keyof ShopSettings; label: string; placeholder: string }[] = [
  { key: "name", label: "Shop name", placeholder: "Copper X Clothing System" },
  { key: "address", label: "Address (optional)", placeholder: "Shop no., market, city" },
  { key: "phone", label: "Phone (optional)", placeholder: "98xxxxxxxx" },
  { key: "gstin", label: "GST number (optional)", placeholder: "" },
];

export default function ShopSettingsDialog() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ShopSettings>({ name: "", address: "", phone: "", gstin: "" });
  const shop = useQuery({ queryKey: ["shop-settings"], queryFn: () => apiGet<ShopSettings>("/shop-settings") });
  const m = useMutation({
    mutationFn: (body: ShopSettingsUpdate) => apiPut<ShopSettings>("/shop-settings", body),
    onSuccess: () => {
      toast.success("Bill header saved");
      qc.invalidateQueries({ queryKey: ["shop-settings"] });
      setOpen(false);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o && shop.data) setForm(shop.data);
      }}
    >
      <DialogTrigger render={<Button variant="outline" data-testid="shop-settings-button" />}>
        <Store className="size-4" /> Bill header
      </DialogTrigger>
      <DialogContent data-testid="shop-settings-dialog">
        <DialogHeader>
          <DialogTitle>Bill header</DialogTitle>
          <DialogDescription>Printed at the top of every bill and statement PDF.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (form.name.trim()) m.mutate(form);
          }}
        >
          {FIELDS.map((f) => (
            <div key={f.key} className="space-y-1.5">
              <Label htmlFor={`shop-${f.key}`}>{f.label}</Label>
              <Input id={`shop-${f.key}`} value={form[f.key]} placeholder={f.placeholder} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} data-testid={`shop-${f.key}-input`} />
            </div>
          ))}
          <DialogFooter>
            <Button type="submit" disabled={!form.name.trim() || m.isPending} data-testid="shop-settings-save-button">
              {m.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
