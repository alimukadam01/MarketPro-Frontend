import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowRight } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import DataTable from "@/components/ui/data-table";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "../../../services/AuthProvider";
import { stockTransfersAPIPackage } from "../../../services/api";
import { formatDate } from "../../../services/utils";

// Kept in step with the safelist entry in tailwind.config.ts: DataTable
// builds the grid class from this. S.no, Product, Quantity, Unit.
const COLS_CONFIG = "[48px_minmax(0,1fr)_96px_80px]";

type Line = {
    id: number;
    inventory_item: number;
    product: string;
    unit: string | null;
    quantity: number;
};

type Transfer = {
    id: number;
    number: string;
    date: string;
    from_name: string;
    to_name: string;
    notes: string;
    items: Line[];
    created_by: string | null;
    created_at: string | null;
};

const columns = [
    { key: "id", label: "ID" },
    { key: "product", label: "Product" },
    { key: "quantity", label: "Quantity" },
    { key: "unit", label: "Unit", render: (value) => value || "-" },
];

/**
 * One stock transfer, read only: where it moved stock from and to, and each
 * line. Opened from the View button on Transfers; a transfer has no screen
 * of its own (owner, 24 Dec 2026).
 */
export default function TransferDetailDialog({
    open,
    setOpen,
    transferId,
}: {
    open: boolean;
    setOpen: (open: boolean) => void;
    transferId: number | string | null;
}) {
    const { token } = useAuth();
    const [transfer, setTransfer] = useState<Transfer | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!open || !transferId || !token) return;
        setTransfer(null);
        const fetchTransfer = async () => {
            setLoading(true);
            try {
                const res = await stockTransfersAPIPackage.detail(token, transferId);
                if (res) {
                    setTransfer(res);
                } else {
                    toast.error("Failed to fetch the transfer.");
                }
            } catch (error) {
                console.log("Error fetching the transfer:", error);
                toast.error("Failed to fetch the transfer.");
            } finally {
                setLoading(false);
            }
        };
        fetchTransfer();
    }, [open, transferId, token]);

    const lines = transfer?.items ?? [];
    const totalQuantity = lines.reduce((sum, line) => sum + (line.quantity || 0), 0);
    // "2 Products (530 items)" (owner, 24 Dec 2026).
    const total = `${lines.length} ${lines.length === 1 ? "Product" : "Products"} (${totalQuantity} ${totalQuantity === 1 ? "item" : "items"})`;

    const fact = (label: string, value: ReactNode) => (
        <div className="space-y-0.5">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="text-sm font-medium">{value}</div>
        </div>
    );

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            {/* At most 85% of the window: the details stay put and only the
                lines scroll, in the project's thin scrollbar. */}
            <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col">
                <DialogHeader className="shrink-0">
                    <DialogTitle>
                        {transfer ? `Transfer ${transfer.number}` : "Transfer"}
                    </DialogTitle>
                    <DialogDescription>Stock moved from one location to another. A transfer changes no cost.</DialogDescription>
                </DialogHeader>

                {loading || !transfer ? (
                    <div className="space-y-3">
                        <Skeleton className="h-14 rounded-lg" />
                        <Skeleton className="h-[35px] rounded-lg" />
                        <Skeleton className="h-[35px] rounded-lg" />
                    </div>
                ) : (
                    <div className="flex min-h-0 flex-1 flex-col gap-4">
                        <div className="shrink-0 space-y-3 rounded-lg border p-4">
                            <div className="flex items-center gap-3 text-lg font-semibold">
                                <span>{transfer.from_name}</span>
                                <ArrowRight className="h-4 w-4 text-muted-foreground" />
                                <span>{transfer.to_name}</span>
                            </div>
                            <div className="grid grid-cols-3 gap-4">
                                {fact("Date", formatDate(transfer.date))}
                                {fact("Made by", transfer.created_by || "-")}
                                {fact("Total quantity", total)}
                            </div>
                            {transfer.notes ? fact("Notes", <span className="whitespace-pre-wrap font-normal">{transfer.notes}</span>) : null}
                        </div>

                        <div className="flex min-h-0 flex-1 flex-col">
                            <div className="shrink-0 pr-4">
                                <DataTable columns={columns} colsConfig={COLS_CONFIG} headerOnly />
                            </div>
                            <div className="mt-[10px] min-h-0 flex-1 overflow-y-auto pr-[10px] thin-scrollbar [scrollbar-gutter:stable]">
                                <DataTable columns={columns} data={lines} colsConfig={COLS_CONFIG} rowsOnly />
                            </div>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
