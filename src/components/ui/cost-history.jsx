import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import DataTable from "@/components/ui/data-table";
import { getInventoryCostHistory } from "../../../services/api";
import { CostEntryTypeMap, formatDate, formatUnitCost } from "../../../services/utils";

const PAGE = 50;

// Kept in step with the safelist entry in tailwind.config.ts: DataTable
// builds the grid class from this, so a value missing there loses its grid.
// S.no, Date, What, Detail, Qty, In stock, Avg. cost.
const COLS_CONFIG = "[48px_88px_minmax(0,1.4fr)_minmax(0,1.2fr)_88px_72px_88px]";

/*
 * A stock row's cost history, newest first (fix plan 5.4). Every row is an
 * event that moved or priced the stock: bought (with its cost a unit, tax
 * in), sold, returned, a stock count, a cost edited on the item, or the
 * opening cost. The average column is the product's cost after that row.
 *
 * Drawn with DataTable, as the listing pages are. `showTitle` puts a heading
 * styled like the page's own h2 above it, so on Update Inventory Item the
 * title and the table line up with the form beside them; the side panel on
 * the Inventory list has its own title and turns it off.
 *
 * Accounting data: the parent shows this only with accounting access, and the
 * server answers 403 without it. `refreshKey` reloads it after a save.
 */
const CostHistory = ({ token, businessId, itemId, refreshKey = 0, showTitle = true }) => {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false);
  // True until the first page lands, so the table shows its skeleton rather
  // than the empty message.
  const [firstLoad, setFirstLoad] = useState(true);

  const load = async (offset = 0) => {
    if (!token || !itemId) return;
    setLoading(true);
    try {
      const data = await getInventoryCostHistory(token, businessId, itemId, offset, PAGE);
      if (data) {
        setRows((prev) => (offset ? [...prev, ...data.results] : data.results));
        setCount(data.count);
      } else {
        toast.error("Failed to fetch the cost history.");
      }
    } catch (error) {
      console.log("Error fetching the cost history:", error);
      toast.error("Failed to fetch the cost history.");
    } finally {
      setLoading(false);
      setFirstLoad(false);
    }
  };

  useEffect(() => {
    setFirstLoad(true);
    load(0);
  }, [token, itemId, refreshKey]);

  const openInvoice = (row) => {
    if (row.purchase_invoice) {
      navigate("/purchases/update-invoice", { state: { invoice_id: row.purchase_invoice } });
    } else if (row.sales_invoice) {
      navigate("/sales/update-invoice", { state: { invoice_id: row.sales_invoice } });
    }
  };

  // The kind of entry, and the invoice behind it when there is one.
  const what = (row) => {
    const type = CostEntryTypeMap[row.type] || { label: row.label, color: "bg-muted text-foreground" };
    const linked = row.purchase_invoice || row.sales_invoice;
    return (
      <span className="inline-flex items-center gap-2">
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${type.color}`}>{type.label}</span>
        {row.reference && (linked ? (
          <Button type="button" variant="unstyled" className="h-auto p-0 text-sm hover:text-primary"
            onClick={(event) => { event.stopPropagation(); openInvoice(row); }}>
            {row.reference}
          </Button>
        ) : (
          <span className="text-muted-foreground">{row.reference}</span>
        ))}
      </span>
    );
  };

  // What priced it: a purchase's units and cost, an edit's old and new cost.
  const detail = (row) => {
    if (row.type === "purchase") return `${row.quantity} @ ${formatUnitCost(row.unit_cost)}`;
    if (row.type === "edit") {
      return `${formatUnitCost(row.previous_cost)} → ${formatUnitCost(row.unit_cost)}${row.by ? ` · by ${row.by}` : ""}`;
    }
    if (row.type === "opening" && row.unit_cost !== null) return `at ${formatUnitCost(row.unit_cost)}`;
    return "";
  };

  const quantity = (row) => {
    if (row.type === "count") return `${row.quantity} counted`;
    if (row.type === "edit" || row.type === "opening") return "";
    return row.quantity > 0 ? `+${row.quantity}` : `${row.quantity}`;
  };

  const columns = [
    { key: "id", label: "ID" },
    { key: "date", label: "Date", render: (value) => formatDate(value) },
    { key: "type", label: "What", render: (_, row) => what(row) },
    { key: "detail", label: "Detail", render: (_, row) => <span className="text-muted-foreground">{detail(row)}</span> },
    { key: "quantity", label: "Qty", render: (_, row) => quantity(row) },
    { key: "quantity_after", label: "In stock" },
    { key: "average_after", label: "Avg. cost", render: (value) => <span className="font-medium">{formatUnitCost(value)}</span> },
  ];

  return (
    <div>
      {showTitle && (
        <h2 className="flex items-center gap-3 text-lg font-semibold mb-6">
          Cost history
          {loading && !firstLoad && <Spinner size={18} label="Loading" color="hsl(var(--spinner))" />}
        </h2>
      )}

      {rows.length === 0 && !loading && !firstLoad ? (
        <div className="bg-card rounded-lg border px-4 py-6 text-sm text-muted-foreground">
          Nothing has priced this stock yet. Its cost comes from purchase invoices, or from the cost typed on the item.
        </div>
      ) : (
        <div className="space-y-[10px]">
          <DataTable
            columns={columns}
            data={rows}
            colsConfig={COLS_CONFIG}
            loading={firstLoad}
          />
          {rows.length < count && (
            <div className="flex justify-center">
              <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => load(rows.length)}>
                {loading ? <Spinner size={16} /> : null}
                <span>Show more ({count - rows.length})</span>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CostHistory;
