import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner"
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useForm, Controller } from "react-hook-form";
import { useAuth } from "../../services/AuthProvider"
import {
    createReturnedItem,
    getAvailableProductsList,
    getSalesInvoiceDetail,
    moneyAccountsAPIPackage,
    salesInvoicesAPIPackage,
} from "../../services/api"
import {
    formatAccountOption,
    formatCustomerLabel,
    formatDate,
    todayForInput,
} from "../../services/utils"
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb";
import { SubmitButton } from "@/components/ui/submit-button";
import { usePending } from "@/hooks/use-pending";
import { useFilterOptions } from "@/hooks/use-filter-options";

// A draft or a cancelled invoice has no sale to return (owner, 4 Dec).
const NOT_RETURNABLE = ["D", "X"];

const money = (value) =>
    Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });

const productLabel = (product) =>
    product?.base?.name ? `${product.base.name} (${product.name})` : product?.name || "";

/**
 * A sales return entered on its own (fix plan 6.2, 6.3). One return is one
 * product (owner, 4 Dec): a product can come back several units at a time,
 * but one save is one return.
 *
 * Sales invoice and Customer are linked and both optional:
 * - an invoice picked fills its customer, lists only its lines, caps the
 *   quantity at what is still returnable, and fixes the price to the line's
 *   price after discounts, without tax;
 * - a customer picked narrows the invoices to theirs;
 * - neither picked lists every product; a blank price takes the stock price.
 *
 * Saving does not touch stock: Restock on the Returned Items page does.
 */
type Variant = { id: number, name: string, base?: { name: string } }
// A stock row from get_available_items: the variant and its stock price.
type StockRow = { product: Variant, unit_price?: number, available_quantity?: number }
type InvoiceLine = { id: number, product: Variant, returnable_quantity?: number, unit_value?: number }
type InvoiceRow = {
    id: number
    invoice_number?: string
    date_issued: string
    status: string
    customer?: { id: number } | null
    invoice_items?: InvoiceLine[]
}
type AccountRow = { id: number, name: string, type: string, is_default?: boolean, balance?: number }

type ReturnForm = {
    return_date: string
    sales_invoice: string
    customer: string
    invoice_item: string
    product: string
    quantity: number | string
    unit_price: number | string
    cash_back: boolean
    account: string
    reason: string
    is_damaged: boolean
}

