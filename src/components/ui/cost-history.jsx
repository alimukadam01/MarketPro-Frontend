import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import DataTable from "@/components/ui/data-table";
import { getInventoryCostHistory } from "../../../services/api";
import { CostEntryTypeMap, formatDate, formatUnitCost } from "../../../services/utils";

// Kept in step with the safelist entry in tailwind.config.ts: DataTable
// builds the grid class from this, so a value missing there loses its grid.
// S.no, Date, What, Detail, Qty, In stock, Avg. cost. The date's 120px fits
// "18/12/2026 11:00", the time a row shows when it shares its day.
const COLS_CONFIG = "[48px_120px_minmax(0,1.4fr)_minmax(0,1.2fr)_88px_72px_88px]";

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
 *
 * Times (plans/stock-count-fixes.md 6.3): rows on the same day are ordered by
 * time, so those rows show it. With a History cutover date (6.5) the server
 * leaves out what came before it, and the panel says where it starts.
 *
 * `fill` (Update Inventory Item): the panel takes the height it is given -
 * the form's, down to the bottom of its button - with the column headings
 * fixed and only the rows scrolling. Its title is level with the form's
 * title; the bottom of the column headings with the bottom of the form's
 * Reorder Level label, and the first row's top with that field's top.
 * Measured in the browser with this stylesheet (owner, 11 Dec 2026): from
 * the top of the column the label ends at 74px and the field starts at 80px.
 * So the title and headings share a 74px box (title at its top, headings at
 * its bottom) and the rows start 6px below it. Move these if the form's
 * heading, label or spacing changes.
 *
 * Every row loads at once, no "Show more" (owner, 24 Dec 2026). Both
 * layouts keep the column headings fixed and scroll only the rows, in the
 * project's thin scrollbar, inside the height they are given: the panel never
 * runs past the page.
 *
 * `headerRight` (Update Inventory Item): a field drawn at the right end of
 * the title, the History cutover date (owner, 23 Dec 2026). It takes the
 * place of the "History shown from" note, since the field shows the date.
 * Keep it at most 32px tall (h-8) so the title and headings still fit the
 * 74px box.
 *
 * Shown to the user as "Stock history" (renamed from "Cost history", owner,
 * 23 Dec 2026); the code keeps the old name.
 */
