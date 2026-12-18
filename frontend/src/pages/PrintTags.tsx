import { useSearchParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Printer, ArrowLeft } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { DEPT_LABEL, fmt } from "@/lib/departments";
import type { Tag } from "@/lib/types";

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="text-sm font-semibold">{value || "—"}</div>
    </div>
  );
}

export default function PrintTagsPage() {
  const [params] = useSearchParams();
  const movement = params.get("movement") ?? "";
  const units = params.get("units") ?? "";
  const q = useQuery({
    queryKey: ["tags", movement, units],
    queryFn: () => apiGet<Tag[]>(`/tags?movement_id=${encodeURIComponent(movement)}&unit_ids=${encodeURIComponent(units)}`),
  });
  const tags = q.isError ? [] : (q.data ?? []);

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <style>{`@media print { @page { size: A4; margin: 10mm; } .tag { break-inside: avoid; } }`}</style>
      <div className="print:hidden sticky top-0 bg-white border-b px-6 py-3 flex items-center gap-3">
        <Link to="/lots" className={buttonVariants({ variant: "ghost", size: "sm" })} data-testid="print-back-link">
          <ArrowLeft className="size-4" /> Back
        </Link>
        <span className="text-sm text-muted-foreground flex-1" data-testid="print-tag-count">
          {q.isPending ? "Loading tags…" : `${tags.length} tag${tags.length === 1 ? "" : "s"} ready`}
        </span>
        <Button onClick={() => window.print()} disabled={tags.length === 0} data-testid="print-tags-button">
          <Printer className="size-4" /> Print
        </Button>
      </div>
      <div className="p-6 print:p-0 grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4 max-w-4xl mx-auto">
        {tags.map((t, i) => (
          <div key={i} className="tag bg-white border-2 border-slate-900 rounded-md p-4 space-y-3 font-sans" data-testid={`print-tag-${i}`}>
            <div className="flex items-center justify-between text-[10px] tracking-[0.2em] font-bold">
              <span>SHADOW TRACKER · BUNDLE TAG</span>
              <span>{format(new Date(t.date), "dd MMM yyyy")}</span>
            </div>
            <div className="border-y-2 border-dashed border-slate-300 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Full batch code</div>
              <div className="font-mono text-2xl font-bold break-all" data-testid={`print-tag-code-${i}`}>{t.full_code}</div>
            </div>
            <div className="flex items-end justify-between gap-4">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Item</div>
                <div className="text-lg font-bold">{t.item_name}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Pieces</div>
                <div className="font-mono text-3xl font-bold" data-testid={`print-tag-qty-${i}`}>{fmt(t.quantity)}</div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Now at" value={DEPT_LABEL[t.department] ?? t.department} />
              <Field label="Fabric batch" value={`${t.batch_no} ${t.fabric_name}`} />
              <Field label="Cut no" value={`${t.cut_no}${t.cutter_name ? ` · ${t.cutter_name}` : ""}`} />
              <Field label="Fabricator" value={t.fab_code ? `${t.fab_code} · ${t.fab_name}` : ""} />
              <Field label="Cast" value={t.cast_code ? `${t.cast_code} · ${t.cast_name}` : ""} />
              <Field label="Sizes (lot)" value={t.sizes.map((s) => `${s.size}:${s.count}`).join(" ")} />
            </div>
            {t.notes && <div className="text-xs text-slate-600">Note: {t.notes}</div>}
            <div className="grid grid-cols-2 gap-4 pt-4 text-[10px] text-slate-500">
              <div className="border-t border-slate-400 pt-1">Sent by</div>
              <div className="border-t border-slate-400 pt-1">Received by / count</div>
            </div>
          </div>
        ))}
        {q.isSuccess && tags.length === 0 && <p className="text-muted-foreground" data-testid="print-no-tags">No tags to print.</p>}
      </div>
    </div>
  );
}
