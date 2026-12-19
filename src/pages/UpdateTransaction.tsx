import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { useLocation, useNavigate } from "react-router-dom";
import { useForm, Controller } from "react-hook-form";
import {
    transactionsAPIPackage,
    updateTransaction,
    moneyAccountsAPIPackage,
    suppliersAPIPackage,
    salesInvoicesAPIPackage,
    purchaseInvoicesAPIPackage,
    getCustomersList,
    getPeopleList,
} from "../../services/api";
import { useAuth } from "../../services/AuthProvider";
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb";
import {
  formatPartyLabel,
  createIdMap,
  getImageUrl,
  TransactionTypeGroups,
  TransactionTypeMap,
  PaymentMethodMap,
  TransactionStatusMap,
  ReferenceForType,
  SourceKindMap,
  methodsForAccount,
  formatAccountOption,
  formatInvoiceOption,
  formatDate,
  isNoteType,
  isLoanType,
  formatCustomerLabel,
  formatCurrency,
  loanRepaidByType,
  loanLeft,
  loanOnAccountLabel,
  loanRepaymentError,
  formatLoanOption,
  personRolesLabel,
} from "../../services/utils";
import { Combobox } from "@/components/ui/combobox";
import { Spinner } from "@/components/ui/spinner";
import { SubmitButton } from "@/components/ui/submit-button";
import { usePending } from "@/hooks/use-pending";
import { invoiceDay, invoicesAfter } from "../../services/utils";

// A loan as the repayment picker shows it, and a person in the person picker.
type LoanOption = {
    type: string; date: string; amount: number; reference?: string | null;
    status?: string;
    // What the recoveries / repayments naming it have taken (K3).
    loan_repaid?: number | null;
    // Who the loan is with; a recovery takes its person from it.
    loan_person?: { id: number; name: string } | null;
};
// The transaction as saved, for the loan rules (K3, K5, K8b).
type SavedLoanFacts = {
    type: string; amount: number; status: string; person: string; loan: string;
    loanRepaid: number;
};
type PersonOption = {
    name: string;
    phone?: string | null;
    roles?: Record<string, { id: number; is_active: boolean } | null>;
};

