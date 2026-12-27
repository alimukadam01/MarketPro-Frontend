import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Ban, Plus, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { SubmitButton } from "@/components/ui/submit-button";
import { usePending } from "@/hooks/use-pending";
import Payments, { EMPTY_PENDING_PAYMENTS } from "@/components/ui/payments";
import { InvoiceScreen, InvoiceSection } from "@/components/invoice/InvoiceScreen";
import { InvoiceItemsTable, RowAction } from "@/components/invoice/InvoiceItemsTable";
import {
  EMPTY_LINE_DISCOUNT, EMPTY_LINE_TAX, LineDiscountInput, LineTaxInput,
  discountForSave, taxForSave, type LineDiscountDraft,
} from "@/components/invoice/LineExtrasInputs";
import {
  AmountToggleInput, InvoiceSummaryCard, PaymentButton, SalesStatusPill,
} from "@/components/invoice/InvoiceRail";
import { useAuth } from "../../services/AuthProvider";
import {
  SERVICE_PURCHASE_INVOICES,
  applyHeldPayments,
  attachStagedToInvoice,
  cancelServicePurchaseInvoice,
  createServicePurchaseInvoice,
  getInventoryItemList,
  getJobsList,
  getPeopleList,
  getRateOn,
  getServiceCostPreview,
  getServicePurchaseInvoice,
  uncancelServicePurchaseInvoice,
  updateServicePurchaseInvoice,
} from "../../services/api";
import {
  formatLineDiscount, formatLineTax, lineTax, lineTotal, todayForInput,
} from "../../services/utils";

/**
 * A service invoice the business receives from a worker (Services plan,
 * Phase I): Create with no invoice_id in the route state, Update with one.
 *
 *   New Service Invoice  (Draft)
 *   Worker [Bilal Polish House v]  Invoice no. [BP-118]  Invoice Date [08 Dec]  Date Due [22 Dec]
 *
 *    Job      Add cost to                     Qty  Rate   Disc.  Tax  Amount
 *    Polish   Center Table 4 x 2 / Akhroat     10  4,300  -      -    43,000
 *             20 in stock on 08 Dec; average 20,000.00 -> 22,150.00
 *
 * The status is not picked: Draft until the invoice has a worker and a job,
 * Completed once it has both, Overdue while unpaid past its due date. Cancel
 * and Reinstate sit under Update Invoice, as on a sales invoice.
 *
 * Only a job that adds to stock asks "Add cost to", and the job says whether
 * it must be filled. Its cost is added to that row on the invoice date,
 * spread over every unit then in stock; a line with no stock row is a service
 * expense. A row with nothing in stock is not refused: the line says the cost
 * has nothing to go on, and the invoice still saves.
 *
 * Payments are held in the dialog until Create or Update, as on a purchase
 * invoice. The dialog always opens; only a Completed invoice takes payments,
 * so a draft or cancelled one hands it a total of 0.
 */

const ITEM_COLUMNS = ["Job", "Add cost to", "Qty", "Rate", "Disc.", "Tax", "Amount"];
// Job is narrow - a short name - so "Add cost to" starts close after it and
// takes the rest: the stock row and its note are the long text.
const LINE_GRID =
  "grid grid-cols-[32px_minmax(0,0.5fr)_minmax(0,1.9fr)_64px_88px_56px_56px_104px] items-center gap-3 w-full";

const money = (value) =>
  Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
const average = (value) =>
  value == null ? "-" : Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const shortDay = (iso) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "";

// What cost-preview returns for one line (services/costing.preview).
type CostPreview = {
  in_stock: number;
  average_before: number | null;
  average_after: number | null;
  applies: boolean;
};

type StagedPayment = { id: string; amount: number; status: string; fields: object; imageFile?: File | null };

type Line = {
  key: string;
  id?: number;
  job: string;
  jobName: string;
  ratedBy: string;
  addsToCost: boolean;
  inventoryItem: string;
  itemName: string;
  quantity: number;
  rate: number;
  discount: object;
  tax: object;
  costStatus?: string;
};

/** What a line costs: after its discount, with its tax and its share of the
 *  invoice's tax - the figure added to the stock row (services/models.py). */
const lineCost = (line: Line, subtotal: number, invoiceTax: number) => {
  const value = lineTotal({ ...line, unit_cost: line.rate }, "unit_cost");
  const own = lineTax({ ...line, unit_cost: line.rate }, "unit_cost");
  const share = invoiceTax && subtotal ? (invoiceTax * value) / subtotal : 0;
  return value + own + share;
};

