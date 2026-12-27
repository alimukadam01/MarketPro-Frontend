import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Edit, Filter, Lock, Plus, Trash2 } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb";
import CustomFilter from "@/components/layout/CustomFilter";
import { Button } from "@/components/ui/button";
import DataTable from "@/components/ui/data-table";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PeriodSwitch } from "@/components/ui/period-switch";
import { SearchField } from "@/components/ui/search-field";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { useListPeriod, useOnChange } from "@/hooks/use-period";
import { useFilterOptions } from "@/hooks/use-filter-options";
import { useAuth } from "../../services/AuthProvider";
import {
  bulkDeleteServicePurchaseInvoices,
  getServicePurchaseDeletePreview,
  getServicePurchaseInvoices,
  getServicePurchaseSummary,
} from "../../services/api";
import {
  PaymentStatusMap, ServiceInvoiceStatusMap, formatCurrency, formatDate, getPaymentStatusColor, getStatusColor,
  listCountLabel,
} from "../../services/utils";
import { PAGE_PERIODS, periodHint } from "../../services/periods";

/**
 * Service Invoices: what workers have billed the business (Services plan,
 * Phase I).
 *
 *   [Total service invoices]  [Pending payment]          (period switch)
 *   [Search]  [Filter]                  [+ Create]  [View/Update]  [Delete]
 *    S.no  Invoice #  Worker  Date  Due  Jobs  Status  Payment  Total  Paid
 *
 * Status is derived, with the sales codes and colours: Draft (no worker or
 * no job), Completed, Overdue (unpaid past its due date), Cancelled.
 */

const pill = (className, text) => (
  <span className={`px-2 py-0.25 rounded-full text-xs font-medium whitespace-nowrap ${className}`}>{text}</span>
);

// S.no at 48px, the nine columns sharing the rest. Kept in step with the
// safelist in tailwind.config.ts.
const COLS_CONFIG = "[48px_1fr_1fr_1fr_1fr_1fr_1fr_1fr_1fr_1fr]";

const cols = [
  { key: "id", label: "ID" },
  { key: "invoice_no", label: "Invoice No." },
  { key: "worker", label: "Worker" },
  { key: "date_issued", label: "Invoice Date" },
  { key: "date_due", label: "Due Date" },
  { key: "jobs", label: "Jobs" },
  {
    key: "status",
    label: "Status",
    render: (value) => pill(getStatusColor(value), ServiceInvoiceStatusMap[value] ?? value),
  },
  {
    key: "payment_status",
    label: "Payment",
    // Only a Completed (or Overdue) invoice is owed.
    render: (value, row) => (["C", "O"].includes(row.status)
      ? pill(getPaymentStatusColor(value), PaymentStatusMap[value] ?? value) : "-"),
  },
  { key: "total", label: "Total" },
  { key: "amount_paid", label: "Amount Paid" },
];

const transformServiceInvoice = (invoice) => ({
  id: invoice.id,
  invoice_no: invoice.invoice_number || `#${invoice.id}`,
  worker: invoice.worker?.name || "-",
  date_issued: formatDate(invoice.date_issued),
  date_due: invoice.date_due ? formatDate(invoice.date_due) : "-",
  jobs: invoice.jobs_count,
  total: formatCurrency(invoice.total),
  amount_paid: formatCurrency(invoice.amount_paid),
  payment_status: invoice.payment_status,
  status: invoice.status,
});

const filter_fields_template = {
  worker: "",
  status: "",
  payment_status: "",
  lines__job: "",
  date_due__gte: "",
  date_due__lte: "",
};

const status_options = Object.entries(ServiceInvoiceStatusMap).map(([value, label]) => ({ value, label }));
const payment_status_options = ["P", "PP", "PEN"].map((value) => ({ value, label: PaymentStatusMap[value] }));

