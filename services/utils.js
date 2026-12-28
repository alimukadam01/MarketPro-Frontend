import { BASE_URL } from './api'

// Derived on the backend from the invoice itself: no lines -> Draft, lines
// -> Completed, a balance past the due date -> Overdue. Cancelled is the only
// value a person sets. "Sent" and "Partially Completed" no longer exist - the
// latter was never a document state, just a record of how much stock had left.
export const SalesInvoiceStatusMap = {
  D: "Draft",
  O: "Overdue",
  X: "Cancelled",
  C: "Completed",
};

// Exactly PurchaseInvoice.PURCHASE_INVOICE_STATUS_CHOICES, in that order. This
// used to offer "S" (Sent) and "X" (Cancelled), neither of which the backend
// accepts - it rejected both - and it has no Sent at all.
//
// Note that "C" is CANCELLED here but COMPLETED on a sales invoice: colour a
// purchase status with getPurchaseStatusColor, never getStatusColor.
export const PurchaseInvoiceStatusMap = {
  D: "Draft",
  R: "Received",
  PR: "Partially Received",
  C: "Cancelled",
  O: "Overdue",
};

// Service invoices (services app): the sales codes. Draft until it has a
// worker and a job; Overdue is a Completed one unpaid past its due date.
export const ServiceInvoiceStatusMap = { D: "Draft", C: "Completed", O: "Overdue", X: "Cancelled" };

export const PaymentStatusMap = {
  P: "Paid",
  PP: "Partially Paid",
  PEN: "Pending",
  C: "Cancelled",
  RF: "Refunded",
};

export const ReturnTypeMap = {
  to_invoice: "To Invoice",
  to_inventory: "To Inventory",
};

export const ProjectStatusMap = {
  P: "Planned",
  IP: "In Progress",
  C: "Completed",
  X: "Cancelled",
};

export const PQStatusMap = {
  D: "Draft",
  S: "Sent",
  A: "Accepted",
  R: "Rejected",
  X: "Cancelled",
};

const ConfigKeys = [
  "sales",
  "purchases",
  "projects",
  "inventory",
  "returned_items",
  "quotations",
  "products",
  "customers",
  "suppliers",
  "locations",
  "expenses",
  "accounting",
  "targets",
  "services",
];

