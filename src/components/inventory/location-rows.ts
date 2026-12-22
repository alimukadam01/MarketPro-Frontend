// The locations column of the stock row's form (location-counts.tsx).

// One location of the business with what the stock row holds there and when
// that was counted (inventory/locations.location_rows). `location` is null
// for the one "All stock" row shown when the business has no default
// location: that row saves the total, as the form did before.
export type LocationRow = {
    location: number | null;
    name: string;
    is_default: boolean;
    quantity: number;
    counted_at: string | null;
};

// What the user typed in a row: strings, as inputs hand them back.
export type LocationCount = { quantity: string; counted_at: string };

export const rowKey = (row: LocationRow) => String(row.location ?? "all");

export const typedQuantity = (count: LocationCount | undefined) => {
    const value = parseInt(count?.quantity ?? "");
    return Number.isNaN(value) ? 0 : value;
};

// A row is a count when its figure or its date differs from the one loaded:
// any figure, any date up to today (plans/stock-count-fixes.md 4.3). On the
// create form every row is new.
export const isCounted = (row: LocationRow, count: LocationCount | undefined, creating: boolean) =>
    creating || typedQuantity(count) !== row.quantity
    || (count?.counted_at ?? "") !== (row.counted_at ?? "");

// Dated before the row's last count: the latest count wins, so the server
// keeps this one in the cost history only and the figure stays as it is.
export const isOlder = (row: LocationRow, count: LocationCount | undefined) =>
    !!row.counted_at && !!count?.counted_at && count.counted_at < row.counted_at;