const ServiceInvoices = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [selectedRows, setSelectedRows] = useState([]);
  const [rows, setRows] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isDeleted, setIsDeleted] = useState(false);
  const [filterWindowOpen, setFilterWindowOpen] = useState(false);
  const [filterCount, setFilterCount] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePreview, setDeletePreview] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const { token, getPermissions, user } = useAuth();
  const permissions = getPermissions("services") || {};
  const navigate = useNavigate();

  const toggleRowSelection = (id) => {
    setSelectedRows((prev) => (prev.includes(id) ? prev.filter((rowId) => rowId !== id) : [...prev, id]));
  };

  const list = useListPeriod(
    (query) => getServicePurchaseSummary(token, query),
    "Failed to fetch the service invoice figures.",
  );
  const summary = list.summary;

  const fetchInvoices = async (query?: string | null) => {
    if (!token) return;
    try {
      const res = await getServicePurchaseInvoices(token, list.track(query));
      if (res) {
        setRows(res.map(transformServiceInvoice));
      } else {
        toast.error("Failed to fetch service invoices.");
      }
    } catch (error) {
      console.log("Error fetching service invoices:", error);
      toast.error("Failed to fetch service invoices.");
    } finally {
      setLoading(false);
    }
  };

  const { searchTerm, setSearchTerm, searching } = useDebouncedSearch(fetchInvoices);

  useEffect(() => {
    fetchInvoices();
  }, [token, isDeleted]);

  useOnChange(list.period, () => fetchInvoices());

  const options = useFilterOptions(token, user, ["workers", "jobs"]);
  const filter_fields_mapper = {
    worker: {
      label: "Worker",
      type: "combobox",
      fullWidth: true,
      options: options.workers,
      loading: options.loading.workers,
      placeholder: "Any worker",
      emptyText: "No workers yet.",
      notFoundText: "No worker matches that.",
    },
    status: { label: "Status", type: "select", options: status_options, anyLabel: "Any status" },
    payment_status: {
      label: "Payment Status", type: "select", options: payment_status_options, anyLabel: "Any payment status",
    },
    lines__job: {
      label: "Job",
      type: "combobox",
      options: options.jobs,
      loading: options.loading.jobs,
      placeholder: "Any job",
      emptyText: "No jobs yet.",
      notFoundText: "No job matches that.",
    },
    date_due: { label: "Due date", type: "range", input: "date", keys: ["date_due__gte", "date_due__lte"], fullWidth: true },
  };

  // Delete says first which stock rows' cost changes (plan, 4).
  const openDelete = async () => {
    if (selectedRows.length === 0) return;
    setDeletePreview(null);
    setDeleteOpen(true);
    try {
      const preview = await getServicePurchaseDeletePreview(token, selectedRows);
      setDeletePreview(preview || { stock_rows: [] });
    } catch (error) {
      console.log("Error loading the delete preview:", error);
      setDeletePreview({ stock_rows: [] });
    }
  };

  const handleDeletion = async () => {
    setDeleting(true);
    try {
      const result = await bulkDeleteServicePurchaseInvoices(token, selectedRows);
      if (result.ok) {
        toast.success(`Service invoice${selectedRows.length > 1 ? "s" : ""} deleted.`);
        setSelectedRows([]);
        setIsDeleted(!isDeleted);
        setDeleteOpen(false);
      } else {
        toast.error(result.error || "Failed to delete.");
      }
    } catch (error) {
      console.log("Error deleting service invoices:", error);
      toast.error("Failed to delete.");
    } finally {
      setDeleting(false);
    }
  };

  const changed = deletePreview?.stock_rows || [];

  return (
    <div className="min-h-screen bg-background">
      <Sidebar onCollapseChange={setSidebarCollapsed} />
      <div className={`${sidebarCollapsed ? "ml-16" : "ml-64"} transition-all duration-300 flex flex-col`}>
        <Header />
        <main className="flex-1 p-6 space-y-6">
          <div className="space-y-1">
            <DynamicBreadCrumb />
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center space-x-3">
                <ArrowLeft className="w-5 h-5 text-muted-foreground cursor-pointer hover:text-primary"
                           onClick={() => navigate("/")} />
                <div>
                  <h1 className="text-2xl font-semibold">Service Invoices</h1>
                  <p className="text-sm text-muted-foreground">
                    What workers bill you for jobs, and what adds to your stock's cost
                  </p>
                </div>
              </div>
              <PeriodSwitch
                label="Period for the cards and the table"
                options={PAGE_PERIODS}
                value={list.period}
                onChange={list.setPeriod}
                allowCustom
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            <MetricCard
              title="Total Service Invoices"
              value={formatCurrency(summary?.total)}
              hint={periodHint(summary?.period, filterCount > 0 || !!searchTerm)}
              loading={list.summaryLoading}
              error={list.summaryError}
              valueLoading={list.summaryRefreshing}
            />
            <MetricCard
              title="Pending Payment"
              value={formatCurrency(summary?.pending_payment)}
              hint={periodHint(summary?.period, filterCount > 0 || !!searchTerm)}
              valueClassName="text-red-600"
              loading={list.summaryLoading}
              error={list.summaryError}
              valueLoading={list.summaryRefreshing}
            />
          </div>

          <div>
            <div className="sticky top-0 z-20 bg-background pt-4 pb-[10px] space-y-4">
              <h2 className="text-xl font-semibold">
                Service Invoices ({listCountLabel(rows, selectedRows)})
              </h2>
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-4">
                  <SearchField placeholder="Search by worker, number or job..." value={searchTerm}
                               onChange={setSearchTerm} pending={searching} />
                  <Button variant="outline" className="flex items-center space-x-2" type="button"
                          onClick={() => setFilterWindowOpen(!filterWindowOpen)}>
                    <Filter className="w-4 h-4" />
                    <span>{filterCount ? `Filter · ${filterCount}` : "Filter"}</span>
                  </Button>
                </div>
                <div className="flex items-center space-x-3">
                  <Button variant="outline" size="sm" className="flex items-center space-x-2"
                          disabled={!permissions["create"]} onClick={() => navigate("/services/create-invoice")}>
                    {permissions["create"] ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    <span>Create Invoice</span>
                  </Button>
                  <Button variant="outline" size="sm" className="flex items-center space-x-2"
                          disabled={selectedRows.length !== 1 || !permissions["edit"]}
                          onClick={() => navigate("/services/update-invoice", { state: { invoice_id: selectedRows[0] } })}>
                    {permissions["edit"] ? <Edit className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    <span>View/Update</span>
                  </Button>
                  <Button variant="outline" size="sm" className="flex items-center space-x-2"
                          disabled={deleteOpen || selectedRows.length === 0 || !permissions["delete"]}
                          onClick={openDelete}>
                    {permissions["delete"] ? <Trash2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    <span>Delete</span>
                  </Button>
                </div>
              </div>
              {loading || (rows && rows.length > 0) ? <DataTable columns={cols} colsConfig={COLS_CONFIG} headerOnly /> : null}
            </div>
            {loading || (rows && rows.length > 0) ? (
              <DataTable columns={cols} colsConfig={COLS_CONFIG} data={permissions["view"] ? rows : null} selectedRows={selectedRows}
                         onRowClick={toggleRowSelection} rowsOnly loading={loading} />
            ) : null}
          </div>

          <CustomFilter
            title="Filter Service Invoices"
            template={filter_fields_template}
            templateMapper={filter_fields_mapper}
            dataFetcher={fetchInvoices}
            open={filterWindowOpen}
            setOpen={setFilterWindowOpen}
            onActiveChange={setFilterCount}
          />

          <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  Delete {selectedRows.length} service invoice{selectedRows.length > 1 ? "s" : ""}?
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2">
                    <p>The worker is no longer owed for {selectedRows.length > 1 ? "them" : "it"}, and its payments are deleted with it.</p>
                    {deletePreview === null ? (
                      <p>Checking the stock it added to…</p>
                    ) : changed.length > 0 ? (
                      <>
                        <p>The cost comes off these stock rows:</p>
                        <ul className="list-disc pl-5">
                          {changed.map((row) => (
                            <li key={row.id}>{row.name}: {formatCurrency(row.cost_added)} off its value</li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <p>No stock cost changes.</p>
                    )}
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
                <AlertDialogAction disabled={deleting || deletePreview === null}
                                   onClick={(event) => { event.preventDefault(); handleDeletion(); }}>
                  {deleting ? "Deleting…" : "Delete"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </main>
      </div>
    </div>
  );
};

export default ServiceInvoices;