// The purchase-side twin of getStatusColor below. Separate because the two
// models disagree on "C": shared, a cancelled purchase was painted green.
export const getPurchaseStatusColor = (status) => {
  switch (status) {
    case "R":
      return "bg-green-100 text-green-700";
    case "D":
    case "PR":
      return "bg-yellow-100 text-yellow-700";
    case "C":
    case "O":
      return "bg-red-100 text-red-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
};

export const getStatusColor = (status) => {
  switch (status) {
    case "C":
    case "R":
      return "bg-green-100 text-green-700";
    case "D":
    // Still reached: PQStatusMap uses S for a sent quotation.
    case "S":
      return "bg-yellow-100 text-yellow-700";
    case "X":
    case "O":
      return "bg-red-100 text-red-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
};

// Extra charges in the shape the API accepts: labels trimmed, amounts turned
// into numbers, and the empty rows a form inevitably leaves behind dropped.
//
// <Input> yields strings, so an untouched amount is "" and Number("") is 0
// while float("") on the server raises - the rows have to be cleaned here
// either way.
//
// Returns { error } instead of a list for a row that is half filled. An amount
// with no label is refused by the server, and naming the row is a good deal
// better than the generic failure toast the caller would otherwise show.
export const normaliseExtraCharges = (rows) => {
  const charges = [];

  for (let index = 0; index < (rows || []).length; index += 1) {
    const row = rows[index];
    const label = String(row?.label ?? "").trim();
    const amount = parseFloat(row?.amount);
    const hasAmount = Number.isFinite(amount) && amount !== 0;

    // Wholly untouched: not an error, just a row nobody filled in.
    if (!label && !hasAmount) continue;

    if (!label) {
      return { error: `Extra charge ${index + 1} needs a label.` };
    }
    if (row?.amount !== "" && !Number.isFinite(amount)) {
      return { error: `The amount on "${label}" is not a number.` };
    }
    if (amount < 0) {
      return { error: `The amount on "${label}" cannot be negative.` };
    }

    // A label with no amount is dropped rather than refused, matching the
    // server: it is a row someone started and abandoned.
    if (!hasAmount) continue;

    charges.push({ label, amount: Math.round(amount * 100) / 100 });
  }

  return { charges };
};

// Mirrors the payment_status property on the invoice models.
export const derivePaymentStatus = (amountPaid, total) => {
  const paid = Number(amountPaid) || 0;
  const invoiceTotal = Number(total) || 0;

  if (invoiceTotal > 0 && paid >= invoiceTotal) return "P";
  if (paid > 0) return "PP";
  return "PEN";
};

export const getPaymentStatusColor = (paymentStatus) => {
  switch (paymentStatus) {
    case "P":
      return "bg-green-100 text-green-700";
    case "PP":
    case "PEN":
      return "bg-yellow-100 text-yellow-700";
    case "C":
    case "RF":
      return "bg-red-100 text-red-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
};

// The business runs on one clock. Pinning it here means a browser set to a
// different timezone still sees and sends the same day the backend does.
export const BUSINESS_TIME_ZONE = "Asia/Karachi";

export const formatDate = (dateString) => {
  const date = new Date(dateString);
  // Format: DD/MM/YYYY
  return date.toLocaleDateString("en-GB", { timeZone: BUSINESS_TIME_ZONE });
};

/**
 * Today as YYYY-MM-DD in the business timezone. Use this for date inputs —
 * `new Date().toISOString()` converts to UTC first, so it reports yesterday
 * for the first five hours of every local day.
 */
/**
 * Back-dated sales of items out of stock (register BD1-BD4). A sale dated
 * strictly before the day of an item's stock count moves no stock (the count
 * already has it, sales/stock_rule.py), so the sales screens let an item that
 * has run out be picked on such an invoice. Both are "YYYY-MM-DD"; an item
 * never counted gets no exemption.
 */
export const isBeforeStockCount = (countedDay, invoiceDate) =>
  !!countedDay && !!invoiceDate && invoiceDate < countedDay;

/** Whether a stock row (from get_available_items) can go on a sale on this date. */
export const canSellOn = (stockRow, invoiceDate) =>
  Number(stockRow?.available_quantity) > 0 || isBeforeStockCount(stockRow?.stock_counted_at, invoiceDate);

/** The picker's label for a stock row on a sale dated `invoiceDate`. */
export const saleProductLabel = (stockRow, invoiceDate) => {
  const name = `${stockRow.product.base.name} (${stockRow.product.name})`;
  if (Number(stockRow.available_quantity) > 0) return `${name} (available: ${stockRow.available_quantity})`;
  return isBeforeStockCount(stockRow.stock_counted_at, invoiceDate)
    ? `${name} - won't change stock`
    : `${name} - out of stock`;
};

/** Shown on a line that would now take an out-of-stock item below 0. */
export const OUT_OF_STOCK_ON_DATE = "Out of stock on this date";

export const todayForInput = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  return parts; // en-CA already yields YYYY-MM-DD
};

/**
 * A cleared date input for a field the API allows to be null.
 *
 * An empty `<input type="date">` reads back as "", and DRF accepts null on a
 * nullable date but rejects "" with "Date has wrong format. Use one of these
 * formats instead: YYYY-MM-DD." Reading a record that has no due date and
 * saving it unchanged is enough to trigger that, so every nullable date has
 * to go through here on the way out.
 */
/**
 * Adds a line to an invoice's items, merging it when it is the same line twice.
 *
 * The same product may legitimately appear more than once at DIFFERENT prices
 * - four paint colours billed off one base product, an old price beside a new
 * one - so those stay separate lines. At the SAME price it is one line entered
 * twice, so the quantity joins the row already there instead of making a
 * duplicate the server refuses.
 *
 * `priceKey` is "unit_price" on sales and "unit_cost" on purchases.
 * Returns a new array and never mutates the one passed in; the caller can
 * compare lengths to see whether a merge happened.
 */
export const addOrMergeInvoiceItem = (items, newItem, priceKey = "unit_price") => {
  const list = items || [];
  const samePrice = (a, b) => Number(a[priceKey]) === Number(b[priceKey]);
  // The same line also means the same extra-field answers (the colour code)
  // and the same discount: a gallon in 1453 and one in 5674 are two lines, as
  // the server's UNIQUE key says (plans/product-extra-fields.md).
  const index = list.findIndex(
    (item) =>
      String(item.product?.id) === String(newItem.product?.id) &&
      samePrice(item, newItem) &&
      sameLineExtras(item, newItem)
  );

  if (index === -1) return [...list, newItem];

  return list.map((item, position) => {
    if (position !== index) return item;
    const quantity = Number(item.quantity) + Number(newItem.quantity);
    const merged = { ...item, quantity };
    return { ...merged, total: lineTotal(merged, priceKey) };
  });
};

// -- Invoice line extras: extra-field answers and a line discount ------------
// The server writes one canonical form (sales/lines.py); these mirror it so a
// screen merges, adds up and shows a line exactly as the backend will.

const canonicalNumber = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.round(number * 100) / 100;
};

/** {"<field id>": answer} with blanks dropped and keys in order. */
export const canonicalExtraFields = (answers) => {
  const out = {};
  Object.keys(answers || {})
    .sort((a, b) => Number(a) - Number(b))
    .forEach((key) => {
      const value = answers[key];
      if (value === null || value === undefined || String(value).trim() === "") return;
      out[key] = typeof value === "number" ? value : String(value).trim();
    });
  return out;
};

/** {} for no discount (or 0), else {type, value}. */
export const canonicalLineDiscount = (discount) => {
  const value = canonicalNumber(discount?.value);
  if (!discount || !["percentage", "amount"].includes(discount.type) || !value || value <= 0) return {};
  return { type: discount.type, value };
};

/** {} for no tax (or 0), else {type, value}: a purchase line's own tax. */
export const canonicalLineTax = (tax) => canonicalLineDiscount(tax);

// The same line means the same answers, discount and - on a purchase - tax,
// as the server's UNIQUE key says.
export const sameLineExtras = (a, b) =>
  JSON.stringify(canonicalExtraFields(a?.extra_fields)) === JSON.stringify(canonicalExtraFields(b?.extra_fields)) &&
  JSON.stringify(canonicalLineDiscount(a?.discount)) === JSON.stringify(canonicalLineDiscount(b?.discount)) &&
  JSON.stringify(canonicalLineTax(a?.tax)) === JSON.stringify(canonicalLineTax(b?.tax));

/**
 * What a line bills after its discount - the one sum, kept equal to
 * sales/lines.py: line_total. A percentage is off the line; an amount is off
 * the whole line, shrinking with a return (`returned_quantity`, sales only).
 */
export const lineTotal = (item, priceKey = "unit_price") => {
  const quantity = Number(item?.quantity) || 0;
  const gross = quantity * (Number(item?.[priceKey]) || 0);
  const discount = canonicalLineDiscount(item?.discount);
  if (!discount.type) return gross;
  if (discount.type === "percentage") return gross - (gross * discount.value) / 100;
  const returned = Number(item?.returned_quantity) || 0;
  const whole = quantity + returned;
  return gross - (whole ? (discount.value * quantity) / whole : 0);
};

/**
 * What a purchase line's own tax charges, kept equal to sales/lines.py:
 * line_tax. A percentage is on quantity x price BEFORE the line's discount,
 * as the supplier's bill works it out; an amount is the bill's figure.
 */
export const lineTax = (item, priceKey = "unit_cost") => {
  const tax = canonicalLineTax(item?.tax);
  if (!tax.type) return 0;
  if (tax.type === "amount") return tax.value;
  return (Number(item?.quantity) || 0) * (Number(item?.[priceKey]) || 0) * tax.value / 100;
};

/** "18%", "500" or "" for a purchase line's Tax column. */
export const formatLineTax = (tax) => formatLineDiscount(tax);

/** The extra fields a product's lines ask for on this side ("sale" or "purchase"). */
export const askedFields = (variant, side) =>
  (variant?.base?.extra_fields || []).filter(
    (field) => field.applies_to === side || field.applies_to === "both");

/** "5674 · 12": a line's answers for the line tables - the values only, in
 *  field order, without the field names. A saved line has them as display
 *  rows; a new one has its raw answers, already in the same order. */
export const formatLineExtras = (item) => {
  if (item?.extra_fields_display?.length) {
    return item.extra_fields_display.map((row) => row.value).join(" · ");
  }
  return Object.values(canonicalExtraFields(item?.extra_fields)).join(" · ");
};

/** "10%", "500" or "" for a line's Disc. column. */
export const formatLineDiscount = (discount) => {
  const d = canonicalLineDiscount(discount);
  if (!d.type) return "";
  return d.type === "percentage" ? `${d.value}%` : Number(d.value).toLocaleString();
};

/** A line's product cell: "Base (Variant)", then its answers. */
export const lineProductLabel = (item) => {
  const name = `${item?.product?.base?.name ?? ""} (${item?.product?.name ?? ""})`;
  const extras = formatLineExtras(item);
  return extras ? `${name} · ${extras}` : name;
};

export const nullIfBlank = (value) =>
  value === "" || value === undefined || value === null ? null : value;

/**
 * A date input's value as a datetime, for the fields the backend stores as
 * DateTimeField (date_issued on both invoice types).
 *
 * Posting the bare YYYY-MM-DD parses as midnight, and midnight in
 * Asia/Karachi is 19:00 UTC the day before — so anything reading the raw UTC
 * date lands a day early, which is the trap local_date() exists to work
 * around. Midday is clear of both ends of the day.
 *
 * Deliberately sent without an offset: the backend applies its own TIME_ZONE,
 * so this keeps working if that ever changes, and there is no +05:00 hardcoded
 * in the client.
 */
export const dateInputToDateTime = (value) =>
  value ? `${value}T12:00:00` : null;

export function transformExpense(data) {
  return {
    id: data.id,
    name: data.name,
    category: ExpenseCategoryLabels[data.category] || "-",
    desc: data.desc,
    amount: data.amount,
    paid_from: data.paid_from_name || "-",
    // The day the money went out - the date its transaction carries, as the
    // transactions list shows it - not the day the row was typed in.
    expense_date: formatDate(data.expense_date || data.created_at)
  }
}

export const TransactionTypeMap = {
  sale_payment: "Sale Payment",
  // Person payments (khaata engine plan, R3): on-account money in or out
  // belongs to the person and settles their oldest debts on that side.
  payment_received: "Payment Received",
  payment_made: "Payment Made",
  // The codes they replaced. Every stored row was renamed, but older audit
  // events still carry these, so they keep a label.
  customer_receipt: "Customer Payment",
  supplier_payment: "Supplier Payment",
  purchase_return_refund: "Purchase Return Refund",
  owner_capital: "Owner Capital",
  loan_received: "Loan Received",
  other_income: "Other Income",
  purchase_payment: "Purchase Payment",
  // Paid on a service invoice (services app); recorded from its payments
  // dialog only, so it is in no create group below.
  service_purchase_payment: "Service Invoice Payment",
  sales_return_refund: "Sales Return Refund",
  expense: "Expense",
  salary_payment: "Salary Payment",
  owner_drawings: "Owner Drawings",
  loan_repayment: "Loan Repayment",
  other_payment: "Other Payment",
  transfer: "Account Transfer",
  cash_adjustment: "Cash Adjustment",
  customer_credit_note: "Customer Credit Note",
  customer_debit_note: "Customer Debit Note",
  supplier_credit_note: "Supplier Credit Note",
  supplier_debit_note: "Supplier Debit Note",
  loan_given: "Loan Given",
  loan_recovered: "Loan Recovered",
  set_off_receivable: "Set-off (Receivable)",
  set_off_payable: "Set-off (Payable)",
};

// A loan names the person, whatever their roles (register #28); a repayment
// may name the loan it repays. Set-offs come from the person page only.
export const LoanTransactionTypes = ["loan_given", "loan_recovered", "loan_received", "loan_repayment"];
export const LoanRepaidBy = { loan_given: "loan_recovered", loan_received: "loan_repayment" };
export const isLoanType = (type) => LoanTransactionTypes.includes(type);
/** The loan type a repayment type repays, or null. */
export const loanRepaidByType = (type) =>
  Object.keys(LoanRepaidBy).find((loanType) => LoanRepaidBy[loanType] === type) || null;

/**
 * What a recovery or repayment naming this loan may still take (K3): the
 * loan less what the repayments naming it have taken (`loan_repaid`, pending
 * cheques included). `own` adds back the amount of the repayment being edited.
 */
export const loanLeft = (loan, own = 0) =>
  Math.max(Number(loan?.amount || 0) - Number(loan?.loan_repaid || 0) + Number(own || 0), 0);

/** What money beyond a loan is recorded as instead (K3). */
export const loanOnAccountLabel = (loanType) =>
  loanType === "loan_given" ? "Payment Received" : "Payment Made";

/**
 * Why a recovery or repayment of `amount` on `day` can't name `loan`, or
 * null. The server says the same (accounts/loans.py); this only says it
 * before the round trip.
 */
export const loanRepaymentError = (loan, loanType, amount, day, own = 0) => {
  if (!loan) return null;
  if (day && loan.date && day < loan.date) {
    return `A loan ${loanType === "loan_given" ? "recovery" : "repayment"} can't be dated before its loan (${formatDate(loan.date)}).`;
  }
  const left = loanLeft(loan, own);
  if (Number(amount) > left) {
    return `This loan can take at most ${formatCurrency(left)} more. Record anything beyond it as a ${loanOnAccountLabel(loanType)}.`;
  }
  return null;
};

/**
 * Notes move no money: no account, no payment method, no cheque, always
 * cleared. A credit note lowers the party's khaata, a debit note raises it,
 * and the khaata settles either against the opening balance first and then
 * the oldest pending debts. They never name an invoice.
 */
export const NoteTransactionTypes = [
  "customer_credit_note", "customer_debit_note",
  "supplier_credit_note", "supplier_debit_note",
];

export const isNoteType = (type) => NoteTransactionTypes.includes(type);

/**
 * Grouped for the type picker, mirroring the BRD's catalogue.
 *
 * salary_payment is deliberately absent: a salary is an expense, recorded as
 * Expense with the "Salaries (Tankhwa)" category, so offering both was two
 * ways to record one thing. It stays in TransactionTypeMap above because
 * existing rows still carry it and have to render a label, and the daily
 * summary still reports those alongside salary-category expenses.
 */
export const TransactionTypeGroups = {
  "Money In": [
    "sale_payment", "payment_received", "purchase_return_refund",
    "owner_capital", "loan_received", "loan_recovered", "other_income",
  ],
  "Money Out": [
    "purchase_payment", "payment_made", "sales_return_refund",
    "expense", "owner_drawings",
    "loan_given", "loan_repayment", "other_payment",
  ],
  "Neither": ["transfer", "cash_adjustment"],
  "Notes": NoteTransactionTypes,
};

// The khaata rules, mirroring accounts/khaata/types.py on the backend: the
// types that sit on a person's khaata without naming a document, the side
// each sits on (as its role: "customer" = Receivable, "supplier" = Payable),
// and which way it moves the balance ("settles" takes debt off, "adds" puts
// it back on). byPerson types name the person, whatever roles they hold;
// the rest name the role they belong to. The lists below are read from this.
export const PartyTypeEffects = {
  payment_received: { party: "customer", effect: "settles", kind: "payment", byPerson: true },
  customer_credit_note: { party: "customer", effect: "settles", kind: "credit_note" },
  sales_return_refund: { party: "customer", effect: "adds", kind: "refund" },
  customer_debit_note: { party: "customer", effect: "adds", kind: "debit_note" },
  payment_made: { party: "supplier", effect: "settles", kind: "payment", byPerson: true },
  supplier_credit_note: { party: "supplier", effect: "settles", kind: "credit_note" },
  purchase_return_refund: { party: "supplier", effect: "adds", kind: "refund" },
  supplier_debit_note: { party: "supplier", effect: "adds", kind: "debit_note" },
  // Loans and set-offs name the person; party is the side they sit on
  // ("customer" = Receivable, "supplier" = Payable).
  loan_given: { party: "customer", effect: "adds", kind: "loan_given", byPerson: true },
  loan_recovered: { party: "customer", effect: "settles", kind: "loan_recovered", byPerson: true },
  set_off_receivable: { party: "customer", effect: "settles", kind: "set_off", byPerson: true },
  loan_received: { party: "supplier", effect: "adds", kind: "loan_received", byPerson: true },
  loan_repayment: { party: "supplier", effect: "settles", kind: "loan_repayment", byPerson: true },
  set_off_payable: { party: "supplier", effect: "settles", kind: "set_off", byPerson: true },
};

// Types that name a customer or supplier when recorded on account. Notes
// always name one: it is the only thing they settle against.
export const PartyTransactionTypes = Object.keys(PartyTypeEffects);

export const TransactionStatusMap = {
  C: "Cleared",
  PEN: "Pending",
  B: "Bounced",
};

export const AccountTypeMap = {
  cash: "Cash",
  wallet: "Mobile Wallet",
  bank: "Bank",
};

/**
 * How a money account reads in a dropdown, e.g.
 * "Bank Al-Habib (Bank) · PKR 45,000". The balance is what tells the user
 * whether the account can actually cover what they are about to record.
 */
/**
 * "PKR 12,400". Null and undefined read as zero rather than "PKR NaN", which
 * is what a missing KPI figure used to render as.
 */
export const formatCurrency = (amount) =>
  `PKR ${Number(amount || 0).toLocaleString()}`;

// The second line of the Payments Received / Payments Made cards: person
// payments the khaata has not yet settled against anything. null when a
// search or a filter is on (an advance names no invoice); blank while loading,
// so the card keeps its height.
export const advancesLine = (amount) => {
  if (amount === undefined) return " ";
  return amount === null ? "Advances —" : `Advances ${formatCurrency(amount)}`;
};

// A unit cost: always 2 decimals (fix plan 5.4 stores costs at 2 dp).
export const formatUnitCost = (amount) =>
  amount === null || amount === undefined
    ? "—"
    : Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Cost history row types (inventory/costing.py) and their badge colours.
export const CostEntryTypeMap = {
  opening: { label: "Opening", color: "bg-slate-100 text-slate-700" },
  purchase: { label: "Bought", color: "bg-green-100 text-green-700" },
  return: { label: "Returned to stock", color: "bg-blue-100 text-blue-700" },
  sale: { label: "Sold", color: "bg-orange-100 text-orange-700" },
  count: { label: "Stock count", color: "bg-purple-100 text-purple-700" },
  edit: { label: "Cost edited", color: "bg-yellow-100 text-yellow-800" },
  // A deleted invoice or return whose stock was left as it was.
  adjustment: { label: "Stock adjusted", color: "bg-red-100 text-red-700" },
  // A service invoice line's cost added to the whole row (Services plan, P2).
  service: { label: "Cost added", color: "bg-teal-100 text-teal-700" },
};

export const formatAccountOption = (account) => {
  const label = `${account.name} (${AccountTypeMap[account.type] || account.type})`;
  if (account.balance === undefined || account.balance === null) return label;
  return `${label} · PKR ${Number(account.balance).toLocaleString()}`;
};

/**
 * True when a stored JWT is missing, unreadable, or past its exp claim.
 *
 * Lets the app send the user back to login on load, rather than rendering the
 * shell and every page coming up empty because each request quietly 401s.
 * A token we cannot read is treated as expired - failing closed is right here.
 */
export const isTokenExpired = (token) => {
  if (!token) return true;

  try {
    const raw = String(token).replace(/^JWT\s+/i, "");
    // JWTs are base64url; atob only understands standard base64.
    const encoded = raw.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(encoded));

    if (!payload?.exp) return false;
    return payload.exp * 1000 <= Date.now();
  } catch (error) {
    console.log("Could not read the token expiry:", error);
    return true;
  }
};

