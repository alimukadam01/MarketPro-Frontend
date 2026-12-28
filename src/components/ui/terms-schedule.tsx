import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Edit, Plus, Trash2 } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SubmitButton } from "@/components/ui/submit-button"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"

import {
  createInvoiceTerms, deleteInvoiceTerms, getTermsImpact, updateInvoiceTerms,
} from "../../../services/api"
import { formatDate, todayForInput } from "../../../services/utils"
import { loadUrduFont, URDU_FONT_FAMILY } from "@/lib/urdu-terms"

/** Urdu text boxes and lines: right to left, in the font the invoice prints. */
const URDU_STYLE = { fontFamily: `"${URDU_FONT_FAMILY}", serif` }
// One fixed size for both boxes: rows alone made the Urdu one taller (Urdu
// lines are taller). Long text scrolls inside.
const TERMS_BOX = "h-60 resize-none"

/** One version of the terms, as /business-settings/terms/ sends it. */
export interface TermsVersion {
  id: number
  applies_from: string        // YYYY-MM-DD
  end: string | null          // the day before the next version; null = onward
  text: string                // English
  text_ur: string             // Urdu (owner, 2026-12-28)
  created_by?: string | null
  updated_by?: string | null
}

interface Impact {
  start: string
  end: string | null
  invoice_count: number
  by_status: Record<string, number>
}

export const MAX_TERMS_LENGTH = 1500

const STATUS_LABELS: Record<string, string> = {
  completed: "completed",
  overdue: "overdue",
  draft: "draft",
  cancelled: "cancelled",
  other: "other",
}

/** "312 invoices (300 completed, 8 overdue, 4 cancelled)". */
export const describeCount = (impact: Impact) => {
  const n = impact.invoice_count
  if (!n) return "No invoices yet"
  const parts = Object.entries(impact.by_status || {})
    .filter(([, count]) => count > 0)
    .map(([key, count]) => `${count} ${STATUS_LABELS[key] ?? key}`)
  return `${n} invoice${n === 1 ? "" : "s"}${parts.length ? ` (${parts.join(", ")})` : ""}`
}

const describeRange = (start: string, end: string | null) =>
  end ? `dated ${formatDate(start)} – ${formatDate(end)}` : `dated from ${formatDate(start)} onward`

/** The version an invoice dated `day` prints: the latest applies_from on or before it. */
export const termsOn = (versions: TermsVersion[], day: string) =>
  [...versions]
    .sort((a, b) => a.applies_from.localeCompare(b.applies_from))
    .filter((v) => v.applies_from <= day)
    .pop() ?? null

const tagOf = (version: TermsVersion, today: string) => {
  if (version.applies_from > today) return { label: "Upcoming", variant: "outline" as const }
  if (version.end && version.end < today) return { label: "Past", variant: "secondary" as const }
  return { label: "In use now", variant: "default" as const }
}

const firstLine = (text: string) => {
  const line = (text || "").split(/\r?\n/).find((l) => l.trim()) || ""
  return line.length > 110 ? `${line.slice(0, 110)}…` : line
}

interface Props {
  token: string
  versions: TermsVersion[]
  canEdit: boolean
  onChanged: () => void
}

/**
 * The business's terms schedule (plans/invoice-personalization.md 3.3).
 *
 * Each version applies from a date - past, today or future - until the next
 * one starts. An invoice prints the version for its own date. Saving writes
 * only the terms; before it does, the count of invoices the version reaches is
 * shown, by status, for the owner to confirm.
 */
