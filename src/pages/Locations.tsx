import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import DataTable from "@/components/ui/data-table";
import { MetricCard } from "@/components/dashboard/MetricCard";
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb";
import {
  listCountLabel,
} from "../../services/utils";
import {
  locationsAPIPackage,
  getTotalLocations,
  bulkDeleteLocations,
  makeDefaultLocation,
} from "../../services/api";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useBusyAction } from "@/hooks/use-busy-action";
import { SubmitButton } from "@/components/ui/submit-button";
import LocationDeleteDialog from "@/components/ui/location-delete-dialog";
import { useAuth } from "../../services/AuthProvider"
import {
  Eye,
  ArrowLeft,
  Plus,
  Edit,
  Trash2,
  Lock,
  Star,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Spinner } from "@/components/ui/spinner";
import { SearchField } from "@/components/ui/search-field";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";

//v2 idea: create an endpoint that serves these 2 arrays individually for each client.

// Stock with no location named lands on the default (plans/location-stock.md).
const cols = [
  { key: "id", label: "ID" },
  {
    key: "name",
    label: "Name",
    render: (value, row) => (
      <span className="flex items-center gap-2">
        <span className="truncate">{value}</span>
        {row.is_default && (
          <span className="px-2 py-0.25 rounded-full text-xs font-medium whitespace-nowrap bg-blue-100 text-blue-700">Default</span>
        )}
      </span>
    ),
  },
  { key: "address", label: "Address" },
];