/**
 * WhatsApp text for chasing a party's outstanding balance. Needs only the
 * balance, so it works for users without accounting access.
 */
export const partyReminderText = (name, balance) =>
  encodeURIComponent(
    `Hello ${name || ""}, your outstanding balance is PKR ${Number(balance || 0).toLocaleString()}. ` +
    `Kindly arrange the payment at your earliest. Thank you.`
  );

/**
 * WhatsApp text for a full statement. Built from ledger rows, so it is only
 * ever offered to users who can see the ledger.
 */
export const partyStatementText = (name, ledger) => {
  const pkr = (value) => `PKR ${Number(value || 0).toLocaleString()}`;
  // The People khaata's both-sides view carries a balance per side (#25):
  // the statement sends both, and the net for reference (register R31).
  const closing = ledger?.closing_balance;
  const bothSides = closing && typeof closing === "object";
  const lines = (ledger?.rows || []).map((row) => {
    // Debit and Credit as the server puts them for the row's side (fix plan
    // 3.1): a loan received reads as a Credit. Oldest first, as statements go.
    const amount = row.debit && row.credit
      ? `Debit ${row.debit}  Credit ${row.credit}`
      : row.debit ? `Debit ${row.debit}` : `Credit ${row.credit}`;
    if (bothSides) {
      // An advance applied lowers both sides in one row (owner, 13 Dec 2026).
      if (row.side === "both") {
        return `${formatDate(row.date)}  Both  ${row.description}  ${amount}  ` +
          `Receivable ${row.receivable_balance}  Payable ${row.payable_balance}`;
      }
      const side = row.side === "payable" ? "Payable" : "Receivable";
      const balance = row.side === "payable" ? row.payable_balance : row.receivable_balance;
      return `${formatDate(row.date)}  ${side}  ${row.description}  ${amount}  Balance ${balance}`;
    }
    return `${formatDate(row.date)}  ${row.description}  ${amount}  Balance ${row.balance}`;
  });
  const receivable = bothSides ? closing.receivable || 0 : 0;
  const payable = bothSides ? closing.payable || 0 : 0;
  const totals = bothSides
    ? `You owe us (Receivable): ${pkr(receivable)}\n` +
      `We owe you (Payable): ${pkr(payable)}\n` +
      `Net: ${receivable >= payable ? `you owe us ${pkr(receivable - payable)}` : `we owe you ${pkr(payable - receivable)}`}`
    : `Outstanding: ${pkr(closing)}`;
  return encodeURIComponent(
    `Statement - ${name || ""}\n\n${lines.join("\n")}\n\n${totals}`
  );
};

