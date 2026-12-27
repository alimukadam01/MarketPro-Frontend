import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Lock, Plus, Trash2 } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import DataTable from "@/components/ui/data-table";
import { Combobox } from "@/components/ui/combobox";
import { SubmitButton } from "@/components/ui/submit-button";
import { usePending } from "@/hooks/use-pending";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { RowAction } from "@/components/invoice/InvoiceItemsTable";
import { useAuth } from "../../services/AuthProvider";
import {
  createJob, createWorkerRate, deleteWorkerRate, getJob, getPeopleList, getUnitsList, getWorkerRates, updateJob,
} from "../../services/api";
import { formatDate, todayForInput } from "../../services/utils";

/**
 * A job on Products & Services (Services plan, Phase I): Create with no
 * job_id in the route state, Update with one.
 *
 *   Polish                             | Worker rates
 *   Name [Polish]  Rated by [Sq ft v]  | [Worker v        ] [Rate ] [From   ] [+ Add rate]
 *   Description [...]                  |  S.no Worker          Rate    From        [trash]
 *                       [Update Job]   |  1    Bilal Polish    4,300   01 Dec      [trash]
 *
 * The rates column is on Update only: a job has to exist before it has rates.
 * A rate is only ever added: the rate on a day is the worker's latest from
 * on or before it, so a new rate never changes an old invoice.
 */

const PER_JOB = "per_job";

// The rates table's tracks: S.no, Worker, Rate, From. Kept in step with the
// safelist in tailwind.config.ts.
const RATE_COLS = "[48px_minmax(0,1fr)_128px_160px]";

// One heading style for both columns.
const HEADING = "text-lg font-semibold leading-8";

