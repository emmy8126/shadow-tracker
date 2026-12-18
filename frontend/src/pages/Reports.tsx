import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Mail, Send, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import ExportExcelButton from "@/components/ExportExcelButton";
import WorkerReport from "@/components/WorkerReport";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { errorText } from "@/lib/departments";
import type { SendSummaryResult, SummarySettings, SummarySettingsUpdate } from "@/lib/types";

function fmtTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${suffix}`;
}

export default function ReportsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["summary-settings"], queryFn: () => apiGet<SummarySettings>("/reports/summary-settings") });
  const s = q.isError ? undefined : q.data;

  const toggle = useMutation({
    mutationFn: (body: SummarySettingsUpdate) => apiPut<SummarySettings>("/reports/summary-settings", body),
    onSuccess: (r) => {
      toast.success(`Saved — summary ${r.enabled ? "on" : "off"}, overdue after ${r.overdue_days} days`);
      qc.invalidateQueries({ queryKey: ["summary-settings"] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const [days, setDays] = useState<string | null>(null);
  const shownDays = days ?? String(s?.overdue_days ?? 7);
  const sendNow = useMutation({
    mutationFn: () => apiPost<SendSummaryResult>("/reports/send-summary-now"),
    onSuccess: (r) => {
      toast.success(`Summary sent to ${r.recipient}`);
      qc.invalidateQueries({ queryKey: ["summary-settings"] });
    },
    onError: (e) => toast.error(errorText(e)),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Reports</p>
        <h1 className="text-3xl font-extrabold tracking-tight mt-1">Summaries &amp; exports</h1>
      </div>

      <WorkerReport />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-lg border bg-white p-6 space-y-5 animate-rise" data-testid="daily-summary-card">
          <div className="flex items-start gap-3">
            <div className="size-10 rounded-md bg-blue-50 text-blue-700 grid place-items-center">
              <Mail className="size-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Daily summary email</h2>
              <p className="text-sm text-muted-foreground">
                Every day at {s ? fmtTime(s.send_time) : "8:00 PM"} ({s?.timezone ?? "Asia/Kolkata"}): pieces moved today and stock left in each department.
              </p>
            </div>
          </div>

          <div className="rounded-md border bg-slate-50 px-4 py-3 text-sm space-y-1">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Sent to</span>
              <span className="font-medium truncate" data-testid="summary-recipient">{s?.recipient || "—"}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Last sent</span>
              <span className="font-mono" data-testid="summary-last-sent">{s?.last_sent_date ?? "Not yet"}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Checkbox
              id="summary-enabled"
              data-testid="summary-enabled-checkbox"
              checked={s?.enabled ?? false}
              disabled={!s || toggle.isPending}
              onCheckedChange={(v: boolean) => toggle.mutate({ enabled: v })}
            />
            <Label htmlFor="summary-enabled">Send me the summary every evening</Label>
          </div>

          <div className="rounded-md border border-rose-200 bg-rose-50/50 p-3 space-y-2">
            <Label htmlFor="overdue-days" className="text-rose-900">Overdue alert</Label>
            <div className="flex items-center gap-2 text-sm">
              <span>Warn me in the email when a fabricator or cast unit keeps pieces longer than</span>
              <Input
                id="overdue-days"
                type="number"
                min="1"
                max="365"
                className="w-20 font-mono bg-white"
                value={shownDays}
                onChange={(e) => setDays(e.target.value)}
                data-testid="overdue-days-input"
              />
              <span>days</span>
              <Button
                size="sm"
                variant="outline"
                disabled={!s || toggle.isPending || !(Number(shownDays) >= 1 && Number(shownDays) <= 365) || Number(shownDays) === s?.overdue_days}
                onClick={() =>
                  toggle.mutate(
                    { overdue_days: Number(shownDays) },
                    {
                      onSuccess: () => {
                        setDays(null);
                        qc.invalidateQueries({ queryKey: ["worker-report"] });
                      },
                    },
                  )
                }
                data-testid="overdue-days-save-button"
              >
                Save
              </Button>
            </div>
          </div>

          <Button data-testid="send-summary-now-button" disabled={!s || sendNow.isPending} onClick={() => sendNow.mutate()}>
            <Send className="size-4" />
            {sendNow.isPending ? "Sending…" : "Send today's summary now"}
          </Button>
        </section>

        <section className="rounded-lg border bg-white p-6 space-y-5 animate-rise" data-testid="excel-export-card">
          <div className="flex items-start gap-3">
            <div className="size-10 rounded-md bg-green-50 text-green-700 grid place-items-center">
              <FileSpreadsheet className="size-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Excel export</h2>
              <p className="text-sm text-muted-foreground">One spreadsheet with five sheets:</p>
            </div>
          </div>
          <ul className="text-sm space-y-1.5 list-disc pl-5">
            <li><strong>Department Stock</strong> — pieces of each item in every department</li>
            <li><strong>Lots</strong> — every lot with sizes and where its pieces sit</li>
            <li><strong>Batch Codes</strong> — every full batch code, where it is and who has it</li>
            <li><strong>Fabric</strong> — meters bought, used and available</li>
            <li><strong>Movement History</strong> — every purchase, cut, move, sale and undo</li>
          </ul>
          <ExportExcelButton variant="default" testid="reports-export-excel-button" />
        </section>
      </div>
    </div>
  );
}
