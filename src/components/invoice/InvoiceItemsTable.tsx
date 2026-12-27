import type { ReactNode } from "react";
import { MarqueeCell } from "@/components/ui/data-table";

export interface InvoiceItemsRow {
  key: string | number;
  /** Product, quantity, unit price or cost, total - in that order. */
  cells: ReactNode[];
  /** A returned line: still listed, but no longer counted. */
  dimmed?: boolean;
  /** A line that can't be saved as it is (outlined red); the page says why. */
  invalid?: boolean;
  /** Icon buttons, rendered outside the row the way the invoice screens always have. */
  actions?: ReactNode;
}

interface InvoiceItemsTableProps {
  columns: string[];
  rows: InvoiceItemsRow[];
  /** How many icon buttons each row carries, so the header lines up with them. */
  actionCount?: number;
  emptyText?: string;
  /**
   * Render only one half, so the header can sit in a section's sticky block
   * while the rows scroll under it - the split data-table.jsx offers the list
   * pages. Both halves must get the same columns and actionCount.
   */
  headerOnly?: boolean;
  rowsOnly?: boolean;
  /**
   * Whether the "Disc." column shows. Pages pass it whenever some line has a
   * discount; without one the column and its cells are left out, and the
   * table is as it always was.
   */
  showDiscount?: boolean;
  /** The same for the "Tax" column: a purchase line's own tax. */
  showTax?: boolean;
  /**
   * The grid for a table that isn't an invoice's (a transfer's lines, say):
   * S.no and then one track per column. Replaces the invoice grids below.
   */
  grid?: string;
  /**
   * The header card runs on over the icons' space to the row's right end,
   * leaving it empty, instead of stopping where the row cards do. The
   * columns still line up: the space inside is exactly the icons' slot.
   */
  headerOverActions?: boolean;
  /**
   * How many columns after S.no hold text, not figures: left-aligned, header
   * and cells alike. 1 (the product) unless a table says otherwise - a
   * service line has its job and the stock row its cost goes on.
   */
  textColumns?: number;
}

// The product takes whatever width is left; quantity, price and total are
// narrow fixed columns held together at the right of the row, right-aligned so
// the figures line up digit for digit down the list.
const GRID = "grid grid-cols-[40px_minmax(0,1fr)_72px_104px_112px] items-center gap-4 w-full";
// With a narrow Disc. column before Total (a line discount: "10%" or "500").
// Tighter, so the product keeps room on a half-width section.
const GRID_WITH_DISCOUNT = "grid grid-cols-[32px_minmax(0,1fr)_56px_88px_56px_96px] items-center gap-3 w-full";
// Disc. and Tax both shown: two narrow columns before Total.
const GRID_WITH_TWO = "grid grid-cols-[32px_minmax(0,1fr)_56px_88px_56px_56px_96px] items-center gap-3 w-full";
const DISCOUNT_COLUMN = "Disc.";
const TAX_COLUMN = "Tax";

// The first column after S.no is the product (or the first textColumns); the
// rest are figures.
const alignFor = (textColumns: number) => (index: number) =>
  (index < textColumns ? "" : "text-right tabular-nums");

/**
 * Market Pro's table, as data-table.jsx draws it: a bordered header card, then
 * one bordered card per row, 10px apart, "S.no" first.
 *
 * The icons sit outside the row, which is how the invoice item lists have
 * always done it; the header gets an empty slot per icon so the columns line
 * up with the rows below.
 */