const Locations = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [selectedRows, setSelectedRows] = useState([]);
  const [locationsData, setLocationsData] = useState(null);
  // true until the first response lands, so the table never flashes
  // "no records" before it has asked. Cleared in a finally, never on
  // the success path alone, or a failed load shimmers for ever.
  const [loading, setLoading] = useState(true);
  const [totalLocations, setTotalLocations] = useState(null);
  // Its own flag: this counter and the table are separate
  // requests, and one must not speak for the other.
  const [totalLocationsLoading, setTotalLocationsLoading] = useState(true);
  const { token } = useAuth() || null;
  const { getPermissions } = useAuth()
  const permissions = getPermissions("locations")
  const [isDeleted, setIsDeleted] = useState(false);
  const navigate = useNavigate();

  const toggleRowSelection = (id: string) => {
    setSelectedRows((prev) =>
      prev.includes(id) ? prev.filter((rowId) => rowId !== id) : [...prev, id]
    );
  };

  // Guards the delete the same way usePending guards a submit:

  // the button stayed live through the request, so a bulk delete

  // could be fired twice.

  const [deleting, setDeleting] = useState(false);

  // One location: the dialog shows what it holds and, when it holds stock,
  // asks for the name. Several: only empty ones, refused with the reason
  // otherwise (the default, or one holding stock, goes on its own).
  const [deleteOpen, setDeleteOpen] = useState(false);

  const handleDeletion = async () => {
    if (selectedRows.length <= 0) return;
    if (selectedRows.length === 1) {
      setDeleteOpen(true);
      return;
    }
    setDeleting(true);
    try {
      const result = await bulkDeleteLocations(token, selectedRows);
      if (result.ok) {
        toast.success("Locations deleted successfully.");
        setIsDeleted(!isDeleted);
        setSelectedRows([]);
      } else if (result.error) {
        toast.error(result.error);
      }
    } catch (error) {
      toast.error("Failed to delete locations.");
      console.log(error);
    } finally {
      setDeleting(false);
    }
  };

  // Create and edit in one dialog, as on Money Accounts. Editing reads the
  // selected row: the list already carries every field.
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: "", address: "" });
  const [saving, setSaving] = useState(false);

  const openCreateDialog = () => {
    setEditing(null);
    setForm({ name: "", address: "" });
    setDialogOpen(true);
  };

  const handleUpdateClick = () => {
    if (selectedRows.length !== 1) return
    const location = (locationsData || []).find((row) => String(row.id) === String(selectedRows[0]));
    if (!location) return;
    setEditing(location);
    setForm({ name: location.name, address: location.address || "" });
    setDialogOpen(true);
  };

  const selectedLocation = selectedRows.length === 1
    ? (locationsData || []).find((row) => String(row.id) === String(selectedRows[0]))
    : null;

  // Set as Default, as on Money Accounts. No quantity moves
  // (plans/location-stock.md); the server refuses while the current default
  // holds less than nothing, and says why.
  const { busy, run } = useBusyAction();

  const handleSetDefault = async () => {
    if (!selectedLocation) return;
    try {
      const result = await makeDefaultLocation(token, selectedLocation.id);
      if (result.ok) {
        toast.success(`${result.data.name} is now the default location.`);
        setSelectedRows([]);
        setIsDeleted(!isDeleted);
      } else {
        toast.error(result.error || "Failed to set the default location.");
      }
    } catch (error) {
      console.log("Error setting the default location:", error);
      toast.error("Failed to set the default location.");
    }
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast.error("Please enter a location name.");
      return;
    }
    setSaving(true);
    try {
      const payload = { name: form.name, address: form.address };
      const success = editing
        ? await locationsAPIPackage.update(token, editing.id, payload)
        : await locationsAPIPackage.create(token, payload);
      if (!success) {
        toast.error(editing ? "Failed to update location." : "Failed to create location.");
        return;
      }
      toast.success(editing ? "Location updated." : "Location created.");
      setDialogOpen(false);
      setSelectedRows([]);
      setIsDeleted(!isDeleted);
    } catch (error) {
      console.log("Error saving location:", error);
      toast.error("Failed to save the location.");
    } finally {
      setSaving(false);
    }
  };

  const fetchLocations = async (searchQuery = null) => {
    if (!token) return;

    try {
      const res = await locationsAPIPackage.list(token, searchQuery);
      if (searchQuery) {
        console.log(res)
      }
      if (res) {
        setLocationsData(res);
      } else {
        toast.error("Failed to fetch locations.");
      }
    } catch (error) {
      toast.error("Failed to fetch locations.");
      console.error("Error fetching locations:", error);
    } finally {
        setLoading(false);
    }
  }

  const { searchTerm, setSearchTerm, searching } = useDebouncedSearch(fetchLocations);

  useEffect(() => {

    const fetchTotalLocations = async () => {
      if (!token) return;

      try {
        const res = await getTotalLocations(token);
        if (res!==null) {
          setTotalLocations(res);
        } else {
          toast.error("Failed to fetch total locations.");
        }
      } catch (error) {
        toast.error("Failed to fetch total locations.");
        console.error("Error fetching total locations:", error);
      } finally {
        setTotalLocationsLoading(false);
      }
    }

    fetchTotalLocations()
    fetchLocations()
  }, [token, isDeleted])


  return (
    <div className="min-h-screen bg-background">
      <Sidebar onCollapseChange={setSidebarCollapsed} />

      <div
        className={`${sidebarCollapsed ? "ml-16" : "ml-64"
          } transition-all duration-300 flex flex-col`}
      >
        <Header />

        <main className="flex-1 p-6 space-y-6">
          {/* Header with Back Icon */}
          <div className="space-y-1">
            <DynamicBreadCrumb />

            <div className="flex-1  justify-between">
              <div className="flex items-center space-x-3">
                <ArrowLeft
                  className="w-5 h-5 text-muted-foreground cursor-pointer hover:text-primary"
                  onClick={() => navigate("/")}
                />
                <div className="flex-1 items-center justify-between">
                  <h1 className="text-2xl font-semibold">Locations Overview</h1>
                  <p className="text-sm text-muted-foreground">
                    View and manage locations.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Key Metrics Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <MetricCard
              title="Total Locations"
              value={totalLocations}
              loading={totalLocationsLoading}
              error={!totalLocationsLoading && totalLocations == null}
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
              Location Listing ({listCountLabel(locationsData, selectedRows)})
            </h2>

            {/* Search */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <SearchField
                  placeholder="Search Locations"
                  value={searchTerm}
                  onChange={setSearchTerm}
                  pending={searching}
                />
              </div>

              {/* Action Icons */}
              <div className="flex items-center space-x-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center space-x-2"
                  disabled={!permissions["create"]}
                  onClick={openCreateDialog}
                >
                  {permissions["create"] ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>Create Location</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center space-x-2"
                  disabled={selectedRows.length !== 1 || !permissions["edit"]}
                  onClick={handleUpdateClick}
                >
                  {permissions["edit"] ? <Edit className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>View/Update</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center space-x-2"
                  disabled={!selectedLocation || !permissions["edit"] || selectedLocation.is_default || !!busy}
                  onClick={run("default", handleSetDefault)}
                >
                  {busy === "default" ? <Spinner size={16} /> : permissions["edit"] ? <Star className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>Set as Default</span>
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

            {loading || (locationsData && locationsData.length > 0) ? (
              <DataTable columns={cols} colsConfig="[48px_512px_1fr]" headerOnly />
            ) : null}
          </div>

          {loading || (locationsData && locationsData.length > 0) ? (
            <DataTable
              columns={cols}
              data={permissions["view"] ? locationsData : null}
              selectedRows={selectedRows}
              onRowClick={toggleRowSelection}
              colsConfig="[48px_512px_1fr]"
              rowsOnly
              loading={loading}
            />
          ) : null}
          </div>

          {/* Create / Edit dialog */}
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>{editing ? "Edit Location" : "Add Location"}</DialogTitle>
              </DialogHeader>

              <div className="space-y-5 py-2">
                <div className="space-y-1">
                  <Label htmlFor="location-name">Name</Label>
                  <Input id="location-name" value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="location-address">Address</Label>
                  <Textarea id="location-address" rows={3} placeholder="Enter address here"
                    value={form.address}
                    onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))} />
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
                <SubmitButton onClick={handleSave} pending={saving} pendingLabel="Saving…">
                  {editing ? "Save Changes" : "Create Location"}
                </SubmitButton>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <LocationDeleteDialog
            locationId={selectedRows.length === 1 ? selectedRows[0] : null}
            open={deleteOpen}
            setOpen={setDeleteOpen}
            onDeleted={() => {
              setIsDeleted(!isDeleted);
              setSelectedRows([]);
            }}
          />
        </main>
      </div>
    </div>
  );
};

export default Locations;
