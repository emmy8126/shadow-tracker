import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import MovementTable from "@/components/MovementTable";
import ExportExcelButton from "@/components/ExportExcelButton";
import { apiGet } from "@/lib/api";
import type { Lot, Movement } from "@/lib/types";

export default function HistoryPage() {
  const [lotId, setLotId] = useState("all");
  const lots = useQuery({ queryKey: ["lots"], queryFn: () => apiGet<Lot[]>("/lots") });
  const moves = useQuery({
    queryKey: ["movements", lotId],
    queryFn: () => apiGet<Movement[]>(lotId === "all" ? "/movements" : `/movements?lot_id=${encodeURIComponent(lotId)}`),
  });
  const rows = moves.isError ? [] : (moves.data ?? []);
  const lotList = lots.isError ? [] : (lots.data ?? []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Audit log</p>
          <h1 className="text-3xl font-extrabold tracking-tight mt-1">Movement history</h1>
        </div>
        <div className="flex items-center gap-2">
        <ExportExcelButton testid="history-export-excel-button" />
        <div className="w-64">
          <Select value={lotId} onValueChange={(v: string) => setLotId(v)}>
            <SelectTrigger className="w-full bg-white" data-testid="history-lot-filter">
              <SelectValue>
                {(v) => {
                  if (v === "all") return "All lots & fabric";
                  const l = lotList.find((x) => x.id === v);
                  return l ? `${l.batch_no}/${l.cut_no} · ${l.item_name}` : "All lots & fabric";
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" data-testid="history-filter-all">All lots &amp; fabric</SelectItem>
              {lotList.map((l) => (
                <SelectItem key={l.id} value={l.id} data-testid={`history-filter-${l.cut_no}`}>
                  {l.batch_no}/{l.cut_no} · {l.item_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        </div>
      </div>
      <section className="rounded-lg border bg-white">
        <MovementTable rows={rows} loading={moves.isPending} />
      </section>
    </div>
  );
}
