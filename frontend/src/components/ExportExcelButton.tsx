import { useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiDownload } from "@/lib/api";
import { errorText } from "@/lib/departments";

export default function ExportExcelButton({ testid = "export-excel-button", variant = "outline" }: { testid?: string; variant?: "outline" | "default" }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant={variant}
      data-testid={testid}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await apiDownload("/reports/export.xlsx", "shadow-tracker.xlsx");
          toast.success("Excel file downloaded");
        } catch (e) {
          toast.error(errorText(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <FileSpreadsheet className="size-4" />
      {busy ? "Preparing…" : "Download Excel"}
    </Button>
  );
}