/**
 * WhatsApp reminder from the person page (register R31): the side being
 * viewed, or in the both-sides view what each side owes and the net.
 */
export const personReminderText = (name, side, receivable, payable) => {
  const pkr = (value) => `PKR ${Number(value || 0).toLocaleString()}`;
  if (side !== "both") return partyReminderText(name, receivable);
  const net = (receivable || 0) - (payable || 0);
  return encodeURIComponent(
    `Hello ${name || ""}, you owe us ${pkr(receivable)} and we owe you ${pkr(payable)}. ` +
    `${net > 0 ? `That leaves ${pkr(net)} for you to pay` : `On balance nothing is due from you`}. ` +
    `Thank you.`
  );
};

export const PaymentMethodMap = {
  cash: "Cash",
  wallet: "Wallet",
  bank_transfer: "Bank Transfer",
  cheque: "Cheque",
};

// A payment's method follows the account the money moves through.
// Scalar: the ONE default method for an account type. payments.jsx reads it
// that way. Use MethodsForAccountType below when you need the full list.
export const AccountTypePaymentMethodMap = {
  cash: "cash",
  wallet: "wallet",
  bank: "bank_transfer",
};

/**
 * Which payment methods an account of each type can actually use.
 *
 * Cash does not leave a cash account by bank transfer, and a cheque is drawn
 * on a bank. Separate from AccountTypePaymentMethodMap because that one is a
 * scalar default and this one is a list of choices; merging them would break
 * payments.jsx, which reads the scalar.
 */
