import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { apiPost } from "@/lib/api";
import { DEPT_LABEL, errorText, fmt } from "@/lib/departments";
import type { Movement } from "@/lib/types";

function describe(m: Movement): string {
  if (m.type === "sale") return `${fmt(m.quantity)} pcs go back to the Shop and the sale is removed.`;
  if (m.type === "pieces") return `The piece count is removed and the lot goes back to "Cutting in progress".`;
  return `${fmt(m.quantity)} pcs go back from ${DEPT_LABEL[m.to_department ?? ""]} to ${DEPT_LABEL[m.from_department ?? ""]}.`;
}

export default function UndoButton({ m }: { m: Movement }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const undo = useMutation({
    mutationFn: () => apiPost<Movement>(`/movements/${m.id}/undo`),
    onSuccess: () => {
      toast.success("Entry undone");
      qc.invalidateQueries();
      setOpen(false);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <Dialog open={open} onOpenChange={(o: boolean) => setOpen(o)}>
      <DialogTrigger render={<Button variant="ghost" size="xs" data-testid={`undo-button-${m.id}`} />}>
        <Undo2 className="size-3.5" /> Undo
      </DialogTrigger>
      <DialogContent data-testid="undo-dialog">
        <DialogHeader>
          <DialogTitle>Undo this entry?</DialogTitle>
          <DialogDescription>
            <span className="font-mono">{m.to_code || m.from_code}</span> — {describe(m)}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" data-testid="undo-cancel-button" />}>Keep it</DialogClose>
          <Button variant="destructive" disabled={undo.isPending} onClick={() => undo.mutate()} data-testid="undo-confirm-button">
            {undo.isPending ? "Undoing…" : "Undo entry"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
