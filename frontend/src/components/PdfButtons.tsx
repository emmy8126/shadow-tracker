import { useState } from "react";
import { toast } from "sonner";
import { Download, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiBlob, apiDownload } from "@/lib/api";
import { errorText } from "@/lib/departments";

const canShareFiles = () =>
  typeof navigator !== "undefined" &&
  !!navigator.canShare &&
  navigator.canShare({ files: [new File([""], "x.pdf", { type: "application/pdf" })] });

/** "PDF" saves the file on this device; "Share" (phones) opens the share sheet so it can go straight to WhatsApp. */
export default function PdfButtons({ path, name, testid, size = "sm" }: { path: string; name: string; testid: string; size?: "sm" | "default" }) {
  const [busy, setBusy] = useState<"" | "save" | "share">("");
  const run = async (kind: "save" | "share") => {
    setBusy(kind);
    try {
      if (kind === "save") {
        await apiDownload(path, name);
        toast.success("PDF saved to this device");
      } else {
        const { blob, name: fileName } = await apiBlob(path, name);
        await navigator.share({ files: [new File([blob], fileName, { type: "application/pdf" })], title: fileName });
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast.error(errorText(e));
    } finally {
      setBusy("");
    }
  };
  return (
    <span className="inline-flex gap-1">
      <Button size={size} variant="outline" disabled={!!busy} onClick={() => run("save")} data-testid={`${testid}-pdf-button`}>
        <Download className="size-3.5" /> {busy === "save" ? "…" : "PDF"}
      </Button>
      {canShareFiles() && (
        <Button size={size} variant="outline" disabled={!!busy} onClick={() => run("share")} data-testid={`${testid}-share-button`}>
          <Share2 className="size-3.5" /> {busy === "share" ? "…" : "Share"}
        </Button>
      )}
    </span>
  );
}
