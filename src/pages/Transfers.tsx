import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import CustomFilter from "@/components/layout/CustomFilter";
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb";
import DataTable from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { SearchField } from "@/components/ui/search-field";
import { toast } from "sonner";
import { ArrowLeft, Eye, Filter, Lock, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../services/AuthProvider";
import { deleteStockTransfers, stockTransfersAPIPackage } from "../../services/api";
import { formatDate, listCountLabel } from "../../services/utils";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { useFilterOptions } from "@/hooks/use-filter-options";
import TransferDetailDialog from "@/components/inventory/transfer-detail-dialog";

// Stock moved between locations (plans/location-stock.md). A transfer moves
// no cost and is dated the day it was made.
const cols = [
  { key: "id", label: "ID" },
  { key: "number", label: "Number" },
  { key: "date", label: "Date" },
  { key: "from_name", label: "From" },
  { key: "to_name", label: "To" },
  { key: "item_count", label: "Items" },
  { key: "total_quantity", label: "Total qty" },
  { key: "notes", label: "Notes" },
];

const filter_fields_template = {
  from_location: "",
  to_location: "",
  date_from: "",
  date_to: "",
};

const transformTransfer = (row) => ({
  id: row.id,
  number: row.number,
  date: formatDate(row.date),
  from_name: row.from_name,
  to_name: row.to_name,
  item_count: row.item_count ?? 0,
  total_quantity: row.total_quantity ?? 0,
  notes: row.notes || "-",
});

const Transfers = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [selectedRows, setSelectedRows] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isDeleted, setIsDeleted] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [filterWindowOpen, setFilterWindowOpen] = useState(false);
  const [filterCount, setFilterCount] = useState(0);
  const [detailOpen, setDetailOpen] = useState(false);
  const { token, getPermissions, user } = useAuth();
  // Transfers use the inventory permissions (owner, 11 Dec 2026).
  const permissions = getPermissions("inventory");
  const options = useFilterOptions(token, user, ["locations"]);
  const navigate = useNavigate();

  const filter_fields_mapper = {
    from_location: {
      label: "From",
      type: "select",
      options: options.locations,
      anyLabel: "Any location",
    },
    to_location: {
      label: "To",
      type: "select",
      options: options.locations,
      anyLabel: "Any location",
    },
    date: { label: "Date", type: "range", input: "date", keys: ["date_from", "date_to"], fullWidth: true },
  };

  const toggleRowSelection = (id: string) => {
    setSelectedRows((prev) =>
      prev.includes(id) ? prev.filter((rowId) => rowId !== id) : [...prev, id]
    );
  };

  const fetchTransfers = async (query: string | null = null) => {
    if (!token) return;
    try {
      const res = await stockTransfersAPIPackage.list(token, query);
      if (res) {
        setData(res.map(transformTransfer));
      } else {
        toast.error("Failed to fetch transfers.");
      }
    } catch (error) {
      console.log("Error fetching transfers:", error);
      toast.error("Failed to fetch transfers.");
    } finally {
      setLoading(false);
    }
  };

  // Putting a transfer back can be refused (its units have moved on since);
  // the reason comes from the backend.
  const handleDeletion = async () => {
    if (selectedRows.length === 0) return;
    setDeleting(true);
    try {
      const result = await deleteStockTransfers(token, selectedRows);
      if (result.ok) {
        toast.success(selectedRows.length > 1
          ? "Transfers deleted. Their stock is back at the From locations."
          : "Transfer deleted. Its stock is back at the From location.");
        setSelectedRows([]);
        setIsDeleted(!isDeleted);
      } else if (result.error) {
        toast.error(result.error);
      }
    } catch (error) {
      console.log("Error deleting transfers:", error);
      toast.error("Failed to delete the transfers.");
    } finally {
      setDeleting(false);
    }
  };

  const { searchTerm, setSearchTerm, searching } = useDebouncedSearch(fetchTransfers);

  useEffect(() => {
    fetchTransfers();
  }, [token, isDeleted]);

  return (
    <div className="min-h-screen bg-background">
      <Sidebar onCollapseChange={setSidebarCollapsed} />
      <div className={`${sidebarCollapsed ? "ml-16" : "ml-64"} transition-all duration-300 flex flex-col`}>
        <Header />
        <main className="flex-1 p-6 space-y-6">
          <div className="space-y-1">
            <DynamicBreadCrumb />
            <div className="flex items-center space-x-3">
              <ArrowLeft
                className="w-5 h-5 text-muted-foreground cursor-pointer hover:text-primary"
                onClick={() => navigate("/inventory")}
              />
              <div>
                <h1 className="text-2xl font-semibold">Transfers</h1>
                <p className="text-sm text-muted-foreground">
                  Stock moved from one location to another. A transfer changes no cost.
                </p>
              </div>
            </div>
          </div>

          <div>
            <div className="sticky top-0 z-20 bg-background pt-4 pb-[10px] space-y-4">
              <h2 className="text-xl font-semibold">
                Transfer Listing ({listCountLabel(data, selectedRows)})
              </h2>

              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-4">
                  <SearchField
                    placeholder="Search transfers"
                    value={searchTerm}
                    onChange={setSearchTerm}
                    pending={searching}
                  />
                  <Button
                    variant="outline"
                    className="flex items-center space-x-2"
                    onClick={(e) => { e.preventDefault(); setFilterWindowOpen(!filterWindowOpen); }}
                    type="button"
                  >
                    <Filter className="w-4 h-4" />
                    <span>{filterCount ? `Filter · ${filterCount}` : "Filter"}</span>
                  </Button>
                </div>

                <div className="flex items-center space-x-3">
                  <Button variant="outline" size="sm" className="flex items-center space-x-2"
                    disabled={!permissions?.["create"]}
                    onClick={() => navigate("/inventory/transfers/create-transfer")}>
                    {permissions?.["create"] ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    <span>Create</span>
                  </Button>
                  {/* Read only, in a dialog: a transfer has no screen of its own. */}
                  <Button variant="outline" size="sm" className="flex items-center space-x-2"
                    disabled={selectedRows.length !== 1 || !permissions?.["view"]}
                    onClick={() => setDetailOpen(true)}>
                    {permissions?.["view"] ? <Eye className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    <span>View</span>
                  </Button>
                  <Button variant="outline" size="sm" className="flex items-center space-x-2"
                    disabled={deleting || selectedRows.length === 0 || !permissions?.["delete"]}
                    onClick={handleDeletion}>
                    {deleting ? <Spinner size={16} /> : permissions?.["delete"] ? <Trash2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    <span>Delete</span>
                  </Button>
                </div>
              </div>

              {loading || (data && data.length > 0) ? (
                <DataTable columns={cols} headerOnly />
              ) : null}
            </div>

            {loading || (data && data.length > 0) ? (
              <DataTable
                columns={cols}
                data={permissions?.["view"] ? data : null}
                selectedRows={selectedRows}
                onRowClick={toggleRowSelection}
                rowsOnly
                loading={loading}
              />
            ) : (
              <p className="text-sm text-muted-foreground">No transfers yet.</p>
            )}
          </div>

          <CustomFilter
            title="Filter Transfers"
            template={filter_fields_template}
            templateMapper={filter_fields_mapper}
            dataFetcher={fetchTransfers}
            open={filterWindowOpen}
            setOpen={setFilterWindowOpen}
            onActiveChange={setFilterCount}
          />

          <TransferDetailDialog
            open={detailOpen}
            setOpen={setDetailOpen}
            transferId={selectedRows.length === 1 ? selectedRows[0] : null}
          />
        </main>
      </div>
    </div>
  );
};

export default Transfers;
