import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate, todayForInput } from "../../../services/utils";
import { LocationCount, LocationRow, isCounted, rowKey, typedQuantity } from "./location-rows";

type Props = {
    rows: LocationRow[];
    counts: Record<string, LocationCount>;
    onChange: (key: string, count: LocationCount) => void;
    creating?: boolean;
    // What the default row will be saved as, when "include movements since"
    // changes it (update form only).
    defaultSavedAs?: number | null;
};

/**
 * The locations column of the stock row's form (plans/location-stock.md):
 * one row per location with its quantity and the day it was counted, the
 * default first, and the total under them. On the update form a row's date
 * opens only once its figure changes, and goes back with it.
 */
const LocationCounts = ({ rows, counts, onChange, creating = false, defaultSavedAs = null }: Props) => {
    const today = todayForInput();

    const savedQuantity = (row: LocationRow) => {
        const count = counts[rowKey(row)];
        if (row.is_default && defaultSavedAs !== null) return defaultSavedAs;
        return typedQuantity(count);
    };
    const total = rows.reduce((sum, row) => sum + savedQuantity(row), 0);

    const setQuantity = (row: LocationRow, quantity: string) => {
        const key = rowKey(row);
        const count = counts[key];
        const next = { quantity, counted_at: count?.counted_at ?? "" };
        if (!creating) {
            // A changed figure is a count, dated today unless the user picks
            // an earlier day; putting the figure back undoes the date.
            const changed = typedQuantity(next) !== row.quantity;
            next.counted_at = changed ? (count?.counted_at || today) : (row.counted_at ?? "");
        }
        onChange(key, next);
    };

    // Two columns, as the fields above: the location under Avg. cost, its
    // quantity and count date sharing the width under Unit Price.
    const READ_ONLY = "bg-muted disabled:opacity-100 disabled:text-foreground";

    // Only the rows scroll: the headings and the total stay put, and the
    // column gives up height to the notes below it down to nothing (min-h-0).
    return (
        <div className="mb-6 flex min-h-0 flex-col gap-2">
            <div className="grid shrink-0 grid-cols-2 gap-6">
                <Label>Location</Label>
                <div className="grid grid-cols-2 gap-2">
                    <Label>Quantity</Label>
                    <Label>Stock counted at</Label>
                </div>
            </div>

            {/* The rows' box reaches 16px past the column on the right, so the
                6px bar (always reserved: scrollbar-gutter) sits beside the
                fields, not on them, and the rows keep the column's width and
                line up with the headings and the fields above: 16 = 10px gap
                + 6px bar. The 4px on the other sides is room for a focused
                field's ring, which a scrolling box would clip. The form's
                column doesn't clip it: the bar sits in the gap beside it. */}
            <div className="-my-1 -ml-1 -mr-4 min-h-0 space-y-2 overflow-y-auto py-1 pl-1 pr-[10px] thin-scrollbar [scrollbar-gutter:stable]">
            {rows.map((row) => {
                const key = rowKey(row);
                const count = counts[key];
                const counted = isCounted(row, count, creating);
                const future = counted && (count?.counted_at ?? "") > today;
                const negative = typedQuantity(count) < 0;
                const carried = row.is_default && defaultSavedAs !== null
                    && defaultSavedAs !== typedQuantity(count);
                const name = row.is_default && row.location !== null ? `${row.name} (default)` : row.name;
                return (
                    <div key={key} className="space-y-1">
                        <div className="grid grid-cols-2 gap-6">
                            <Input type="text" disabled value={name} aria-label="Location"
                                className={READ_ONLY} />
                            <div className="grid grid-cols-2 gap-2">
                                <Input type="number" min={0} aria-label={`Quantity at ${row.name}`}
                                    value={count?.quantity ?? ""}
                                    onChange={(e) => setQuantity(row, e.target.value)} />
                                {counted ? (
                                    <Input type="date" max={today} aria-label={`Stock counted at ${row.name}`}
                                        value={count?.counted_at ?? ""}
                                        onChange={(e) => onChange(key, { quantity: count?.quantity ?? "", counted_at: e.target.value })} />
                                ) : (
                                    <Input type="text" disabled aria-label={`Stock counted at ${row.name}`}
                                        value={row.counted_at ? formatDate(row.counted_at) : "Not counted yet"}
                                        className={READ_ONLY} />
                                )}
                            </div>
                        </div>
                        {(future || negative || carried) && (
                            <p className={`text-xs ${future || negative ? "text-red-700" : "text-muted-foreground"}`}>
                                {negative
                                    ? "A count cannot be less than 0."
                                    : future
                                        ? "A stock count cannot be dated in the future."
                                        : `Will be saved as ${defaultSavedAs}, with the movements since included.`}
                            </p>
                        )}
                    </div>
                );
            })}
            </div>

            <div className="grid shrink-0 grid-cols-2 gap-6 border-t pt-2 text-sm">
                <span className="font-medium">Total</span>
                <div className="grid grid-cols-2 gap-2">
                    <span className="px-3 font-semibold">{total}</span>
                </div>
            </div>
        </div>
    );
};

export default LocationCounts;
