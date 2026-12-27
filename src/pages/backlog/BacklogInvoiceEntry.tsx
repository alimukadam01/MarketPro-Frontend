import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, Plus, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Payments, { EMPTY_PENDING_PAYMENTS } from "@/components/ui/payments";
import { InvoiceSection } from "@/components/invoice/InvoiceScreen";
import { InvoiceItemsTable, RowAction } from "@/components/invoice/InvoiceItemsTable";
import { ExtraChargesEditor, type ExtraCharge } from "@/components/invoice/ExtraChargesEditor";
import { AmountToggleInput, InvoiceSummaryCard, PaymentButton } from "@/components/invoice/InvoiceRail";
import { EntryShell } from "@/components/backlog/EntryShell";
import { PagePhoto } from "@/components/backlog/PagePhoto";
import { JoinPages } from "@/components/backlog/JoinPages";
import { LookupCombobox, type LookupItem } from "@/components/backlog/LookupCombobox";
import { SentBackNote } from "@/components/backlog/SentBackNote";
import { NewRecordsNote } from "@/components/backlog/NewRecordsNote";
import { NewPartyDialog } from "@/components/backlog/NewRecordDialogs";
import { useEntryFlow } from "@/components/backlog/useEntryFlow";
import type { EntryPage, OwnerEntry, WorkEntry } from "@/components/backlog/meta";
import { useAuth } from "../../../services/AuthProvider";
import {
  createWorkCustomer,
  createWorkSupplier,
  deleteWorkPayment,
  detachWorkPage,
  getWorkOutput,
  getWorkSettlement,
  paymentRequestBody,
  postWorkInvoice,
  postWorkPayment,
  updateWorkOutput,
  workLookup,
} from "../../../services/api";
import {
  PurchaseInvoiceStatusMap, formatLineDiscount, formatLineExtras, formatLineTax, lineTax, lineTotal, normaliseExtraCharges,
  sameLineExtras, isBeforeStockCount, OUT_OF_STOCK_ON_DATE,
} from "../../../services/utils";
import {
  EMPTY_LINE_DISCOUNT, EMPTY_LINE_TAX, ExtraFieldInputs, LineDiscountInput, LineTaxInput,
  answersForSave, discountForSave, missingRequiredField, taxForSave, type LineDiscountDraft,
} from "@/components/invoice/LineExtrasInputs";

type Picked = { id: number | string; label: string; extra_fields?: unknown[] } | null;

type Line = {
  key: string;
  /** The saved line's id; null for a line not saved yet. */
  id: number | null;
  product: number | string;
  label: string;
  quantity: number;
  price: number;
  // plans/product-extra-fields.md: set when a line is added, kept after - a
  // line is not edited in place.
  extra_fields?: Record<string, string | number>;
  extra_fields_display?: { label: string; value: string | number }[];
  discount?: { type?: string; value?: number };
  /** A purchase line's own tax (sales/lines.py); a sale's lines have none. */
  tax?: { type?: string; value?: number };
  /** The extra fields its product asks, to name a new line's answers. */
  fields?: unknown[];
  /** A saved sales line the stock count held back (register BD4). */
  stock_skipped?: boolean;
};

/** A line as the entry form loads it back from the server. */
const savedLine = (line): Line => ({
  key: `saved-${line.id}`,
  id: line.id,
  product: line.product,
  label: line.label,
  quantity: Number(line.quantity),
  price: Number(line.price || 0),
  extra_fields: line.extra_fields || {},
  extra_fields_display: line.extra_fields_display || [],
  discount: line.discount || { type: "percentage", value: 0 },
  ...(line.tax ? { tax: line.tax } : {}),
  stock_skipped: !!line.stock_skipped,
});

/** What a line bills after its discount (services/utils lineTotal). */
const lineAmount = (line: Line) => lineTotal(line, "price");

/** "Base (Variant) · 5674": the answers after the product, values only. */
const lineLabel = (line: Line) => {
  const extras = formatLineExtras({ ...line, product: { base: { extra_fields: line.fields || [] } } });
  return extras ? `${line.label} · ${extras}` : line.label;
};

type StagedPayment = { id: string; amount: number; status: string; fields: object; imageFile?: File | null };

/**
 * A closed section of the invoice column: a bar across the whole column,
 * in the page's own background and ruled off like the fields above, with
 * the section's name, what is in it, and which way it opens. Invoice Items
 * closes to the top and opens downwards; Extra Charges closes to the bottom
 * and opens upwards.
 */
