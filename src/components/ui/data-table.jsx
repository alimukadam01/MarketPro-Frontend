import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";

import { Skeleton, SKELETON_ANIMATION_DELAY_MS } from "@/components/ui/skeleton";
import { ACCESS_DENIED_MESSAGE } from "../../../services/utils";

/**
 * Renders a single cell. When the content is wider than the cell, it scrolls
 * itself back and forth instead of showing a scrollbar.
 */
export function MarqueeCell({ children }) {
  const cellRef = useRef(null);
  const contentRef = useRef(null);
  const [shift, setShift] = useState(0);

  useEffect(() => {
    const cell = cellRef.current;
    const content = contentRef.current;
    if (!cell || !content) return;

    const measure = () => {
      const overflow = content.scrollWidth - cell.clientWidth;
      setShift(overflow > 0 ? overflow : 0);
    };
    measure();
    // Again whenever the cell or its content changes size - a window resized,
    // a sidebar opened - or a row that fits at one width would never start
    // scrolling at another.
    const observer = new ResizeObserver(measure);
    observer.observe(cell);
    observer.observe(content);
    return () => observer.disconnect();
  }, [children]);

  return (
    <div
      ref={cellRef}
      className="font-medium min-w-0 overflow-hidden whitespace-nowrap"
    >
      <span
        ref={contentRef}
        className={`inline-block ${shift > 0 ? "animate-marquee" : ""}`}
        style={shift > 0 ? { "--marquee-shift": `-${shift}px` } : undefined}
      >
        {children}
      </span>
    </div>
  );
}

/**
 * headerOnly / rowsOnly split the table so a page can pin its column header.
 *
 * A list page wants its section heading, its action row and the column header to
 * stay put once they reach the top, while the rows keep scrolling under them.
 * Pinning them separately would mean giving the column header a top offset equal
 * to the height of everything above it - a number that differs per page and
 * silently drifts whenever a heading or a button changes. Rendering the header
 * inside the same sticky container as the rest removes the arithmetic.
 *
 * Neither flag: unchanged, header and rows together, as every page had it.
 *
 * `loading` is deliberately separate from `data`. A null `data` already means
 * "this user may not view the table" and renders the access-denied lock, so
 * overloading it would make a slow fetch look like a permissions failure.
 * Pages pass loading while their first request is in flight.
 */
/** Shimmering more rows than arrive looks like something was removed, so an
 *  unknown count guesses LOW. Growing into more rows reads as data landing. */
const DEFAULT_SKELETON_ROWS = 5;
const MAX_SKELETON_ROWS = 12;
const REMEMBERED_ROWS_KEY = "mp-table-rows";

/**
 * A stable id for this table, taken from its own columns - so nothing has to
 * be passed in from the 18 pages that render one.
 */
const tableKey = (columns) => columns.map((col) => col.key).join("|");

/** localStorage throws in private mode and with site data blocked, and this is
 *  only a placeholder hint, so every access fails quietly back to null. */