export function InvoiceItemsTable({
  columns,
  rows,
  actionCount = 1,
  emptyText = "No items yet.",
  headerOnly = false,
  rowsOnly = false,
  showDiscount = true,
  showTax = true,
  grid: gridOverride,
  headerOverActions = false,
  textColumns = 1,
}: InvoiceItemsTableProps) {
  const align = alignFor(textColumns);
  // The optional narrow columns, and their cells, are left out when no line
  // has one.
  const dropped = new Set(
    columns
      .map((column, index) => ((column === DISCOUNT_COLUMN && !showDiscount)
        || (column === TAX_COLUMN && !showTax) ? index : -1))
      .filter((index) => index >= 0));
  const shownColumns = columns.filter((_, index) => !dropped.has(index));
  const cellsOf = (row: InvoiceItemsRow) => row.cells.filter((_, index) => !dropped.has(index));
  const narrow = shownColumns.filter((column) => column === DISCOUNT_COLUMN || column === TAX_COLUMN).length;
  const grid = gridOverride ?? (narrow >= 2 ? GRID_WITH_TWO : narrow === 1 ? GRID_WITH_DISCOUNT : GRID);
  const actionSlots = Array.from({ length: actionCount }).map((_, index) => (
    <div key={index} className="w-5 shrink-0" />
  ));

  // Each icon takes w-5 plus the gap-2 before it: 28px.
  const header = headerOverActions ? (
    <div className="bg-card rounded-lg border h-[35px] flex items-center px-4">
      <div className={`${grid} flex-1 text-sm font-medium text-muted-foreground`}>
        <div>S.no</div>
        {shownColumns.map((column, index) => (
          <div key={column} className={`truncate ${align(index)}`}>{column}</div>
        ))}
      </div>
      <div className="shrink-0" style={{ width: actionCount * 28 }} />
    </div>
  ) : (
    <div className="flex items-center gap-2">
      <div className="bg-card rounded-lg border h-[35px] flex flex-1 items-center px-4">
        <div className={`${grid} text-sm font-medium text-muted-foreground`}>
          <div>S.no</div>
          {shownColumns.map((column, index) => (
            <div key={column} className={`truncate ${align(index)}`}>{column}</div>
          ))}
        </div>
      </div>
      {actionSlots}
    </div>
  );

  const body = rows.length === 0 ? (
    <p className="text-sm text-muted-foreground text-center py-4">{emptyText}</p>
  ) : (
    rows.map((row, idx) => (
      <div key={row.key} className="flex items-center gap-2">
        {/* At least the header's 35px, and taller when a cell has two lines
            (a stock row and its cost note): the row grows rather than
            clipping. A one-line row is 35px, as before. */}
        <div
          className={`bg-card rounded-lg border ${row.invalid ? "border-destructive bg-destructive/5" : "border-border"} min-h-[35px] py-1.5 flex flex-1 items-center px-4 ${row.dimmed ? "opacity-50" : ""}`}
        >
          <div className={`${grid} text-sm`}>
            <div>{idx + 1}</div>
            {cellsOf(row).map((cell, index, cells) => index === 0 ? (
              // The product scrolls when it is wider than its cell, as on the
              // list pages: with a colour code after it, half a page is often
              // too narrow, and truncating would hide the colour.
              <div key={index} className="min-w-0">
                <MarqueeCell>{cell}</MarqueeCell>
              </div>
            ) : index < textColumns ? (
              // Another text column: left-aligned under its header, and free
              // to take a second line; the cell truncates its own lines.
              <div key={index} className="min-w-0">
                {cell}
              </div>
            ) : (
              <div
                key={index}
                className={`min-w-0 truncate ${align(index)} ${index === cells.length - 1 ? "font-semibold" : ""}`}
              >
                {cell}
              </div>
            ))}
          </div>
        </div>
        {row.actions}
      </div>
    ))
  );

  if (headerOnly) return header;
  if (rowsOnly) return <div className="space-y-[10px]">{body}</div>;

  return (
    <div className="space-y-[10px]">
      {header}
      {body}
    </div>
  );
}

/**
 * One icon button beside a row. A plain <button> rather than <Button>: the
 * screens used variant="unstyled", which Button does not define, so it only
 * ever rendered by accident - and failed the type check every time.
 */
export function RowAction({
  label,
  onClick,
  disabled = false,
  tone = "danger",
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "danger" | "primary";
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`w-5 shrink-0 inline-flex items-center justify-center text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${tone === "danger" ? "hover:text-destructive" : "hover:text-primary"}`}
    >
      {children}
    </button>
  );
}
