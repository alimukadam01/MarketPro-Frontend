import { useEffect, useState } from "react";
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
import { TransactionStatusMap, TransactionTypeMap, formatCurrency, formatDate } from "../../../services/utils";

type Row = { id: number; type: string; amount: number; date: string; reference: string | null; status: string };
type Loan = Row & { person: string | null; repayments: Row[]; on_account: number };
type Preview = { loans: Loan[]; others: number };

const total = (rows: Row[]) => rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);

const details = (row: Row) =>
  [formatDate(row.date), row.reference, row.status === "C" ? null : TransactionStatusMap[row.status]]
    .filter(Boolean).join(" · ");

/**
 * Deleting a loan deletes its recoveries or repayments too, and their money
 * leaves the accounts. So before it happens the dialog lists each loan and
 * everything that goes with it, from the server's own answer.
 */
export default function LoanDeleteDialog({
  preview,
  deleting,
  onCancel,
  onConfirm,
}: {
  preview: Preview | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  // The last answer stays on screen while the dialog fades out.
  const [shown, setShown] = useState<Preview | null>(preview);
  useEffect(() => {
    if (preview) setShown(preview);
  }, [preview]);

  const loans = shown?.loans || [];
  const tied = loans.flatMap((loan) => loan.repayments);
  const many = loans.length > 1;
  const title = !many ? "Delete this loan?" : `Delete ${loans.length} loans?`;

  return (
    <Dialog open={!!preview} onOpenChange={(open) => !open && !deleting && onCancel()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {tied.length > 0
              ? "The recoveries and repayments below are deleted too, and the money account balances change with them. This cannot be undone."
              : "This cannot be undone."}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[50vh] space-y-4 overflow-y-auto text-sm">
          {loans.map((loan) => (
            <div key={loan.id} className="rounded-md border">
              <div className="flex items-start justify-between gap-4 bg-muted px-3 py-2">
                <div className="min-w-0">
                  <div className="font-medium">
                    {TransactionTypeMap[loan.type] || loan.type}
                    {loan.person ? ` · ${loan.person}` : ""}
                  </div>
                  <div className="text-xs text-muted-foreground">{details(loan)}</div>
                </div>
                <span className="shrink-0 font-medium tabular-nums">{formatCurrency(loan.amount)}</span>
              </div>
              {loan.repayments.length > 0 ? (
                <ul className="divide-y border-t">
                  {loan.repayments.map((row) => (
                    <li key={row.id} className="flex items-start justify-between gap-4 px-3 py-2">
                      <div className="min-w-0">
                        <div>{TransactionTypeMap[row.type] || row.type}</div>
                        <div className="text-xs text-muted-foreground">{details(row)}</div>
                      </div>
                      <span className="shrink-0 tabular-nums">{formatCurrency(row.amount)}</span>
                    </li>
                  ))}
                  <li className="flex justify-between gap-4 px-3 py-2 text-muted-foreground">
                    <span>Total {loan.type === "loan_given" ? "recovered" : "repaid"}</span>
                    <span className="tabular-nums">{formatCurrency(total(loan.repayments))}</span>
                  </li>
                </ul>
              ) : (
                <p className="border-t px-3 py-2 text-muted-foreground">
                  No {loan.type === "loan_given" ? "recoveries" : "repayments"} recorded against it.
                </p>
              )}
              {loan.on_account > 0 && (
                <p className="border-t px-3 py-2 text-muted-foreground">
                  {formatCurrency(loan.on_account)} was also settled by other entries on the
                  khaata. Those are kept, and go to their other dues or stay as credit.
                </p>
              )}
            </div>
          ))}
          {shown?.others > 0 && (
            <p className="text-muted-foreground">
              {shown.others === 1
                ? "1 other transaction is deleted with this selection."
                : `${shown.others} other transactions are deleted with this selection.`}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={deleting} onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={deleting} onClick={onConfirm}>
            {deleting ? <Spinner size={16} /> : null}
            <span>{tied.length > 0 ? `Delete loan${many ? "s" : ""} and ${tied.length} payment${tied.length === 1 ? "" : "s"}` : "Delete"}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
