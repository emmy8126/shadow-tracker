import { useEffect, useMemo, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Printer, ArrowLeft } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { apiGet } from "@/lib/api";
import { DEPT_LABEL, fmt } from "@/lib/departments";
import type { Tag } from "@/lib/types";
import { cn } from "@/lib/utils";

const PER_PAGE = [1, 2, 4, 6, 8] as const;
type PerPage = (typeof PER_PAGE)[number];

function Field({ label, value, small }: { label: string; value: string; small: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[9px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className={cn("font-semibold truncate", small ? "text-[11px]" : "text-sm")}>{value || "—"}</div>
    </div>
  );
}

function TagCard({ t, i, small }: { t: Tag; i: number; small: boolean }) {
  return (
    <div className={cn("tag bg-white border-2 border-slate-900 rounded-md font-sans flex flex-col overflow-hidden h-full", small ? "p-2.5 gap-1.5" : "p-4 gap-3")} data-testid={`print-tag-${i}`}>
      <div className="flex items-center justify-between text-[9px] tracking-[0.2em] font-bold">
        <span>BUNDLE TAG</span>
        <span>{format(new Date(t.date), "dd MMM yyyy")}</span>
      </div>
      <div className={cn("border-y-2 border-dashed border-slate-300", small ? "py-1" : "py-2")}>
        <div className="text-[9px] uppercase tracking-wider text-slate-500">Full batch code</div>
        <div className={cn("font-mono font-bold break-all", small ? "text-base" : "text-2xl")} data-testid={`print-tag-code-${i}`}>{t.full_code}</div>
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[9px] uppercase tracking-wider text-slate-500">Item</div>
          <div className={cn("font-bold truncate", small ? "text-sm" : "text-lg")}>{t.item_name}</div>
        </div>
        <div className="text-right">
          <div className="text-[9px] uppercase tracking-wider text-slate-500">Pieces</div>
          <div className={cn("font-mono font-bold", small ? "text-xl" : "text-3xl")} data-testid={`print-tag-qty-${i}`}>{fmt(t.quantity)}</div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <Field small={small} label="Now at" value={DEPT_LABEL[t.department] ?? t.department} />
        <Field small={small} label="Fabric batch" value={`${t.batch_no} ${t.fabric_name}`} />
        <Field small={small} label="Cut no" value={`${t.cut_no}${t.cutter_name ? ` · ${t.cutter_name}` : ""}`} />
        <Field small={small} label="Fabricator" value={t.fab_code ? `${t.fab_code} · ${t.fab_name}` : ""} />
        <Field small={small} label="Cast" value={t.cast_code ? `${t.cast_code} · ${t.cast_name}` : ""} />
        <Field small={small} label="Sizes (lot)" value={t.sizes.map((s) => `${s.size}:${s.count}`).join(" ")} />
      </div>
      {t.notes && <div className="text-[10px] text-slate-600 truncate">Note: {t.notes}</div>}
      <div className="mt-auto grid grid-cols-2 gap-4 pt-3 text-[9px] text-slate-500">
        <div className="border-t border-slate-400 pt-1">Sent by</div>
        <div className="border-t border-slate-400 pt-1">Received by / count</div>
      </div>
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
    refetchInterval: false,
  });
  const tags = useMemo(() => (q.isError ? [] : (q.data ?? [])), [q.data, q.isError]);
  const [perPage, setPerPage] = useState<PerPage>(4);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  useEffect(() => setPicked(new Set(tags.map((_, i) => i))), [tags]);

  const chosen = tags.map((t, i) => ({ t, i })).filter((x) => picked.has(x.i));
  const pages: { t: Tag; i: number }[][] = [];
  for (let k = 0; k < chosen.length; k += perPage) pages.push(chosen.slice(k, k + perPage));
  const cols = perPage === 1 ? 1 : 2;
  const rows = Math.ceil(perPage / cols);
  const small = perPage >= 6;
  const toggle = (i: number) => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; });

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <style>{`@media print { @page { size: A4; margin: 8mm; } .sheet { height: 281mm; width: 194mm; break-after: page; box-shadow: none !important; margin: 0 !important; padding: 0 !important; } .sheet:last-child { break-after: auto; } }`}</style>
      <div className="print:hidden sticky top-0 z-10 bg-white border-b px-6 py-3 flex flex-wrap items-center gap-3">
        <Link to="/lots" className={buttonVariants({ variant: "ghost", size: "sm" })} data-testid="print-back-link">
          <ArrowLeft className="size-4" /> Back
        </Link>
        <span className="text-sm text-muted-foreground" data-testid="print-tag-count">
          {q.isPending ? "Loading tags…" : `${chosen.length} of ${tags.length} tags · ${pages.length} page${pages.length === 1 ? "" : "s"}`}
        </span>
        <div className="flex-1" />
        <span className="text-sm">Tags per page</span>
        <div className="inline-flex rounded-md border p-0.5" role="radiogroup">
          {PER_PAGE.map((n) => (
            <button
              key={n}
              role="radio"
              aria-checked={perPage === n}
              onClick={() => setPerPage(n)}
              className={cn("px-3 py-1 text-sm rounded transition-colors duration-150", perPage === n ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
              data-testid={`print-per-page-${n}`}
            >
              {n}
            </button>
          ))}
        </div>
        <Button onClick={() => window.print()} disabled={chosen.length === 0} data-testid="print-tags-button">
          <Printer className="size-4" /> Print
        </Button>
      </div>

      {tags.length > 1 && (
        <div className="print:hidden max-w-4xl mx-auto px-6 pt-5">
          <div className="rounded-lg border bg-white p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">Choose which tags to print</span>
              <span className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setPicked(new Set(tags.map((_, i) => i)))} data-testid="print-select-all">All</Button>
                <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())} data-testid="print-select-none">None</Button>
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {tags.map((t, i) => (
                <label key={i} className={cn("flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm cursor-pointer transition-colors duration-150", picked.has(i) ? "border-primary bg-primary/5" : "opacity-60")} data-testid={`print-pick-${i}`}>
                  <Checkbox checked={picked.has(i)} onCheckedChange={() => toggle(i)} data-testid={`print-pick-checkbox-${i}`} />
                  <span className="font-mono text-xs">{t.full_code}</span>
                  <span className="text-muted-foreground">{fmt(t.quantity)} pcs</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="p-6 print:p-0 flex flex-col items-center gap-6 print:gap-0">
        {pages.map((pg, p) => (
          <div
            key={p}
            className="sheet bg-white shadow-md p-[8mm] grid gap-[4mm] w-[210mm] aspect-[210/297] print:aspect-auto"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
            data-testid={`print-sheet-${p}`}
          >
            {pg.map(({ t, i }) => (
              <TagCard key={i} t={t} i={i} small={small} />
            ))}
          </div>
        ))}
        {q.isSuccess && tags.length === 0 && <p className="text-muted-foreground" data-testid="print-no-tags">No tags to print.</p>}
      </div>
    </div>
  );
}
