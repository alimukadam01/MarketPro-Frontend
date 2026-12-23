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
import { Spinner } from "@/components/ui/spinner";
import { useAuth } from "../../../services/AuthProvider";
import { deleteWithStock, getStockDeletePreview } from "../../../services/api";

type Kind = "sales" | "purchases" | "returns";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

// What each list's delete says (plans/stock-count-fixes.md 5.6).
const TEXT: Record<Kind, {
  title: (n: number) => string;
  records: (n: number) => string;
  moves: string;
  box: string;
  boxNote: string;
  done: (n: number, kept: boolean) => string;
}> = {
  sales: {
    title: (n) => `Delete ${plural(n, "sales invoice", "sales invoices")}?`,
    records: (n) => plural(n, "invoice", "invoices"),
    moves: "The items will be restocked. Cancelled invoices, and items counted after the invoice was issued, restock nothing.",
    box: "Do not restock",
    boxNote: "Stock stays as it is. A stock adjustment is recorded today, at cost, in each item's history.",
    done: (n, kept) => `${plural(n, "invoice", "invoices")} deleted, ${kept ? "stock left as it was" : "items restocked"}.`,
  },
  purchases: {
    title: (n) => `Delete ${plural(n, "purchase invoice", "purchase invoices")}?`,
    records: (n) => plural(n, "invoice", "invoices"),
    moves: "The items will be taken out of stock. Items counted after the purchase was issued are not taken out.",
    box: "Do not take out of stock",
    boxNote: "Stock stays as it is. A stock adjustment is recorded today, at the purchase's cost, in each item's history.",
    done: (n, kept) => `${plural(n, "invoice", "invoices")} deleted, ${kept ? "stock left as it was" : "items taken out of stock"}.`,
  },
  returns: {
    title: (n) => `Delete ${plural(n, "return", "returns")}?`,
    records: (n) => plural(n, "return", "returns"),
    moves: "Restocked items will be taken out of stock. Returns that weren't restocked, or are covered by a later stock count, take nothing out.",
    box: "Do not take out of stock",
    boxNote: "Stock stays as it is. A stock adjustment is recorded today, at the average cost, in each item's history.",
    done: (n, kept) => `${plural(n, "return", "returns")} deleted, ${kept ? "stock left as it was" : "restocked items taken out"}.`,
  },
};

/**
 * Deleting sales invoices, purchase invoices or returns moves their stock
 * back (plans/stock-count-fixes.md Phase B). The dialog shows what the
 * server will do, from its preview. No item goes below 0, and no delete is
 * refused for it (owner, 23 Dec 2026): an item without enough in stock is
 * taken out down to 0 and the rest is recorded as a stock adjustment; the
 * dialog lists those items first. The box leaves all stock as it is and
 * records a stock adjustment instead.
 */
export default function StockDeleteDialog({
  kind,
  ids,
  open,
  setOpen,
  onDeleted,
}: {
  kind: Kind;
  ids: (number | string)[];
  open: boolean;
  setOpen: (open: boolean) => void;
  onDeleted: () => void;
}) {
  const { token } = useAuth();
  const [preview, setPreview] = useState(null);
  const [keep, setKeep] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const text = TEXT[kind];
  // The selection as a string, so a new array with the same ids reloads nothing.
  const idsKey = ids.join(",");

  useEffect(() => {
    if (!open || ids.length === 0) return;
    setKeep(false);
    setPreview(null);
    const load = async () => {
      try {
        const result = await getStockDeletePreview(token, kind, ids);
        if (result.ok) {
          setPreview(result.data);
        } else {
          toast.error(result.error || "Failed to work out what the delete moves.");
          setOpen(false);
        }
      } catch (error) {
        console.log("Error loading delete preview:", error);
        toast.error("Failed to work out what the delete moves.");
        setOpen(false);
      }
    };
    load();
  }, [open, idsKey, kind, token]);

  const belowZero = preview?.below_zero || [];

  const onDelete = async () => {
    setDeleting(true);
    try {
      const result = await deleteWithStock(token, kind, ids, keep);
      if (result.ok) {
        toast.success(text.done(ids.length, keep));
        setOpen(false);
        onDeleted();
      } else if (result.error) {
        toast.error(result.error);
      }
    } catch (error) {
      console.log("Error deleting:", error);
      toast.error("Failed to delete.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{text.title(ids.length)}</DialogTitle>
          <DialogDescription>It cannot be undone.</DialogDescription>
        </DialogHeader>

        {!preview ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Spinner size={16} /> Working out what the delete moves…
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <p className="font-medium">
              {text.records(preview.records)}
              {kind !== "returns" && ` · ${plural(preview.items, "item", "items")}`}
              {kind === "sales" && preview.returns > 0 && ` · ${plural(preview.returns, "return", "returns")}`}
            </p>
            <p>{text.moves}</p>
            {kind === "sales" && preview.returns > 0 && (
              <p>Restocked returns on these invoices are taken back out of stock.</p>
            )}
            {(preview.restocked > 0 || preview.taken_out > 0) && (
              <p className="text-muted-foreground">
                Stock: {preview.restocked > 0 && `${preview.restocked} back in`}
                {preview.restocked > 0 && preview.taken_out > 0 && ", "}
                {preview.taken_out > 0 && `${preview.taken_out} taken out`}.
              </p>
            )}
            {belowZero.length > 0 && !keep && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3">
                <p className="mb-2 font-medium text-amber-800">Not enough in stock to take out:</p>
                <ul className="max-h-40 space-y-1 overflow-y-auto">
                  {belowZero.map((row) => (
                    <li key={row.product_id} className="flex justify-between gap-4">
                      <span>{row.product}</span>
                      <span className="tabular-nums text-muted-foreground">
                        in stock {row.in_stock} · takes out {row.taken_out}
                        {row.in_stock > 0 ? " (to 0)" : ""} · {row.left} not taken out
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">
                  These are taken out down to 0, never below. What is not taken out is recorded as a
                  stock adjustment in each item's history.
                </p>
              </div>
            )}
            <label className="flex cursor-pointer items-start gap-2">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary"
                checked={keep} onChange={(e) => setKeep(e.target.checked)} />
              <span>
                <span className="font-medium">{text.box}</span>
                <span className="block text-xs text-muted-foreground">{text.boxNote}</span>
              </span>
            </label>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={!preview || deleting}
            onClick={onDelete}
          >
            {deleting ? <Spinner size={16} /> : null}
            <span>Delete</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
