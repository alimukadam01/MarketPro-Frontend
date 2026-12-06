import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLocation, useNavigate } from "react-router-dom";
import { useForm, Controller } from "react-hook-form";
import { returnedItemsAPIPackage, updateReturnedItem } from "../../services/api";
import { useAuth } from "../../services/AuthProvider"
import { formatDate } from "../../services/utils";
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb";
import { Checkbox } from "@/components/ui/checkbox";
import { SubmitButton } from "@/components/ui/submit-button";
import { usePending } from "@/hooks/use-pending";
import { Spinner } from "@/components/ui/spinner";

const money = (value) =>
    Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });

/**
 * Edits a return (fix plan 6.3, owner 4 Dec). Who and what came back (the
 * invoice, the customer, the product) is fixed: a wrong one is deleted and
 * entered again. While the return is pending, the quantity, the return date,
 * the reason and the damaged tick can change, and the price too on a return
 * with no invoice. Once it is restocked or added back, only the reason and
 * the damaged tick can.
 */
const UpdateReturnedItem = () => {
    const { pending, run } = usePending();
    const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
    // True until the record arrives, which the spinner beside the title
    // reports. A failure is the only thing that toasts.
    const [detailLoading, setDetailLoading] = useState(true);
    // The return as it was read, for what the form shows but does not edit.
    const [record, setRecord] = useState(null);
    const { token } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const returned_item_id = location.state?.returned_item_id || null

    const { register, handleSubmit, control, reset } = useForm({
        defaultValues: {
            quantity: "",
            return_date: "",
            unit_price: "",
            reason: "",
            is_damaged: false
        },
    });

    // Restocked or added back: only the notes stay open.
    const locked = !!record?.is_returned
    // Only a return with no invoice takes a typed price; an invoice return's
    // is its line's, and an old-rule return's was set when it was saved.
    const priceEditable = !!record && !record.sales_invoice && !record.lowers_invoice && !locked

    const onReturnedItemUpdate = async (data) => {
        const payload: Record<string, unknown> = {
            reason: data.reason,
            is_damaged: !!data.is_damaged,
        }
        if (!locked) {
            const count = Number(data.quantity)
            if (!Number.isInteger(count) || count < 1) {
                toast.error("Enter a quantity of at least 1.")
                return
            }
            payload.quantity = count
            payload.return_date = data.return_date
            if (priceEditable && data.unit_price !== "") {
                payload.unit_price = Number(data.unit_price)
            }
        }

        try {
            const result = await updateReturnedItem(token, returned_item_id, payload);

            if (result.ok) {
                toast.success("Returned Item updated successfully!");
                navigate("/returned-items");
            } else {
                toast.error(result.error || "Failed to update returned item.");
            }
        } catch (error) {
            console.log("Error updating returned item:", error);
            toast.error("Failed to update returned item.");
        }
    };

    const populateReturnedItemFields = (data) => {
        setRecord(data)
        reset({
            quantity: data.quantity ?? "",
            return_date: data.return_date || "",
            unit_price: data.unit_price ?? "",
            reason: data.reason || "",
            is_damaged: !!data.is_damaged,
        });
    };

    useEffect(() => {

        const fetchReturnedItem = async () => {
            if (!token) return;
            if (!returned_item_id) return;

            try {
                const returned_item = await returnedItemsAPIPackage.detail(token, returned_item_id);
                if (returned_item) {
                    populateReturnedItemFields(returned_item);
                } else {
                    toast.error("Failed to fetch returned item.");
                    navigate("/returned-items");
                }
            } catch (error) {
                console.log(error);
                toast.error("Failed to fetch returned item.");
                navigate("/returned-items");
            }
        };

        fetchReturnedItem().finally(() => setDetailLoading(false));
    }, [token, returned_item_id]);

    const invoice = record?.sales_invoice
    const invoiceLabel = invoice
        ? `${invoice.invoice_number || `Sales Invoice (${invoice.id})`} · ${formatDate(invoice.date_issued)}`
        : record ? "No invoice" : ""
    const product = record?.product
    const productLabel = product
        ? (product.base?.name ? `${product.base.name} (${product.name})` : product.name)
        : ""
    const earliest = invoice?.date_issued ? String(invoice.date_issued).split("T")[0] : undefined

    return (
        <div className="min-h-screen bg-background">
            <Sidebar onCollapseChange={setSidebarCollapsed} />
            <div
                className={`${sidebarCollapsed ? "ml-16" : "ml-64"
                    } transition-all duration-300 flex flex-col`}
            >
                <Header />

                <main className="flex-1 p-6 space-y-6">
                    {/* Breadcrumb */}
                    <DynamicBreadCrumb />

                    <form
                        onSubmit={handleSubmit(run(onReturnedItemUpdate))}
                        className="flex flex-col w-[48%] min-w-[560px] gap-6"
                    >
                        <div>
                            <h2 className="flex items-center gap-3 text-lg font-semibold">Update Returned Item{detailLoading && <Spinner size={18} label="Loading" color="hsl(var(--spinner))" />}</h2>
                            {locked && (
                                <p className="text-sm text-muted-foreground">
                                    {record?.return_type === "to_invoice"
                                        ? "Added back to its invoice"
                                        : "Restocked"}: only the reason and the damaged tick can change.
                                </p>
                            )}
                        </div>

                        <div className="flex gap-6">
                            <div className="flex-1 min-w-0 space-y-1">
                                <Label htmlFor="sales_invoice">Sales Invoice</Label>
                                <Input id="sales_invoice" type="text" value={invoiceLabel} disabled />
                            </div>
                            <div className="flex-1 min-w-0 space-y-1">
                                <Label htmlFor="customer">Customer</Label>
                                <Input id="customer" type="text" value={record ? (record.customer_name || "No customer") : ""} disabled />
                            </div>
                        </div>

                        <div className="space-y-1">
                            <Label htmlFor="product">Product</Label>
                            <Input id="product" type="text" value={productLabel} disabled />
                        </div>

                        <div className="flex gap-6">
                            <div className="flex-1 space-y-1">
                                <Label htmlFor="quantity">Quantity</Label>
                                <Input id="quantity" type="number" min={1} disabled={locked} {...register("quantity")} />
                            </div>
                            <div className="flex-1 space-y-1">
                                <Label htmlFor="return_date">Return date</Label>
                                <Input id="return_date" type="date" min={earliest} disabled={locked} {...register("return_date")} />
                            </div>
                            <div className="flex-1 space-y-1">
                                <Label htmlFor="unit_price">Price per unit</Label>
                                <Input id="unit_price" type="number" min={0} step="any" disabled={!priceEditable} {...register("unit_price")} />
                            </div>
                        </div>

                        {record && (
                            <div className="text-sm space-y-1">
                                <div>Return value: <span className="font-semibold">PKR {money(record.value)}</span></div>
                                {record.cash_back !== null && record.cash_back !== undefined && (
                                    <div className="text-muted-foreground">
                                        Cash given back: PKR {money(record.cash_back)}. It follows the return's value and date.
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="flex items-center gap-3">
                            <Controller
                                name="is_damaged"
                                control={control}
                                render={({ field }) => (
                                    <Checkbox
                                        id="is_damaged"
                                        checked={!!field.value}
                                        onCheckedChange={(checked) => field.onChange(checked === true)}
                                    />
                                )}
                            />
                            <Label htmlFor="is_damaged">Is Product Damaged?</Label>
                        </div>

                        <div className="space-y-1">
                            <Label htmlFor="reason">Reason</Label>
                            <Textarea
                                id="reason"
                                {...register("reason")}
                                placeholder="Enter reason here"
                                rows={3}
                            />
                        </div>

                        <div className="flex justify-end">
                            <SubmitButton type="submit" pending={pending} pendingLabel="Updating…">Update Returned Item</SubmitButton>
                        </div>
                    </form>
                </main>
            </div>
        </div>
    );
};

export default UpdateReturnedItem;
