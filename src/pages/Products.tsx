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
import { useAuth } from "../../services/AuthProvider"
import {
  getProductsList,
  bulkDeleteProducts,
  deleteProduct,
  getJobsList,
  getTotalProducts,
  searchJobs,
} from "../../services/api";
import {
  ArrowLeft,
  Plus,
  Edit,
  Trash2,
  Lock,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import JobDeleteDialog from "@/components/ui/job-delete-dialog";
import { useNavigate } from "react-router-dom";
import { Spinner } from "@/components/ui/spinner";
import { SearchField } from "@/components/ui/search-field";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";

//v2 idea: create an endpoint that serves these 2 arrays individually for each client.

const cols = [
  { key: "id", label: "ID" },
  { key: "name", label: "Name" },
  { key: "unit", label: "Unit" },
  { key: "num_variants", label: "Total Variants" },
  { key: "desc", label: "Description" },
];

// Jobs (Services plan, Phase I): the work the business has done for it.
const jobCols = [
  { key: "id", label: "ID" },
  { key: "name", label: "Name" },
  { key: "rated_by", label: "Rated by" },
  { key: "desc", label: "Description" },
];

// A row's id says what it is ("p-3", "j-3"), so a product and a job with
// the same id never share a selection.
const productRow = (product) => ({ ...product, id: `p-${product.id}`, record_id: product.id });
const jobRow = (job) => ({
  id: `j-${job.id}`, record_id: job.id, name: job.name, rated_by: job.rated_by,
  desc: job.description || "-",
});

const Products = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [selectedRows, setSelectedRows] = useState([]);
  const [productsData, setProductsData] = useState(null);
  // true until the first response lands, so the table never flashes
  // "no records" before it has asked. Cleared in a finally, never on
  // the success path alone, or a failed load shimmers for ever.
  const [loading, setLoading] = useState(true);
  const [totalProducts, setTotalProducts] = useState(null);
  // Its own flag: this counter and the table are separate
  // requests, and one must not speak for the other.
  const [totalProductsLoading, setTotalProductsLoading] = useState(true);
  const { token } = useAuth() || null;
  const { getPermissions, config } = useAuth()
  const permissions = getPermissions("products")
  // Services switched off for the business: the page is Products only.
  const servicesOff = config !== null && config?.services === false
  // Jobs need the services permission; without it the page is products
  // only, as before.
  const servicePermissions = getPermissions("services") || {}
  const showJobs = !servicesOff && !!servicePermissions["view"]
  const [tab, setTab] = useState<"products" | "jobs">("products");
  const [jobsData, setJobsData] = useState(null);
  const [totalJobs, setTotalJobs] = useState(null);
  const [totalJobsLoading, setTotalJobsLoading] = useState(true);
  const [isDeleted, setIsDeleted] = useState(false);
  // A job is deleted one at a time, through its warning (JobDeleteDialog).
  const [jobDeleteOpen, setJobDeleteOpen] = useState(false);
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

  const selectedOf = (kind) => selectedRows
    .filter((id) => id.startsWith(kind === "job" ? "j-" : "p-"))
    .map((id) => Number(id.slice(2)));

  const handleDeletion = async () => {
    setDeleting(true);
    try {
      if (selectedRows.length <= 0) return;

      // A job goes through its warning first, which deletes it.
      if (onJobs) {
        if (selectedOf("job").length === 1) setJobDeleteOpen(true);
        return;
      }
      const productIds = selectedOf("product");
      if (productIds.length === 0) return;

      let is_deleted = false
      let is_multiple = false
      try {
        if (productIds.length > 1) {
          is_deleted = await bulkDeleteProducts(token, productIds)
          is_multiple = true
        } else {
          is_deleted = await deleteProduct(token, productIds[0])
        }

        if (is_deleted) {
          toast.success(`Product${is_multiple?'s': ''} deleted successfully.`);
          setIsDeleted(!isDeleted);
          setSelectedRows([]);
        } else {
          toast.error("Failed to delete products.");
        }
      } catch (error) {
        toast.error("Failed to delete products.");
        console.error(error);
      }
  
    } finally {
      setDeleting(false);
    }
  };

  const handleUpdateClick = () => {
    if (selectedRows.length !== 1) return
    const [selected] = selectedRows
    if (selected.startsWith("j-")) {
      navigate("/products/update-job", { state: { job_id: Number(selected.slice(2)) } });
      return
    }
    navigate("/products/update-product", {
      state: { product_id: Number(selected.slice(2)) },
    });
  };

  const fetchProducts = async (searchQuery = null) => {
    if (!token) return;

    try {
      const [res, jobs] = await Promise.all([
        getProductsList(token, searchQuery, true),
        showJobs ? searchJobs(token, searchQuery) : Promise.resolve([]),
      ]);
      if (res) {
        setProductsData(res.map(productRow));
      } else {
        toast.error("Failed to fetch products.");
      }
      if (jobs) {
        setJobsData(jobs.map(jobRow));
      } else {
        toast.error("Failed to fetch jobs.");
      }
    } catch (error) {
      toast.error("Failed to fetch products.");
      console.error("Error fetching products:", error);
    } finally {
        setLoading(false);
    }
  };

  const { searchTerm, setSearchTerm, searching } = useDebouncedSearch(fetchProducts);

  const onJobs = tab === "jobs";
  const rows = useMemo(() => (onJobs ? jobsData : productsData), [onJobs, productsData, jobsData]);
  const shownCols = onJobs ? jobCols : cols;
  // The tab on screen decides what the buttons act on, and whose permission
  // they need: products, or services for jobs.
  const tabPermissions = (onJobs ? servicePermissions : permissions) || {};
  const canView = !!tabPermissions["view"];

  useEffect(() => {

    const fetchTotalProducts = async () => {
      if (!token) return;

      try {
        const res = await getTotalProducts(token);
        if (res !== null) {
          setTotalProducts(res);
        } else {
          toast.error("Failed to fetch total products.");
        }
      } catch (error) {
        toast.error("Failed to fetch total products.");
        console.error("Error fetching total products:", error);
      } finally {
        setTotalProductsLoading(false);
      }
    }

    // Every job, whatever the search: the card counts them all.
    const fetchTotalJobs = async () => {
      if (!token || !showJobs) return;

      try {
        const res = await getJobsList(token);
        if (res) {
          setTotalJobs(res.length);
        } else {
          toast.error("Failed to fetch total jobs.");
        }
      } catch (error) {
        toast.error("Failed to fetch total jobs.");
        console.error("Error fetching total jobs:", error);
      } finally {
        setTotalJobsLoading(false);
      }
    }

    fetchTotalProducts()
    fetchTotalJobs()
    fetchProducts();
  }, [token, isDeleted])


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

            <div className="flex-1  justify-between">
              <div className="flex items-center space-x-3">
                <ArrowLeft
                  className="w-5 h-5 text-muted-foreground cursor-pointer hover:text-primary"
                  onClick={() => navigate("/")}
                />
                <div className="flex-1 items-center justify-between">
                  <h1 className="text-2xl font-semibold">{servicesOff ? "Products" : "Products & Services"}</h1>
                  <p className="text-sm text-muted-foreground">
                    View and manage products{showJobs ? " and the jobs workers do for you" : ""}.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Key Metrics Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <MetricCard
              title="Total Products"
              value={totalProducts}
              loading={totalProductsLoading}
              error={!totalProductsLoading && totalProducts == null}
            />
            {showJobs && (
              <MetricCard
                title="Total Jobs"
                value={totalJobs}
                loading={totalJobsLoading}
                error={!totalJobsLoading && totalJobs == null}
              />
            )}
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
              {onJobs ? "Job" : "Product"} Listing ({listCountLabel(rows, selectedRows)})
            </h2>

            {/* Search, then the Products | Jobs switch on its right */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <SearchField
                  placeholder={onJobs ? "Search Jobs" : "Search Products"}
                  value={searchTerm}
                  onChange={setSearchTerm}
                  pending={searching}
                />
                {showJobs && (
                  <Tabs value={tab} onValueChange={(value) => { setTab(value as typeof tab); setSelectedRows([]); }}>
                    <TabsList>
                      <TabsTrigger value="products">Products</TabsTrigger>
                      <TabsTrigger value="jobs">Jobs</TabsTrigger>
                    </TabsList>
                  </Tabs>
                )}
              </div>

              {/* Action Icons */}
              <div className="flex items-center space-x-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center space-x-2"
                  disabled={!tabPermissions["create"]}
                  onClick={() => navigate(onJobs ? "/products/create-job" : "/products/create-product")}
                >
                  {tabPermissions["create"] ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>{onJobs ? "Create Job" : "Create Product"}</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center space-x-2"
                  disabled={selectedRows.length !== 1 || !tabPermissions["edit"]}
                  onClick={handleUpdateClick}
                >
                  {tabPermissions["edit"] ? <Edit className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>View/Update</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center space-x-2"
                  onClick={handleDeletion}
                  disabled={deleting || selectedRows.length === 0 || (onJobs && selectedRows.length !== 1) || !tabPermissions["delete"]}
                >
                  {deleting ? <Spinner size={16} /> : tabPermissions["delete"] ? <Trash2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>Delete</span>
                </Button>
              </div>
            </div>

            {loading || (rows && rows.length > 0) ? (
              <DataTable columns={shownCols} headerOnly />
            ) : null}
          </div>

          {loading || (rows && rows.length > 0) ? (
            <DataTable
              columns={shownCols}
              data={canView ? rows : null}
              selectedRows={selectedRows}
              onRowClick={toggleRowSelection}
              rowsOnly
              loading={loading}
            />
          ) : null}
          </div>

          <JobDeleteDialog
            jobId={onJobs && selectedRows.length === 1 ? selectedOf("job")[0] ?? null : null}
            open={jobDeleteOpen}
            setOpen={setJobDeleteOpen}
            onDeleted={() => { setIsDeleted(!isDeleted); setSelectedRows([]); }}
          />
        </main>
      </div>
    </div>
  );
};

export default Products;
