import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import CustomFilter from "@/components/layout/CustomFilter";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import DataTable from "@/components/ui/data-table";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PeriodSwitch } from "@/components/ui/period-switch";
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb";
import {
  transformReturnedItem,
  createIdMap,
  listCountLabel,
  ReturnTypeMap,
} from "../../services/utils";
import { PAGE_PERIODS, periodHint } from "../../services/periods";
import { useAuth } from "../../services/AuthProvider"
import {
  returnedItemsAPIPackage,
  getReturnedItemsSummary,
  returnReturnedItemToSalesInvoice,
  returnReturnedItemToInventory
} from "../../services/api";
import {
  ArrowLeft,
  Edit,
  Trash2,
  Filter,
  Undo2,
  Lock,
  Plus,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Spinner } from "@/components/ui/spinner";
import { useBusyAction } from "@/hooks/use-busy-action";
import { SearchField } from "@/components/ui/search-field";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { useListPeriod, useOnChange } from "@/hooks/use-period";
import { useFilterOptions } from "@/hooks/use-filter-options";

//v2 idea: create an endpoint that serves these 2 arrays individually for each client.

// A return from an invoice and one without share a row (fix plan 6.3): the
// invoice reads "No invoice" on the second kind. Value is the return's
// quantity at its price, after discounts and without tax.
const cols = [
  { key: "id", label: "ID" },
  { key: "sales_invoice", label: "Sales Invoice" },
  { key: "customer", label: "Customer" },
  { key: "product", label: "Product" },
  { key: "quantity", label: "Quantity" },
  { key: "value", label: "Value" },
  { key: "cash_back", label: "Cash back" },
  { key: "invoice_date", label: "Invoice Dated At" },
  { key: "returned_at", label: "Returned At" },
  { key: "return_type", label: "Added Back To" },
];

// Kept in step with the safelist entry in tailwind.config.ts: DataTable
// builds the class from this, so a value missing there loses its grid.
const COLS_CONFIG = "[48px_120px_1fr_240px_72px_96px_96px_1fr_1fr_1fr]";

// The return date is the page's period switch.
const filter_fields_template = {
  invoice_number: "",
  kind: "",
  product: "",
  customer: "",
  return_type: "",
  is_damaged: "",
};

const kind_options = [
  { value: "invoice", label: "From an invoice" },
  { value: "no_invoice", label: "No invoice" },
];

const return_type_options = Object.entries(ReturnTypeMap).map(
  ([value, label]) => ({ value, label })
);

const damaged_options = [
  { value: "true", label: "Damaged" },
  { value: "false", label: "Not damaged" },
];