export function TermsSchedule({ token, versions, canEdit, onChanged }: Props) {
  const today = todayForInput()
  const sorted = [...versions].sort((a, b) => a.applies_from.localeCompare(b.applies_from))

  const [editing, setEditing] = useState<TermsVersion | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [appliesFrom, setAppliesFrom] = useState(today)
  const [text, setText] = useState("")
  const [textUr, setTextUr] = useState("")
  const [impact, setImpact] = useState<Impact | null>(null)   // set = confirm step
  const [pending, setPending] = useState(false)
  const [deleting, setDeleting] = useState<TermsVersion | null>(null)
  const [deleteImpact, setDeleteImpact] = useState<Impact | null>(null)

  // So the Urdu box and list show Lateef, the font the invoice prints.
  useEffect(() => {
    loadUrduFont().catch((error) => console.log("Error loading the Urdu font:", error))
  }, [])

  const openForm = (version: TermsVersion | null) => {
    setEditing(version)
    setAppliesFrom(version ? version.applies_from : today)
    setText(version ? version.text : "")
    setTextUr(version ? version.text_ur || "" : "")
    setImpact(null)
    setFormOpen(true)
  }

  // Step 1: count what the version would reach (read only).
  const checkImpact = async () => {
    if (!appliesFrom) {
      toast.error("Pick the date these terms apply from.")
      return
    }
    if (text.length > MAX_TERMS_LENGTH || textUr.length > MAX_TERMS_LENGTH) {
      toast.error(`Terms can be at most ${MAX_TERMS_LENGTH.toLocaleString()} characters.`)
      return
    }
    const clash = versions.find((v) => v.applies_from === appliesFrom && v.id !== editing?.id)
    if (clash) {
      toast.error("Terms already start on this date — edit that version instead.")
      return
    }
    setPending(true)
    try {
      const result = await getTermsImpact(token, appliesFrom, editing?.id ?? null)
      if (!result.ok) {
        if (result.error) toast.error(result.error)
        return
      }
      setImpact(result.data)
    } catch (error) {
      console.log("Error counting invoices for terms:", error)
      toast.error("Failed to count the invoices.")
    } finally {
      setPending(false)
    }
  }

  // Step 2: save the terms row. No invoice is written.
  const save = async () => {
    setPending(true)
    try {
      const body = { applies_from: appliesFrom, text, text_ur: textUr }
      const result = editing
        ? await updateInvoiceTerms(token, editing.id, body)
        : await createInvoiceTerms(token, body)
      if (!result.ok) {
        if (result.error) toast.error(result.error)
        setImpact(null)
        return
      }
      toast.success(editing ? "Terms updated." : "Terms added.")
      setFormOpen(false)
      onChanged()
    } catch (error) {
      console.log("Error saving terms:", error)
      toast.error("Failed to save the terms.")
    } finally {
      setPending(false)
    }
  }

  const askDelete = async (version: TermsVersion) => {
    setDeleting(version)
    setDeleteImpact(null)
    try {
      const result = await getTermsImpact(token, version.applies_from, version.id)
      // the version's own range, as it is now
      if (result.ok) setDeleteImpact({ ...result.data, end: version.end })
    } catch (error) {
      console.log("Error counting invoices for terms:", error)
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setPending(true)
    try {
      const result = await deleteInvoiceTerms(token, deleting.id)
      if (!result.ok) {
        if (result.error) toast.error(result.error)
        return
      }
      toast.success("Terms deleted.")
      setDeleting(null)
      onChanged()
    } catch (error) {
      console.log("Error deleting terms:", error)
      toast.error("Failed to delete the terms.")
    } finally {
      setPending(false)
    }
  }

  const previousOf = (version: TermsVersion) =>
    sorted.filter((v) => v.applies_from < version.applies_from).pop() ?? null

  const isFuture = appliesFrom > today

  return (
    <div className="space-y-3">
      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No terms yet. Invoices print without a terms block until you add some.
        </p>
      ) : (
        <div className="border rounded-lg divide-y">
          {sorted.map((version) => {
            const tag = tagOf(version, today)
            return (
              <div key={version.id} className="flex items-start gap-3 p-3">
                <div className="w-44 shrink-0">
                  <p className="text-sm font-medium">From {formatDate(version.applies_from)}</p>
                  <p className="text-xs text-muted-foreground">
                    {version.end ? `until ${formatDate(version.end)}` : "onward"}
                  </p>
                  <Badge variant={tag.variant} className="mt-1">{tag.label}</Badge>
                </div>
                <div className="flex-1 min-w-0 space-y-1 text-sm text-muted-foreground break-words">
                  {version.text || version.text_ur ? (
                    <>
                      {version.text ? <p>{firstLine(version.text)}</p> : null}
                      {version.text_ur ? (
                        <p dir="rtl" lang="ur" className="text-base leading-relaxed" style={URDU_STYLE}>
                          {firstLine(version.text_ur)}
                        </p>
                      ) : null}
                    </>
                  ) : <em>No terms printed from this date</em>}
                </div>
                {canEdit ? (
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" title="Edit" onClick={() => openForm(version)}>
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" title="Delete" onClick={() => askDelete(version)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      )}

      {canEdit ? (
        <Button variant="outline" onClick={() => openForm(null)}>
          <Plus className="h-4 w-4" /> Add terms
        </Button>
      ) : null}

      {/* Add / edit, then confirm what it reaches */}
      <Dialog open={formOpen} onOpenChange={(open) => !pending && setFormOpen(open)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit terms" : "Add terms"}</DialogTitle>
            <DialogDescription>
              Invoices dated on or after the date below print these terms, until the next
              version starts. The date can be in the past, today or in the future.
            </DialogDescription>
          </DialogHeader>

          {impact ? (
            <div className="space-y-2 text-sm">
              <p>
                {impact.invoice_count
                  ? `These terms will print on ${describeCount(impact)} ${describeRange(impact.start, impact.end)}.`
                  : isFuture
                    ? `No invoices yet. These terms start on ${formatDate(impact.start)}.`
                    : `No invoices are ${describeRange(impact.start, impact.end)} yet; invoices with those dates will print these terms.`}
              </p>
              <p className="text-muted-foreground">
                Only the terms are saved; no invoice is changed. PDFs already sent stay as they were.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="terms-from">Applies from</Label>
                <Input id="terms-from" type="date" className="w-48" value={appliesFrom}
                  onChange={(e) => setAppliesFrom(e.target.value)} />
              </div>
              <p className="text-xs text-muted-foreground">
                The invoice prints English on the left half and Urdu on the right. Fill in one
                and it takes the full width; leave both empty to stop printing terms from this date.
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="terms-text">Terms (English)</Label>
                  <Textarea id="terms-text" value={text} maxLength={MAX_TERMS_LENGTH}
                    className={TERMS_BOX} placeholder="Write the terms in English."
                    onChange={(e) => setText(e.target.value)} />
                  <p className="text-xs text-muted-foreground text-right">
                    {text.length.toLocaleString()} / {MAX_TERMS_LENGTH.toLocaleString()}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="terms-text-ur">Terms (Urdu)</Label>
                  <Textarea id="terms-text-ur" value={textUr} maxLength={MAX_TERMS_LENGTH}
                    dir="rtl" lang="ur" className={`${TERMS_BOX} text-lg leading-relaxed`} style={URDU_STYLE}
                    placeholder="اردو میں شرائط لکھیں"
                    onChange={(e) => setTextUr(e.target.value)} />
                  <p className="text-xs text-muted-foreground text-right">
                    {textUr.length.toLocaleString()} / {MAX_TERMS_LENGTH.toLocaleString()}
                  </p>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            {impact ? (
              <>
                <Button variant="outline" onClick={() => setImpact(null)} disabled={pending}>Back</Button>
                <SubmitButton onClick={save} pending={pending}>Save terms</SubmitButton>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setFormOpen(false)} disabled={pending}>Cancel</Button>
                <SubmitButton onClick={checkImpact} pending={pending} pendingLabel="Counting…">
                  Continue
                </SubmitButton>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete: say where its invoices go back to */}
      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && !pending && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete these terms?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting ? (() => {
                const previous = previousOf(deleting)
                const reach = deleteImpact
                  ? `${describeCount(deleteImpact)} ${describeRange(deleting.applies_from, deleting.end)}`
                  : `Invoices ${describeRange(deleting.applies_from, deleting.end)}`
                return previous
                  ? `${reach} will print the terms from ${formatDate(previous.applies_from)} instead.`
                  : `${reach} will print no terms.`
              })() : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); confirmDelete() }} disabled={pending}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
