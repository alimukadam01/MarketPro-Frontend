import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { SubmitButton } from "@/components/ui/submit-button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePending } from "@/hooks/use-pending";
import { InvoiceItemsTable, RowAction } from "@/components/invoice/InvoiceItemsTable";
import { getLocationHoldings, getLocationsList } from "../../../services/api";
import { formatDate, todayForInput } from "../../../services/utils";

/**
 * The transfer form (plans/location-stock.md 6.4). Create only: a transfer is
 * never edited on screen, only deleted, which puts its units back where they
 * came from (owner, 11 Dec 2026).
 *
 * A line can move up to what the From location holds; the backend checks it
 * again. Changing From or To clears the lines, which are added again. The date
 * is today and can't be changed.
 */
export interface TransferLine {
  inventory_item: string;
  quantity: string;
}

interface TransferFormProps {
  token: string;
  title: string;
  submitLabel: string;
  /** The add row's variant to start with, e.g. from a stock row. */
  startItem?: string | null;
  onSubmit: (values: { from_location: number; to_location: number; notes: string;
    items: { inventory_item: number; quantity: number }[] }) => Promise<void>;
}

// The lines' table: S.no, Variant, what the From location holds (titled with
// its name), the quantity moved. Wide enough for "At <a long name>".
const LINE_GRID = "grid grid-cols-[40px_minmax(0,1fr)_200px_136px] items-center gap-4 w-full";
const READ_ONLY = "bg-muted disabled:opacity-100 disabled:text-foreground";

