import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useForm, Controller } from "react-hook-form";
import { returnedItemsAPIPackage, transactionsAPIPackage, updateReturnedItem } from "../../services/api";
import { useAuth } from "../../services/AuthProvider"
import { formatAccountOption, formatDate } from "../../services/utils";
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
 *
 * Laid out like the New Sales Return form (owner, 7 Dec), with what cannot
 * change shown read-only. The cash given back is shown, not edited: it
 * follows the return's value and date.
 */
const UpdateReturnedItem = () => {
    const { pending, run } = usePending();
    const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
    // True until the record arrives, which the spinner beside the title
    // reports. A failure is the only thing that toasts.
    const [detailLoading, setDetailLoading] = useState(true);
    // The return as it was read, for what the form shows but does not edit.
    const [record, setRecord] = useState(null);
    // The money account the cash was given back from, read off its entry.
    const [paidFrom, setPaidFrom] = useState(null);
    const { token, getPermissions } = useAuth();
    const hasAccounting = !!getPermissions("accounting")?.["view"];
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

    // Paid from: the account on the return's money entry. Accounting data,
    // so only with accounting access, as on the New Sales Return form.
    const moneyEntry = record?.money_entry
    useEffect(() => {
        const fetchPaidFrom = async () => {
            if (!token || !hasAccounting || !moneyEntry) return;
            try {
                const entry = await transactionsAPIPackage.detail(token, moneyEntry);
                if (entry?.account) {
                    setPaidFrom(entry.account);
                } else {
                    toast.error("Failed to fetch the account the cash was given from.");
                }
            } catch (error) {
                console.log("Error fetching the return's money entry:", error);
                toast.error("Failed to fetch the account the cash was given from.");
            }
        };
        fetchPaidFrom();
    }, [token, moneyEntry, hasAccounting]);

    const invoice = record?.sales_invoice
    const invoiceLabel = invoice
        ? `${invoice.invoice_number || `Sales Invoice (${invoice.id})`} · ${formatDate(invoice.date_issued)}`
        : record ? "No invoice" : ""
    const product = record?.product
    const productLabel = product
        ? (product.base?.name ? `${product.base.name} (${product.name})` : product.name)
        : ""
    const earliest = invoice?.date_issued ? String(invoice.date_issued).split("T")[0] : undefined
    const cashBack = record?.cash_back !== null && record?.cash_back !== undefined
    // Today's balance would read as the balance then, so the name and type only.
    const paidFromLabel = paidFrom ? formatAccountOption({ ...paidFrom, balance: undefined }) : ""

    return (
        <div className="min-h-screen bg-background">
            <Sidebar onCollapseChange={setSidebarCollapsed} />
            <div
                className={`${sidebarCollapsed ? "ml-16" : "ml-64"
                    } transition-all duration-300 flex flex-col`}
            >
                <Header />

                <main className="flex-1 p-6 space-y-6">
                    <DynamicBreadCrumb />

                    <form
                        onSubmit={handleSubmit(run(onReturnedItemUpdate))}
                        className="flex flex-col w-[48%] min-w-[560px] gap-6"
                    >
                        <div className="flex items-center space-x-3">
                            <ArrowLeft
                                className="w-5 h-5 text-muted-foreground cursor-pointer hover:text-primary"
                                onClick={() => navigate("/returned-items")}
                            />
                            <div>
                                <h2 className="flex items-center gap-3 text-lg font-semibold">
                                    Update Returned Item
                                    {detailLoading && <Spinner size={18} label="Loading" color="hsl(var(--spinner))" />}
                                </h2>
                                <p className="text-sm text-muted-foreground">
                                    {locked
                                        ? `${record?.return_type === "to_invoice"
                                            ? "Added back to its invoice"
                                            : "Restocked"}: only the notes and the damaged tick can change.`
                                        : "The invoice, customer and product can't change: delete the return and enter it again."}
                                </p>
                            </div>
                        </div>

                        <div className="flex gap-6">
                            <div className="flex-1 min-w-0 space-y-1">
                                <Label htmlFor="sales_invoice">Sales invoice</Label>
                                <Input id="sales_invoice" type="text" value={invoiceLabel} disabled />
                            </div>
                            <div className="flex-1 min-w-0 space-y-1">
                                <Label htmlFor="customer">Customer</Label>
                                <Input id="customer" type="text" value={record ? (record.customer_name || "No customer") : ""} disabled />
                                {invoice && (
                                    <p className="text-xs text-muted-foreground">The invoice's customer.</p>
                                )}
                            </div>
                        </div>

                        <div className="flex gap-6">
                            <div className="flex-1 min-w-0 space-y-1">
                                <Label htmlFor="return_date">Return date</Label>
                                <Input id="return_date" type="date" min={earliest} disabled={locked} {...register("return_date")} />
                                <p className="text-xs text-muted-foreground">
                                    {earliest
                                        ? `The day the goods came back; not before the invoice (${formatDate(earliest)}).`
                                        : "The day the goods came back. The return counts in that month."}
                                </p>
                            </div>
                            <div className="flex-1 min-w-0 space-y-1">
                                {/* A plain label line, as in the columns beside it, so the fields line up; the tick sits on its right. */}
                                <div className="relative">
                                    <Label htmlFor="product">Product</Label>
                                    <div className="absolute right-0 top-1/2 -translate-y-1/2 flex items-center gap-2">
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
                                </div>
                                <Input id="product" type="text" value={productLabel} disabled />
                            </div>
                        </div>

                        <div className="flex gap-6">
                            <div className="flex-1 min-w-0 space-y-1">
                                <Label htmlFor="quantity">Quantity</Label>
                                <Input id="quantity" type="number" min={1} disabled={locked} {...register("quantity")} />
                            </div>
                            <div className="flex-1 min-w-0 space-y-1">
                                {/* A plain label line, as in the columns beside it, so the fields line up; the return value sits on its right. */}
                                <div className="relative">
                                    <Label htmlFor="unit_price">Price per unit</Label>
                                    {record && (
                                        <span className="absolute right-0 top-1/2 -translate-y-1/2 whitespace-nowrap text-xs text-muted-foreground">
                                            Return value: <span className="font-semibold text-foreground">PKR {money(record.value)}</span>
                                        </span>
                                    )}
                                </div>
                                <Input id="unit_price" type="number" min={0} step="any" disabled={!priceEditable} {...register("unit_price")} />
                                {invoice && (
                                    <p className="text-xs text-muted-foreground">
                                        The invoice's price after discounts, without tax.
                                    </p>
                                )}
                            </div>
                            {hasAccounting && (
                                <div className="flex-1 min-w-0 space-y-1">
                                    {/* A plain label line, as in the columns beside it, so the fields line up; the tick sits on its right. */}
                                    <div className="relative">
                                        <Label htmlFor="account">Paid from</Label>
                                        <div className="absolute right-0 top-1/2 -translate-y-1/2 flex items-center gap-2">
                                            <Checkbox id="cash_back" checked={cashBack} disabled />
                                            <Label htmlFor="cash_back">Cash given back</Label>
                                        </div>
                                    </div>
                                    <Input
                                        id="account"
                                        type="text"
                                        value={paidFromLabel}
                                        placeholder={record && !cashBack ? "No cash given back" : ""}
                                        disabled
                                    />
                                    {cashBack && (
                                        <p className="text-xs text-muted-foreground">
                                            PKR {money(record.cash_back)}. It follows the return's value and date.
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="space-y-1">
                            <Label htmlFor="reason">Notes</Label>
                            <Textarea
                                id="reason"
                                {...register("reason")}
                                placeholder="Why it came back, who brought it"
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