function SectionBar({ title, aside, icon: Icon, onClick, className = "" }: {
  title: string;
  aside: string;
  icon: LucideIcon;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={false}
      className={`group shrink-0 w-full flex items-center justify-between gap-3 bg-background h-14 text-left ${className}`}
    >
      <span className="flex items-baseline gap-3 min-w-0">
        <span className="text-lg font-semibold leading-6 group-hover:text-primary">{title}</span>
        <span className="text-sm text-muted-foreground truncate">{aside}</span>
      </span>
      <Icon className="h-5 w-5 shrink-0 text-muted-foreground group-hover:text-foreground" />
    </button>
  );
}

const money = (value: number) => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
const newKey = () => `line-${Date.now()}-${Math.random()}`;
const dateOnly = (value: string | null) => (value ? String(value).slice(0, 10) : "");

/**
 * A sales or purchase invoice page: the photo, the create screen's fields and
 * items, and its rail - summary, discount and tax, notes, payments, project.
 *
 * The same screen serves the entry person and the owner reviewing the page.
 * Before anything is saved it holds the invoice and its payments on screen;
 * once the page has an invoice (a page sent back, or one under review) it
 * loads it, and Submit / Approve saves the corrections through the invoice's
 * own update.
 *
 * Prices are never filled in from the shop's records: they are typed as
 * written on the bill.
 */