export function TransferForm({ token, title, submitLabel, startItem, onSubmit }: TransferFormProps) {
  const [locations, setLocations] = useState<{ id: number; name: string; is_default?: boolean }[]>([]);
  const [fromLocation, setFromLocation] = useState("");
  const [toLocation, setToLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<TransferLine[]>([]);
  const [holdings, setHoldings] = useState<Record<string, { product: string; unit: string; quantity: number }>>({});
  const [holdingsLoading, setHoldingsLoading] = useState(false);
  const { pending, run } = usePending();

  // Locations; From starts at the default.
  useEffect(() => {
    const fetchLocations = async () => {
      try {
        const res = await getLocationsList(token);
        if (res) {
          setLocations(res);
          const fallback = res.find((l) => l.is_default) || res[0];
          if (fallback) setFromLocation(String(fallback.id));
        } else {
          toast.error("Failed to fetch locations.");
        }
      } catch (error) {
        console.log("Error fetching locations:", error);
        toast.error("Failed to fetch locations.");
      }
    };
    if (token) fetchLocations();
  }, [token]);

  // What each stock row holds at From.
  useEffect(() => {
    const fetchHoldings = async () => {
      if (!fromLocation) { setHoldings({}); return; }
      setHoldingsLoading(true);
      try {
        const result = await getLocationHoldings(token, fromLocation);
        if (result.ok) {
          const map = {};
          result.data.results.forEach((row) => {
            map[String(row.inventory_item)] = { product: row.product, unit: row.unit || "", quantity: row.quantity };
          });
          setHoldings(map);
        } else if (result.error) {
          toast.error(result.error);
        }
      } catch (error) {
        console.log("Error fetching holdings:", error);
        toast.error("Failed to fetch what the location holds.");
      } finally {
        setHoldingsLoading(false);
      }
    };
    if (token) fetchHoldings();
  }, [token, fromLocation]);

  const held = (itemId: string) => holdings[itemId]?.quantity || 0;
  const productOf = (itemId: string) => holdings[itemId]?.product || "";

  // The unit's abbreviation ("kg"), shown after every figure in the table.
  const withUnit = (value: number | string, itemId: string) => {
    const unit = holdings[itemId]?.unit;
    return unit ? `${value} ${unit}` : String(value);
  };

  const options = useMemo(() => Object.entries(holdings)
    .filter(([, row]) => row.quantity > 0)
    .map(([id, row]) => ({ value: id, label: `${row.product} · ${row.quantity} here` }))
    .sort((a, b) => a.label.localeCompare(b.label)), [holdings]);

  // The add row: a variant and a quantity, checked before the line goes on.
  const [newItem, setNewItem] = useState(startItem || "");
  const [newQuantity, setNewQuantity] = useState("");

  const lineError = (line: TransferLine) => {
    const quantity = Number(line.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) return "Enter a whole number above 0.";
    if (quantity > held(line.inventory_item)) return `The From location holds ${held(line.inventory_item)}.`;
    return null;
  };

  const addLine = () => {
    if (!newItem) {
      toast.error("Select a variant.");
      return;
    }
    if (lines.some((line) => line.inventory_item === newItem)) {
      toast.error("This variant is already on the transfer.");
      return;
    }
    const error = lineError({ inventory_item: newItem, quantity: newQuantity });
    if (error) {
      toast.error(error);
      return;
    }
    setLines((prev) => [...prev, { inventory_item: newItem, quantity: newQuantity }]);
    setNewItem("");
    setNewQuantity("");
  };

  // Changing From or To starts the lines over (owner, 11 Dec 2026).
  const changeLocation = (setLocation: (value: string) => void) => (value: string) => {
    setLocation(value);
    setLines([]);
    setNewItem("");
    setNewQuantity("");
  };

  const sameLocation = fromLocation && fromLocation === toLocation;
  const invalid = !fromLocation || !toLocation || sameLocation || lines.length === 0;

  const submit = async (event) => {
    event.preventDefault();
    if (invalid) return;
    await onSubmit({
      from_location: Number(fromLocation),
      to_location: Number(toLocation),
      notes,
      items: lines.map((line) => ({ inventory_item: Number(line.inventory_item), quantity: Number(line.quantity) })),
    });
  };

  const fromName = locations.find((location) => String(location.id) === fromLocation)?.name || "From";
  const lineColumns = ["Variant", `At ${fromName}`, "Transfer Quantity"];
  const units = lines.reduce((sum, line) => sum + Number(line.quantity || 0), 0);

  return (
    // Window height: the fields and the add row stay put, the lines scroll,
    // and notes and the button sit at the bottom.
    <form onSubmit={run(submit)} className="flex min-h-0 w-full max-w-4xl flex-1 flex-col">
      <div className="shrink-0 space-y-6">
        <h2 className="text-lg font-semibold">{title}</h2>

        <div className="grid grid-cols-3 gap-6">
          <div className="space-y-1">
            <Label htmlFor="transfer_date">Date</Label>
            {/* No back- or forward-dating (owner, 11 Dec 2026). */}
            <Input id="transfer_date" disabled value={formatDate(todayForInput())}
              className={READ_ONLY} />
          </div>
          <div className="space-y-1">
            <Label>From</Label>
            <Select value={fromLocation} onValueChange={changeLocation(setFromLocation)}>
              <SelectTrigger><SelectValue placeholder="Select location" /></SelectTrigger>
              <SelectContent>
                {locations.map((location) => (
                  <SelectItem key={location.id} value={String(location.id)}>
                    {location.name}{location.is_default ? " (default)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>To</Label>
            <Select value={toLocation} onValueChange={changeLocation(setToLocation)}>
              <SelectTrigger><SelectValue placeholder="Select location" /></SelectTrigger>
              <SelectContent>
                {locations.map((location) => (
                  <SelectItem key={location.id} value={String(location.id)} disabled={String(location.id) === fromLocation}>
                    {location.name}{location.is_default ? " (default)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {sameLocation && <p className="text-xs text-destructive">Pick two different locations.</p>}
          </div>
        </div>

        {/* The same three columns as Date, From and To: the variant under
            Date and From, quantity and Add Item sharing the width under To. */}
        <div className="grid grid-cols-3 items-end gap-6">
            <div className="col-span-2 min-w-0 space-y-1">
              <Label htmlFor="transfer_variant">Variant</Label>
              <Combobox
                id="transfer_variant"
                options={options}
                value={newItem}
                onChange={setNewItem}
                loading={holdingsLoading}
                placeholder="Select variant"
                emptyText="Nothing is held at this location."
                notFoundText="No variant matches that."
              />
            </div>
            <div className="flex items-end gap-4">
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor="transfer_quantity">Quantity</Label>
                <Input id="transfer_quantity" type="number" min={1} value={newQuantity}
                  onChange={(e) => setNewQuantity(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLine(); } }} />
              </div>
              <Button type="button" onClick={addLine} className="shrink-0">
                <Plus className="mr-2 h-4 w-4" />
                Add Item
              </Button>
            </div>
          </div>

        <div className="space-y-[10px]">
          <div className="flex items-baseline gap-3">
            <Label>Transfer Items</Label>
            {lines.length > 0 && (
              <span className="text-sm text-muted-foreground">{lines.length} items · {units} units</span>
            )}
          </div>
          <InvoiceItemsTable columns={lineColumns} rows={[]} grid={LINE_GRID}
            actionCount={1} headerOverActions headerOnly />
        </div>
      </div>

      <div className="mt-[10px] min-h-0 flex-1 overflow-y-auto no-scrollbar">
        <InvoiceItemsTable
          rowsOnly
          columns={lineColumns}
          grid={LINE_GRID}
          actionCount={1}
          emptyText="No items yet. Pick a variant above to add the first one."
          rows={lines.map((line) => ({
            key: line.inventory_item,
            cells: [
              productOf(line.inventory_item),
              withUnit(held(line.inventory_item), line.inventory_item),
              withUnit(line.quantity, line.inventory_item),
            ],
            actions: (
              <RowAction label="Delete item"
                onClick={() => setLines((prev) => prev.filter((l) => l.inventory_item !== line.inventory_item))}>
                <Trash2 className="h-5 w-5" />
              </RowAction>
            ),
          }))}
        />
      </div>

      <div className="shrink-0 space-y-4 pt-4">
        <div className="space-y-1">
          <Label htmlFor="transfer_notes">Notes</Label>
          <Textarea id="transfer_notes" value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="min-h-[5rem] max-h-[10rem] resize-y" />
        </div>
        <div className="flex justify-end">
          <SubmitButton type="submit" pending={pending} disabled={!!invalid}>{submitLabel}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export default TransferForm;