/** The line under "Add cost to": what the cost does to the row that day. */
function CostNote({ line, preview, date }) {
  if (!line.inventoryItem) {
    return <span className="text-xs text-muted-foreground">A service expense</span>;
  }
  if (!preview) return null;
  if (!preview.applies) {
    return (
      <span className="text-xs text-yellow-700">
        No {line.itemName} in stock on {shortDay(date)}: nothing to add the cost to
      </span>
    );
  }
  return (
    <span className="text-xs text-muted-foreground">
      {preview.in_stock} in stock on {shortDay(date)}; average {average(preview.average_before)} → {average(preview.average_after)}
    </span>
  );
}

const ServicePurchaseInvoiceForm = () => {
  const { token } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const invoiceId = location.state?.invoice_id || null;
  const businessId = localStorage.getItem("mp-business-id");
  const { pending, run } = usePending();

  const [loading, setLoading] = useState(!!invoiceId);
  const [saved, setSaved] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [stockRows, setStockRows] = useState([]);
  const [listsLoading, setListsLoading] = useState(true);

  const [worker, setWorker] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [dateIssued, setDateIssued] = useState(todayForInput());
  const [dateDue, setDateDue] = useState("");
  const [notes, setNotes] = useState("");
  const [taxValue, setTaxValue] = useState("0");
  const [taxType, setTaxType] = useState("percentage");
  const [lines, setLines] = useState<Line[]>([]);
  const [previews, setPreviews] = useState<Record<string, CostPreview>>({});
  const [paymentsOpen, setPaymentsOpen] = useState(false);
  // Held until Create (staged) or Update (held), as on a purchase invoice.
  const [stagedPayments, setStagedPayments] = useState<StagedPayment[]>([]);
  const [heldPayments, setHeldPayments] = useState(EMPTY_PENDING_PAYMENTS);
  const [statusPending, setStatusPending] = useState(false);

  // The add-line row.
  const [newJob, setNewJob] = useState("");
  const [newItem, setNewItem] = useState("");
  const [newQuantity, setNewQuantity] = useState("1");
  const [newRate, setNewRate] = useState("0");
  const [newDiscount, setNewDiscount] = useState<LineDiscountDraft>(EMPTY_LINE_DISCOUNT);
  const [newTax, setNewTax] = useState<LineDiscountDraft>(EMPTY_LINE_TAX);

  const loadInvoice = async () => {
    if (!invoiceId) return;
    try {
      const data = await getServicePurchaseInvoice(token, invoiceId);
      if (!data) {
        toast.error("Failed to load the service invoice.");
        return;
      }
      setSaved(data);
      setWorker(data.worker ? String(data.worker.id) : "");
      setInvoiceNumber(data.invoice_number || "");
      setDateIssued((data.date_issued || "").split("T")[0]);
      setDateDue(data.date_due || "");
      setNotes(data.notes || "");
      setTaxValue(String(data.tax?.value ?? 0));
      setTaxType(data.tax?.type || "percentage");
      setLines(data.lines.map((line) => ({
        key: `saved-${line.id}`,
        id: line.id,
        job: String(line.job.id),
        jobName: line.job.name,
        ratedBy: line.job.rated_by,
        addsToCost: !!line.job.adds_to_cost,
        inventoryItem: line.inventory_item ? String(line.inventory_item.id) : "",
        itemName: line.inventory_item?.name || "",
        quantity: line.quantity,
        rate: line.rate,
        discount: line.discount,
        tax: line.tax,
        costStatus: line.cost_status,
      })));
    } catch (error) {
      console.log("Error loading the service invoice:", error);
      toast.error("Failed to load the service invoice.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    const loadLists = async () => {
      try {
        const [people, jobList, items] = await Promise.all([
          getPeopleList(token, { role: "worker" }),
          getJobsList(token),
          getInventoryItemList(token, businessId),
        ]);
        if (people) setWorkers(people);
        else toast.error("Failed to load workers.");
        if (jobList) setJobs(jobList);
        else toast.error("Failed to load jobs.");
        if (items) setStockRows(items);
      } catch (error) {
        console.log("Error loading the lists:", error);
        toast.error("Failed to load the lists.");
      } finally {
        setListsLoading(false);
      }
    };
    loadLists();
    loadInvoice();
  }, [token]);

  // Active workers and jobs, and whichever this invoice already has.
  const workerOptions = useMemo(() => workers
    .filter((person) => person.roles?.worker
      && (person.roles.worker.is_active || String(person.roles.worker.id) === worker))
    .map((person) => ({
      value: String(person.roles.worker.id),
      label: person.business_name ? `${person.name} (${person.business_name})` : person.name,
      keywords: [person.phone].filter(Boolean),
    })), [workers, worker]);

  const jobOptions = useMemo(() => jobs
    .filter((job) => job.is_active || lines.some((line) => line.job === String(job.id)))
    .map((job) => ({ value: String(job.id), label: `${job.name} (${job.rated_by})` })), [jobs, lines]);

  const stockOptions = useMemo(() => stockRows.map((row) => ({
    value: String(row.id), label: row.product, keywords: [String(row.quantity)],
  })), [stockRows]);

  const stockName = (id) => stockRows.find((row) => String(row.id) === String(id))?.product || "";

  // The job picked in the add-line row: whether it asks for a stock row.
  const pickedJob = jobs.find((item) => String(item.id) === newJob);
  const asksStock = !!pickedJob?.adds_to_cost;
  const stockRequired = asksStock && !!pickedJob?.stock_row_required;
  useEffect(() => {
    if (!asksStock) setNewItem("");
  }, [asksStock]);

  // The rate fills from the worker's rate for the job on the invoice date.
  useEffect(() => {
    if (!token || !worker || !newJob) return;
    const fill = async () => {
      try {
        const found = await getRateOn(token, worker, newJob, dateIssued);
        if (found?.rate != null) setNewRate(String(found.rate));
      } catch (error) {
        console.log("Error loading the rate:", error);
      }
    };
    fill();
  }, [token, worker, newJob, dateIssued]);

  const subtotal = lines.reduce((sum, line) => sum + lineTotal({ ...line, unit_cost: line.rate }, "unit_cost"), 0);
  const grossTotal = lines.reduce((sum, line) => sum + Number(line.quantity) * Number(line.rate), 0);
  const lineTaxes = lines.reduce((sum, line) => sum + lineTax({ ...line, unit_cost: line.rate }, "unit_cost"), 0);
  const taxNumber = parseFloat(taxValue || "0") || 0;
  const invoiceTax = taxType === "percentage" ? (subtotal * taxNumber) / 100 : taxNumber;
  const total = subtotal + lineTaxes + invoiceTax;

  // Each line's preview, worked out again when the date, a line or the tax
  // changes.
  const previewKey = JSON.stringify([dateIssued, invoiceTax, lines.map((line) =>
    [line.key, line.inventoryItem, line.quantity, line.rate, line.discount, line.tax])]);
  useEffect(() => {
    if (!token) return;
    const timer = setTimeout(async () => {
      const next = {};
      for (const line of lines) {
        if (!line.inventoryItem) continue;
        try {
          next[line.key] = await getServiceCostPreview(token, {
            inventoryItem: line.inventoryItem, date: dateIssued,
            amount: lineCost(line, subtotal, invoiceTax).toFixed(2), invoice: invoiceId,
          });
        } catch (error) {
          console.log("Error loading the preview:", error);
        }
      }
      setPreviews(next);
    }, 400);
    return () => clearTimeout(timer);
  }, [token, previewKey]);

  const addLine = () => {
    const quantity = parseFloat(newQuantity || "0");
    const rate = parseFloat(newRate || "0");
    if (!newJob) {
      toast.error("Pick a job.");
      return;
    }
    if (!(quantity > 0)) {
      toast.error("The quantity must be more than 0.");
      return;
    }
    if (stockRequired && !newItem) {
      toast.error(`Pick the stock row ${pickedJob.name} adds its cost to.`);
      return;
    }
    setLines([...lines, {
      key: `new-${Date.now()}-${Math.random()}`,
      job: newJob,
      jobName: pickedJob?.name || "",
      ratedBy: pickedJob?.rated_by || "",
      addsToCost: asksStock,
      inventoryItem: asksStock ? newItem : "",
      itemName: stockName(newItem),
      quantity,
      rate,
      discount: discountForSave(newDiscount),
      tax: taxForSave(newTax),
    }]);
    setNewJob("");
    setNewItem("");
    setNewQuantity("1");
    setNewRate("0");
    setNewDiscount(EMPTY_LINE_DISCOUNT);
    setNewTax(EMPTY_LINE_TAX);
  };

  // Paid, as it will stand after Create or Update: only cleared money pays.
  const clearedOf = (rows) => rows
    .filter((p) => !p.status || p.status === "C")
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const paidNow = invoiceId
    ? Number(saved?.amount_paid || 0) - clearedOf(heldPayments.deletes) + clearedOf(heldPayments.adds)
    : clearedOf(stagedPayments);

  // The status the invoice will have once saved (services/models.py).
  const status = saved?.status === "X" ? "X"
    : !worker || lines.length === 0 ? "D"
    : dateDue && dateDue < todayForInput() && total - paidNow > 0.005 ? "O"
    : "C";
  const takesPayments = status === "C" || status === "O";
  // What payments can go against: only a Completed invoice is owed
  // (services/serializers.py refuses one on any other).
  const payableTotal = takesPayments ? total : 0;

  // Back to where the user came from once saved - every MarketPro form does.
  // A page opened with no history in the app goes to the Services list.
  const goBack = () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate("/services");
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    const payload = {
      worker: worker ? Number(worker) : null,
      invoice_number: invoiceNumber || null,
      date_issued: dateIssued,
      date_due: dateDue || null,
      notes,
      tax: { type: taxType, value: taxNumber },
      lines: lines.map((line) => ({
        ...(line.id ? { id: line.id } : {}),
        job: Number(line.job),
        inventory_item: line.inventoryItem ? Number(line.inventoryItem) : null,
        quantity: line.quantity,
        rate: line.rate,
        discount: line.discount,
        tax: line.tax,
      })),
    };
    try {
      if (invoiceId) {
        // Held deletions first and new payments after the update, as on a
        // purchase invoice (applyHeldPayments says why).
        let error = null;
        const { updated, failures } = await applyHeldPayments(
          token, invoiceId, SERVICE_PURCHASE_INVOICES, heldPayments, async () => {
            const result = await updateServicePurchaseInvoice(token, invoiceId, payload);
            error = result.error;
            return result.ok;
          });
        setHeldPayments(EMPTY_PENDING_PAYMENTS);
        if (!updated) {
          toast.error(error || "Failed to update the service invoice.");
          await loadInvoice();
          return;
        }
        if (failures) {
          // Stay, as a purchase invoice does, so the payments can be fixed.
          toast.warning(`Invoice updated, but ${failures} payment change${failures > 1 ? "s" : ""} could not be saved. Check the payments and try again.`);
          await loadInvoice();
          return;
        }
        toast.success("Service invoice updated.");
        goBack();
        return;
      }

      const result = await createServicePurchaseInvoice(token, payload);
      if (!result.ok) {
        toast.error(result.error || "Failed to create the service invoice.");
        return;
      }
      // The invoice exists from here: a payment that fails now is reported
      // as that, and the invoice is opened to add it again.
      const { paymentFailures } = await attachStagedToInvoice(
        token, result.data.id, SERVICE_PURCHASE_INVOICES, { payments: stagedPayments, images: [] });
      if (paymentFailures) {
        toast.warning(`Invoice created, but ${paymentFailures} payment${paymentFailures > 1 ? "s" : ""} could not be saved. Add ${paymentFailures > 1 ? "them" : "it"} again here.`);
        navigate("/services/update-invoice", { state: { invoice_id: result.data.id }, replace: true });
        navigate(0);
        return;
      }
      toast.success("Service invoice created.");
      goBack();
    } catch (error) {
      console.log("Error saving the service invoice:", error);
      toast.error("Failed to save the service invoice.");
    }
  };

  // Cancelling is the one status a person sets. It takes the invoice off the
  // worker's khaata and its cost off stock; reinstating puts both back.
  const changeCancellation = async (cancel) => {
    if (!invoiceId) return;
    setStatusPending(true);
    try {
      const result = cancel
        ? await cancelServicePurchaseInvoice(token, invoiceId)
        : await uncancelServicePurchaseInvoice(token, invoiceId);
      if (result.ok) {
        toast.success(cancel ? "Invoice cancelled." : "Invoice reinstated.");
        await loadInvoice();
      } else {
        toast.error(result.error || `Failed to ${cancel ? "cancel" : "reinstate"} the invoice.`);
      }
    } catch (error) {
      console.log("Error changing the cancellation:", error);
      toast.error(`Failed to ${cancel ? "cancel" : "reinstate"} the invoice.`);
    } finally {
      setStatusPending(false);
    }
  };

  const lineDiscounts = grossTotal - subtotal;
  const summaryLines = [
    ...(lineDiscounts > 0.005 ? [{ label: "Line discounts", value: lineDiscounts, sign: "−" as const }] : []),
    { label: "Subtotal", value: subtotal },
    ...(lineTaxes > 0.005 ? [{ label: "Line tax", value: lineTaxes, sign: "+" as const }] : []),
    ...(invoiceTax ? [{
      label: taxType === "percentage" ? `Tax (${taxNumber}%)` : "Tax",
      value: invoiceTax,
      sign: "+" as const,
    }] : []),
  ];

  const statusNote = (line: Line) => {
    if (!takesPayments) {
      return <span className="text-xs text-muted-foreground">
        {status === "X" ? "Cancelled: not counted" : "Not counted until Completed"}
      </span>;
    }
    return <CostNote line={line} preview={previews[line.key]} date={dateIssued} />;
  };

  return (
    <InvoiceScreen
      title={invoiceId ? `Service Invoice ${saved?.invoice_number || ""}`.trim() : "New Service Invoice"}
      loading={loading}
      // Derived, never picked: the sales pill, which shares the codes.
      status={<SalesStatusPill status={status} />}
      onSubmit={run(onSubmit)}
      fields={
        <div className="grid grid-cols-4 gap-6">
          <div className="space-y-1">
            <Label htmlFor="worker">Worker</Label>
            <Combobox
              id="worker"
              options={workerOptions}
              value={worker}
              onChange={(value) => setWorker(value || "")}
              loading={listsLoading}
              placeholder="Select worker"
              emptyText="No workers yet. Give a person the Worker role on People."
              notFoundText="No worker matches that."
              clearable
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="invoice_number">Invoice no. (optional)</Label>
            <Input id="invoice_number" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)}
                   placeholder="The number on the worker's bill" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="date_issued">Invoice Date</Label>
            <Input id="date_issued" type="date" value={dateIssued} onChange={(e) => setDateIssued(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="date_due">Date Due</Label>
            <Input id="date_due" type="date" value={dateDue} min={dateIssued}
                   onChange={(e) => setDateDue(e.target.value)} />
          </div>
        </div>
      }
      rail={
        <>
          <InvoiceSummaryCard lines={summaryLines} total={total} />
          <div className="space-y-1">
            <Label htmlFor="tax">Tax</Label>
            <AmountToggleInput
              id="tax"
              type={taxType}
              onToggle={() => setTaxType(taxType === "percentage" ? "amount" : "percentage")}
              inputProps={{ type: "number", min: 0, value: taxValue, onChange: (e) => setTaxValue(e.target.value) }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2}
                      placeholder="Add any additional notes here..." />
          </div>
          {/* Always opens, as on sales and purchases. A draft or cancelled
              invoice owes nothing, so the dialog gets 0 and takes no payment. */}
          <PaymentButton total={payableTotal} paid={paidNow} onClick={() => setPaymentsOpen(true)} />
          <SubmitButton type="submit" className="w-full" pending={pending}
                        pendingLabel={invoiceId ? "Updating…" : "Creating…"}>
            {invoiceId ? "Update Invoice" : "Create Invoice"}
          </SubmitButton>
          {/* Cancelling is the one status a person sets, as on a sales invoice. */}
          {invoiceId && (status === "X" ? (
            <Button type="button" variant="outline" className="w-full" disabled={statusPending}
                    onClick={() => changeCancellation(false)}>
              <Undo2 className="w-4 h-4 mr-2" />
              Reinstate Invoice
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="w-full text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive"
              disabled={statusPending || loading}
              onClick={() => changeCancellation(true)}
            >
              <Ban className="w-4 h-4 mr-2" />
              Cancel Invoice
            </Button>
          ))}
        </>
      }
      dialogs={
        invoiceId ? (
          <Payments
            invoiceDate={dateIssued}
            invoiceId={invoiceId}
            invoiceTotal={payableTotal}
            isSalesPayment={false}
            invoiceKind={SERVICE_PURCHASE_INVOICES}
            billsTotal={takesPayments}
            open={paymentsOpen}
            setOpen={setPaymentsOpen}
            pending={heldPayments}
            onPendingChange={setHeldPayments}
          />
        ) : (
          <Payments
            invoiceDate={dateIssued}
            invoiceId={null}
            invoiceTotal={payableTotal}
            isSalesPayment={false}
            invoiceKind={SERVICE_PURCHASE_INVOICES}
            open={paymentsOpen}
            setOpen={setPaymentsOpen}
            stagedPayments={stagedPayments}
            onStagedChange={setStagedPayments}
          />
        )
      }
    >
      <InvoiceSection
        title="Jobs"
        first
        aside={lines.length > 0 ? `${lines.length} line${lines.length > 1 ? "s" : ""}` : undefined}
        pinned={
          <>
            {/* Row 1: job (two parts), quantity, rate, discount, tax. Row 2: "Add
                cost to" under the job, at its width - only for a job that adds
                to stock, as a product's extra fields appear only for the
                products that ask for them. Add Line has a column of its own and
                comes last in the page, so Tab goes tax -> Add cost to -> Add Line. */}
            <div className="grid grid-cols-[repeat(6,minmax(0,1fr))_auto] gap-x-4 gap-y-3 items-end">
              <div className="col-span-2 min-w-0 space-y-1">
                <Label htmlFor="newJob">Job</Label>
                <Combobox
                  id="newJob"
                  options={jobOptions}
                  value={newJob}
                  onChange={setNewJob}
                  loading={listsLoading}
                  placeholder="Select job"
                  emptyText="No jobs yet. Add one on Products & Services."
                  notFoundText="No job matches that."
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="newQuantity">Quantity</Label>
                <Input id="newQuantity" type="number" min={0} step="any" value={newQuantity}
                       onChange={(e) => setNewQuantity(e.target.value)} />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="newRate">Rate</Label>
                <Input id="newRate" type="number" min={0} step="any" value={newRate}
                       onChange={(e) => setNewRate(e.target.value)} />
              </div>
              <LineDiscountInput value={newDiscount} onChange={setNewDiscount} />
              <LineTaxInput value={newTax} onChange={setNewTax} />
              {asksStock && (
                <div className="col-span-2 col-start-1 min-w-0 space-y-1">
                  <Label htmlFor="newItem">
                    Add cost to
                    {stockRequired ? <span className="text-destructive"> *</span> : null}
                  </Label>
                  <Combobox
                    id="newItem"
                    options={stockOptions}
                    value={newItem}
                    onChange={(value) => setNewItem(value || "")}
                    loading={listsLoading}
                    placeholder="Select stock row"
                    emptyText="No stock rows yet."
                    notFoundText="No stock row matches that."
                    clearable={!stockRequired}
                  />
                </div>
              )}
              {/* Placed in row 1, column 7, but last in the page. */}
              <div className="col-start-7 row-start-1">
                <Button type="button" onClick={addLine}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Line
                </Button>
              </div>
            </div>
            <InvoiceItemsTable grid={LINE_GRID} columns={ITEM_COLUMNS} textColumns={2} rows={[]} headerOnly />
          </>
        }
      >
        <InvoiceItemsTable
          rowsOnly
          grid={LINE_GRID}
          columns={ITEM_COLUMNS}
          textColumns={2}
          emptyText="No jobs yet. Pick a job above to add the first line."
          rows={lines.map((line) => ({
            key: line.key,
            cells: [
              <span title={`${line.jobName} (${line.ratedBy})`}>{line.jobName}</span>,
              <div className="flex flex-col min-w-0 leading-5">
                <span className="truncate" title={line.itemName}>{line.itemName || "-"}</span>
                <span className="truncate">{statusNote(line)}</span>
              </div>,
              money(line.quantity),
              money(line.rate),
              formatLineDiscount(line.discount) || "-",
              formatLineTax(line.tax) || "-",
              money(lineTotal({ ...line, unit_cost: line.rate }, "unit_cost")
                + lineTax({ ...line, unit_cost: line.rate }, "unit_cost")),
            ],
            actions: (
              <RowAction label="Remove line" onClick={() => setLines(lines.filter((item) => item.key !== line.key))}>
                <Trash2 className="h-5 w-5" />
              </RowAction>
            ),
          }))}
        />
      </InvoiceSection>
    </InvoiceScreen>
  );
};

export default ServicePurchaseInvoiceForm;