export default function BacklogInvoiceEntry({
  entry,
  mode,
  review,
}: {
  entry: WorkEntry;
  mode: "entry" | "review";
  review?: OwnerEntry | null;
}) {
  const { token } = useAuth();
  const isSales = entry.type === "sales_invoice";
  const priceKey = isSales ? "unit_price" : "unit_cost";
  const partyKind = isSales ? "customers" : "suppliers";
  const partyLabel = isSales ? "Customer" : "Supplier";

  // The invoice's pages (BUGS #003), kept here: joining or detaching one
  // answers with the page as it now is, without reloading the form.
  const [pages, setPages] = useState<EntryPage[]>(entry.pages || []);
  const [canAddPage, setCanAddPage] = useState(!!entry.can_add_page);
  const pagesChanged = (updated: WorkEntry) => {
    setPages(updated.pages || []);
    setCanAddPage(!!updated.can_add_page);
  };
  const detachPage = async (pageId: number) => {
    try {
      const res = await detachWorkPage(token, entry.id, pageId);
      if (res.ok) {
        pagesChanged(res.data);
        toast.success("Page detached. It is back in the queue on its own.");
      } else if (res.error) {
        toast.error(res.error);
      }
    } catch (error) {
      console.log("Error detaching the page:", error);
      toast.error("Failed to detach the page.");
    }
  };

  const existing = (entry.outputs || []).find((o) => o.kind === entry.type) || null;
  const [outputId, setOutputId] = useState<number | null>(existing?.id ?? null);
  const [recordId, setRecordId] = useState<number | null>(existing?.record_id ?? null);
  const [loading, setLoading] = useState(!!existing);

  const [party, setParty] = useState<Picked>(null);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [dateIssued, setDateIssued] = useState("");
  const [dateDue, setDateDue] = useState("");
  const [delivery, setDelivery] = useState("");
  const [status, setStatus] = useState("R");
  const [discount, setDiscount] = useState("0");
  const [discountType, setDiscountType] = useState("amount");
  const [tax, setTax] = useState("0");
  // Which tax rule a saved sale was made under (fix plan 5.3).
  const [taxAfterDiscount, setTaxAfterDiscount] = useState(true);
  const [taxType, setTaxType] = useState("percentage");
  const [notes, setNotes] = useState("");
  const [project, setProject] = useState<Picked>(null);
  const [charges, setCharges] = useState<ExtraCharge[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  // The product picker's list (stock yes/no and count day), to check lines
  // against the bill's date (register BD1-BD5).
  const [variantStock, setVariantStock] = useState<Record<string, LookupItem>>({});
  // One section of the invoice column open at a time, the other a bar: the
  // items by default, the charges when their bar is clicked.
  const [openSection, setOpenSection] = useState<"items" | "charges">("items");

  // The add row, which also takes a line clicked in the table for correcting.
  const [newProduct, setNewProduct] = useState<Picked>(null);
  const [newQuantity, setNewQuantity] = useState("");
  const [newPrice, setNewPrice] = useState("");
  // The add row's extra-field answers and discount.
  const [lineAnswers, setLineAnswers] = useState<Record<string, string>>({});
  const [lineDiscount, setLineDiscount] = useState<LineDiscountDraft>(EMPTY_LINE_DISCOUNT);
  // A purchase line's tax, as on the bill.
  const [lineTaxDraft, setLineTaxDraft] = useState<LineDiscountDraft>(EMPTY_LINE_TAX);

  const [stagedPayments, setStagedPayments] = useState<StagedPayment[]>([]);
  // Once the invoice exists, payments added or deleted in the dialog are held
  // and sent with the save - as on the Update Invoice screens - so a payment
  // is checked against the total as corrected, not the one saved before.
  const [pending, setPending] = useState(EMPTY_PENDING_PAYMENTS);
  const [savedPayments, setSavedPayments] = useState<{ id: number; amount: number; status?: string }[]>([]);
  const [paymentsOpen, setPaymentsOpen] = useState(false);
  // A customer or supplier the page has that MarketPro does not: the create
  // dialog open for it, with what was typed. Products are not created here.
  const [creating, setCreating] = useState<{ kind: "party"; text: string } | null>(null);
  // How much of the saved invoice the party's khaata already settles - never
  // the party's balance. Counted as paid, as on the standard screens.
  const [fromKhaata, setFromKhaata] = useState(0);

  // -- loading a page that already has its invoice ---------------------------

  const loadValues = useCallback(async (id: number) => {
    const res = await getWorkOutput(token, entry.id, id);
    if (!res.ok) {
      if (res.error) toast.error(res.error);
      return null;
    }
    return res.data.values;
  }, [token, entry.id]);

  useEffect(() => {
    if (!existing || !token) return;
    const fill = async () => {
      try {
        const values = await loadValues(existing.id);
        if (!values) return;
        setParty(values.party ? { id: values.party.id, label: values.party.label } : null);
        setInvoiceNumber(values.invoice_number || "");
        setDateIssued(dateOnly(values.date_issued));
        setDateDue(dateOnly(values.date_due));
        setDelivery(dateOnly(values.delivery));
        if (values.status) setStatus(values.status);
        if (values.discount?.type) {
          setDiscount(String(values.discount.value ?? 0));
          setDiscountType(values.discount.type);
        }
        if (values.tax?.type) {
          setTax(String(values.tax.value ?? 0));
          setTaxType(values.tax.type);
        }
        setNotes(values.notes || "");
        setProject(values.project ? { id: values.project.id, label: values.project.label } : null);
        setCharges(values.extra_charges || []);
        setTaxAfterDiscount(values.tax_after_discount !== false);
        setLines((values.lines || []).map(savedLine));
        setSavedPayments(values.payments || []);
      } catch (error) {
        console.log("Error loading the invoice:", error);
        toast.error("Failed to load the invoice entered from this page.");
      } finally {
        setLoading(false);
      }
    };
    fill();
    // Once per page: the screen is keyed on the entry, so a new page remounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // -- the figures -----------------------------------------------------------

  // Each line after its own discount; the gross beside it gives the Line
  // discounts row.
  const subtotal = lines.reduce((sum, line) => sum + lineAmount(line), 0);
  const lineDiscounts = lines.reduce((sum, line) => sum + line.quantity * line.price, 0) - subtotal;
  const side = isSales ? "sale" : "purchase";
  // The picked product as the extra-field inputs read it.
  const pickedVariant = newProduct ? { base: { extra_fields: newProduct.extra_fields || [] } } : null;
  const discountValue = parseFloat(discount) || 0;
  const taxValue = parseFloat(tax) || 0;
  const discountAmount = isSales ? (discountType === "percentage" ? (subtotal * discountValue) / 100 : discountValue) : 0;
  // A percentage tax after the invoice's discount on a sale, unless the saved
  // invoice was made under the old rule (fix plan 5.3).
  const taxable = isSales && taxAfterDiscount ? subtotal - discountAmount : subtotal;
  const taxAmount = taxType === "percentage" ? (taxable * taxValue) / 100 : taxValue;
  const chargesTotal = isSales ? charges.reduce((sum, c) => sum + (parseFloat(String(c?.amount)) || 0), 0) : 0;
  // A purchase line's own tax, on the line before its discount; the
  // invoice's tax above is on the subtotal, not on it.
  const lineTaxes = isSales ? 0 : lines.reduce((sum, line) => sum + lineTax(line, "price"), 0);
  const total = subtotal - discountAmount + lineTaxes + taxAmount + chargesTotal;
  const chargesOpen = isSales && openSection === "charges";
  const unitCount = lines.reduce((sum, line) => sum + line.quantity, 0);

  const cleared = (rows) => rows
    .filter((p) => !p.status || p.status === "C")
    .reduce((sum, p) => sum + Number(p.amount), 0);
  // What will be paid once the screen is saved: the saved payments less any
  // held for deletion, the held ones to add, and what the khaata covers.
  const paid = outputId
    ? cleared(savedPayments.filter((p) => !pending.deletes.some((d) => d.id === p.id)))
      + cleared(pending.adds) + fromKhaata
    : cleared(stagedPayments);

  // The Disc. column only shows once some line has a discount.
  const anyLineDiscount = lines.some((item) => !!formatLineDiscount(item.discount))
  const anyLineTax = !isSales && lines.some((item) => !!formatLineTax(item.tax))

  const summaryLines = [
    ...(lineDiscounts > 0.005 ? [{ label: "Line discounts", value: lineDiscounts, sign: "−" as const }] : []),
    { label: "Subtotal", value: subtotal },
    ...(discountAmount ? [{ label: "Discount", value: discountAmount, sign: "−" as const }] : []),
    ...(lineTaxes > 0.005 ? [{ label: "Line tax", value: lineTaxes, sign: "+" as const }] : []),
    ...(taxAmount ? [{ label: taxType === "percentage" ? `Tax (${taxValue}%)` : "Tax", value: taxAmount, sign: "+" as const }] : []),
    ...(chargesTotal ? [{ label: "Extra charges", value: chargesTotal, sign: "+" as const }] : []),
  ];

  // -- the add row -----------------------------------------------------------

  const clearAddRow = () => {
    setNewProduct(null);
    setNewQuantity("");
    setNewPrice("");
    setLineAnswers({});
    setLineDiscount(EMPTY_LINE_DISCOUNT);
    setLineTaxDraft(EMPTY_LINE_TAX);
  };

  const addLine = () => {
    const quantity = parseInt(newQuantity, 10);
    const price = parseFloat(newPrice);
    if (!newProduct) {
      toast.error("Pick the product.");
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      toast.error("Enter the quantity on the bill.");
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      toast.error("Enter the price on the bill.");
      return;
    }

    const missing = missingRequiredField(pickedVariant, side, lineAnswers);
    if (missing) {
      toast.error(`Enter the ${missing.label.toLowerCase()}.`);
      document.getElementById(`line-field-${missing.id}`)?.focus();
      return;
    }
    const extras = {
      extra_fields: answersForSave(pickedVariant, side, lineAnswers),
      discount: discountForSave(lineDiscount),
      ...(isSales ? {} : { tax: taxForSave(lineTaxDraft) }),
    };

    // The same product at the same price, with the same answers and discount,
    // joins its line, as on the invoice screens (addOrMergeInvoiceItem). A
    // saved line keeps its id, so the update takes only the extra quantity
    // out of stock. A line is not edited in place: a wrong one is deleted and
    // added again.
    const same = lines.find((line) => String(line.product) === String(newProduct.id) && line.price === price
      && sameLineExtras(line, extras));
    if (same) {
      setLines((prev) => prev.map((line) => line.key === same.key
        ? { ...line, quantity: line.quantity + quantity }
        : line));
      toast.success(`Added ${quantity} to the existing line for this product at this price.`);
    } else {
      setLines((prev) => [...prev, {
        key: newKey(), id: null, product: newProduct.id, label: newProduct.label, quantity, price,
        ...extras, fields: newProduct.extra_fields || [],
      }]);
    }
    clearAddRow();
  };

  const removeLine = (key: string) => {
    setLines((prev) => prev.filter((line) => line.key !== key));
  };


  // -- saving ----------------------------------------------------------------

  const payload = (charges_: ExtraCharge[]) => {
    const common = {
      invoice_number: invoiceNumber.trim(),
      date_issued: dateIssued,
      date_due: dateDue || dateIssued,
      notes,
      tax: { value: taxValue, type: taxType },
      project: project ? Number(project.id) : null,
      items: lines.map((line) => ({
        id: line.id,
        product_id: Number(line.product),
        quantity: line.quantity,
        [priceKey]: line.price,
        extra_fields: line.extra_fields || {},
        discount: line.discount || { type: "percentage", value: 0 },
        ...(isSales ? {} : { tax: line.tax || { type: "percentage", value: 0 } }),
      })),
    };
    return isSales
      ? { ...common, customer: party ? Number(party.id) : null,
          discount: { value: discountValue, type: discountType }, extra_charges: charges_ }
      : { ...common, supplier: party ? Number(party.id) : null, status, delivery: delivery || null };
  };

  // Sales lines the bill's date no longer allows: an item out of stock, not
  // before its count, on a line that would move stock (a new one, or a saved
  // one the count held back). Red, and the bill isn't saved (BD4, BD5).
  const blockedKeys = new Set(isSales ? lines.filter((line) => {
    if (!(line.id === null || line.stock_skipped)) return false;
    const stock = variantStock[String(line.product)];
    return !!stock && stock.in_stock === false && !isBeforeStockCount(stock.counted_at as string, dateIssued);
  }).map((line) => line.key) : []);

  const save = async (): Promise<boolean> => {
    if (blockedKeys.size > 0) {
      toast.error(`${blockedKeys.size === 1 ? "A line is" : `${blockedKeys.size} lines are`} out of stock on this date. Change the date or remove ${blockedKeys.size === 1 ? "it" : "them"}.`);
      return false;
    }
    if (lines.length === 0) {
      toast.error("Add the items on the bill first.");
      return false;
    }
    if (!dateIssued) {
      toast.error("Enter the date on the bill.");
      return false;
    }
    const { charges: cleanCharges, error } = isSales
      ? normaliseExtraCharges(charges)
      : { charges: [], error: null };
    if (error) {
      toast.error(error);
      return false;
    }

    try {
      if (outputId) {
        // The order the Update Invoice screens use (applyHeldPayments):
        // payments held for deletion go first, then the invoice, then the
        // new payments - checked against the corrected total.
        let failures = 0;
        let reason = "";
        for (const payment of pending.deletes) {
          const res = await deleteWorkPayment(token, entry.id, outputId, payment.id);
          if (!res.ok) { failures += 1; reason = reason || res.error || ""; }
        }
        const res = await updateWorkOutput(token, entry.id, outputId, payload(cleanCharges));
        if (!res.ok) {
          if (res.error) toast.error(res.error);
          setPending({ ...pending, deletes: [] });
          await refreshMoney(outputId);
          return false;
        }
        const notSent = [];
        for (const payment of pending.adds) {
          const added = await postWorkPayment(token, entry.id, outputId,
            paymentRequestBody(payment.fields, payment.imageFile));
          if (!added.ok) { failures += 1; reason = reason || added.error || ""; notSent.push(payment); }
        }
        // Whatever did not go through stays held, to try again.
        setPending({ ...EMPTY_PENDING_PAYMENTS, adds: notSent });
        await refreshMoney(outputId);
        if (failures) {
          toast.warning(`Saved, but ${failures} payment change${failures > 1 ? "s" : ""} could not be${reason ? `: ${reason}` : "."}`);
          return false;
        }
        return true;
      }

      const res = await postWorkInvoice(token, entry.id, isSales ? "sales-invoice" : "purchase-invoice",
        payload(cleanCharges));
      if (!res.ok) {
        if (res.error) toast.error(res.error);
        return false;
      }
      const output = res.data.output;
      setOutputId(output.id);
      setRecordId(output.record_id);

      // The payments held on screen, one at a time: each is checked against
      // what is still owed, which depends on the ones before it.
      let failures = 0;
      let reason = "";
      for (const payment of stagedPayments) {
        const body = paymentRequestBody(payment.fields, payment.imageFile);
        const paidRes = await postWorkPayment(token, entry.id, output.id, body);
        if (!paidRes.ok) {
          failures += 1;
          reason = reason || paidRes.error || "";
        }
      }
      setStagedPayments([]);
      if (failures) {
        const values = await loadValues(output.id);
        if (values) setSavedPayments(values.payments || []);
        toast.warning(`Invoice saved, but ${failures} payment${failures > 1 ? "s" : ""} could not be${reason ? `: ${reason}` : "."} Add ${failures > 1 ? "them" : "it"} again, then submit.`);
        return false;
      }
      // The saved lines now have ids: a second submit must update them, not
      // add them again.
      const values = await loadValues(output.id);
      if (values) {
        setLines((values.lines || []).map(savedLine));
        setSavedPayments(values.payments || []);
      }
      return true;
    } catch (error) {
      console.log("Error saving the invoice:", error);
      toast.error("Failed to save the invoice.");
      return false;
    }
  };

  const flow = useEntryFlow({ entry, mode, review, beforeFinish: save, hasOutputs: !!outputId });

  // -- payments --------------------------------------------------------------

  const accountsLoader = useCallback(async () => {
    const rows = await workLookup(token, "accounts", "");
    return rows.map((row) => ({ id: row.id, name: row.label, type: row.type, is_default: row.is_default }));
  }, [token]);

  const loadSettlement = useCallback(async (id: number) => {
    const settled = await getWorkSettlement(token, entry.id, id);
    setFromKhaata(Number(settled?.settled_from_khaata || 0));
    return settled;
  }, [token, entry.id]);

  useEffect(() => {
    if (outputId && token) loadSettlement(outputId);
  }, [outputId, token, loadSettlement]);

  const refreshMoney = async (id: number) => {
    const values = await loadValues(id);
    if (values) setSavedPayments(values.payments || []);
    await loadSettlement(id);
  };

  const liveApi = useMemo(() => outputId ? {
    list: async () => {
      const values = await loadValues(outputId);
      const rows = values?.payments || [];
      setSavedPayments(rows);
      return rows;
    },
    settlement: () => loadSettlement(outputId),
    create: (body) => postWorkPayment(token, entry.id, outputId, body),
    remove: (paymentId) => deleteWorkPayment(token, entry.id, outputId, paymentId),
  } : null, [outputId, token, entry.id, loadValues, loadSettlement]);

  // -- the screen ------------------------------------------------------------

  const fields = (
    <div className={`grid gap-4 ${isSales ? "grid-cols-4" : "grid-cols-3"}`}>
      <div className="space-y-1">
        <Label htmlFor="party">{partyLabel}</Label>
        <LookupCombobox
          id="party"
          kind={partyKind}
          value={party?.id ?? ""}
          selectedLabel={party?.label}
          onChange={(item: LookupItem | null) => setParty(item ? { id: item.id, label: item.label } : null)}
          onCreate={(text) => setCreating({ kind: "party", text })}
          createNoun={partyLabel.toLowerCase()}
          placeholder={`Select ${partyLabel.toLowerCase()}`}
          emptyText={`No ${partyKind} yet.`}
          notFoundText={`No ${partyLabel.toLowerCase()} matches that. Check the glossary.`}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="invoice_number">Invoice no.</Label>
        <Input id="invoice_number" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="As on the bill" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="date_issued">{isSales ? "Date Issued" : "Invoice Date"}</Label>
        <Input id="date_issued" type="date" value={dateIssued} onChange={(e) => setDateIssued(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="date_due">Date Due</Label>
        <Input id="date_due" type="date" value={dateDue} onChange={(e) => setDateDue(e.target.value)} />
      </div>
      {!isSales && (
        <>
          <div className="space-y-1">
            <Label htmlFor="delivery">Delivery Date</Label>
            <Input id="delivery" type="date" value={delivery} onChange={(e) => setDelivery(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="purchase_status">Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="purchase_status"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(PurchaseInvoiceStatusMap).map(([key, label]) => (
                  <SelectItem key={key} value={key}>{label as string}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </>
      )}
    </div>
  );

  const priceLabel = isSales ? "Unit Price" : "Unit Cost";
  // A purchase line has a Tax column too.
  const columns = isSales
    ? ["Product", "Qty", "Price", "Disc.", "Total"]
    : ["Product", "Qty", "Cost", "Disc.", "Tax", "Total"];

  return (
    <EntryShell
      mode={mode}
      title={`Item #${entry.id}`}
      aside={flow.aside}
      actions={flow.actions}
      backTo={mode === "review" ? "/backlog" : "/backlog/work"}
      loading={loading}
      dialogs={
        <>
          {flow.dialogs}
          <Payments
            invoiceDate={dateIssued}
            invoiceId={recordId}
            invoiceTotal={total}
            isSalesPayment={isSales}
            open={paymentsOpen}
            setOpen={setPaymentsOpen}
            stagedPayments={stagedPayments}
            onStagedChange={outputId ? undefined : setStagedPayments}
            pending={pending}
            onPendingChange={outputId ? setPending : undefined}
            // A draft (no lines) or cancelled invoice bills nothing.
            billsTotal={isSales ? lines.length > 0 : !["C", "D"].includes(status)}
            accountsLoader={accountsLoader}
            liveApi={liveApi}
          />
          <NewPartyDialog
            open={creating?.kind === "party"}
            setOpen={(open) => { if (!open) setCreating(null); }}
            kind={isSales ? "customer" : "supplier"}
            initialName={creating?.text || ""}
            create={(data) => (isSales ? createWorkCustomer : createWorkSupplier)(token, entry.id, data)}
            withBalance={false}
            onCreated={(item) => setParty({ id: item.id, label: item.label })}
          />
        </>
      }
    >
      {/* Never shorter than the fields, a few lines of the open section and
          the other one's bar need: on a short screen the page scrolls
          (EntryShell) instead of the open section being squeezed to nothing. */}
      <div className="h-full flex gap-6 min-h-[480px]">
        {/* The photo and, under it at its width, Add the next page. */}
        <div className="w-[360px] shrink-0 min-h-0 flex flex-col gap-3">
          <PagePhoto src={entry.image} pages={pages} onDetach={mode === "entry" ? detachPage : undefined}
            className="flex-1" />
          {mode === "entry" && <JoinPages entryId={entry.id} canAdd={canAddPage} onChanged={pagesChanged} />}
        </div>

        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          <div className="shrink-0 space-y-4 pb-6 border-b border-border">
            {mode === "entry" ? <SentBackNote entry={entry} /> : <NewRecordsNote review={review} />}
            {fields}
          </div>

          {chargesOpen && (
            <SectionBar
              title="Invoice Items"
              aside={lines.length > 0 ? `${lines.length} items · ${unitCount} units` : "No items yet"}
              icon={ChevronDown}
              onClick={() => setOpenSection("items")}
              className="border-b border-border"
            />
          )}

          {/* Hidden rather than unmounted when closed, so a line or a charge
              half typed survives switching sections. */}
          <div className={`${chargesOpen ? "hidden" : "flex-1"} min-h-[220px] overflow-y-auto no-scrollbar -ml-1 pl-1 pr-1 pb-4`}>
            <InvoiceSection
              title="Invoice Items"
              first
              aside={lines.length > 0 ? `${lines.length} items · ${unitCount} units` : undefined}
              pinned={
                <>
                  {/* Row 1: product (two parts), quantity, price, discount. Row 2: the
                      product's extra fields, one part each. Add Item has a column of its own
                      and comes last in the page, so Tab goes discount -> extra fields -> Add Item. */}
                  <div className={`grid ${isSales ? "grid-cols-[repeat(5,minmax(0,1fr))_auto]" : "grid-cols-[repeat(6,minmax(0,1fr))_auto]"} gap-x-4 gap-y-3 items-end`}>
                    <div className="col-span-2 min-w-0 space-y-1">
                      <Label htmlFor="newProduct">Product</Label>
                      <LookupCombobox
                        id="newProduct"
                        kind="variants"
                        value={newProduct?.id ?? ""}
                        selectedLabel={newProduct?.label}
                        onChange={(item) => {
                          setNewProduct(item ? { id: item.id, label: item.label, extra_fields: (item.extra_fields as unknown[]) || [] } : null);
                          setLineAnswers({});
                        }}
                        markOutOfStock={isSales}
                        requireCountedStock
                        saleDate={isSales ? dateIssued : undefined}
                        onItemsLoaded={(items) => setVariantStock(Object.fromEntries(items.map((item) => [String(item.id), item])))}
                        placeholder="Select product"
                        emptyText="No products yet."
                        notFoundText="No product matches that. Check the glossary."
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <Label htmlFor="newQuantity">Qty</Label>
                      <Input id="newQuantity" type="number" min="0" value={newQuantity} onChange={(e) => setNewQuantity(e.target.value)} />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <Label htmlFor="newPrice">{priceLabel}</Label>
                      <Input id="newPrice" type="number" min="0" step="0.01" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} />
                    </div>
                    <LineDiscountInput value={lineDiscount} onChange={setLineDiscount} idPrefix="entry-line" />
                    {!isSales && <LineTaxInput value={lineTaxDraft} onChange={setLineTaxDraft} idPrefix="entry-line" />}
                    <ExtraFieldInputs
                      variant={pickedVariant}
                      side={side}
                      answers={lineAnswers}
                      onChange={setLineAnswers}
                      onEnter={addLine}
                    />
                    {/* Placed in row 1 after the last input, but last in the page: Tab reaches it after the extra fields. */}
                    <div className={`${isSales ? "col-start-6" : "col-start-7"} row-start-1`}>
                      <Button type="button" onClick={addLine}>
                        <Plus className="h-4 w-4 mr-2" />
                        Add Item
                      </Button>
                    </div>
                  </div>
                  {/* Gives way on a short screen. */}
                  <p className="text-xs text-muted-foreground [@media(max-height:760px)]:hidden">
                    Prices are not filled in - type them as written on the bill.
                  </p>
                  <InvoiceItemsTable showDiscount={anyLineDiscount} showTax={anyLineTax} columns={columns} rows={[]} headerOnly />
                </>
              }
            >
              <InvoiceItemsTable showDiscount={anyLineDiscount} showTax={anyLineTax}
                rowsOnly
                columns={columns}
                emptyText="No items yet. Pick a product above to add the first one."
                rows={lines.map((line) => ({
                  key: line.key,
                  invalid: blockedKeys.has(line.key),
                  cells: [
                    blockedKeys.has(line.key) ? (
                      <div className="min-w-0 leading-5">
                        <div className="truncate" title={lineLabel(line)}>{lineLabel(line)}</div>
                        <div className="text-xs text-destructive">{OUT_OF_STOCK_ON_DATE}</div>
                      </div>
                    ) : <span title={lineLabel(line)}>{lineLabel(line)}</span>,
                    line.quantity,
                    money(line.price),
                    formatLineDiscount(line.discount),
                    ...(isSales ? [] : [formatLineTax(line.tax)]),
                    `PKR ${money(lineAmount(line))}`,
                  ],
                  actions: (
                    <RowAction label="Delete item" onClick={() => removeLine(line.key)}>
                      <Trash2 className="h-5 w-5" />
                    </RowAction>
                  ),
                }))}
              />
            </InvoiceSection>
          </div>

          {isSales && (
            <div className={`${chargesOpen ? "flex-1" : "hidden"} min-h-[220px] overflow-y-auto no-scrollbar -ml-1 pl-1 pr-1 pb-4`}>
              <ExtraChargesEditor charges={charges} onChange={setCharges} />
            </div>
          )}

          {isSales && !chargesOpen && (
            <SectionBar
              title="Extra Charges"
              aside={charges.length > 0
                ? `${charges.length} charge${charges.length > 1 ? "s" : ""} · PKR ${money(chargesTotal)}`
                : "None yet"}
              icon={ChevronUp}
              onClick={() => setOpenSection("charges")}
              className="border-t border-border"
            />
          )}
        </div>

        <aside className="w-[288px] shrink-0 flex flex-col gap-3">
          <InvoiceSummaryCard lines={summaryLines} total={total} />
          <div className={`grid gap-3 ${isSales ? "grid-cols-2" : "grid-cols-1"}`}>
            {isSales && (
              <div className="space-y-1">
                <Label htmlFor="discount">Discount</Label>
                <AmountToggleInput
                  id="discount"
                  type={discountType}
                  onToggle={() => setDiscountType(discountType === "percentage" ? "amount" : "percentage")}
                  inputProps={{ value: discount, onChange: (e) => setDiscount(e.target.value) }}
                />
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="tax">Tax</Label>
              <AmountToggleInput
                id="tax"
                type={taxType}
                onToggle={() => setTaxType(taxType === "percentage" ? "amount" : "percentage")}
                inputProps={{ value: tax, onChange: (e) => setTax(e.target.value) }}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything else written on the bill" />
          </div>
          <PaymentButton total={total} paid={paid} onClick={() => setPaymentsOpen(true)} />
          <LookupCombobox
            id="project"
            kind="projects"
            className="w-full"
            value={project?.id ?? ""}
            selectedLabel={project?.label}
            onChange={(item) => setProject(item ? { id: item.id, label: item.label } : null)}
            placeholder="Add to project"
            emptyText="No projects yet."
            notFoundText="No project matches that."
            clearable
          />
        </aside>
      </div>
    </EntryShell>
  );
}