export const MethodsForAccountType = {
  cash: ["cash"],
  wallet: ["wallet"],
  bank: ["bank_transfer", "cheque"],
};

/**
 * The methods offered for a given account, always including `current` so a
 * value already stored on a transaction stays selectable. Editing an old row
 * must not silently rewrite a method that no longer fits the account.
 */
export const methodsForAccount = (account, current = null) => {
  const allowed = MethodsForAccountType[account?.type] || Object.keys(PaymentMethodMap);
  if (current && !allowed.includes(current)) return [...allowed, current];
  return allowed;
};

/**
 * How an invoice reads in a picker, e.g. "INV-1042 · Beta Traders · PKR 7,000
 * left". The amount still owed is what tells the user whether this is the
 * invoice they meant to settle.
 */
export const formatInvoiceOption = (invoice) => {
  const party = invoice.customer ? formatCustomerLabel(invoice.customer) : invoice.supplier?.name || "";
  const label = [invoice.invoice_number || `#${invoice.id}`, party]
    .filter(Boolean)
    .join(" · ");

  const total = Number(invoice.total || 0);
  if (!total) return label;
  return `${label} · PKR ${invoicePending(invoice).toLocaleString()} left`;
};

/**
 * What an invoice still has outstanding. Never negative.
 */
export const invoicePending = (invoice) =>
  Math.max(Number(invoice?.total || 0) - Number(invoice?.amount_paid || 0), 0);

/**
 * Only invoices that still owe something can be settled, so a fully paid one
 * has no business appearing in a payment picker.
 */
export const pendingInvoicesOnly = (invoices) =>
  Object.fromEntries(
    Object.entries(invoices || {}).filter(([, invoice]) => invoicePending(invoice) > 0)
  );

/**
 * A party with an unsettled opening balance:
 * "Ali Traders (Ali & Sons) · PKR 12,000".
 *
 * The separator is a middle dot, matching formatInvoiceOption above, so both
 * pickers read the same way. The business name is dropped rather than repeated
 * when a party has none.
 */
export const formatPartyBalanceOption = (party) =>
  `${formatPartyLabel(party)} · PKR ${Number(party.balance || 0).toLocaleString()}`;

/**
 * How a party reads in any picker: "Ali Traders (Ali & Sons)".
 *
 * Suppliers are chosen by who you actually buy from, and a contact's name on
 * its own often does not say which business that is - two suppliers can share
 * a contact name. So the business name is part of the identity here, not
 * decoration. It is optional on the model, so a supplier without one reads as
 * a bare name rather than trailing empty brackets, and customers (which have
 * no business_name at all) are unaffected.
 */
/**
 * How a customer reads wherever MarketPro names one: "Wajid Ali · 03313689402",
 * the phone after a middle dot as in the other lists. Just the name when there
 * is no phone. Suppliers keep formatPartyLabel's "Name (Business)".
 */
export const formatCustomerLabel = (customer) => {
  const name = customer?.name || "";
  const phone = String(customer?.phone ?? "").trim();
  return phone && phone !== "N/A" ? `${name} · ${phone}` : name;
};

export const formatPartyLabel = (party) =>
  party?.business_name
    ? `${party.name} (${party.business_name})`
    : party?.name || "";

/**
 * What each transaction type refers to, which decides the input shown beside
 * Type. Types absent from this map refer to nothing, so Type spans the row.
 */
export const ReferenceForType = {
  // Every khaata type refers to the party it names; person payments, loans
  // and set-offs to the person.
  ...Object.fromEntries(
    Object.entries(PartyTypeEffects).map(([type, { party, byPerson }]) => [type, byPerson ? "person" : party])
  ),
  sale_payment: "sales_invoice",
  purchase_payment: "purchase_invoice",
  expense: "expense",
  transfer: "transfer_account",
  // A recovery or repayment is entered against its loan; the person comes
  // with the loan, chosen when it was given or received (K2).
  loan_recovered: "loan",
  loan_repayment: "loan",
};

/** A loan as the recovery / repayment picker shows it: who, when, how much, what is left. */
export const formatLoanOption = (loan, own = 0) =>
  [
    loan.loan_person?.name || "No person",
    formatDate(loan.date),
    formatCurrency(loan.amount),
    loan.reference,
    `${formatCurrency(loanLeft(loan, own))} left`,
  ].filter(Boolean).join(" · ");

/**
 * Who owes whom, keyed "customer:12" / "supplier:7", built from the
 * receivables and payables lists. Those lists hold every party with a
 * non-zero khaata - a supplier holding the business's money is under
 * receivables - so together they cover everyone a note could be for.
 */
