import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { getInventoryCostHistory } from "../../../services/api";
import { CostEntryTypeMap, formatDate, formatUnitCost } from "../../../services/utils";

const PAGE = 50;

/*
 * A stock row's cost history, newest first (fix plan 5.4). Every row is an
 * event that moved or priced the stock: bought (with its cost a unit, tax
 * in), sold, returned, a stock count, a cost edited on the item, or the
 * opening cost. The average column is the product's cost after that row.
 *
 * Accounting data: the parent shows this only with accounting access, and the
 * server answers 403 without it. `refreshKey` reloads it after a save.
 */
const CostHistory = ({ token, businessId, itemId, refreshKey = 0 }) => {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false);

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
    }
  };

  useEffect(() => {
    load(0);
  }, [token, itemId, refreshKey]);

  const openInvoice = (row) => {
    if (row.purchase_invoice) {
      navigate("/purchases/update-invoice", { state: { invoice_id: row.purchase_invoice } });
    } else if (row.sales_invoice) {
      navigate("/sales/update-invoice", { state: { invoice_id: row.sales_invoice } });
    }
  };

  const what = (row) => {
    const type = CostEntryTypeMap[row.type] || { label: row.label, color: "bg-muted text-foreground" };
    const linked = row.purchase_invoice || row.sales_invoice;
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded px-2 py-0.5 text-xs font-medium ${type.color}`}>{type.label}</span>
          {row.reference && (linked ? (
            <Button type="button" variant="unstyled" className="h-auto p-0 text-sm hover:text-primary"
              onClick={() => openInvoice(row)}>
              {row.reference}
            </Button>
          ) : (
            <span className="text-sm text-muted-foreground">{row.reference}</span>
          ))}
        </div>
        {row.type === "purchase" && (
          <p className="text-xs text-muted-foreground">
            {row.quantity} @ {formatUnitCost(row.unit_cost)}
          </p>
        )}
        {row.type === "edit" && (
          <p className="text-xs text-muted-foreground">
            {formatUnitCost(row.previous_cost)} → {formatUnitCost(row.unit_cost)}{row.by ? ` · by ${row.by}` : ""}
          </p>
        )}
        {row.type === "opening" && row.unit_cost !== null && (
          <p className="text-xs text-muted-foreground">at {formatUnitCost(row.unit_cost)}</p>
        )}
      </div>
    );
  };

  const quantity = (row) => {
    if (row.type === "count") return `${row.quantity} counted`;
    if (row.type === "edit" || row.type === "opening") return "";
    return row.quantity > 0 ? `+${row.quantity}` : `${row.quantity}`;
  };

  return (
    <div className="rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h3 className="text-base font-semibold">Cost history</h3>
        {loading && <Spinner size={16} label="Loading" color="hsl(var(--spinner))" />}
      </div>
      {rows.length === 0 && !loading ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">
          Nothing has priced this stock yet. Its cost comes from purchase invoices, or from the cost typed on the item.
        </p>
      ) : (
        <div className="max-h-[70vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="px-4 py-2 font-medium">What</th>
                <th className="px-4 py-2 text-right font-medium">Qty</th>
                <th className="px-4 py-2 text-right font-medium">In stock</th>
                <th className="px-4 py-2 text-right font-medium">Avg. cost</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b align-top last:border-b-0">
                  <td className="whitespace-nowrap px-4 py-2">{formatDate(row.date)}</td>
                  <td className="px-4 py-2">{what(row)}</td>
                  <td className="whitespace-nowrap px-4 py-2 text-right">{quantity(row)}</td>
                  <td className="whitespace-nowrap px-4 py-2 text-right text-muted-foreground">{row.quantity_after}</td>
                  <td className="whitespace-nowrap px-4 py-2 text-right font-medium">{formatUnitCost(row.average_after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length < count && (
            <div className="flex justify-center border-t px-4 py-3">
              <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => load(rows.length)}>
                Show more ({count - rows.length})
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CostHistory;
