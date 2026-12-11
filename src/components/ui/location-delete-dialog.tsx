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
import { deleteLocation, getLocationDeletePreview } from "../../../services/api";
import { formatCurrency } from "../../../services/utils";

/**
 * Deleting one location (plans/location-stock.md 6.5).
 *
 * What the location holds is removed from stock: written off in each stock
 * row's cost history, the totals down by those units. So before it happens
 * the dialog lists it, from the server, and when there is stock Delete
 * stays off until the name is typed, as when deleting a person. The default
 * location can't be deleted.
 */
export default function LocationDeleteDialog({
  locationId,
  open,
  setOpen,
  onDeleted,
}: {
  locationId: number | string | null;
  open: boolean;
  setOpen: (open: boolean) => void;
  onDeleted: () => void;
}) {
  const { token } = useAuth();
  const [preview, setPreview] = useState(null);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open || !locationId) return;
    setTyped("");
    setPreview(null);
    const load = async () => {
      try {
        const result = await getLocationDeletePreview(token, locationId);
        if (result.ok) {
          setPreview(result.data);
        } else {
          toast.error(result.error || "Failed to load what the location holds.");
          setOpen(false);
        }
      } catch (error) {
        console.log("Error loading location delete preview:", error);
        toast.error("Failed to load what the location holds.");
        setOpen(false);
      }
    };
    load();
  }, [open, locationId, token]);

  const name = preview?.name || "";
  const holdsStock = (preview?.units || 0) > 0;
  // The same rule as the server: case and surrounding spaces do not matter.
  const matches = typed.trim() !== "" && typed.trim().toLowerCase() === name.trim().toLowerCase();

  const onDelete = async () => {
    setDeleting(true);
    try {
      const result = await deleteLocation(token, locationId, holdsStock ? typed : null);
      if (result.ok) {
        toast.success(`${name} deleted.`);
        setOpen(false);
        onDeleted();
      } else if (result.error) {
        toast.error(result.error);
      }
    } catch (error) {
      console.log("Error deleting location:", error);
      toast.error("Failed to delete the location.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Delete {name || "location"}?</DialogTitle>
          <DialogDescription>
            {holdsStock
              ? "This location holds stock. Deleting it removes this stock from the business. It cannot be undone."
              : "This location holds no stock."}
          </DialogDescription>
        </DialogHeader>

        {!preview ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Spinner size={16} /> Working out what the location holds…
          </div>
        ) : preview.is_default ? (
          <p className="rounded-md border bg-muted p-3 text-sm">
            {name} is the default location. Make another location the default first.
          </p>
        ) : (
          <div className="space-y-4 text-sm">
            {holdsStock && (
              <div>
                <h3 className="mb-2 font-medium">Removed from stock</h3>
                <ul className="max-h-64 divide-y overflow-y-auto rounded-md border">
                  {preview.items.map((row) => (
                    <li key={row.inventory_item} className="flex items-center justify-between gap-4 px-3 py-2">
                      <span>{row.product}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {row.quantity} · {formatCurrency(row.value)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 flex justify-between font-medium">
                  <span>{preview.variants} variants, {preview.units} units</span>
                  <span className="tabular-nums">Stock value {formatCurrency(preview.value)}</span>
                </p>
              </div>
            )}
            {preview.transfers > 0 && (
              <p className="text-muted-foreground">
                {preview.transfers} transfer{preview.transfers === 1 ? "" : "s"} named it. They keep its name, and can no longer be changed.
              </p>
            )}
            {holdsStock && (
              <div className="space-y-1">
                <Label htmlFor="confirm-location-name">
                  Type <span className="font-semibold">{name}</span> to confirm
                </Label>
                <Input
                  id="confirm-location-name"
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
            disabled={!preview || preview.is_default || (holdsStock && !matches) || deleting}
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
