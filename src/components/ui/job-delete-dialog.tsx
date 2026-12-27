import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { useAuth } from "../../../services/AuthProvider";
import { deleteJob, getJobDeletePreview } from "../../../services/api";
import { formatCurrency, formatDate, ServiceInvoiceStatusMap } from "../../../services/utils";

/**
 * Deleting one job (owner, 27 Dec 2026): it goes with everything tied to it.
 *
 * Its worker rates go, and its lines come off every service invoice; each
 * invoice keeps its other lines, turns Draft when none is left, and keeps
 * its payments. The cost those lines added comes off stock. The dialog lists
 * all of it from the server, and when the job is on invoices Delete stays
 * off until its name is typed, as when deleting a person or a location.
 */
export default function JobDeleteDialog({
  jobId,
  open,
  setOpen,
  onDeleted,
}: {
  jobId: number | string | null;
  open: boolean;
  setOpen: (open: boolean) => void;
  onDeleted: () => void;
}) {
  const { token } = useAuth();
  const [preview, setPreview] = useState(null);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open || !jobId) return;
    setTyped("");
    setPreview(null);
    const load = async () => {
      try {
        const result = await getJobDeletePreview(token, jobId);
        if (result.ok) {
          setPreview(result.data);
        } else {
          toast.error(result.error || "Failed to load what the job is on.");
          setOpen(false);
        }
      } catch (error) {
        console.log("Error loading job delete preview:", error);
        toast.error("Failed to load what the job is on.");
        setOpen(false);
      }
    };
    load();
  }, [open, jobId, token]);

  const name = preview?.name || "";
  const invoices = preview?.invoices || [];
  const stockRows = preview?.stock_rows || [];
  const needsName = !!preview?.needs_name;
  // The same rule as the server: case and surrounding spaces do not matter.
  const matches = typed.trim() !== "" && typed.trim().toLowerCase() === name.trim().toLowerCase();
  const drafts = invoices.filter((invoice) => invoice.becomes_draft).length;

  const onDelete = async () => {
    setDeleting(true);
    try {
      const result = await deleteJob(token, jobId, needsName ? typed : null);
      if (result.ok) {
        toast.success(`${name} deleted.`);
        setOpen(false);
        onDeleted();
      } else if (result.error) {
        toast.error(result.error);
      }
    } catch (error) {
      console.log("Error deleting job:", error);
      toast.error("Failed to delete the job.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg grid-cols-[minmax(0,1fr)]">
        <DialogHeader>
          <DialogTitle>Delete {name || "job"}?</DialogTitle>
          <DialogDescription>
            {needsName
              ? "This job is on service invoices. Deleting it deletes everything tied to it. It cannot be undone."
              : "This job is on no service invoice. It cannot be undone."}
          </DialogDescription>
        </DialogHeader>

        {!preview ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Spinner size={16} /> Working out what the job is on…
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <p>
              {preview.rates > 0
                ? `Its ${preview.rates} worker rate${preview.rates === 1 ? "" : "s"} ${preview.rates === 1 ? "is" : "are"} deleted.`
                : "It has no worker rates."}
            </p>

            {invoices.length > 0 && (
              <div>
                <h3 className="mb-2 font-medium">Its lines come off these invoices</h3>
                <ul className="max-h-56 divide-y overflow-y-auto rounded-md border">
                  {invoices.map((invoice) => (
                    <li key={invoice.id} className="flex items-center justify-between gap-4 px-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate">
                          {invoice.invoice_number || `#${invoice.id}`} · {formatDate(invoice.date_issued)}
                          {invoice.worker ? ` · ${invoice.worker}` : ""}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {ServiceInvoiceStatusMap[invoice.status] || invoice.status}
                          {invoice.becomes_draft ? " · becomes Draft" : ""}
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums text-muted-foreground">
                        <div>{formatCurrency(invoice.amount)}</div>
                        <div className="text-xs">{invoice.lines} line{invoice.lines === 1 ? "" : "s"}</div>
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-muted-foreground">
                  Each invoice keeps its other lines and its payments.
                  {drafts > 0
                    ? ` ${drafts} invoice${drafts === 1 ? " has" : "s have"} no line left and become${drafts === 1 ? "s" : ""} Draft; ${drafts === 1 ? "its" : "their"} payments stay on the worker's khaata as paid in advance.`
                    : ""}
                </p>
              </div>
            )}

            {stockRows.length > 0 && (
              <div>
                <h3 className="mb-2 font-medium">The cost comes off these stock rows</h3>
                <ul className="max-h-40 divide-y overflow-y-auto rounded-md border">
                  {stockRows.map((row) => (
                    <li key={row.id} className="flex items-center justify-between gap-4 px-3 py-2">
                      <span className="min-w-0 truncate">{row.name}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {formatCurrency(row.cost_added)} off its value
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {needsName && (
              <div className="space-y-1">
                <Label htmlFor="confirm-job-name">
                  Type <span className="font-semibold">{name}</span> to confirm
                </Label>
                <Input
                  id="confirm-job-name"
                  autoComplete="off"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                />
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={!preview || (needsName && !matches) || deleting}
            onClick={onDelete}
          >
            {deleting ? <Spinner size={16} /> : null}
            <span>Delete {name}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