const UpdateTransaction = () => {
    const { pending, run } = usePending();
    const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
    // True until the record arrives, which the spinner beside the title
    // reports. A failure is the only thing that toasts.
    const [detailLoading, setDetailLoading] = useState(true);
    const [accounts, setAccounts] = useState({});
    const [customers, setCustomers] = useState({});
    const [suppliers, setSuppliers] = useState({});
    // One per list: two independent requests feeding one picker, whichever the
    // transaction type calls for.
    const [customersLoading, setCustomersLoading] = useState(true);
    const [suppliersLoading, setSuppliersLoading] = useState(true);
    // Loans name a person (register #28); a repayment may name its loan.
    const [people, setPeople] = useState({});
    const [peopleLoading, setPeopleLoading] = useState(true);
    const [openLoans, setOpenLoans] = useState({});
    const [openLoansLoading, setOpenLoansLoading] = useState(false);
    const [imageFile, setImageFile] = useState(null);
    const [existingImageUrl, setExistingImageUrl] = useState(null);
    const [isSourceLinked, setIsSourceLinked] = useState(false);
    const [saved, setSaved] = useState<SavedLoanFacts | null>(null);
    const [source, setSource] = useState(null);
    // What a note or an on-account payment settled on the party's khaata,
    // oldest first. Worked out by the server on every read.
    const [settles, setSettles] = useState([]);
    // The invoice a sale or purchase payment was recorded against. `source`
    // only carries its number; the field beside Type reads the same as on the
    // create screen, which also needs the party, total and amount paid.
    const [sourceInvoice, setSourceInvoice] = useState(null);
    const [sourceInvoiceLoading, setSourceInvoiceLoading] = useState(false);
    const { token } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const transaction_id = location.state?.transaction_id || null;

    const { register, handleSubmit, control, watch, reset } = useForm({
        defaultValues: {
            type: "",
            amount: 0,
            date: "",
            account: "",
            transfer_account: "",
            payment_method: "cash",
            status: "C",
            reference: "",
            notes: "",
            cheque_number: "",
            cheque_due_date: "",
            customer: "",
            supplier: "",
            person: "",
            loan: "",
        },
    });

    const selectedType = watch("type");
    const selectedPerson = watch("person");
    // A recovery or repayment names the loan it pays back (K2).
    const repaysLoanType = loanRepaidByType(selectedType);
    // A saved loan that something repays keeps its type (K8b), and its
    // repayments follow it to a new person (K7).
    const isRepaidLoan = Boolean(saved && isLoanType(saved.type) && saved.loanRepaid > 0);
    // What this repayment, as saved, already holds on its loan: added back
    // when it is edited against the same loan. A bounced one holds nothing.
    const ownOn = (loanId: string) =>
        saved && saved.loan === String(loanId) && saved.status !== "B" ? saved.amount : 0;
    const selectedLoanId = watch("loan");
    const selectedLoan = openLoans[selectedLoanId] as LoanOption | undefined;
    const selectedMethod = watch("payment_method");
    const selectedAccountId = watch("account");
    // A note moves no money: no account, method, status or cheque to edit.
    const isNote = isNoteType(selectedType);
    const isCheque = !isNote && selectedMethod === "cheque";

    // Same single rule as the create screen: the cell beside Type is whatever
    // this type refers to. Only the party and transfer kinds are editable here;
    // an invoice-backed row is locked, so its invoice is shown but not chosen.
    const referenceKind = ReferenceForType[selectedType] || null;
    const isTransfer = referenceKind === "transfer_account";

    // Options are filtered by the account, but the value already stored stays
    // selectable and is never rewritten on load. Auto-correcting during reset()
    // would silently change a legacy row just by opening it.
    const allowedMethods = methodsForAccount(
        accounts[selectedAccountId], selectedMethod);

    // Active accounts only, plus whichever this transaction already uses — a
    // deactivated account takes no new money but stays visible on its history.
    const selectableAccounts = (currentValue) =>
        Object.entries(accounts).filter(
            ([key, account]: any) =>
                account.is_active || String(key) === String(currentValue)
        );

    // A payment on an invoice can't be dated before the invoice; money paid
    // ahead is a Payment Received or Payment Made, which the next invoice uses.
    // The server refuses it too.
    const onUpdate = async (data) => {
        const linked = referenceKind === "sales_invoice" || referenceKind === "purchase_invoice";
        if (linked && sourceInvoice) {
            const ahead = invoicesAfter(
                [{
                    label: sourceInvoice.invoice_number || source?.label || `#${source?.id}`,
                    date: invoiceDay(sourceInvoice.date_issued),
                }],
                data.date,
            );
            if (ahead.length) {
                toast.error(
                    `A payment on an invoice can't be dated before the invoice (${formatDate(ahead[0].date)}). ` +
                    "Record money paid in advance as a Payment Received or Payment Made.",
                );
                return;
            }
        }
        return onTransactionUpdate(data);
    };

    const onTransactionUpdate = async (data) => {
        if (isSourceLinked) return;
        // Editing a loan or a person payment asks for its person, even an old
        // loan saved without (register S9); the server still accepts one that
        // nobody edits.
        if (referenceKind === "person" && !data.person) {
            toast.error(isLoanType(selectedType)
                ? "Please select the person this loan is with."
                : "Please select the person this money is for.");
            return;
        }
        // K2-K4: a recovery or repayment names its loan, fits what the loan
        // has left, and is not dated before it. The server checks the same.
        if (repaysLoanType) {
            if (!data.loan) {
                toast.error(`Please select the loan this pays back. Money that isn't for a loan is a ${loanOnAccountLabel(repaysLoanType)}.`);
                return;
            }
            const loanError = loanRepaymentError(
                openLoans[data.loan], repaysLoanType, Math.round(Number(data.amount)),
                data.date, ownOn(data.loan));
            if (loanError) {
                toast.error(loanError);
                return;
            }
        }
        // K5: a loan can't drop below what has been repaid on it.
        if (isRepaidLoan && Math.round(Number(data.amount)) < saved.loanRepaid) {
            toast.error(`${formatCurrency(saved.loanRepaid)} has been repaid on this loan, so it can't be less than that.`);
            return;
        }

        try {
            const formData = new FormData();
            formData.append("type", data.type);
            formData.append("amount", String(Math.round(Number(data.amount))));
            formData.append("date", data.date);
            // The server rejects an account, method or status on a note.
            if (!isNote) {
                formData.append("account", data.account);
                formData.append("payment_method", data.payment_method);
                formData.append("status", data.status);
            }

            if (referenceKind === "transfer_account" && data.transfer_account) {
                formData.append("transfer_account", data.transfer_account);
            }
            // The party was never sent before, so editing a supplier payment
            // could not change - or even keep - its supplier.
            if (referenceKind === "customer" && data.customer) {
                formData.append("customer", data.customer);
            }
            if (referenceKind === "supplier" && data.supplier) {
                formData.append("supplier", data.supplier);
            }
            if (referenceKind === "person" && data.person) {
                formData.append("person", data.person);
            }
            // The server takes the person from the loan.
            if (referenceKind === "loan" && data.loan) {
                formData.append("loan", data.loan);
            }
            if (isCheque) {
                if (data.cheque_number) formData.append("cheque_number", data.cheque_number);
                if (data.cheque_due_date) formData.append("cheque_due_date", data.cheque_due_date);
            }
            if (data.reference) formData.append("reference", data.reference);
            if (data.notes) formData.append("notes", data.notes);
            if (imageFile) formData.append("image", imageFile);

            const result = await updateTransaction(token, transaction_id, formData);
            if (result.ok) {
                toast.success("Transaction updated successfully!");
                navigate("/accounting");
            } else if (result.error) {
                // null means the interceptor already toasted (403).
                toast.error(result.error);
            }
        } catch (error) {
            console.log("Error updating transaction:", error);
            toast.error("Failed to update transaction.");
        }
    };

    useEffect(() => {
        const fetchAccounts = async () => {
            try {
                const res = await moneyAccountsAPIPackage.list(token);
                if (res) {
                    setAccounts(createIdMap(res));
                } else {
                    toast.error("Failed to fetch money accounts.");
                }
            } catch (error) {
                console.log("Error fetching money accounts:", error);
                toast.error("Failed to fetch money accounts.");
            }
        };

        const fetchTransaction = async () => {
            if (!token) return;
            if (!transaction_id) return;
            try {
                const transaction = await transactionsAPIPackage.detail(token, transaction_id);
                if (transaction) {
                    setIsSourceLinked(transaction.is_source_linked);
                    setSource(transaction.source || null);
                    setSettles(transaction.settles || []);
                    setExistingImageUrl(getImageUrl(transaction.image) || null);
                    // party_payment has always been in this payload; the screen
                    // simply never read it, which is why the supplier or
                    // customer never appeared and was dropped on save.
                    const party = transaction.party_payment || {};
                    setSaved({
                        type: transaction.type || "",
                        amount: Number(transaction.amount || 0),
                        status: transaction.status || "C",
                        person: party.person ? String(party.person.id) : "",
                        loan: party.loan ? String(party.loan) : "",
                        loanRepaid: Number(transaction.loan_repaid || 0),
                    });
                    reset({
                        type: transaction.type || "",
                        amount: transaction.amount || 0,
                        date: transaction.date || "",
                        account: transaction.account ? String(transaction.account.id) : "",
                        transfer_account: transaction.transfer_account
                            ? String(transaction.transfer_account.id)
                            : "",
                        payment_method: transaction.payment_method || "cash",
                        status: transaction.status || "C",
                        reference: transaction.reference || "",
                        notes: transaction.notes || "",
                        cheque_number: transaction.cheque_number || "",
                        cheque_due_date: transaction.cheque_due_date || "",
                        customer: party.customer ? String(party.customer.id) : "",
                        supplier: party.supplier ? String(party.supplier.id) : "",
                        person: party.person ? String(party.person.id) : "",
                        loan: party.loan ? String(party.loan) : "",
                    });
                } else {
                    toast.error("Failed to fetch transaction.");
                    navigate("/accounting");
                }
            } catch (error) {
                console.log(error);
                toast.error("Failed to fetch transaction.");
                navigate("/accounting");
            }
        };

        const fetchCustomers = async () => {
            try {
                const res = await getCustomersList(token, "?include_inactive=true");
                if (res) setCustomers(createIdMap(res));
            } catch (error) {
                console.log("Error fetching customers:", error);
            } finally {
                setCustomersLoading(false);
            }
        };

        const fetchSuppliers = async () => {
            try {
                const res = await suppliersAPIPackage.list(token, "?include_inactive=true");
                if (res) setSuppliers(createIdMap(res));
            } catch (error) {
                console.log("Error fetching suppliers:", error);
            } finally {
                setSuppliersLoading(false);
            }
        };

        const fetchPeople = async () => {
            try {
                const res = await getPeopleList(token);
                if (res) setPeople(createIdMap(res));
            } catch (error) {
                console.log("Error fetching people:", error);
            } finally {
                setPeopleLoading(false);
            }
        };

        const init = async () => {
            // Dropdowns FIRST, then the record. These used to be fired
            // together, so reset() usually landed before the account list
            // arrived; with no matching SelectItem, Radix showed the
            // placeholder and the account looked empty. Same pattern
            // UpdateProduct.tsx already uses.
            await Promise.all([fetchAccounts(), fetchCustomers(), fetchSuppliers(), fetchPeople()]);
            fetchTransaction().finally(() => setDetailLoading(false));
        };
        init();
    }, [token, transaction_id]);

    // A repayment's loan picker: that person's loans of the matching kind.
    useEffect(() => {
        setOpenLoans({});
        if (!token || !repaysLoanType) return;
        const fetchLoans = async () => {
            setOpenLoansLoading(true);
            try {
                // Every loan of the matching kind, whoever it is with (K2).
                const res = await transactionsAPIPackage.list(token, `?type=${repaysLoanType}`);
                // An open loan that names its person, or the one this
                // repayment names already (K3). (ownOn is not called here: the
                // effect would then depend on a function made afresh on every
                // render.)
                if (res) setOpenLoans(createIdMap(res.filter((loan) =>
                    (loan.status !== "B" && loan.loan_person && loanLeft(loan) > 0)
                    || (saved && saved.loan === String(loan.id)))));
            } catch (error) {
                console.log("Error fetching loans:", error);
            } finally {
                setOpenLoansLoading(false);
            }
        };
        fetchLoans();
    }, [token, repaysLoanType, saved]);

    useEffect(() => {
        const invoicesAPI = {
            sales_invoice: salesInvoicesAPIPackage,
            purchase_invoice: purchaseInvoicesAPIPackage,
        }[source?.kind];
        if (!token || !invoicesAPI) return;

        const fetchSourceInvoice = async () => {
            setSourceInvoiceLoading(true);
            try {
                const res = await invoicesAPI.detail(token, source.id);
                if (res) {
                    setSourceInvoice(res);
                } else {
                    toast.error("Failed to fetch the linked invoice.");
                }
            } catch (error) {
                console.log("Error fetching linked invoice:", error);
                toast.error("Failed to fetch the linked invoice.");
            } finally {
                setSourceInvoiceLoading(false);
            }
        };
        fetchSourceInvoice();
    }, [token, source?.kind, source?.id]);

    /**
     * The cell beside Type, mirroring the create screen.
     */
    const renderReferenceCell = () => {
        // The destination account uses selectableAccounts so a deactivated one
        // already on this transfer stays visible, so it is built separately.
        if (referenceKind === "transfer_account") {
            return (
                <div className="flex-1 space-y-1">
                    <Label htmlFor="transfer_account">Transfer To</Label>
                    <Controller
                        name="transfer_account"
                        control={control}
                        render={({ field }) => (
                            <Select
                                onValueChange={field.onChange}
                                value={field.value}
                                disabled={isSourceLinked}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="Select destination account" />
                                </SelectTrigger>
                                <SelectContent>
                                    {selectableAccounts(field.value).map(([key, account]: any) => (
                                        <SelectItem value={String(key)} key={key}>
                                            {formatAccountOption(account)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}
                    />
                </div>
            );
        }

        // A sale or purchase payment always came from an invoice, so the field
        // is locked and offers the one invoice it belongs to. Labelled exactly
        // as on the create screen.
        if (referenceKind === "sales_invoice" || referenceKind === "purchase_invoice") {
            const isSale = referenceKind === "sales_invoice";
            // Purchase detail sends the supplier as a bare id, so the name
            // comes from the supplier list this page already loads.
            const invoice = sourceInvoice && !isSale && typeof sourceInvoice.supplier !== "object"
                ? { ...sourceInvoice, supplier: suppliers[sourceInvoice.supplier] }
                : sourceInvoice;
            const invoiceOptions = source?.id
                ? [{
                    value: String(source.id),
                    // The number alone until the invoice arrives, or if it
                    // fails to - never a blank field.
                    label: invoice ? formatInvoiceOption(invoice) : source.label,
                }]
                : [];

            return (
                <div className="flex-1 space-y-1">
                    <Label htmlFor={referenceKind}>{isSale ? "Sales Invoice" : "Purchase Invoice"}</Label>
                    <Combobox
                        options={invoiceOptions}
                        value={source?.id ? String(source.id) : ""}
                        onChange={() => {}}
                        disabled
                        loading={sourceInvoiceLoading}
                        placeholder={detailLoading ? "Select invoice" : "No invoice linked"}
                        emptyText="No invoice linked"
                        notFoundText="No match."
                    />
                </div>
            );
        }

        const config = {
            customer: {
                name: "customer" as const,
                label: "Customer",
                placeholder: "Select customer",
                empty: "No customers on this business yet",
                options: customers,
                loading: customersLoading,
            },
            supplier: {
                name: "supplier" as const,
                label: "Supplier",
                placeholder: "Select supplier",
                empty: "No suppliers on this business yet",
                options: suppliers,
                loading: suppliersLoading,
            },
            person: {
                name: "person" as const,
                label: "Person",
                placeholder: "Select person",
                empty: "No people on this business yet",
                options: people,
                loading: peopleLoading,
            },
            // A recovery or repayment is entered against its loan (K2).
            loan: {
                name: "loan" as const,
                label: "Loan",
                placeholder: "Select the loan",
                empty: repaysLoanType === "loan_given"
                    ? "No open loans given to recover"
                    : "No open loans received to repay",
                options: openLoans,
                loading: openLoansLoading,
            },
        }[referenceKind];

        if (!config) return null;

        // The wording differs from the create screen on purpose: this picker
        // carries the FULL list so a party already on the transaction stays
        // selectable, so empty here means the business has none at all.
        const isEmpty = Object.keys(config.options).length === 0;
        const referenceOptions = Object.entries(config.options).map(([key, party]) => ({
            value: String(key),
            // A customer with the phone beside the name; a supplier with its business.
            label: referenceKind === "customer"
                ? formatCustomerLabel(party as Record<string, unknown>)
                : referenceKind === "loan"
                ? formatLoanOption(party, ownOn(key))
                : referenceKind === "person"
                    ? [(party as PersonOption).name, (party as PersonOption).phone,
                        personRolesLabel((party as PersonOption).roles)]
                        .filter((part) => part && part !== "-").join(" · ")
                    : formatPartyLabel(party as Record<string, unknown>),
        }));

        return (
            <div className="flex-1 space-y-1">
                <Label htmlFor={config.name}>{config.label}</Label>
                <Controller
                    name={config.name}
                    control={control}
                    render={({ field }) => (
                        <>
                            <Combobox
                                options={referenceOptions}
                                value={field.value}
                                onChange={field.onChange}
                                disabled={isSourceLinked}
                                loading={config.loading}
                                placeholder={
                                    config.loading || !isEmpty ? config.placeholder : config.empty
                                }
                                emptyText={config.empty}
                                notFoundText="No match."
                            />
                            {/* The record itself has no party: a payment saved
                                before a party was required. Nothing to prefill,
                                so say so rather than look broken. */}
                            {!detailLoading && !field.value && (
                                <p className="text-xs text-amber-700 dark:text-amber-400">
                                    Not linked to a {config.name} yet. Pick one and save, so
                                    it counts on their khaata.
                                </p>
                            )}
                        </>
                    )}
                />
                {referenceKind === "loan" && selectedLoan && (
                    <p className="text-xs text-muted-foreground">
                        With {selectedLoan.loan_person?.name}. Can take at most {formatCurrency(loanLeft(selectedLoan, ownOn(selectedLoanId)))}. Money beyond it is a {loanOnAccountLabel(repaysLoanType)}.
                    </p>
                )}
                {referenceKind === "person" && isRepaidLoan && selectedPerson && selectedPerson !== saved.person && (
                    <p className="pt-1 text-xs text-muted-foreground">
                        This loan's recoveries and repayments move to the new person too.
                    </p>
                )}
            </div>
        );
    };

    return (
        <div className="min-h-screen bg-background">
            <Sidebar onCollapseChange={setSidebarCollapsed} />
            <div
                className={`${sidebarCollapsed ? "ml-16" : "ml-64"
                    } transition-all duration-300 flex flex-col h-screen`}
            >
                <Header />

                <main className="flex-1 flex flex-col p-6 gap-6">
                    {/* Breadcrumb */}
                    <DynamicBreadCrumb />

                    {isSourceLinked && (
                        <div className="bg-card rounded-lg p-4 border">
                            <p className="text-sm text-muted-foreground">
                                {source?.label
                                    ? `This transaction came from ${SourceKindMap[source.kind] || "a source record"} ${source.label}. Edit it from that record instead.`
                                    : "This transaction came from an invoice payment or an expense. Edit it from that record instead."}
                            </p>
                        </div>
                    )}

                    <form
                        onSubmit={handleSubmit(run(onUpdate))}
                        className="flex flex-col flex-1 gap-4"
                    >
                        {/* Row One — both columns start together, so Reference lines up
                            with Type and Notes stretches to end level with Account. */}
                        <div className="flex gap-12">
                            {/* First Column */}
                            <div className="flex flex-col flex-1">
                                <h2 className="flex items-center gap-3 text-lg font-semibold mb-6">Transaction Details{detailLoading && <Spinner size={18} label="Loading" color="hsl(var(--spinner))" />}</h2>

                                <div className="flex gap-6 mb-6">
                                    <div className="flex-1 space-y-1">
                                        <Label htmlFor="type">Type</Label>
                                        <Controller
                                            name="type"
                                            control={control}
                                            render={({ field }) => (
                                                <Select
                                                    onValueChange={field.onChange}
                                                    value={field.value}
                                                    disabled={isSourceLinked || isRepaidLoan}
                                                >
                                                    <SelectTrigger className={isRepaidLoan ? "bg-muted disabled:opacity-100 disabled:text-foreground" : undefined}>
                                                        <SelectValue placeholder="Select transaction type" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {Object.entries(TransactionTypeGroups).map(
                                                            ([group, types]) => (
                                                                <div key={group}>
                                                                    <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
                                                                        {group}
                                                                    </div>
                                                                    {types.map((type) => (
                                                                        <SelectItem value={type} key={type}>
                                                                            {TransactionTypeMap[type]}
                                                                        </SelectItem>
                                                                    ))}
                                                                </div>
                                                            )
                                                        )}
                                                    </SelectContent>
                                                </Select>
                                            )}
                                        />
                                        {isRepaidLoan && (
                                            <p className="text-xs text-muted-foreground">
                                                This loan has recoveries or repayments, so its type can't be changed.
                                            </p>
                                        )}
                                    </div>

                                    {/* Same rule as the create screen: the reference
                                        sits beside Type, or Type spans the row. */}
                                    {renderReferenceCell()}
                                </div>

                                {/* A note moves no money, so it has no account or method. */}
                                {!isNote && (
                                <div className="flex gap-6 mb-6">
                                    <div className="flex-1 space-y-1">
                                        <Label htmlFor="account">Account</Label>
                                        <Controller
                                            name="account"
                                            control={control}
                                            render={({ field }) => (
                                                <Select
                                                    onValueChange={field.onChange}
                                                    value={field.value}
                                                    disabled={isSourceLinked}
                                                >
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Select account" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {selectableAccounts(field.value).map(([key, account]: any) => (
                                                            <SelectItem value={String(key)} key={key}>
                                                                {formatAccountOption(account)}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            )}
                                        />
                                    </div>
                                    {/* Payment Method sits with the account it has to
                                        agree with. Options follow the account type,
                                        but a stored value stays selectable. */}
                                    <div className="flex-1 space-y-1">
                                        <Label htmlFor="payment_method">Payment Method</Label>
                                        <Controller
                                            name="payment_method"
                                            control={control}
                                            render={({ field }) => (
                                                <Select
                                                    onValueChange={field.onChange}
                                                    value={field.value}
                                                    disabled={isSourceLinked}
                                                >
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Select method" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {allowedMethods.map((key) => (
                                                            <SelectItem value={key} key={key}>
                                                                {PaymentMethodMap[key]}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            )}
                                        />
                                    </div>
                                </div>
                                )}

                                <div className="flex gap-6 mb-6">
                                    <div className="flex-1 space-y-1">
                                        <Label htmlFor="amount">Amount (PKR)</Label>
                                        <Input
                                            id="amount"
                                            type="number"
                                            disabled={isSourceLinked}
                                            {...register("amount")}
                                        />
                                    </div>
                                    <div className="flex-1 space-y-1">
                                        <Label htmlFor="date">Date</Label>
                                        <Input
                                            id="date"
                                            type="date"
                                            disabled={isSourceLinked}
                                            {...register("date")}
                                        />
                                    </div>
                                </div>

                                {/* What this credit settled on the khaata: the opening
                                    balance first, then the oldest pending debts. */}
                                {settles.length > 0 && (
                                    <div className="mb-6 space-y-1">
                                        <Label>Settles (worked out from the khaata, oldest first)</Label>
                                        <div className="rounded-md border divide-y">
                                            {settles.map((row, index) => (
                                                <div
                                                    key={`${row.kind}-${row.id ?? "opening"}-${index}`}
                                                    className="flex justify-between px-3 py-1.5 text-sm"
                                                >
                                                    <span>
                                                        {row.label}
                                                        {row.date && (
                                                            <span className="text-muted-foreground">
                                                                {" "}· {formatDate(row.date)}
                                                            </span>
                                                        )}
                                                    </span>
                                                    <span className="font-medium">
                                                        PKR {Number(row.applied).toLocaleString()}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Second Column */}
                            <div className="flex flex-col flex-1">
                                <h2 className="text-lg font-semibold mb-6">Reference &amp; Notes</h2>

                                <div className="flex gap-6 mb-6">
                                    <div className="flex-1 space-y-1">
                                        <Label htmlFor="reference">Reference</Label>
                                        <Input
                                            id="reference"
                                            type="text"
                                            disabled={isSourceLinked}
                                            placeholder="Slip number, wallet transaction ID, etc."
                                            {...register("reference")}
                                        />
                                    </div>
                                </div>

                                <div className="flex flex-col flex-1 mb-6 space-y-1">
                                    <Label htmlFor="notes">Notes</Label>
                                    <Textarea
                                        id="notes"
                                        className="flex-1"
                                        disabled={isSourceLinked}
                                        {...register("notes")}
                                        placeholder="Add any additional notes here..."
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Row Two — Payment Method moved up beside Account, so
                            Status now leads this row and Photo lines up with it. */}
                        <div className="flex gap-12">
                            {/* First Column */}
                            <div className="flex flex-col flex-1">
                                {/* A note is always cleared: there is no cheque to wait on. */}
                                {!isNote && (
                                <div className="flex gap-6 mb-6">
                                    <div className="flex-1 space-y-1">
                                        <Label htmlFor="status">Status</Label>
                                        <Controller
                                            name="status"
                                            control={control}
                                            render={({ field }) => (
                                                <Select
                                                    onValueChange={field.onChange}
                                                    value={field.value}
                                                    disabled={isSourceLinked}
                                                >
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Select status" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {Object.entries(TransactionStatusMap).map(([key, label]) => (
                                                            <SelectItem value={key} key={key}>
                                                                {label}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            )}
                                        />
                                    </div>
                                </div>
                                )}

                                {isCheque && (
                                    <div className="flex gap-6 mb-6">
                                        <div className="flex-1 space-y-1">
                                            <Label htmlFor="cheque_number">Cheque Number</Label>
                                            <Input
                                                id="cheque_number"
                                                type="text"
                                                disabled={isSourceLinked}
                                                {...register("cheque_number")}
                                            />
                                        </div>
                                        <div className="flex-1 space-y-1">
                                            <Label htmlFor="cheque_due_date">Due Date</Label>
                                            <Input
                                                id="cheque_due_date"
                                                type="date"
                                                disabled={isSourceLinked}
                                                {...register("cheque_due_date")}
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Second Column */}
                            <div className="flex flex-col flex-1">
                                <div className="mb-6 space-y-1">
                                    <Label htmlFor="image">Photo</Label>
                                    {existingImageUrl && !imageFile && (
                                        <a
                                            href={existingImageUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            <img
                                                src={existingImageUrl}
                                                alt="transaction"
                                                className="w-24 h-24 object-cover rounded border cursor-pointer hover:opacity-80"
                                            />
                                        </a>
                                    )}
                                    <input
                                        id="image"
                                        type="file"
                                        accept="image/*"
                                        disabled={isSourceLinked}
                                        onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-muted-foreground file:border-0 file:bg-transparent file:text-sm file:font-medium"
                                    />
                                    <p className="text-xs text-muted-foreground">
                                        Leave empty to keep the existing photo.
                                    </p>
                                </div>

                                <div className="flex justify-end mt-auto">
                                    <SubmitButton
                                        type="submit"
                                        pending={pending}
                                        pendingLabel="Updating…"
                                        disabled={isSourceLinked}
                                    >
                                        Update Transaction
                                    </SubmitButton>
                                </div>
                            </div>
                        </div>
                    </form>
                </main>
            </div>
        </div>
    );
};

export default UpdateTransaction;
