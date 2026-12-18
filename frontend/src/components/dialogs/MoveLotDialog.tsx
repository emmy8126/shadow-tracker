import { useState } from "react";
import type { ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet, apiPost } from "@/lib/api";
import { DEPT_LABEL, DEPT_STYLE, errorText, fmt, nextDept } from "@/lib/departments";
import type { MoveCreate, MoveResult, StockUnit, Worker } from "@/lib/types";
import { cn } from "@/lib/utils";

const unitLabel = (u: StockUnit) => `${u.full_code} · ${u.item_name} · ${DEPT_LABEL[u.department]} · ${fmt(u.quantity)} pcs`;

export default function MoveStockDialog({ trigger, unitId: presetUnit }: { trigger: ReactElement; unitId?: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unitId, setUnitId] = useState(presetUnit ?? "");
  const [workerId, setWorkerId] = useState("");
  const [qty, setQty] = useState("");
  const [notes, setNotes] = useState("");

  const units = useQuery({ queryKey: ["stock-units"], queryFn: () => apiGet<StockUnit[]>("/stock-units"), enabled: open });
  const workers = useQuery({ queryKey: ["workers"], queryFn: () => apiGet<Worker[]>("/workers"), enabled: open });
  const movable = (units.data ?? []).filter((u) => u.department !== "shop");
  const unit = movable.find((u) => u.id === unitId);
  const dst = unit ? nextDept(unit.department) : null;
  const needsWorker = dst === "fabrication" || dst === "cast";
  const people = (workers.data ?? []).filter((w) => w.role === dst && w.active);
  const worker = people.find((w) => w.id === workerId);
  const n = Number(qty) || 0;
  const available = unit?.quantity ?? 0;

  let newCode = unit?.full_code ?? "";
  if (unit && dst === "fabrication") newCode = [unit.batch_no, unit.cut_no, worker?.code ?? "F-?"].join("/");
  if (unit && dst === "cast") newCode = [unit.batch_no, unit.cut_no, unit.fab_code, worker?.code ?? "CA-?"].filter(Boolean).join("/");

  const m = useMutation({
    mutationFn: (body: MoveCreate) => apiPost<MoveResult>(`/stock-units/${unitId}/move`, body),
    onSuccess: ({ unit: u, movement_id }) => {
      toast.success(`${fmt(n)} pcs received at ${DEPT_LABEL[u.department]}`, {
        description: `Code ${u.full_code}`,
        action: { label: "Print tag", onClick: () => navigate(`/print/tags?movement=${movement_id}`) },
        duration: 8000,
      });
      qc.invalidateQueries();
      setOpen(false);
      setQty("");
      setNotes("");
      setWorkerId("");
      if (!presetUnit) setUnitId("");
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const valid = !!unit && !!dst && n > 0 && n <= available && (!needsWorker || !!worker);

  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o && presetUnit) setUnitId(presetUnit);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent data-testid="move-lot-dialog" className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Move pieces to next department</DialogTitle>
          <DialogDescription>Enter how many pieces were received. Anything not received stays where it is.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) m.mutate({ quantity: n, worker_id: workerId, notes: notes.trim() });
          }}
        >
          <div className="space-y-1.5">
            <Label>Pieces to move (batch code)</Label>
            <Select
              value={unitId}
              onValueChange={(v: string) => {
                setUnitId(v);
                setWorkerId("");
              }}
            >
              <SelectTrigger className="w-full" data-testid="move-unit-select">
                <SelectValue>
                  {(v) => {
                    const u = movable.find((x) => x.id === v);
                    return u ? unitLabel(u) : "Choose batch code";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {movable.map((u) => (
                  <SelectItem key={u.id} value={u.id} data-testid={`move-unit-option-${u.full_code.replace(/\//g, "_")}-${u.department}`}>
                    <span className="font-mono">{unitLabel(u)}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {units.isSuccess && movable.length === 0 && <p className="text-xs text-muted-foreground">Nothing to move yet.</p>}
          </div>

          {unit && dst && (
            <>
              <div className="flex items-center gap-3 rounded-md bg-slate-50 border p-3">
                <span className={cn("rounded px-2 py-0.5 text-xs font-medium", DEPT_STYLE[unit.department])}>{DEPT_LABEL[unit.department]}</span>
                <ArrowRight className="size-4 text-muted-foreground" />
                <span className={cn("rounded px-2 py-0.5 text-xs font-medium", DEPT_STYLE[dst])}>{DEPT_LABEL[dst]}</span>
                <span className="ml-auto font-mono text-sm text-muted-foreground">{fmt(available)} pcs available</span>
              </div>

              {needsWorker && (
                <div className="space-y-1.5">
                  <Label>{dst === "fabrication" ? "Which fabricator gets these pieces?" : "Which cast unit gets these pieces?"}</Label>
                  <Select value={workerId} onValueChange={(v: string) => setWorkerId(v)}>
                    <SelectTrigger className="w-full" data-testid="move-worker-select">
                      <SelectValue>
                        {(v) => {
                          const w = people.find((x) => x.id === v);
                          return w ? `${w.code} · ${w.name}` : "Choose person";
                        }}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {people.map((w) => (
                        <SelectItem key={w.id} value={w.id} data-testid={`move-worker-option-${w.code}`}>
                          {w.code} · {w.name} ({fmt(w.current_pieces)} pcs with them)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {workers.isSuccess && people.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      No {DEPT_LABEL[dst].toLowerCase()} people yet —{" "}
                      <Link to="/team" className="text-blue-700 underline" onClick={() => setOpen(false)} data-testid="move-add-team-link">
                        add them in Team
                      </Link>
                      .
                    </p>
                  )}
                </div>
              )}

              <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
                <span className="text-blue-900">New full batch code: </span>
                <span className="font-mono font-semibold text-blue-900" data-testid="move-new-code-preview">{newCode}</span>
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
                  {available - n > 0 ? `${fmt(available - n)} pcs will stay at ${DEPT_LABEL[unit.department]}` : `All pieces move — nothing left at ${DEPT_LABEL[unit.department]}`}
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
