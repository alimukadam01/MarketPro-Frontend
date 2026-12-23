import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Lock, Trash2 } from "lucide-react";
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
import DataTable from "@/components/ui/data-table";
import { useAuth } from "../../../services/AuthProvider";
import { deleteInventoryCount, getCountDeletePreview, getInventoryCounts } from "../../../services/api";
import { formatDate } from "../../../services/utils";
import { LocationRow } from "./location-rows";

// Kept in step with the safelist entry in tailwind.config.ts: DataTable
// builds the grid class from this. S.no, Counted at, Counted, Saved by,
// Saved on, delete.
const COLS_CONFIG = "[48px_150px_80px_minmax(0,1fr)_96px_40px]";

type Count = {
    id: number;
    counted_at: string;
    time: string;
    counted: number;
    by: string | null;
    saved_on: string | null;
    is_latest: boolean;
};

type Preview = {
    is_latest: boolean;
    location: string | null;
    stock_before: number;
    stock_after: number;
    sales_lines: number;
    purchase_lines: number;
    counted_at: string;
    counted: number;
    held_from: string | null;
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Every count saved at one location of a stock row, newest first, and
 * deleting a wrong one (plans/stock-count-fixes.md 6.4). Opened from the
 * history button beside a row's date on Update Inventory Item.
 *
 * Anyone who can open the item sees the list. Deleting needs Inventory edit
 * permission (the server checks it too); without it the button is locked.
 * The confirmation shows what the delete does, from the server's preview,
 * before anything changes.
 */
export default function CountHistoryDialog({
    open,
    setOpen,
    businessId,
    itemId,
    productName,
    row,
    onDeleted,
}: {
    open: boolean;
    setOpen: (open: boolean) => void;
    businessId: string | null;
    itemId: number | string;
    productName: string;
    row: LocationRow | null;
    onDeleted: () => void;
}) {
    const { token, getPermissions } = useAuth();
    const canDelete = !!getPermissions("inventory")?.["edit"];
    const [counts, setCounts] = useState<Count[]>([]);
    const [loading, setLoading] = useState(false);
    const [target, setTarget] = useState<Count | null>(null);
    const [preview, setPreview] = useState<Preview | null>(null);
    const [refused, setRefused] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);

    const where = row ? (row.is_default && row.location !== null ? `${row.name} (default)` : row.name) : "";

    const load = async () => {
        if (!token || !itemId || !row) return;
        setLoading(true);
        try {
            const result = await getInventoryCounts(token, businessId, itemId, row.location);
            if (result.ok) {
                setCounts(result.data.results);
            } else {
                toast.error(result.error || "Failed to fetch the stock counts.");
            }
        } catch (error) {
            console.log("Error fetching the stock counts:", error);
            toast.error("Failed to fetch the stock counts.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!open) return;
        setCounts([]);
        load();
    }, [open, row?.location, itemId, token]);

    // The confirmation's figures: the delete itself, rolled back.
    useEffect(() => {
        if (!target) return;
        setPreview(null);
        setRefused(null);
        const loadPreview = async () => {
            try {
                const result = await getCountDeletePreview(token, businessId, itemId, target.id);
                if (result.ok) {
                    setPreview(result.data);
                } else {
                    setRefused(result.error || "Failed to work out what the delete changes.");
                }
            } catch (error) {
                console.log("Error loading the count delete preview:", error);
                setRefused("Failed to work out what the delete changes.");
            }
        };
        loadPreview();
    }, [target?.id]);

    const onDelete = async () => {
        if (!target) return;
        setDeleting(true);
        try {
            const result = await deleteInventoryCount(token, businessId, itemId, target.id);
            if (result.ok) {
                toast.success("Count deleted");
                setTarget(null);
                await load();
                onDeleted();
            } else {
                toast.error(result.error || "Failed to delete the count.");
            }
        } catch (error) {
            console.log("Error deleting the count:", error);
            toast.error("Failed to delete the count.");
        } finally {
            setDeleting(false);
        }
    };

    const trash = (count: Count) => (
        <Button type="button" variant="ghost" size="icon" className="h-7 w-7"
            disabled={!canDelete}
            title={canDelete ? "Delete this count" : "Needs Inventory edit permission"}
            aria-label={`Delete the count of ${count.counted} on ${formatDate(count.counted_at)}`}
            onClick={(event) => { event.stopPropagation(); setTarget(count); }}>
            {canDelete ? <Trash2 className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
        </Button>
    );

    const columns = [
        { key: "id", label: "ID" },
        {
            key: "counted_at", label: "Counted at",
            render: (value, count) => <span>{formatDate(value)} <span className="text-muted-foreground">{count.time}</span></span>,
        },
        { key: "counted", label: "Counted" },
        { key: "by", label: "Saved by", render: (value) => value || "-" },
        { key: "saved_on", label: "Saved on", render: (value) => (value ? formatDate(value) : "-") },
        { key: "delete", label: "", render: (_, count) => trash(count) },
    ];

    // What the delete does, in the words of plans/stock-count-fixes.md 6.4.
    const effect = (p: Preview) => {
        if (!p.is_latest) {
            return <p>Only the history changes. Stock stays {p.stock_before}.</p>;
        }
        const since = p.held_from ? ` dated after ${formatDate(p.held_from)}` : " held back by this count";
        return (
            <>
                <p>
                    Stock goes from {p.stock_before} to{" "}
                    <span className={p.stock_after < 0 ? "font-medium text-red-700" : "font-medium"}>{p.stock_after}</span>.
                </p>
                {p.location && p.stock_before !== p.stock_after && (
                    <p className="text-muted-foreground">
                        {p.location} goes back by what this count changed there.
                    </p>
                )}
                {p.sales_lines > 0 && (
                    <p>{plural(p.sales_lines, "sale", "sales")}{since} will take {p.sales_lines === 1 ? "its" : "their"} units out.</p>
                )}
                {p.purchase_lines > 0 && (
                    <p>{plural(p.purchase_lines, "purchase", "purchases")}{since} will add {p.purchase_lines === 1 ? "its" : "their"} units.</p>
                )}
            </>
        );
    };

    return (
        <>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-3">
                            Stock counts: {productName} at {where}
                            {loading && counts.length > 0 && <Spinner size={16} />}
                        </DialogTitle>
                        <DialogDescription>
                            Newest first. The newest count sets the stock and holds back what was dated before it.
                        </DialogDescription>
                    </DialogHeader>

                    {!loading && counts.length === 0 ? (
                        <div className="rounded-lg border bg-card px-4 py-6 text-sm text-muted-foreground">
                            No counts have been saved here yet.
                        </div>
                    ) : (
                        <div className="max-h-[60vh] overflow-y-auto pr-1 thin-scrollbar">
                            <DataTable columns={columns} data={counts} colsConfig={COLS_CONFIG}
                                loading={loading && counts.length === 0} skeletonRows={3} />
                        </div>
                    )}

                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={!!target} onOpenChange={(next) => { if (!next && !deleting) setTarget(null); }}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Delete the count of {target?.counted} on {target ? formatDate(target.counted_at) : ""}?
                        </DialogTitle>
                        <DialogDescription>It cannot be undone.</DialogDescription>
                    </DialogHeader>

                    {refused ? (
                        <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{refused}</p>
                    ) : !preview ? (
                        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                            <Spinner size={16} /> Working out what the delete changes…
                        </div>
                    ) : (
                        <div className="space-y-2 text-sm">{effect(preview)}</div>
                    )}

                    <DialogFooter>
                        <Button type="button" variant="outline" disabled={deleting} onClick={() => setTarget(null)}>
                            Cancel
                        </Button>
                        <Button type="button" variant="destructive" disabled={!preview || !!refused || deleting}
                            onClick={onDelete}>
                            {deleting ? <Spinner size={16} /> : null}
                            <span>Delete</span>
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