export const buildKhaataPositions = (receivables, payables) => {
  const positions = {};
  for (const row of receivables?.parties || []) {
    positions[`${row.party_kind}:${row.id}`] = { side: "receivable", amount: row.balance };
  }
  for (const row of payables?.parties || []) {
    positions[`${row.party_kind}:${row.id}`] = { side: "payable", amount: row.balance };
  }
  return positions;
};

/**
 * How a party reads in the note picker, e.g. "Jotun · you owe PKR 9,172,894".
 * Says which way the khaata stands, because a note can push it either way.
 */
export const formatPartyKhaataOption = (party, position) => {
  const label = formatPartyLabel(party);
  if (!position || !position.amount) return `${label} · settled`;
  const amount = `PKR ${Number(position.amount).toLocaleString()}`;
  return position.side === "receivable"
    ? `${label} · owes you ${amount}`
    : `${label} · you owe ${amount}`;
};

// How a locked transaction names where it came from. The detail payload sends
// { kind, id, label }; this turns the kind into something readable.
export const SourceKindMap = {
  sales_invoice: "sales invoice",
  purchase_invoice: "purchase invoice",
  expense: "the expense",
};

// One string for every "you may not see this" surface, so the toast, the
// table placeholder and the route guard all say the same thing.
export const ACCESS_DENIED_MESSAGE = "Access not granted. Please contact Admin.";

// The categories a person can pick for an expense.
export const ExpenseCategoryMap = {
  kiraya: "Rent",
  bijli: "Electricity",
  tankhwa: "Salaries",
  transport: "Transport",
  mutafarriq: "Miscellaneous",
};

// Every category an expense can carry, for showing one. Adds the
// invoice-extra-charge category, which the system records from a sales
// invoice's charges and nobody picks by hand - the API refuses it.
export const ExpenseCategoryLabels = {
  ...ExpenseCategoryMap,
  invoice_extra_charge: "Invoice Extra Charge",
};

export const getTransactionStatusColor = (status) => {
  switch (status) {
    case "C":
      return "bg-green-100 text-green-700";
    case "PEN":
      return "bg-yellow-100 text-yellow-700";
    case "B":
      return "bg-red-100 text-red-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
};

export const getDirectionColor = (direction) => {
  switch (direction) {
    case "in":
      return "bg-green-100 text-green-700";
    case "out":
      return "bg-red-100 text-red-700";
    default:
      return "bg-blue-100 text-blue-700";
  }
};

export function transformTransaction(data) {
  return {
    id: data.id,
    date: formatDate(data.date),
    type: data.type,
    // A note has neither: no money moved.
    account: data.account_name || "—",
    amount: data.amount,
    payment_method: PaymentMethodMap[data.payment_method] || data.payment_method || "—",
    status: data.status,
  }
}

export function transformMoneyAccount(data) {
  return {
    id: data.id,
    name: data.name,
    type: AccountTypeMap[data.type] || data.type,
    opening_balance: data.opening_balance,
    balance: data.balance,
    is_active: data.is_active,
  }
}

export function transformSalesInvoice(data) {
  // Helper to format currency as "PKR X,XXX"
  const formatCurrency = (amount) => {
    return `PKR ${Number(amount || 0).toLocaleString()}`;
  };

  // formatDate(null) is "01/01/1970" - new Date(null) is the epoch, not an
  // invalid date - and date_due is null on any invoice with no terms, which is
  // most of them. Every row read 01/01/1970 until this guard.
  const formatDateOrDash = (value) => (value ? formatDate(value) : "—");

  // A money JSON is {value, type}: a percentage prints as one, a flat amount
  // as currency. Guarded because tax can be absent on an older invoice, and
  // `formatCurrency(data.tax.value)` threw on it rather than printing a dash.
  const formatMoneyJson = (payload, whenMissing) => {
    if (!payload || Object.keys(payload).length === 0) return whenMissing;
    return payload.type === "percentage"
      ? `${payload.value}%`
      : formatCurrency(payload.value);
  };

  // What is left to collect. Negative when more has been taken than the
  // invoice came to, which is a credit rather than an error, so it is shown
  // as it stands rather than floored at zero.
  const pending = Number(data.total || 0) - Number(data.amount_paid || 0);

  return {
    id: data.id,
    invoice_no: data.invoice_number ? data.invoice_number : "N/A",
    customer: data.customer ? formatCustomerLabel(data.customer) : "—",
    status: data.status,
    payment_status: data.payment_status,
    date_issued: formatDateOrDash(data.date_issued),
    date_due: formatDateOrDash(data.date_due),
    tax: formatMoneyJson(data.tax, "none"),
    discount: formatMoneyJson(data.discount, "none"),
    // The quantities on the invoice, not the number of product lines - the
    // serializer sums them now.
    total_items: String(data.total_items ?? 0),
    total: formatCurrency(data.total),
    amount_paid: formatCurrency(data.amount_paid),
    pending_balance: formatCurrency(pending),
  };
}

export function transformPurchaseInvoice(data) {
  // Helper to format currency as "PKR X,XXX"
  const formatCurrency = (amount) => {
    return `PKR ${Number(amount || 0).toLocaleString()}`;
  };

  // formatDate(null) is "01/01/1970" - new Date(null) is the epoch, not an
  // invalid date - and delivery and date_due are both null on a purchase with
  // no terms recorded, which is most of them. Both columns read 01/01/1970 on
  // every row until this guard.
  const formatDateOrDash = (value) => (value ? formatDate(value) : "—");

  const formatMoneyJson = (payload, whenMissing) => {
    if (!payload || Object.keys(payload).length === 0) return whenMissing;
    return payload.type === "percentage"
      ? `${payload.value}%`
      : formatCurrency(payload.value);
  };

  // What is still owed to the supplier. Negative when more has been paid than
  // the invoice came to, which is a credit rather than an error, so it is
  // shown as it stands rather than floored at zero.
  const pending = Number(data.total || 0) - Number(data.amount_paid || 0);

  return {
    id: data.id,
    invoice_no: data.invoice_number ? data.invoice_number : "N/A",
    supplier: data.supplier?.name || "—",
    // The date on the invoice, not created_at - which the serializer also
    // sends, and which is when the row was typed in rather than when the
    // purchase happened. For the migrated invoices the two are five months
    // apart.
    date_issued: formatDateOrDash(data.date_issued),
    status: data.status,
    payment_status: data.payment_status,
    delivery: formatDateOrDash(data.delivery),
    date_due: formatDateOrDash(data.date_due),
    tax: formatMoneyJson(data.tax, "none"),
    // The quantities on the invoice, not the number of product lines - the
    // serializer sums them now.
    total_items: String(data.total_items ?? 0),
    total: formatCurrency(data.total),
    amount_paid: formatCurrency(data.amount_paid),
    pending_balance: formatCurrency(pending),
  };
}

export function transformInventoryItem(data) {
  // Helper to format currency as "PKR X,XXX"
  const formatCurrency = (amount) => {
    return `PKR ${Number(amount).toLocaleString()}`;
  };

  return {
    id: data.id,
    product: data.product && `${data.product.base.name} (${data.product.name})`,
    quantity: data.quantity,
    unit_cost: `PKR ${formatUnitCost(data.unit_cost)}`,
    unit_price: formatCurrency(data.unit_price),
    reorder_level: data.reorder_level,
    last_updated: formatDate(data.updated_at),
    // The day the quantity was last counted: sales and purchases dated on or
    // before it no longer move this stock (sales/stock_rule.py).
    counted_at: data.stock_counted_at ? formatDate(data.stock_counted_at) : "-",
    // At or below its reorder level (the server's restock_needed): listed
    // first and outlined in red on the Inventory page.
    restock_needed: data.restock_needed === true,
  };
}

export function transformProduct(data) {
  // Two serializers feed this. The products list uses SimpleProductSerializer,
  // which sends num_variants, while global search still returns the full
  // product with its variants array. Read whichever the payload carries, or
  // String(undefined) would put the text "undefined" in the table.
  const variantCount =
    data.num_variants !== undefined
      ? data.num_variants
      : data.variants
        ? data.variants.length
        : 0;

  return {
    id: data.id,
    name: data.name,
    unit: `${data.unit.name} (${data.unit.abv})`,
    num_variants: String(variantCount),
    desc: data.desc || "",
  };
}

export function transformProductVariant(data) {
  return {
    id: data.id,
    name: `${data.base.name} (${data.name})`,
    unit: `${data.base.unit.name} (${data.base.unit.abv})`,
    desc: data.base.desc || "",
    // The extra fields the product's invoice lines ask for - the colour code
    // (plans/product-extra-fields.md). Kept under base, where the invoice
    // screens' field inputs read them.
    base: { extra_fields: data.base.extra_fields || [] },
  };
}

export function transformCustomer(data) {
  return {
    id: data.id,
    name: data.name,
    phone: data.phone || "N/A",
    email: data.email || "N/A",
    address: data.address || "N/A",
    city: data.city.name,
  };
}

// A return as the Returned Items list shows it (fix plan 6.3). A return from
// an invoice and one without share the same row: the product, customer and
// invoice are read off the return itself, so invoice_item may be null.
export function transformReturnedItem(data) {
  const invoice = data.sales_invoice;
  const product = data.product || data.invoice_item?.product;
  const productName = product
    ? (product.base?.name ? `${product.base.name} (${product.name})` : product.name)
    : "-";
  const money = (value) => value === null || value === undefined
    ? "-"
    : Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });

  return {
    id: data.id,
    sales_invoice: invoice
      ? (invoice.invoice_number || `Sales Invoice (${invoice.id})`)
      : "No invoice",
    customer: data.customer_name || "-",
    product: productName,
    quantity: data.quantity,
    value: money(data.value),
    cash_back: money(data.cash_back),
    invoice_date: invoice ? formatDate(invoice.date_issued) : "-",
    returned_at: formatDate(data.return_date || data.created_at),
    return_type: data.return_type ? ReturnTypeMap[data.return_type] : "None",
  };
}