const CostHistory = ({ token, businessId, itemId, refreshKey = 0, showTitle = true, fill = false, headerRight = null }) => {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [cutover, setCutover] = useState(null);
  const [loading, setLoading] = useState(false);
  // True until the first page lands, so the table shows its skeleton rather
  // than the empty message.
  const [firstLoad, setFirstLoad] = useState(true);

  const load = async () => {
    if (!token || !itemId) return;
    setLoading(true);
    try {
      const data = await getInventoryCostHistory(token, businessId, itemId);
      if (data) {
        setRows(data.results);
        setCutover(data.cutover || null);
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
    load();
  }, [token, itemId, refreshKey]);

  const openInvoice = (row) => {
    if (row.purchase_invoice) {
      navigate("/purchases/update-invoice", { state: { invoice_id: row.purchase_invoice } });
    } else if (row.sales_invoice) {
      navigate("/sales/update-invoice", { state: { invoice_id: row.sales_invoice } });
    } else if (row.type === "service" && row.source_id) {
      navigate("/services/update-invoice", { state: { invoice_id: row.source_id } });
    }
  };

  // The kind of entry, and the invoice behind it when there is one.
  const what = (row) => {
    const type = CostEntryTypeMap[row.type] || { label: row.label, color: "bg-muted text-foreground" };
    const linked = row.purchase_invoice || row.sales_invoice || (row.type === "service" && row.source_id);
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
    // The amount added to the row's value, or why it was not.
    if (row.type === "service") {
      return row.unit_cost !== null
        ? `+${formatUnitCost(row.unit_cost)} · ${formatUnitCost(row.previous_cost)} → ${formatUnitCost(row.average_after)}`
        : "Cost not applied: no stock on the day";
    }
    if (row.type === "adjustment") {
      return `${row.unit_cost !== null ? `at ${formatUnitCost(row.unit_cost)}` : "at the average"}${row.by ? ` · by ${row.by}` : ""}`;
    }
    return "";
  };

  const quantity = (row) => {
    if (row.type === "count") return `${row.quantity} counted`;
    if (row.type === "edit" || row.type === "opening" || row.type === "service") return "";
    return row.quantity > 0 ? `+${row.quantity}` : `${row.quantity}`;
  };

  // Days that more than one loaded row falls on: those rows show their time.
  const dayCounts = rows.reduce((days, row) => ({ ...days, [row.date]: (days[row.date] || 0) + 1 }), {});
  const when = (row) => (
    dayCounts[row.date] > 1 && row.time ? (
      <span>{formatDate(row.date)} <span className="text-muted-foreground">{row.time}</span></span>
    ) : formatDate(row.date)
  );

  const columns = [
    { key: "id", label: "ID" },
    { key: "date", label: "Date", render: (_, row) => when(row) },
    { key: "type", label: "What", render: (_, row) => what(row) },
    { key: "detail", label: "Detail", render: (_, row) => <span className="text-muted-foreground">{detail(row)}</span> },
    { key: "quantity", label: "Qty", render: (_, row) => quantity(row) },
    { key: "quantity_after", label: "In stock" },
    { key: "average_after", label: "Avg. cost", render: (value) => <span className="font-medium">{formatUnitCost(value)}</span> },
  ];

  const title = (
    <h2 className={`flex items-center gap-3 text-lg font-semibold ${fill ? "" : "mb-6"}`}>
      Stock history
      {loading && !firstLoad && <Spinner size={18} label="Loading" color="hsl(var(--spinner))" />}
      {headerRight ? (
        <span className="ml-auto flex items-center gap-2 text-sm font-normal">{headerRight}</span>
      ) : cutover && <span className="ml-auto text-xs font-normal text-muted-foreground">{shownFrom}</span>}
    </h2>
  );

  const shownFrom = cutover && `History shown from ${formatDate(cutover)}`;

  const empty = rows.length === 0 && !loading && !firstLoad && (
    <div className="bg-card rounded-lg border px-4 py-6 text-sm text-muted-foreground">
      Nothing has priced this stock yet. Its cost comes from purchase invoices, or from the cost typed on the item.
    </div>
  );

  if (fill) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex h-[74px] shrink-0 flex-col justify-between">
          {title}
          {!empty && <DataTable columns={columns} data={rows} colsConfig={COLS_CONFIG} headerOnly />}
        </div>
        {empty ? (
          <div className="mt-3">{empty}</div>
        ) : (
          // thin-scrollbar (index.css). The box reaches 16px past the panel
          // on the right (10px gap + the 6px bar, always reserved), so the
          // bar sits beside the rows and they keep the headings' width.
          <div className="-mr-4 mt-1.5 min-h-0 space-y-[10px] overflow-y-auto pr-[10px] thin-scrollbar [scrollbar-gutter:stable]">
            <DataTable columns={columns} data={rows} colsConfig={COLS_CONFIG} loading={firstLoad} rowsOnly />
          </div>
        )}
      </div>
    );
  }

  // The side panel on the Inventory list: it fills what its parent leaves
  // (a flex column), headings fixed, rows scrolling as in `fill`.
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {showTitle && title}
      {!showTitle && cutover && <p className="mb-2 shrink-0 text-xs text-muted-foreground">{shownFrom}</p>}

      {empty || (
        <>
          <div className="shrink-0">
            <DataTable columns={columns} data={rows} colsConfig={COLS_CONFIG} headerOnly />
          </div>
          <div className="-mr-4 mt-[10px] min-h-0 flex-1 overflow-y-auto pr-[10px] thin-scrollbar [scrollbar-gutter:stable]">
            <DataTable columns={columns} data={rows} colsConfig={COLS_CONFIG} loading={firstLoad} rowsOnly />
          </div>
        </>
      )}
    </div>
  );
};

export default CostHistory;