const JobForm = () => {
  const { token, getPermissions } = useAuth();
  const permissions = getPermissions("services") || {};
  const navigate = useNavigate();
  const location = useLocation();
  const jobId = location.state?.job_id || null;
  const { pending, run } = usePending();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);

  const [name, setName] = useState("");
  const [unit, setUnit] = useState(PER_JOB);
  const [description, setDescription] = useState("");
  // As a product's "Asked on invoices": whether a line of this job asks for
  // the stock row its cost goes on, and whether it must be filled.
  const [addsToCost, setAddsToCost] = useState(false);
  const [stockRequired, setStockRequired] = useState(false);
  const [units, setUnits] = useState([]);
  const [rates, setRates] = useState([]);
  const [workers, setWorkers] = useState([]);

  const [ratesLoading, setRatesLoading] = useState(true);
  const [rateWorker, setRateWorker] = useState("");
  const [rateValue, setRateValue] = useState("");
  const [rateFrom, setRateFrom] = useState(todayForInput());
  const [savingRate, setSavingRate] = useState(false);

  const loadRates = async () => {
    if (!jobId) return;
    try {
      const data = await getWorkerRates(token, { job: jobId });
      if (data) setRates(data);
      else toast.error("Failed to load the rates.");
    } catch (error) {
      console.log("Error loading the rates:", error);
      toast.error("Failed to load the rates.");
    } finally {
      setRatesLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    const load = async () => {
      try {
        const unitList = await getUnitsList(token);
        if (unitList) setUnits(unitList);
        if (jobId) {
          const job = await getJob(token, jobId);
          if (!job) {
            toast.error("Failed to load the job.");
            return;
          }
          setName(job.name);
          setUnit(job.unit ? String(job.unit.id) : PER_JOB);
          setDescription(job.description || "");
          setAddsToCost(!!job.adds_to_cost);
          setStockRequired(!!job.stock_row_required);
          const people = await getPeopleList(token, { role: "worker" });
          if (people) setWorkers(people.filter((person) => person.roles?.worker));
          await loadRates();
        }
      } catch (error) {
        console.log("Error loading the job:", error);
        toast.error("Failed to load the job.");
      }
    };
    load();
  }, [token]);

  // One row per rate: grouped by worker, newest first.
  const rateRows = useMemo(() => {
    const sorted = [...rates].sort((a, b) =>
      a.worker.name.localeCompare(b.worker.name) || b.effective_from.localeCompare(a.effective_from));
    return sorted.map((rate) => ({
      id: rate.id, rate_record: rate, worker: rate.worker.name,
      rate: Number(rate.rate).toLocaleString(), from: formatDate(rate.effective_from),
    }));
  }, [rates]);

  const workerOptions = useMemo(() => workers
    .filter((person) => person.roles.worker.is_active)
    .map((person) => ({ value: String(person.roles.worker.id), label: person.name })), [workers]);

  const onSubmit = async (event) => {
    event.preventDefault();
    const payload = {
      name,
      unit: unit === PER_JOB ? null : Number(unit),
      description,
      adds_to_cost: addsToCost,
      stock_row_required: addsToCost && stockRequired,
    };
    try {
      const result = jobId ? await updateJob(token, jobId, payload) : await createJob(token, payload);
      if (!result.ok) {
        toast.error(result.error || "Failed to save the job.");
        return;
      }
      toast.success(jobId ? "Job updated." : "Job created. Add its worker rates here.");
      if (jobId) {
        // Back to where the user came from, as Update Invoice does. A page
        // opened with no history in the app goes to Products & Services.
        if (window.history.state?.idx > 0) navigate(-1);
        else navigate("/products");
        return;
      }
      navigate("/products/update-job", { state: { job_id: result.data.id }, replace: true });
      navigate(0);
    } catch (error) {
      console.log("Error saving the job:", error);
      toast.error("Failed to save the job.");
    }
  };

  const addRate = async () => {
    if (!rateWorker || rateValue === "") {
      toast.error("Pick the worker and enter the rate.");
      return;
    }
    setSavingRate(true);
    try {
      const result = await createWorkerRate(token, {
        job: jobId, worker: Number(rateWorker), rate: Number(rateValue), effective_from: rateFrom,
      });
      if (!result.ok) {
        toast.error(result.error || "Failed to add the rate.");
        return;
      }
      toast.success("Rate added.");
      setRateWorker("");
      setRateValue("");
      setRateFrom(todayForInput());
      await loadRates();
    } catch (error) {
      console.log("Error adding the rate:", error);
      toast.error("Failed to add the rate.");
    } finally {
      setSavingRate(false);
    }
  };

  const removeRate = async (rate) => {
    try {
      const result = await deleteWorkerRate(token, rate.id);
      if (result.ok) {
        toast.success("Rate deleted.");
        await loadRates();
      } else {
        toast.error(result.error || "Failed to delete the rate.");
      }
    } catch (error) {
      console.log("Error deleting the rate:", error);
      toast.error("Failed to delete the rate.");
    }
  };

  const canSave = jobId ? permissions["edit"] : permissions["create"];

  const rateCols = [
    { key: "id", label: "ID" },
    { key: "worker", label: "Worker" },
    { key: "rate", label: "Rate" },
    { key: "from", label: "From" },
  ];

  const trash = (row) => (
    <RowAction
      label={permissions["delete"] ? `Delete the rate of ${row.rate} from ${row.from}` : "Needs Services delete permission"}
      disabled={!permissions["delete"]}
      onClick={() => removeRate(row.rate_record)}>
      {permissions["delete"] ? <Trash2 className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
    </RowAction>
  );

  return (
    <div className="min-h-screen bg-background">
      <Sidebar onCollapseChange={setSidebarCollapsed} />
      <div className={`${sidebarCollapsed ? "ml-16" : "ml-64"} transition-all duration-300 flex flex-col`}>
        <Header />
        <main className="flex-1 p-6 space-y-6">
          <DynamicBreadCrumb />
          {/* Two columns side by side. Both start with a heading of the same
              height and the same 16px gap, so the headings and the field rows
              line up, and the rates table header starts level with the
              Description label. Create Job has the left column only. */}
          <div className="flex items-start gap-12">
            <form onSubmit={run(onSubmit)} className="w-1/2 shrink-0 space-y-4">
              <div className="flex h-8 items-center space-x-3">
                <ArrowLeft className="w-5 h-5 text-muted-foreground cursor-pointer hover:text-primary"
                           onClick={() => navigate("/products")} />
                <h1 className={HEADING}>{jobId ? name || "Job" : "New Job"}</h1>
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-1">
                  <Label htmlFor="name">Name</Label>
                  <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Polish" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="unit">Rated by</Label>
                  <Select value={unit} onValueChange={setUnit}>
                    <SelectTrigger id="unit"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={PER_JOB}>Per job</SelectItem>
                      {units.map((item) => (
                        <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="description">Description</Label>
                <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
              </div>

              <div className="space-y-2">
                <div>
                  <Label className="font-semibold">Asked on service invoices</Label>
                  <p className="text-xs text-muted-foreground">
                    Turning it off later leaves the lines already entered as they are.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 min-h-8">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <Checkbox checked={addsToCost}
                              onCheckedChange={(checked) => setAddsToCost(!!checked)} />
                    <span className="text-sm font-medium">Add cost to stock</span>
                    <span className="text-xs text-muted-foreground">
                      the stock row a line's cost goes on; off, it is a service expense
                    </span>
                  </label>
                  {addsToCost && (
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <Checkbox checked={stockRequired}
                                onCheckedChange={(checked) => setStockRequired(!!checked)} />
                      Required
                    </label>
                  )}
                </div>
              </div>

              <div className="flex justify-end">
                <SubmitButton type="submit" pending={pending} disabled={!canSave}
                              pendingLabel={jobId ? "Updating…" : "Creating…"}>
                  {jobId ? "Update Job" : "Create Job"}
                </SubmitButton>
              </div>
            </form>

            {jobId && (
              <section className="min-w-0 flex-1 space-y-4">
                <h2 className={`flex h-8 items-center ${HEADING}`}>Worker rates</h2>

                {/* Add a rate: the three fields and the button in one row,
                    level with Name and Rated by. */}
                <div className="flex items-end gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <Label htmlFor="rate_worker">Worker</Label>
                    <Combobox id="rate_worker" options={workerOptions} value={rateWorker} onChange={setRateWorker}
                              placeholder="Select worker"
                              emptyText="No workers yet. Give a person the Worker role on People."
                              notFoundText="No worker matches that." />
                  </div>
                  <div className="w-32 space-y-1">
                    <Label htmlFor="rate_value">Rate (PKR)</Label>
                    <Input id="rate_value" type="number" min={0} step="any" value={rateValue}
                           onChange={(e) => setRateValue(e.target.value)} />
                  </div>
                  <div className="w-40 space-y-1">
                    <Label htmlFor="rate_from">From</Label>
                    <Input id="rate_from" type="date" value={rateFrom} onChange={(e) => setRateFrom(e.target.value)} />
                  </div>
                  <SubmitButton type="button" variant="outline" pending={savingRate} pendingLabel="Adding…"
                                disabled={!permissions["create"]} onClick={addRate}>
                    {permissions["create"] ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    Add rate
                  </SubmitButton>
                </div>

                {/* The whole width of the column, delete icons included. */}
                {ratesLoading || rateRows.length > 0 ? (
                  <div className="space-y-[10px]">
                    <DataTable columns={rateCols} colsConfig={RATE_COLS} headerOnly rowActions={trash} />
                    <DataTable columns={rateCols} data={rateRows} colsConfig={RATE_COLS} rowsOnly
                               loading={ratesLoading} rowActions={trash} />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No rates yet.</p>
                )}
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default JobForm;