export function transformProject(data) {
  return {
    id: data.id,
    name: data.name,
    customer: data.customer ? formatCustomerLabel(data.customer) : "None",
    status: ProjectStatusMap[data.status],
    purchase_invoices: data.num_purchase_inv,
    sales_invoices: data.num_sales_inv,
    tasks: data.num_tasks,
  };
}

export function transformPurchaseQuotation(data) {
  return {
    id: data.id,
    quotation_no: data.quotation_no,
    status: PQStatusMap[data.status],
    items: data.items.length,
    created_at: formatDate(data.created_at),
    // created_by: data.created_by.name,
    notes: data.notes,
  };
}

export function formatConfig(config, role) {
  const formattedConfig = {}

  ConfigKeys.forEach((key) => {
    formattedConfig[key] = key in config ? config[key] : true;
  })

  formattedConfig.employees = role === "admin"

  return formattedConfig
}

export function createIdMap(arr, field = null) {
  return arr.reduce((acc, item) => {
    if (!item.id) {
      throw new Error("Each object must have an id property");
    }
    acc[item.id] = field ? item[field] : item;
    return acc;
  }, {});
}

export function createNestedIdMap(arr, keyPath, valueField = null) {
  const keyParts = keyPath.split(".");
  const valueParts = valueField ? valueField.split(".") : null;

  return arr.reduce((acc, item) => {
    // Walk down the path to get the key
    let keyValue = item;
    for (const k of keyParts) {
      if (keyValue == null) break;
      keyValue = keyValue[k];
    }
    if (keyValue == null) {
      throw new Error(`Could not find ${keyPath} on item`);
    }

    // Walk down the path to get the value (if valueField is specified)
    let value = item;
    if (valueField) {
      value = item;
      for (const v of valueParts) {
        if (value == null) break;
        value = value[v];
      }
      if (value == null) {
        throw new Error(`Could not find ${valueField} on item`);
      }
    }

    acc[keyValue] = value;
    return acc;
  }, {});
}

export const formatSearchQuery = (searchInput) => {
  if (!searchInput || searchInput.trim() === "") return null;

  const encoded = encodeURIComponent(searchInput.trim());
  return `?search=${encoded}`;
};

export const formatFilterQuery = (filters = {}) => {
  const params = Object.entries(filters)
    .filter(
      ([_, value]) => value !== undefined && value !== "" && value !== null,
    )
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
    )
    .join("&");

  return params ? `?${params}` : "";
};

export const getImageUrl = (url) => {
  if (!url) return null;
  if (url.startsWith("http")) return url;
  return `${BASE_URL}${url}`;
}
// The counter-sale customer every business is given. Walk-in invoices are
// recognised by this name when they are downloaded, so it must stay in step
// with root/models.py: WALK_IN_CUSTOMER_NAME on the backend.
export const WALK_IN_CUSTOMER_NAME = "Walk-In Customer";

// Trim-and-casefold so a stray space or a capitalisation drift does not quietly
// turn detection off. Both the Download button and the ViewCustomer name lock
// go through this, so they can never disagree about what a walk-in is.
export const isWalkInCustomer = (customer) =>
  (customer?.name || "").trim().toLowerCase() ===
  WALK_IN_CUSTOMER_NAME.toLowerCase();