const ReturnedItems = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
  const [selectedRows, setSelectedRows] = useState([])
  const [returnedItemsData, setReturnedItemsData] = useState(null)
  // true until the first response lands, so the table never flashes
  // "no records" before it has asked. Cleared in a finally, never on
  // the success path alone, or a failed load shimmers for ever.
  const [loading, setLoading] = useState(true);
  const [returnedItemsIdMap, setReturnedItemsIdMap] = useState([])
  const { token } = useAuth() || null
  // The page switch, and the cards worked out from the rows the table shows.
  const list = useListPeriod(
    (query) => getReturnedItemsSummary(token, query),
    "Failed to fetch the returned item figures.",
  )
  const summary = list.summary
  const { getPermissions, user } = useAuth()
  const permissions = getPermissions("returned_items")
  // How many filters are on, for the Filter button.
  const [filterCount, setFilterCount] = useState(0)
  const options = useFilterOptions(token, user, ["products", "customers"])

  const filter_fields_mapper = {
    // The number printed on the invoice, matched in part: "7731" finds
    // INV-7731. The internal id it replaced is never shown anywhere.
    invoice_number: {
      label: "Invoice number",
      type: "text",
      placeholder: "e.g. 7731",
    },
    kind: {
      label: "Invoice",
      type: "select",
      options: kind_options,
      anyLabel: "Any",
    },
    // A product covers all its variants.
    product: {
      label: "Product",
      type: "combobox",
      fullWidth: true,
      options: options.products,
      loading: options.loading.products,
      placeholder: "Any product",
      emptyText: "No products yet.",
      notFoundText: "No product matches that.",
    },
    customer: {
      label: "Customer",
      type: "combobox",
      fullWidth: true,
      options: options.customers,
      loading: options.loading.customers,
      placeholder: "Any customer",
      emptyText: "No customers yet.",
      notFoundText: "No customer matches that.",
    },
    return_type: {
      label: "Return type",
      type: "select",
      options: return_type_options,
      anyLabel: "Any type",
    },
    is_damaged: {
      label: "Condition",
      type: "select",
      options: damaged_options,
      anyLabel: "Any condition",
    },
  }
  const [isDeleted, setIsDeleted] = useState(false)
  const [filterWindowOpen, setFilterWindowOpen] = useState(false)
  const navigate = useNavigate()

  const toggleRowSelection = (id: string) => {
    setSelectedRows((prev) =>
      prev.includes(id) ? prev.filter((rowId) => rowId !== id) : [...prev, id]
    );
  };

  // Guards the delete the same way usePending guards a submit:

  // the button stayed live through the request, so a bulk delete

  // could be fired twice.

  const [deleting, setDeleting] = useState(false);

  const { busy, run } = useBusyAction();

  const handleDeletion = async () => {
    setDeleting(true);
    try {
      if (selectedRows.length <= 0) return;

      let is_deleted = false;
      try {
        if (selectedRows.length > 1) {
          is_deleted = await returnedItemsAPIPackage.bulkDelete(token, selectedRows, "returned_items");
        } else {
          console.log("Deleting single invoice with ID:", selectedRows[0]);
          is_deleted = await returnedItemsAPIPackage.delete(token, selectedRows[0]);
        }

        if (is_deleted) {
          toast.success("Returned Items deleted successfully.");
          setIsDeleted(!isDeleted);
          setSelectedRows([]);
        } else {
          toast.error("Failed to delete returned items.");
        }
      } catch (error) {
        toast.error("Failed to delete returned items.");
        console.log(error);
      }
  
    } finally {
      setDeleting(false);
    }
  }

  // Undoes the return (fix plan 6.3): it stops counting, and a return from
  // before the release goes back onto its line. A return with no invoice has
  // nothing to go back to.
  const handleReturnToSalesInvoice = async () => {
    try {
      const result = await returnReturnedItemToSalesInvoice(token, selectedRows[0]);
      if (result.ok) {
        toast.success("Item added back to sales invoice.")
        fetchReturnedItems()
        return
      }

      toast.error(result.error || "Failed to add back item.");
    } catch (error) {
      toast.error("Failed to add back item.");
      console.log(error);
    }
  }

  const handleReturnToInventory = async () => {
    try {
      const result = await returnReturnedItemToInventory(token, selectedRows[0]);
      if (result.ok) {
        toast.success("Item restocked")
        fetchReturnedItems()
        return
      }
      toast.error(result.error || "Failed to restock item.");
    } catch (error) {
      toast.error("Failed to restock item.");
      console.log(error);
    }
  }

  const selectedReturn = selectedRows.length === 1 ? returnedItemsIdMap[selectedRows[0]] : null

  const handleUpdateClick = () => {
    if (selectedRows.length !== 1) return
    navigate("/returned-items/update-returned-item", {
      state: { returned_item_id: selectedRows[0] },
    });
  };

  // `query` is the search or the filter that produced it; left out, the
  // current one is kept (a refetch after a delete or a period change).
  const fetchReturnedItems = async (query?: string | null) => {
    if (!token) return;

    try {
      const res = await returnedItemsAPIPackage.list(token, list.track(query));
      if (res) {
        setReturnedItemsData(res.map(transformReturnedItem))
        setReturnedItemsIdMap(createIdMap(res))
      } else {
        toast.error("Failed to fetch returned items.");
      }
    } catch (error) {
      toast.error("Failed to fetch returned items.");
      console.log("Error fetching returned items:", error);
    } finally {
        setLoading(false);
    }
  };

  const handleFilterClick = (e) => {
    e.preventDefault();
    setFilterWindowOpen(!filterWindowOpen);
  };

  const { searchTerm, setSearchTerm, searching } = useDebouncedSearch(fetchReturnedItems);

  useEffect(() => {

    fetchReturnedItems();
  }, [token, isDeleted])

  // A new period refetches the rows, and with them the cards.
  useOnChange(list.period, () => fetchReturnedItems());


  return (
    <div className="min-h-screen bg-background">
      <Sidebar onCollapseChange={setSidebarCollapsed} />

      <div
        className={`${
          sidebarCollapsed ? "ml-16" : "ml-64"
        } transition-all duration-300 flex flex-col`}
      >
        <Header />

        <main className="flex-1 p-6 space-y-6">
          {/* Header with Back Icon */}
          <div className="space-y-1">
            <DynamicBreadCrumb />

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center space-x-3">
                <ArrowLeft
                  className="w-5 h-5 text-muted-foreground cursor-pointer hover:text-primary"
                  onClick={() => navigate("/")}
                />
                <div className="flex-1 items-center justify-between">
                  <h1 className="text-2xl font-semibold">Returned Items Overview</h1>
                  <p className="text-sm text-muted-foreground">
                    View and manage returned items.
                  </p>
                </div>
              </div>

              {/* Narrows the cards and the table together, by the day the
                  goods came back (the return date). */}
              <PeriodSwitch
                label="Period for the cards and the table"
                options={PAGE_PERIODS}
                value={list.period}
                onChange={list.setPeriod}
                allowCustom
              />
            </div>
          </div>

          {/* Key Metrics Cards - from the same rows the table shows. */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            <MetricCard
              title="Returned Items"
              value={summary?.returned_items}
              hint={periodHint(summary?.period, summary?.filtered)}
              loading={list.summaryLoading}
              error={list.summaryError}
              valueLoading={list.summaryRefreshing}
            />
            <MetricCard
              title="Units Returned"
              value={summary?.returned_quantity}
              hint={periodHint(summary?.period, summary?.filtered)}
              loading={list.summaryLoading}
              error={list.summaryError}
              valueLoading={list.summaryRefreshing}
            />
          </div>

          {/* Sales Records Section */}
          {/* Sticky from here down: once the heading reaches the top of the
              window it stays there, along with the action row and the column
              header, and only the rows carry on scrolling underneath. The three
              sit in one container so the column header needs no top offset of
              its own - a number that would differ per page and drift whenever a
              heading or a button changed. */}
          <div>
          <div className="sticky top-0 z-20 bg-background pt-4 pb-[10px] space-y-4">
            <h2 className="text-xl font-semibold">
              Returned Item Listing ({listCountLabel(returnedItemsData, selectedRows)})
            </h2>

            {/* Search and Filter */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <SearchField
                  placeholder="Search Returned Items"
                  value={searchTerm}
                  onChange={setSearchTerm}
                  pending={searching}
                />
                <Button
                  variant="outline"
                  className="flex items-center space-x-2"
                  onClick={handleFilterClick}
                  type="button"
                >
                  <Filter className="w-4 h-4" />
                  <span>{filterCount ? `Filter · ${filterCount}` : "Filter"}</span>
                </Button>
              </div>

              {/* Action Icons */}
              <div className="flex items-center space-x-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center space-x-2"
                  disabled={!permissions["create"]}
                  onClick={() => navigate("/returned-items/create-returned-item")}
                >
                  {permissions["create"] ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>Create</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center space-x-2"
                  disabled={!!busy || !selectedReturn || selectedReturn.is_returned || !permissions["edit"]}
                  onClick={run("restock", handleReturnToInventory)}
                >
                  {busy === "restock" ? <Spinner size={16} /> : <Undo2 className="w-4 h-4" />}
                  <span>Restock</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center space-x-2"
                  disabled={!!busy || !selectedReturn || selectedReturn.is_returned || !selectedReturn.invoice_item || !permissions["edit"]}
                  title={selectedReturn && !selectedReturn.invoice_item ? "This return has no invoice to add it back to." : undefined}
                  onClick={run("reinvoice", handleReturnToSalesInvoice)}
                >
                  {busy === "reinvoice" ? <Spinner size={16} /> : <Undo2 className="w-4 h-4" />}
                  <span>Add Back to Sales Invoice</span>
                </Button>
                
                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center space-x-2"
                  disabled={selectedRows.length !== 1 || !permissions["edit"]}
                  onClick={handleUpdateClick}
                >
                  {permissions["edit"] ? <Edit className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>View/Update Item</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center space-x-2"
                  onClick={handleDeletion}
                  disabled={deleting || selectedRows.length === 0 || !permissions["delete"]}
                >
                  {deleting ? <Spinner size={16} /> : permissions["delete"] ? <Trash2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>Delete</span>
                </Button>
              </div>
            </div>

            {loading || (returnedItemsData && returnedItemsData.length > 0) ? (
              <DataTable columns={cols} colsConfig={COLS_CONFIG} headerOnly />
            ) : null}
          </div>

          {loading || (returnedItemsData && returnedItemsData.length > 0) ? (
            <DataTable
              columns={cols}
              data={permissions["view"] ? returnedItemsData : null}
              selectedRows={selectedRows}
              onRowClick={toggleRowSelection}
              colsConfig={COLS_CONFIG}
              rowsOnly
              loading={loading}
            />
          ) : null}
          </div>

          <CustomFilter
            title="Filter Returned Items"
            template={filter_fields_template}
            templateMapper={filter_fields_mapper}
            dataFetcher={fetchReturnedItems}
            open={filterWindowOpen}
            setOpen={setFilterWindowOpen}
            onActiveChange={setFilterCount}
          />
        </main>
      </div>
    </div>
  );
};

export default ReturnedItems;