const CreateReturnedItem = () => {
    const { pending, run } = usePending();

    const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
    const { token, user, getPermissions } = useAuth()
    const hasAccounting = !!getPermissions("accounting")?.["view"]
    const navigate = useNavigate()
    const businessId = localStorage.getItem("mp-business-id")

    const options = useFilterOptions(token, user, ["customers"])
    const [invoices, setInvoices] = useState<InvoiceRow[]>([])
    const [invoicesLoading, setInvoicesLoading] = useState(true)
    // The picked invoice, with its lines.
    const [invoice, setInvoice] = useState<InvoiceRow | null>(null)
    const [invoiceLoading, setInvoiceLoading] = useState(false)
    // Stock rows, keyed by the product (variant) id.
    const [stock, setStock] = useState<Record<string, StockRow>>({})
    const [stockLoading, setStockLoading] = useState(true)
    const [accounts, setAccounts] = useState<AccountRow[]>([])

    const { register, handleSubmit, control, watch, setValue } = useForm<ReturnForm>({
        defaultValues: {
            return_date: todayForInput(),
            sales_invoice: "",
            customer: "",
            invoice_item: "",
            product: "",
            quantity: 1,
            unit_price: "",
            cash_back: false,
            account: "",
            reason: "",
            is_damaged: false,
        }
    })

    const salesInvoiceId = watch("sales_invoice")
    const customerId = watch("customer")
    const invoiceItemId = watch("invoice_item")
    const productId = watch("product")
    const cashBack = watch("cash_back")
    const quantity = watch("quantity")
    const unitPrice = watch("unit_price")

    const lines = useMemo(() => invoice?.invoice_items || [], [invoice])
    const line = lines.find((item) => String(item.id) === String(invoiceItemId)) || null
    const stockRow = stock[productId] || null
    const earliest = invoice?.date_issued ? String(invoice.date_issued).split("T")[0] : undefined
    const most = line ? Number(line.returnable_quantity ?? 0) : null

    // The price the return takes: an invoice line's is fixed; with no invoice
    // it is typed, or the stock price when left blank.
    const price = line
        ? Number(line.unit_value ?? 0)
        : unitPrice !== "" && unitPrice !== null
            ? Number(unitPrice)
            : stockRow?.unit_price ?? null
    const value = price !== null && Number(quantity) > 0 ? Number(quantity) * price : null

    useEffect(() => {
        if (!token) return
        const fetchInvoices = async () => {
            try {
                const res = await salesInvoicesAPIPackage.list(token)
                if (res) {
                    setInvoices(res.filter((item) => !NOT_RETURNABLE.includes(item.status)))
                } else {
                    toast.error("Failed to fetch sales invoices.")
                }
            } catch (error) {
                console.log("Error fetching sales invoices:", error)
                toast.error("Failed to fetch sales invoices.")
            } finally {
                setInvoicesLoading(false)
            }
        }
        const fetchStock = async () => {
            try {
                const res = await getAvailableProductsList(token, businessId, true)
                if (res) {
                    setStock(Object.fromEntries(res.map((item) => [String(item.product.id), item])))
                } else {
                    toast.error("Failed to fetch products.")
                }
            } catch (error) {
                console.log("Error fetching products:", error)
                toast.error("Failed to fetch products.")
            } finally {
                setStockLoading(false)
            }
        }
        const fetchAccounts = async () => {
            if (!hasAccounting) return
            try {
                // Deactivated accounts take no new money.
                const res = await moneyAccountsAPIPackage.list(token, "?is_active=true")
                if (res) {
                    setAccounts(res)
                    const defaultAccount = res.find((item) => item.is_default)
                    if (defaultAccount) setValue("account", String(defaultAccount.id))
                }
            } catch (error) {
                console.log("Error fetching money accounts:", error)
            }
        }
        fetchInvoices()
        fetchStock()
        fetchAccounts()
    }, [token])

    // An invoice picked: its lines, and its customer.
    useEffect(() => {
        setValue("invoice_item", "")
        setValue("product", "")
        setValue("unit_price", "")
        if (!salesInvoiceId) {
            setInvoice(null)
            return
        }
        let cancelled = false
        const fetchInvoice = async () => {
            setInvoiceLoading(true)
            try {
                const res = await getSalesInvoiceDetail(token, salesInvoiceId)
                if (cancelled) return
                if (res) {
                    setInvoice(res)
                    setValue("customer", res.customer?.id ? String(res.customer.id) : "")
                } else {
                    toast.error("Failed to fetch the invoice.")
                }
            } catch (error) {
                console.log("Error fetching the invoice:", error)
                toast.error("Failed to fetch the invoice.")
            } finally {
                if (!cancelled) setInvoiceLoading(false)
            }
        }
        fetchInvoice()
        return () => { cancelled = true }
    }, [salesInvoiceId])

    // A line picked: the most it can take back.
    useEffect(() => {
        if (line) setValue("quantity", Math.max(1, Math.min(Number(quantity) || 1, most)))
    }, [invoiceItemId])

    const invoiceOptions = useMemo(
        () => invoices
            .filter((item) => !customerId || String(item.customer?.id) === String(customerId))
            .map((item) => ({
                value: String(item.id),
                label: `${item.invoice_number || `Sales Invoice (${item.id})`} · ${formatDate(item.date_issued)}`
                    + (item.customer ? ` · ${formatCustomerLabel(item.customer)}` : ""),
                keywords: [item.invoice_number].filter(Boolean),
            })),
        [invoices, customerId])

    const lineOptions = useMemo(
        () => lines.map((item) => {
            const left = Number(item.returnable_quantity ?? 0)
            return {
                value: String(item.id),
                label: left > 0
                    ? `${productLabel(item.product)} (returnable: ${left})`
                    : `${productLabel(item.product)} - all returned`,
                keywords: [item.product?.base?.name, item.product?.name].filter(Boolean),
                disabled: left <= 0,
            }
        }),
        [lines])

    const productOptions = useMemo(
        () => Object.entries(stock).map(([id, item]) => ({
            value: id,
            label: productLabel(item.product),
            keywords: [item.product?.base?.name, item.product?.name].filter(Boolean),
        })),
        [stock])

    // A customer who is not the picked invoice's leaves the invoice behind.
    const onCustomerChange = (next) => {
        setValue("customer", next)
        if (invoice && String(invoice.customer?.id ?? "") !== String(next)) {
            setValue("sales_invoice", "")
        }
    }

    const onReturnCreate = async (data) => {
        const count = Number(data.quantity)
        if (!Number.isInteger(count) || count < 1) {
            toast.error("Enter a quantity of at least 1.")
            return
        }
        if (line && count > most) {
            toast.error(`At most ${most} can still be returned from this line.`)
            return
        }
        if (salesInvoiceId && !line) {
            toast.error("Pick the item that came back from this invoice.")
            return
        }
        if (!salesInvoiceId && !data.product) {
            toast.error("Pick the product that came back.")
            return
        }
        if (data.cash_back && !data.account) {
            toast.error("Pick the money account the cash was given from.")
            return
        }

        const payload: Record<string, unknown> = {
            return_date: data.return_date,
            quantity: count,
            reason: data.reason,
            is_damaged: !!data.is_damaged,
            cash_back: !!data.cash_back,
        }
        if (line) {
            payload.invoice_item = line.id
        } else {
            payload.product = Number(data.product)
            if (data.customer) payload.customer = Number(data.customer)
            // Blank takes the stock price on the server.
            payload.unit_price = data.unit_price === "" ? null : Number(data.unit_price)
        }
        if (data.cash_back) payload.account = Number(data.account)

        try {
            const result = await createReturnedItem(token, payload)
            if (result.ok) {
                toast.success("Return saved. Restock it on the Returned Items page.")
                navigate("/returned-items")
                return
            }
            toast.error(result.error || "Failed to save the return.")
        } catch (error) {
            console.log("Error creating the return:", error)
            toast.error("Failed to save the return.")
        }
    }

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
                        onSubmit={handleSubmit(run(onReturnCreate))}
                        className="flex flex-col w-[48%] min-w-[560px] gap-6"
                    >
                        <div className="flex items-center space-x-3">
                            <ArrowLeft
                                className="w-5 h-5 text-muted-foreground cursor-pointer hover:text-primary"
                                onClick={() => navigate("/returned-items")}
                            />
                            <div>
                                <h2 className="text-lg font-semibold">New Sales Return</h2>
                                <p className="text-sm text-muted-foreground">
                                    One product per return. Stock rises when you Restock it.
                                </p>
                            </div>
                        </div>

                        <div className="flex gap-6">
                            <div className="flex-1 min-w-0 space-y-1">
                                <Label htmlFor="sales_invoice">Sales invoice (optional)</Label>
                                <Controller
                                    name="sales_invoice"
                                    control={control}
                                    render={({ field }) => (
                                        <Combobox
                                            id="sales_invoice"
                                            options={invoiceOptions}
                                            value={field.value}
                                            onChange={field.onChange}
                                            loading={invoicesLoading}
                                            placeholder="No invoice"
                                            emptyText={customerId ? "This customer has no invoices to return from." : "No invoices yet."}
                                            notFoundText="No invoice matches that."
                                            clearable
                                        />
                                    )}
                                />
                            </div>
                            <div className="flex-1 min-w-0 space-y-1">
                                <Label htmlFor="customer">Customer (optional)</Label>
                                <Combobox
                                    id="customer"
                                    options={options.customers}
                                    value={customerId}
                                    onChange={onCustomerChange}
                                    loading={options.loading.customers}
                                    placeholder="No customer"
                                    emptyText="No customers yet."
                                    notFoundText="No customer matches that."
                                    disabled={!!invoice}
                                    clearable={!invoice}
                                />
                                {invoice && (
                                    <p className="text-xs text-muted-foreground">The invoice's customer.</p>
                                )}
                            </div>
                        </div>

                        <div className="flex gap-6">
                            <div className="flex-1 min-w-0 space-y-1">
                                <Label htmlFor="return_date">Return date</Label>
                                <Input id="return_date" type="date" min={earliest} {...register("return_date")} />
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
                                {salesInvoiceId ? (
                                    <Controller
                                        name="invoice_item"
                                        control={control}
                                        render={({ field }) => (
                                            <Combobox
                                                id="product"
                                                options={lineOptions}
                                                value={field.value}
                                                onChange={field.onChange}
                                                loading={invoiceLoading}
                                                placeholder="Pick an item from this invoice"
                                                emptyText="This invoice has no items."
                                                notFoundText="No item on this invoice matches that."
                                            />
                                        )}
                                    />
                                ) : (
                                    <Controller
                                        name="product"
                                        control={control}
                                        render={({ field }) => (
                                            <Combobox
                                                id="product"
                                                options={productOptions}
                                                value={field.value}
                                                onChange={field.onChange}
                                                loading={stockLoading}
                                                placeholder="Select product"
                                                emptyText="No products yet."
                                                notFoundText="No product matches that."
                                            />
                                        )}
                                    />
                                )}
                            </div>
                        </div>

                        <div className="flex gap-6">
                            <div className="flex-1 min-w-0 space-y-1">
                                <Label htmlFor="quantity">Quantity</Label>
                                <Input
                                    id="quantity"
                                    type="number"
                                    min={1}
                                    max={most ?? undefined}
                                    {...register("quantity")}
                                />
                                {line && (
                                    <p className="text-xs text-muted-foreground">At most {most}.</p>
                                )}
                            </div>
                            <div className="flex-1 min-w-0 space-y-1">
                                {/* A plain label line, as in the columns beside it, so the fields line up; the return value sits on its right. */}
                                <div className="relative">
                                    <Label htmlFor="unit_price">Price per unit</Label>
                                    {value !== null && (
                                        <span className="absolute right-0 top-1/2 -translate-y-1/2 whitespace-nowrap text-xs text-muted-foreground">
                                            Return value: <span className="font-semibold text-foreground">PKR {money(value)}</span>
                                        </span>
                                    )}
                                </div>
                                {line ? (
                                    <>
                                        <Input id="unit_price" value={money(line.unit_value)} readOnly disabled />
                                        <p className="text-xs text-muted-foreground">
                                            The invoice's price after discounts, without tax.
                                        </p>
                                    </>
                                ) : (
                                    <>
                                        <Input
                                            id="unit_price"
                                            type="number"
                                            min={0}
                                            step="any"
                                            placeholder={stockRow ? `Stock price: ${money(stockRow.unit_price)}` : "Price"}
                                            {...register("unit_price")}
                                        />
                                        <p className="text-xs text-muted-foreground">
                                            Left blank, the stock price is used.
                                        </p>
                                    </>
                                )}
                            </div>
                            {hasAccounting && (
                                <div className="flex-1 min-w-0 space-y-1">
                                    {/* A plain label line, as in the columns beside it, so the fields line up; the tick sits on its right. */}
                                    <div className="relative">
                                        <Label htmlFor="account">Paid from</Label>
                                        <div className="absolute right-0 top-1/2 -translate-y-1/2 flex items-center gap-2">
                                            <Controller
                                                name="cash_back"
                                                control={control}
                                                render={({ field }) => (
                                                    <Checkbox
                                                        id="cash_back"
                                                        checked={!!field.value}
                                                        onCheckedChange={(checked) => field.onChange(checked === true)}
                                                    />
                                                )}
                                            />
                                            <Label htmlFor="cash_back">Cash given back</Label>
                                        </div>
                                    </div>
                                    <Controller
                                        name="account"
                                        control={control}
                                        render={({ field }) => (
                                            <Select onValueChange={field.onChange} value={field.value} disabled={!cashBack}>
                                                <SelectTrigger id="account">
                                                    <SelectValue placeholder="Select account" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {accounts.map((account) => (
                                                        <SelectItem value={String(account.id)} key={account.id}>
                                                            {formatAccountOption(account)}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        )}
                                    />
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
                            <SubmitButton type="submit" pending={pending} pendingLabel="Saving…">
                                Save Return
                            </SubmitButton>
                        </div>
                    </form>
                </main>
            </div>
        </div>
    );
};

export default CreateReturnedItem;