const readRemembered = (key) => {
  try {
    const all = JSON.parse(window.localStorage.getItem(REMEMBERED_ROWS_KEY) || "{}");
    const n = Number(all[key]);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
};

const writeRemembered = (key, count) => {
  try {
    const all = JSON.parse(window.localStorage.getItem(REMEMBERED_ROWS_KEY) || "{}");
    all[key] = count;
    window.localStorage.setItem(REMEMBERED_ROWS_KEY, JSON.stringify(all));
  } catch {
    /* no-op: a missing hint only costs a slightly wrong row count */
  }
};

// rowClassName(row), optional: the border for an unselected row that needs
// attention (e.g. stock to reorder). A selected row keeps the selection border.
//
// rowActions(row), optional: icon buttons beside each row, outside its card,
// the way the invoice item lists draw them (RowAction in InvoiceItemsTable).
// actionCount is how many each row carries, so the header and the skeleton
// rows leave the same room and the columns line up. Without rowActions the
// table is drawn exactly as before.
function DataTable({ columns, data, selectedRows = [], onRowClick, colsConfig = null, headerOnly = false, rowsOnly = false, loading = false, skeletonRows = null, rowClassName = null, rowActions = null, actionCount = 1 }) {

  // How many rows to shimmer. Two sources, because they fix different moments:
  // the ref covers REFETCHES on a mounted page - search, filter, delete - where
  // the real count is already on screen and a shrink is most obvious; the
  // stored value covers the FIRST paint on a page visited before, which the ref
  // cannot because it is gone with the unmount.
  const key = tableKey(columns);
  const lastCount = useRef(null);
  if (lastCount.current === null) lastCount.current = readRemembered(key);

  // In an effect, not during render: writeRemembered touches localStorage, and
  // a side effect on the render path runs twice under StrictMode and on every
  // re-render that changes nothing. The skeleton reads the value on the next
  // loading cycle, so landing one commit later costs nothing.
  useEffect(() => {
    if (loading || !Array.isArray(data) || data.length === 0) return;
    if (data.length === lastCount.current) return;
    lastCount.current = data.length;
    writeRemembered(key, data.length);
  }, [loading, data, key]);

  const placeholderRows = Math.min(
    skeletonRows ?? lastCount.current ?? DEFAULT_SKELETON_ROWS,
    MAX_SKELETON_ROWS,
  );

  // The one place the grid is defined, so skeleton cells land on exactly the
  // same tracks as real ones and nothing shifts when data arrives.
  const gridCols = `grid-cols-${colsConfig ? colsConfig : columns.length}`;
  const visibleColumns = columns.filter((col) => col.key !== 'id');

  // With row actions every card shares its line with them: the card takes
  // what is left (flex-1) and each icon a w-5 slot after a gap-2.
  const withActions = !!rowActions;
  const cardWidth = withActions ? "flex-1 min-w-0" : "";
  const actionSlots = () => Array.from({ length: actionCount }).map((_, index) => (
    <div key={index} className="w-5 shrink-0" />
  ));
  const beside = (key, card, actions) => (withActions ? (
    <div key={key} className="flex items-center gap-2">
      {card}
      {actions}
    </div>
  ) : card);

  const headerCard = (
      <div className={`bg-card rounded-lg border h-[35px] flex items-center px-4 ${cardWidth}`}>
        <div
          className={`grid ${gridCols} gap-4 w-full text-sm font-medium text-muted-foreground`}
        >
          <div key={-1} className="min-w-0">
            S.no
          </div>
          {visibleColumns.map((col) => (
            <div key={col.key} className="min-w-0">
              {col.label}
            </div>
          ))}
        </div>
      </div>
  );
  const tableHeader = beside("header", headerCard, actionSlots());

  // The whole row is the placeholder, not a row of chrome with little bars
  // inside it. h-[35px] is the real row height, so nothing shifts when the
  // data lands.
  const skeletonBody = (
    Array.from({ length: placeholderRows }).map((_, idx) => (
      // The offset is what makes this read ROW-WISE rather than as one block
      // of shimmering colour. It has to be a real fraction of the animation
      // cycle: at 90ms, eight rows spanned under a third of a 2.2s sweep and
      // sat at almost the same phase. 220ms spreads eight rows across a whole
      // cycle, so each row is visibly at its own point. It is added to the
      // shared delay, not used instead of it: an inline animation-delay
      // overrides the class, so `idx * 220` alone would start row 0 moving
      // immediately and bring back the blip the delay exists to remove.
      beside(`skeleton-${idx}`, (
        <Skeleton
          key={`skeleton-${idx}`}
          className={`h-[35px] rounded-lg ${cardWidth}`}
          style={{ animationDelay: `${SKELETON_ANIMATION_DELAY_MS + idx * 220}ms` }}
        />
      ), actionSlots())
    ))
  );

  const tableRows = (
    loading ? skeletonBody :
    data ? data.map((row, idx) => beside(row.id, (
        <div
          key={row.id}
          onClick={() => onRowClick && onRowClick(row.id)}
          className={`bg-card rounded-lg h-[35px] flex items-center px-4 cursor-pointer transition-colors hover:bg-muted/20 ${cardWidth} ${
            selectedRows.includes(row.id)
              ? "border-2 border-[#4285F4]"
              : (rowClassName && rowClassName(row)) || "border border-border"
          }`}
        >
          <div className={`grid ${gridCols} gap-4 w-full text-sm`}>
            <MarqueeCell key={`${row.id}-${idx}`}>
              {idx + 1}
            </MarqueeCell>
            {visibleColumns.map((col) => (
              <MarqueeCell key={col.key}>
                {col.render ? col.render(row[col.key], row) : row[col.key]}
              </MarqueeCell>
            ))}
          </div>
        </div>
      ), withActions ? rowActions(row) : null)) :
        <div className="flex items-center gap-2 justify-center flex-1 mt-4">
          <Lock className="w-4 h-4" />
          <p>{ACCESS_DENIED_MESSAGE}</p>
        </div>
  );

  if (headerOnly) return tableHeader;
  if (rowsOnly) return <div className="space-y-[10px]">{tableRows}</div>;

  return (
    <div className="space-y-[10px]">
      {tableHeader}
      {tableRows}
    </div>
  );
};

export default DataTable;
