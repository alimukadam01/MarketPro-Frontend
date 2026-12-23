import { useState, useEffect } from "react";
import { toast } from "sonner"
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import {
    formatDate,
    nullIfBlank,
    todayForInput
} from "../../services/utils"
import { useAuth } from "../../services/AuthProvider"
import {
    updateInventoryItem,
    getInventoryItemDetail,
    getInventoryMovementsAfter
} from "../../services/api"
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb";
import { SubmitButton } from "@/components/ui/submit-button";
import { usePending } from "@/hooks/use-pending";
import { Spinner } from "@/components/ui/spinner";
import CostHistory from "@/components/ui/cost-history";
import LocationCounts from "@/components/inventory/location-counts";
import CountHistoryDialog from "@/components/inventory/count-history-dialog";
import { LocationCount, LocationRow, isCounted, isOlder, rowKey, typedQuantity } from "@/components/inventory/location-rows";

const UpdateInventoryItem = () => {
  const { pending, run } = usePending();

    const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
    // True until the record arrives, which the spinner beside the title
    // reports. A failure is the only thing that toasts.
    const [detailLoading, setDetailLoading] = useState(true);
    const [productName, setProductName] = useState("")
    // One row per location, as loaded, and what the user has typed in each.
    // A changed figure or date is a count at that location, never dated in
    // the future (the server enforces the same). On hand and reserved are not
    // edited here: the server keeps on hand = quantity - reserved
    // (inventory/serializers.py, DERIVED_STOCK_FIELDS).
    const [rows, setRows] = useState<LocationRow[]>([])
    const [counts, setCounts] = useState<Record<string, LocationCount>>({})
    const [movements, setMovements] = useState(null)
    // The row whose count history is open (plans/stock-count-fixes.md 6.4),
    // and a key that reloads the cost history after a count is deleted.
    const [historyRow, setHistoryRow] = useState<LocationRow | null>(null)
    const [historyOpen, setHistoryOpen] = useState(false)
    const [costRefresh, setCostRefresh] = useState(0)
    const { token, getPermissions } = useAuth()
    // The cost history is accounting data (fix plan 5.4, D3).
    const hasAccounting = !!getPermissions("accounting")?.["view"]
    const businessId = localStorage.getItem("mp-business-id")
    const navigate = useNavigate()
    const location = useLocation()
    const item_id = location.state?.item_id || null

    if (!item_id) {
        toast.error("No inventory item selected.")
        navigate("/inventory")
    }

    // react-hook-form setup
    const { register, handleSubmit, reset } = useForm({
        defaultValues: {
            track_code: "",
            notes: "",
            unit_cost: 0.0,
            unit_price: 0.0,
            reorder_level: 0,
            history_cutover_date: "",
        },
    })

    const populateFields = (data) => {
        const product = data.product
        setProductName(`${product.base.name} (${product.name})`)
        applyLocations(data)
        reset({
            track_code: data.track_code || "",
            notes: data.notes || "",
            unit_cost: data.unit_cost || 0.0,
            unit_price: data.unit_price || 0.0,
            reorder_level: data.reorder_level || 0,
            history_cutover_date: data.history_cutover_date || "",
        })
    }

    const applyLocations = (data) => {
        // Without a default location the stock can't be kept by location:
        // one row holds the total, saved as the form always did.
        const loaded: LocationRow[] = (data.locations || []).some((row) => row.is_default)
            ? data.locations
            : [{ location: null, name: "All stock", is_default: true,
                 quantity: data.quantity || 0, counted_at: data.stock_counted_at || null }]
        setRows(loaded)
        setCounts(Object.fromEntries(loaded.map((row) => [
            rowKey(row), { quantity: String(row.quantity), counted_at: row.counted_at ?? "" }])))
    }

    // A deleted count moves the figures and dates: reload the locations and
    // the cost history, keeping what is typed in the other fields.
    const onCountDeleted = async () => {
        setCostRefresh((key) => key + 1)
        try {
            const inventoryItem = await getInventoryItemDetail(token, businessId, item_id)
            if (inventoryItem) {
                applyLocations(inventoryItem)
            } else {
                toast.error("Failed to fetch inventory item")
            }
        } catch (error) {
            console.log(error)
            toast.error("Failed to fetch inventory item")
        }
    }

    const today = todayForInput()
    const defaultRow = rows.find((row) => row.is_default)
    const defaultCount = defaultRow ? counts[rowKey(defaultRow)] : undefined
    const defaultCounted = !!defaultRow && isCounted(defaultRow, defaultCount, false)
    const countDate = defaultCounted ? (defaultCount?.counted_at || today) : ""
    // Older than the default's last count: kept in the history only.
    const defaultOlder = defaultCounted && isOlder(defaultRow, defaultCount)
    // A back-dated count at the default always takes in what has moved since
    // its day (sales, purchases and returns move stock there): the box that
    // made it optional is gone (plans/stock-count-fixes.md 4.3).
    const isBackdated = defaultCounted && !defaultOlder && countDate < today

    // What has already moved the default location's stock since the chosen
    // day, shown so the user sees what the count takes in. A preview only:
    // the save recomputes it.
    useEffect(() => {
        if (!isBackdated || !token) {
            setMovements(null)
            return
        }
        const delay = setTimeout(async () => {
            try {
                const res = await getInventoryMovementsAfter(token, businessId, item_id, countDate)
                if (res) {
                    setMovements(res)
                } else {
                    setMovements(null)
                    toast.error("Failed to fetch what has moved since that date.")
                }
            } catch (error) {
                console.log("Error fetching stock movements:", error)
                toast.error("Failed to fetch what has moved since that date.")
            }
        }, 300)
        return () => clearTimeout(delay)
    }, [isBackdated, countDate, token, businessId, item_id])

    const hasMovements = isBackdated && movements
        && (movements.sold || movements.received || movements.returned || movements.transferred_out)

    // Mirrors the server: the net is added to the default's typed figure.
    const defaultSavedAs = hasMovements ? typedQuantity(defaultCount) + movements.net : null

    const transferredText = (units) =>
        units > 0 ? `, ${units} moved to other locations` : units < 0 ? `, ${-units} moved in from other locations` : ""

    const onInventoryItemUpdate = async (data) => {

        const changed = rows.filter((row) => isCounted(row, counts[rowKey(row)], false))
        for (const row of changed) {
            const count = counts[rowKey(row)]
            if (typedQuantity(count) < 0) {
                toast.error(`${row.name}: a count cannot be less than 0.`)
                return
            }
            if ((count?.counted_at || "") > today) {
                toast.error("A stock count cannot be dated in the future.")
                return
            }
        }
        if ((data.history_cutover_date || "") > today) {
            toast.error("The history cutover date cannot be in the future.")
            return
        }

        const ReqData: Record<string, unknown> = {
            unit_cost: parseFloat(data.unit_cost),
            unit_price: parseFloat(data.unit_price),
            reorder_level: parseInt(data.reorder_level),
            notes: data.notes,
            history_cutover_date: nullIfBlank(data.history_cutover_date),
        }

        // Only the rows that changed travel, each with its count date.
        if (defaultRow?.location === null) {
            if (changed.length) {
                ReqData.quantity = typedQuantity(defaultCount)
                ReqData.stock_counted_at = countDate || today
            }
        } else if (changed.length) {
            ReqData.locations = changed.map((row) => ({
                location: row.location,
                quantity: typedQuantity(counts[rowKey(row)]),
                counted_at: counts[rowKey(row)]?.counted_at || today,
            }))
        }
        try {
            const success = await updateInventoryItem(token, businessId, item_id, ReqData)

            if (success) {
                toast.success("Inventory item updated successfully!")
                navigate("/inventory");
            } else {
                toast.error("Failed to update inventory item.")
            }
        } catch (error) {
            console.log("Error updating inventory item:", error)
        }
    }

    useEffect(() => {
        const fetchInventoryItem = async () => {
            if (!token) return
            try {
                const inventoryItem = await getInventoryItemDetail(token, businessId, item_id)
                if (inventoryItem) {
                    populateFields(inventoryItem)
                } else {
                    toast.error("Failed to fetch inventory item")
                }
            } catch (error) {
                console.log(error)
                toast.error("Failed to fetch inventory item")
            }
        }

        fetchInventoryItem().finally(() => setDetailLoading(false));
    }, [token, item_id])

    return (
        <div className="min-h-screen bg-background">
            <Sidebar onCollapseChange={setSidebarCollapsed} />
            {/* The page is the window's height: the form scrolls inside itself, so
                its button stays at the bottom, and notes take the room the
                locations leave. The cost history scrolls on its own. */}
            <div className={`${sidebarCollapsed ? "ml-16" : "ml-64"} transition-all duration-300 flex h-screen flex-col`}>
                <Header />

                <main className="flex min-h-0 flex-1 flex-col space-y-6 p-6">
                    {/* Breadcrumb */}
                    <DynamicBreadCrumb />

                    <div className="flex min-h-0 flex-1 gap-12">

                        <form onSubmit={handleSubmit(run(onInventoryItemUpdate))} className="flex min-h-0 w-[48%] flex-col">

                            <div className="flex min-h-0 flex-1 flex-col px-1">
                                <h2 className="flex items-center gap-3 text-lg font-semibold mb-6">Update Inventory Item{detailLoading && <Spinner size={18} label="Loading" color="hsl(var(--spinner))" />}</h2>

                                {/* Product and reorder level, then the two prices; under them one
                                    row per location; notes last. */}
                                <div className="grid grid-cols-2 gap-6 mb-6">
                                    <div className="space-y-1">
                                        <Label htmlFor="product">Product</Label>
                                        <Input
                                            id="product"
                                            disabled={true}
                                            value={productName}
                                            className="bg-muted disabled:opacity-100 disabled:text-foreground"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="reorder_level">Reorder Level</Label>
                                        <Input id="reorder_level" type="number" {...register("reorder_level")} />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="unit_cost">Avg. cost</Label>
                                        <Input id="unit_cost" type="number" step="0.01" {...register("unit_cost")} />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="unit_price">Unit Price</Label>
                                        <Input id="unit_price" type="number" {...register("unit_price")} />
                                    </div>
                                </div>

                                <p className="-mt-4 mb-6 text-xs text-muted-foreground">
                                    Avg. cost is the average of the purchases. Changing it is recorded as "Cost edited" in the stock history, and later purchases average in from it.
                                </p>

                                <LocationCounts
                                    rows={rows}
                                    counts={counts}
                                    onChange={(key, count) => setCounts((prev) => ({ ...prev, [key]: count }))}
                                    defaultSavedAs={defaultSavedAs}
                                    onHistory={(row) => { setHistoryRow(row); setHistoryOpen(true) }}
                                />

                                {isBackdated && movements && (
                                    <div className="mb-6 space-y-2 rounded-md border bg-card px-4 py-3">
                                        {hasMovements ? (
                                            <p className="text-sm">
                                                Recorded at {defaultRow?.location === null ? "this stock" : defaultRow?.name} after {formatDate(countDate)}: {movements.sold} sold, {movements.received} received, {movements.returned} returned{transferredText(movements.transferred_out)}.
                                                <span className="block text-xs text-muted-foreground">
                                                    These happened after your count, so they are included in the stock.
                                                </span>
                                            </p>
                                        ) : (
                                            <p className="text-sm text-muted-foreground">
                                                Nothing has moved this stock since {formatDate(countDate)}.
                                            </p>
                                        )}
                                    </div>
                                )}

                                <div className="mb-1 flex min-h-[8rem] flex-1 flex-col space-y-1">
                                    <Label htmlFor="notes">Notes</Label>
                                    <Textarea id="notes" {...register("notes")} placeholder="Add notes here."
                                        className="flex-1 resize-none" />
                                </div>
                            </div>

                            <div className="flex justify-end gap-3 pt-4">
                                <SubmitButton type="submit" pending={pending} pendingLabel="Updating…">Update Inventory Item</SubmitButton>
                            </div>
                        </form>

                        {/* The empty right half holds the cost history (fix plan 5.4). */}
                        {hasAccounting && item_id && (
                            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                                <CostHistory token={token} businessId={businessId} itemId={item_id}
                                    refreshKey={costRefresh} fill
                                    headerRight={(
                                        // Outside the <form> element but still the form's field:
                                        // react-hook-form reads it through register, and Update
                                        // saves it with the rest (owner, 23 Dec 2026).
                                        <>
                                            <Label htmlFor="history_cutover_date" className="text-muted-foreground">
                                                History cutover date
                                            </Label>
                                            <Input id="history_cutover_date" type="date" max={today}
                                                className="h-8 w-40"
                                                title="The stock history starts from this day. Leave it empty to show all history. It does not change the stock."
                                                {...register("history_cutover_date")} />
                                        </>
                                    )} />
                            </div>
                        )}

                        <CountHistoryDialog
                            open={historyOpen}
                            setOpen={setHistoryOpen}
                            businessId={businessId}
                            itemId={item_id}
                            productName={productName}
                            row={historyRow}
                            onDeleted={onCountDeleted}
                        />
                    </div>
                </main>
            </div>
        </div>
    );
}

export default UpdateInventoryItem;