/**
 * The initials MarketPro puts at the front of an invoice number.
 *
 * Multi-word names give one letter per word ("Test Business 01" -> "TB");
 * trailing numbers are skipped because they are not initials. A single-word
 * name would give one lonely letter, so it gives the first three instead
 * ("Kumail" -> "KUM").
 */
export const businessInitials = (businessName) => {
  const words = String(businessName || "")
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => /^[A-Za-z]/.test(word));

  if (words.length > 1) {
    return words.map((word) => word[0]).join("").toUpperCase().slice(0, 5);
  }
  if (words.length === 1) {
    return words[0].slice(0, 3).toUpperCase();
  }
  return "INV";
};

/**
 * A draft invoice number: <INITIALS>-<YYYYMMDD>-<HHMMSS>, e.g. STB-20260910-142337.
 *
 * Built in the business timezone for the same reason todayForInput is — the
 * browser's own clock would roll the date over at the wrong moment.
 *
 * Uniqueness is by the second, not enforced: the field stays editable, so a
 * user can always type over it, including into a duplicate.
 */
export const generateInvoiceNumber = (businessName, at = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23", // so midnight is 00, not 24
  }).formatToParts(at);

  const part = (type) => parts.find((p) => p.type === type)?.value || "";
  const date = `${part("year")}${part("month")}${part("day")}`;
  const time = `${part("hour")}${part("minute")}${part("second")}`;

  return `${businessInitials(businessName)}-${date}-${time}`;
};


/* ------------------------------------------------------------------ targets */

export const TargetPeriodTypeMap = {
  month: "Month",
  quarter: "Quarter",
  year: "Year",
  custom: "Custom Range",
  rolling: "Rolling Window",
};

export const TargetStatusMap = {
  not_started: "Not Started",
  on_track: "On Track",
  behind: "Behind",
  achieved: "Achieved",
  missed: "Missed",
};

/**
 * Its own function rather than a case added to getStatusColor: that one
 * switches on single-letter invoice codes, where "C" already means completed.
 * All four palettes below are the ones already safelisted in tailwind.config.
 */
export const getTargetStatusColor = (status) => {
  switch (status) {
    case "achieved":
    case "on_track":
      return "bg-green-100 text-green-700";
    case "behind":
      return "bg-yellow-100 text-yellow-700";
    case "missed":
      return "bg-red-100 text-red-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
};

export function transformManualDataPoint(data) {
  return {
    id: data.id,
    name: data.name,
    value:
      data.value_type === "amount"
        ? `PKR ${Number(data.value || 0).toLocaleString()}`
        : Number(data.value || 0).toLocaleString(),
    as_of_date: data.as_of_date ? formatDate(data.as_of_date) : "-",
    created_at: formatDate(data.created_at),
  };
}

/**
 * A target figure with its unit. Counts are not money and must not be given a
 * PKR prefix: "PKR 15 drums" would be wrong, and the BRD forbids copy that
 * misrepresents a number.
 */
export const formatTargetValue = (value, unit) =>
  unit === "amount"
    ? `PKR ${Number(value || 0).toLocaleString()}`
    : Number(value || 0).toLocaleString();
/**
 * What goes in the brackets beside a list page's heading.
 *
 * Counts the rows actually on screen, so it follows a search or a filter without
 * having to be told either happened. Once the user selects anything it reports
 * the selection instead, because that is what the action buttons beside it are
 * about to act on.
 */
export const listCountLabel = (rows, selectedRows = []) => {
  const selected = selectedRows ? selectedRows.length : 0;

  if (selected > 0) {
    return `${selected} row${selected === 1 ? "" : "s"} selected`;
  }

  return String(rows ? rows.length : 0);
};

// ── People ────────────────────────────────────────────────────────────────────

/** "Customer, Supplier (inactive)" from a person's roles; "-" for neither. */
export const personRolesLabel = (roles) => {
  const parts = [
    ["customer", "Customer"],
    ["supplier", "Supplier"],
    ["worker", "Worker"],
  ]
    .filter(([key]) => roles?.[key])
    .map(([key, label]) => (roles[key].is_active ? label : `${label} (inactive)`));
  return parts.length ? parts.join(", ") : "-";
};

/** The net figure, for reference only: sides cancel only through a set-off. */
export const personNetLabel = (person) => {
  const net = (person?.receivable || 0) - (person?.payable || 0);
  if (!person?.receivable && !person?.payable) return "Settled";
  if (net === 0) return "Even";
  return net > 0 ? `Receivable ${formatCurrency(net)}` : `Payable ${formatCurrency(-net)}`;
};

/**
 * The invoices among `items` dated after `paymentDate`: a payment can't name
 * them (owner's rule, 27 Nov 2026). ISO dates compare as text.
 */
export const invoicesAfter = (items, paymentDate) =>
  (items || []).filter((item) => item.date && paymentDate && item.date > paymentDate);

/** An invoice's issue date as the shop's calendar day (YYYY-MM-DD). */
export const invoiceDay = (dateIssued) => {
  if (!dateIssued) return null;
  const day = new Date(dateIssued);
  if (Number.isNaN(day.getTime())) return String(dateIssued).slice(0, 10);
  const pad = (n) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
};

/* ---------- Invoice personalization (plans/invoice-personalization.md) ---------- */

/** MarketPro's own invoice colour: an invoice with no colour set keeps it. */
export const DEFAULT_INVOICE_COLOR = "#7C3AED";

/** Preset invoice colours; every one reads on white (contrast >= 4.5). */
export const INVOICE_COLOR_PRESETS = [
  { name: "Violet", value: "#7C3AED" },
  { name: "Indigo", value: "#4338CA" },
  { name: "Blue", value: "#1D4ED8" },
  { name: "Teal", value: "#0F766E" },
  { name: "Green", value: "#15803D" },
  { name: "Red", value: "#B91C1C" },
  { name: "Orange", value: "#C2410C" },
  { name: "Maroon", value: "#9F1239" },
  { name: "Slate", value: "#334155" },
];

/** The same minimum the backend checks (root/business_settings.py). */
export const MIN_INVOICE_CONTRAST = 4.5;

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

export const isHexColor = (hex) => HEX_COLOR.test(hex || "");

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Contrast of a #RRGGBB colour against white, 1 to 21 (WCAG). */
export const contrastRatio = (hex) => {
  if (!isHexColor(hex)) return 1;
  const [r, g, b] = channels(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (luminance + 0.05);
};

/** A light tint of a colour for table heads and the net row: `share` of the
 *  colour over white. */
export const tintOf = (hex, share = 0.08) => {
  if (!isHexColor(hex)) return "#F5F3FF";
  const mix = channels(hex).map((c) => Math.round(255 - (255 - c) * share));
  return `#${mix.map((c) => c.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
};
