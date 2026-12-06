import React, { useEffect, useState } from "react";
import * as DialogUI from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { toast } from "sonner";
import { useAuth } from "../../../services/AuthProvider"
import { returnSalesInvoiceItem } from "../../../services/api";
import { todayForInput } from "../../../services/utils";

// The Return Item popup on an invoice line (fix plan 6.3). The invoice and its
// customer are already known, so it asks only for how many came back, when,
// whether they are damaged, and why. Saving does not touch stock (Restock on
// the Returned Items page does) and leaves the invoice's total as it is: the
// return is a Credit on the customer's khaata on its own date.
function ReturnItem({
  invoiceId,
  invoiceItem,
  invoiceDate,
  open,
  setOpen,
  setItemReturned,
}) {

  const { token } = useAuth();
  // The units not yet returned: the most this return can take.
  const most = Number(invoiceItem?.returnable_quantity ?? invoiceItem?.quantity ?? 0);
  const earliest = invoiceDate ? String(invoiceDate).split("T")[0] : undefined;
  const [quantity, setQuantity] = useState(most);
  const [returnDate, setReturnDate] = useState(todayForInput());
  const [isDamaged, setIsDamaged] = useState(false);
  const [reason, setReason] = useState("");

  const [returning, setReturning] = useState(false);

  const quantityError = (() => {
    const value = Number(quantity);
    if (!Number.isInteger(value) || value < 1) return "Enter at least 1.";
    if (value > most) return `At most ${most} can still be returned.`;
    return null;
  })();
  const dateError = !returnDate
    ? "Pick the day the goods came back."
    : earliest && returnDate < earliest
      ? "A return cannot be dated before its invoice."
      : null;

  const onReturnItemClick = async () => {
    if (quantityError || dateError) {
      toast.error(quantityError || dateError);
      return;
    }
    setReturning(true);
    try {
      try {
        const result = await returnSalesInvoiceItem(token, invoiceId, invoiceItem.id, {
          quantity: Number(quantity),
          return_date: returnDate,
          reason,
          is_damaged: isDamaged,
        });

        if (result.ok) {
          toast.success("Item returned. Restock it on the Returned Items page.");
          if (setOpen) setOpen(false);
          if (setItemReturned) setItemReturned(true);
          return;
        }

        if (result.error) toast.error(result.error);
      } catch (error) {
        console.log("There was an error returning the item: ", error);
        toast.error("There was an error returning the item. Try Again.");
      }

    } finally {
      setReturning(false);
    }
  };

  // A new line starts from its own cap, today and a clean form.
  useEffect(() => {
    setQuantity(most);
    setReturnDate(todayForInput());
    setIsDamaged(false);
    setReason("");
  }, [invoiceItem?.id]);

  const returned = Number(invoiceItem?.quantity ?? 0) + Number(invoiceItem?.returned_quantity ?? 0) - most;

  return (
    <DialogUI.Dialog open={!!open} onOpenChange={setOpen}>
      <DialogUI.DialogContent className="max-w-2xl">
        <DialogUI.DialogHeader className="flex items-center gap-3">
          <DialogUI.DialogTitle>Return Item</DialogUI.DialogTitle>
        </DialogUI.DialogHeader>

        <div className="space-y-1">
          <Label htmlFor="quantity">Quantity</Label>
          <Input
            id="quantity"
            type="number"
            min={1}
            max={most}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="Quantity"
          />
          <p className={`text-xs ${quantityError ? "text-destructive" : "text-muted-foreground"}`}>
            {quantityError || (returned > 0
              ? `At most ${most} (${returned} returned before).`
              : `At most ${most}.`)}
          </p>
        </div>

        <div className="space-y-1">
          <Label htmlFor="return_date">Return date</Label>
          <Input
            id="return_date"
            type="date"
            min={earliest}
            value={returnDate}
            onChange={(e) => setReturnDate(e.target.value)}
          />
          <p className={`text-xs ${dateError ? "text-destructive" : "text-muted-foreground"}`}>
            {dateError || "The day the goods came back. The return counts in that month."}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Checkbox
            id="is_damaged"
            checked={isDamaged}
            onCheckedChange={(checked) => setIsDamaged(checked === true)}
          />
          <Label htmlFor="is_damaged">Is Product Damaged?</Label>
        </div>

        <div className="space-y-1">
          <Label htmlFor="reason">Description</Label>
          <Textarea
            id="reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for returning the item"
            rows={4}
          />
        </div>

        <DialogUI.DialogFooter className="flex gap-2">
          <SubmitButton
            onClick={onReturnItemClick}
            type="button"
            pending={returning}
            pendingLabel="Returning…"
            disabled={most < 1}
          >
            Return Item
          </SubmitButton>
        </DialogUI.DialogFooter>
      </DialogUI.DialogContent>
    </DialogUI.Dialog>
  );
}

export default ReturnItem;
