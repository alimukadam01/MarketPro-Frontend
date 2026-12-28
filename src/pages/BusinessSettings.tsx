import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { ArrowLeft, Check, ImageOff, Trash2, Upload } from "lucide-react"
import { usePDF } from "@react-pdf/renderer"

import { Sidebar } from "@/components/layout/Sidebar"
import { Header } from "@/components/layout/Header"
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { SubmitButton } from "@/components/ui/submit-button"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { TermsSchedule, termsOn, type TermsVersion } from "@/components/ui/terms-schedule"
import Invoice from "@/pages/Invoice"

import { useAuth } from "../../services/AuthProvider"
import { getBusinessSettings, getInvoiceTerms, updateBusinessSettings } from "../../services/api"
import {
  DEFAULT_INVOICE_COLOR, INVOICE_COLOR_PRESETS, MIN_INVOICE_CONTRAST,
  contrastRatio, isHexColor, todayForInput,
} from "../../services/utils"

const MAX_LOGO_BYTES = 2 * 1024 * 1024

interface SettingsForm {
  name: string
  phone: string
  address: string
  brand_color: string
  show_logo: boolean
}

const emptyForm: SettingsForm = {
  name: "", phone: "", address: "",
  brand_color: DEFAULT_INVOICE_COLOR, show_logo: true,
}

/** What GET/PATCH /business-settings/ answers. */
interface SettingsResponse {
  name?: string
  phone?: string
  address?: string | null
  brand_color?: string
  show_logo?: boolean
  logo_data?: string | null
  can_edit?: boolean
}

const formFrom = (data: SettingsResponse): SettingsForm => ({
  name: data.name || "",
  phone: data.phone || "",
  address: data.address || "",
  brand_color: data.brand_color || DEFAULT_INVOICE_COLOR,
  show_logo: data.show_logo !== false,
})

/** A made-up invoice for the preview: never saved, never sent. */
const sampleInvoice = (form: SettingsForm, day: string) => ({
  id: 0,
  invoice_number: "SAMPLE-0001",
  date_issued: day,
  created_at: day,
  business: { name: form.name, phone: form.phone, address: form.address },
  customer: { name: "Sample Customer", phone: "0300 0000000", address: "Karachi" },
  invoice_items: [
    { product: { base: { name: "Sample product" }, name: "1 litre" }, net_quantity: 2,
      unit_price: 1500, line_total: 3000, discount: null, extra_fields_display: [] },
    { product: { base: { name: "Another product" }, name: "default" }, net_quantity: 1,
      unit_price: 2500, line_total: 2500, discount: null, extra_fields_display: [] },
  ],
  discount: { value: 0, type: "amount" },
  tax: { value: 0, type: "percentage" },
  sub_total: 5500,
  extra_charges: [{ label: "Delivery", amount: 300 }],
  extra_charges_total: 300,
  total: 5800,
  amount_paid: 2000,
})

/**
 * Business settings (plans/invoice-personalization.md): the business's details,
 * how its invoice looks, and its terms schedule, with a live preview.
 * Owners always; employees with Business settings: view (and edit to change).
 * Nothing here changes an invoice's data or figures.
 */
export default function BusinessSettings() {
  const navigate = useNavigate()
  const { token, setBusinessName } = useAuth()

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [canEdit, setCanEdit] = useState(false)
  const [form, setForm] = useState<SettingsForm>(emptyForm)
  const [saved, setSaved] = useState<SettingsForm>(emptyForm)
  const [savedLogo, setSavedLogo] = useState<string | null>(null)   // data: URI from the server
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [removeLogo, setRemoveLogo] = useState(false)
  const [terms, setTerms] = useState<TermsVersion[]>([])
  const [previewDay, setPreviewDay] = useState(todayForInput())
  const fileInput = useRef<HTMLInputElement>(null)

  const loadSettings = useCallback(async () => {
    try {
      const result = await getBusinessSettings(token)
      if (!result.ok) {
        if (result.error) toast.error(result.error)
        setLoadFailed(true)
        return
      }
      setLoadFailed(false)
      const next = formFrom(result.data)
      setForm(next)
      setSaved(next)
      setSavedLogo(result.data.logo_data || null)
      setCanEdit(!!result.data.can_edit)
      setLogoFile(null)
      setLogoPreview(null)
      setRemoveLogo(false)
    } catch (error) {
      console.log("Error loading business settings:", error)
      toast.error("Failed to load the business settings.")
    }
  }, [token])

  const loadTerms = useCallback(async () => {
    try {
      const result = await getInvoiceTerms(token)
      if (result.ok) setTerms(result.data || [])
      else if (result.error) toast.error(result.error)
    } catch (error) {
      console.log("Error loading terms:", error)
      toast.error("Failed to load the terms.")
    }
  }, [token])

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      await Promise.all([loadSettings(), loadTerms()])
      setLoading(false)
    }
    load()
  }, [loadSettings, loadTerms])

  const set = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const colorOk = isHexColor(form.brand_color) && contrastRatio(form.brand_color) >= MIN_INVOICE_CONTRAST
  const currentLogo = removeLogo ? null : (logoPreview || savedLogo)
  const dirty = JSON.stringify(form) !== JSON.stringify(saved) || !!logoFile || removeLogo

  /* ---------- logo ---------- */
  const chooseLogo = (file: File | undefined) => {
    if (!file) return
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      toast.error("The logo must be a PNG or JPEG image.")
      return
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error("The logo must be 2 MB or smaller.")
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setLogoFile(file)
      setLogoPreview(String(reader.result))
      setRemoveLogo(false)
    }
    reader.readAsDataURL(file)
  }

  const dropLogo = () => {
    setLogoFile(null)
    setLogoPreview(null)
    setRemoveLogo(!!savedLogo)
    if (fileInput.current) fileInput.current.value = ""
  }

  /* ---------- save ---------- */
  const handleSave = async () => {
    if (!form.name.trim()) return toast.error("The business name cannot be empty.")
    if (!form.phone.trim()) return toast.error("The phone number cannot be empty.")
    if (!colorOk) return toast.error("This colour is too light to read on white paper. Pick a darker one.")

    const fields = {
      name: form.name.trim(), phone: form.phone.trim(), address: form.address,
      brand_color: form.brand_color, show_logo: form.show_logo,
    }

    // A logo can only travel as multipart (see updateBusinessSettings).
    let body: FormData | Record<string, unknown>
    if (logoFile) {
      const data = new FormData()
      Object.entries(fields).forEach(([key, value]) => data.append(key, String(value)))
      data.append("logo", logoFile)
      body = data
    } else {
      body = { ...fields, ...(removeLogo ? { remove_logo: true } : {}) }
    }

    setSaving(true)
    try {
      const result = await updateBusinessSettings(token, body)
      if (!result.ok) {
        if (result.error) toast.error(result.error)
        return
      }
      const next = formFrom(result.data)
      setForm(next)
      setSaved(next)
      setSavedLogo(result.data.logo_data || null)
      setLogoFile(null)
      setLogoPreview(null)
      setRemoveLogo(false)
      setBusinessName(result.data.name)
      toast.success("Business settings saved.")
    } catch (error) {
      console.log("Error saving business settings:", error)
      toast.error("Failed to save the business settings.")
    } finally {
      setSaving(false)
    }
  }

  /* ---------- live preview ---------- */
  const previewTerms = termsOn(terms, previewDay)
  const previewDoc = useMemo(() => (
    <Invoice invoice={{
      ...sampleInvoice(form, previewDay),
      branding: {
        brand_color: colorOk ? form.brand_color : DEFAULT_INVOICE_COLOR,
        show_logo: form.show_logo,
        logo_data: currentLogo,
        terms: previewTerms?.text || "",
      },
    }} />
  ), [form, previewDay, colorOk, currentLogo, previewTerms])

  const [pdfInstance, updatePdf] = usePDF()
  useEffect(() => {
    if (loading) return
    // Redrawn once typing pauses, not on every key.
    const timer = setTimeout(() => updatePdf(previewDoc), 600)
    return () => clearTimeout(timer)
  }, [previewDoc, loading, updatePdf])

  return (
    <div className="min-h-screen bg-background">
      <Sidebar onCollapseChange={setSidebarCollapsed} />

      <div className={`${sidebarCollapsed ? "ml-16" : "ml-64"} transition-all duration-300 flex flex-col`}>
        <Header />

        <main className="flex-1 p-6 space-y-6">
          <div className="space-y-1">
            <DynamicBreadCrumb />
            <div className="flex items-center space-x-3">
              <ArrowLeft className="w-5 h-5 text-muted-foreground cursor-pointer hover:text-primary"
                onClick={() => navigate(-1)} />
              <div>
                <h1 className="text-2xl font-semibold">Business settings</h1>
                <p className="text-sm text-muted-foreground">
                  Your business details and how your invoices look.
                  {!canEdit && !loading ? " You can view these settings; ask the owner to change them." : ""}
                </p>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-16"><Spinner /></div>
          ) : loadFailed ? (
            <p className="py-16 text-center text-sm text-muted-foreground">
              The business settings could not be opened. If you are an employee, ask the owner
              for Business settings access, then sign in again.
            </p>
          ) : (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="space-y-6">
                <fieldset disabled={!canEdit} className="space-y-6">
                  {/* Business details */}
                  <Card>
                    <CardHeader>
                      <CardTitle>Business details</CardTitle>
                      <CardDescription>Printed at the top and foot of every invoice.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="bs-name">Business name</Label>
                          <Input id="bs-name" value={form.name} maxLength={256}
                            onChange={(e) => set("name", e.target.value)} />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="bs-phone">Phone</Label>
                          <Input id="bs-phone" value={form.phone} maxLength={256}
                            onChange={(e) => set("phone", e.target.value)} />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="bs-address">Address</Label>
                        <Textarea id="bs-address" rows={2} value={form.address}
                          onChange={(e) => set("address", e.target.value)} />
                      </div>
                      {form.name.trim() !== saved.name.trim() ? (
                        <p className="text-xs text-muted-foreground">
                          The suggested number for new invoices is built from the business name, so
                          it will start with the new name's initials. Existing invoice numbers do not change.
                        </p>
                      ) : null}

                      <div className="space-y-1.5">
                        <Label>Logo</Label>
                        <div className="flex items-center gap-4">
                          <div className="flex h-16 w-40 items-center justify-center rounded-md border bg-muted/40">
                            {currentLogo
                              ? <img src={currentLogo} alt="Logo" className="max-h-14 max-w-36 object-contain" />
                              : <ImageOff className="h-5 w-5 text-muted-foreground" />}
                          </div>
                          <div className="flex flex-col gap-2">
                            <input ref={fileInput} type="file" accept="image/png,image/jpeg" className="hidden"
                              onChange={(e) => chooseLogo(e.target.files?.[0])} />
                            <Button type="button" variant="outline" size="sm"
                              onClick={() => fileInput.current?.click()}>
                              <Upload className="h-4 w-4" /> {currentLogo ? "Replace" : "Upload"}
                            </Button>
                            {currentLogo ? (
                              <Button type="button" variant="ghost" size="sm" onClick={dropLogo}>
                                <Trash2 className="h-4 w-4" /> Remove
                              </Button>
                            ) : null}
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground">PNG or JPEG, up to 2 MB.</p>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Invoice look */}
                  <Card>
                    <CardHeader>
                      <CardTitle>Invoice</CardTitle>
                      <CardDescription>
                        Colour and logo show their current value on every invoice, old ones
                        included. Only the terms follow each invoice's date.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <div className="space-y-2">
                        <Label>Colour</Label>
                        <div className="flex flex-wrap items-center gap-2">
                          {INVOICE_COLOR_PRESETS.map((preset) => {
                            const active = form.brand_color.toUpperCase() === preset.value
                            return (
                              <button key={preset.value} type="button" title={preset.name}
                                aria-label={preset.name} onClick={() => set("brand_color", preset.value)}
                                className={`flex h-8 w-8 items-center justify-center rounded-full ring-offset-2 ${active ? "ring-2 ring-foreground" : ""}`}
                                style={{ backgroundColor: preset.value }}>
                                {active ? <Check className="h-4 w-4 text-white" /> : null}
                              </button>
                            )
                          })}
                          <div className="ml-2 flex items-center gap-2">
                            <input type="color" aria-label="Custom colour"
                              value={isHexColor(form.brand_color) ? form.brand_color : DEFAULT_INVOICE_COLOR}
                              onChange={(e) => set("brand_color", e.target.value.toUpperCase())}
                              className="h-8 w-10 cursor-pointer rounded border bg-transparent" />
                            <Input className="w-28 font-mono" value={form.brand_color} maxLength={7}
                              onChange={(e) => set("brand_color", e.target.value.toUpperCase())} />
                          </div>
                        </div>
                        {!colorOk ? (
                          <p className="text-xs text-destructive">
                            {isHexColor(form.brand_color)
                              ? "This colour is too light to read on white paper. Pick a darker one."
                              : "Enter a colour as #RRGGBB."}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="bs-show-logo">Show logo on invoices</Label>
                          <p className="text-xs text-muted-foreground">Off, the header looks as it does today.</p>
                        </div>
                        <Switch id="bs-show-logo" checked={form.show_logo}
                          onCheckedChange={(value) => set("show_logo", value)} />
                      </div>

                      {/* Terms schedule: each version saves on its own */}
                      <div className="space-y-2 border-t pt-5">
                        <Label>Terms and conditions</Label>
                        <p className="text-xs text-muted-foreground">
                          Each version applies to invoices dated from its date until the next version
                          starts. Terms save on their own; Save settings is not needed for them.
                        </p>
                        <TermsSchedule token={token} versions={terms} canEdit={canEdit}
                          onChanged={loadTerms} />
                      </div>
                    </CardContent>
                  </Card>
                </fieldset>

                {canEdit ? (
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" disabled={!dirty || saving} onClick={() => {
                      setForm(saved); setLogoFile(null); setLogoPreview(null); setRemoveLogo(false)
                    }}>
                      Discard changes
                    </Button>
                    <SubmitButton onClick={handleSave} pending={saving} disabled={!dirty || !colorOk}>
                      Save settings
                    </SubmitButton>
                  </div>
                ) : null}
              </div>

              {/* Preview */}
              <div className="xl:sticky xl:top-6 self-start space-y-3">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">Preview</h2>
                    <p className="text-xs text-muted-foreground">
                      A sample invoice with your settings{dirty ? ", including unsaved changes" : ""}.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="bs-preview-day" className="text-xs">Invoice date (for the terms)</Label>
                    <Input id="bs-preview-day" type="date" className="w-44" value={previewDay}
                      onChange={(e) => setPreviewDay(e.target.value || todayForInput())} />
                  </div>
                </div>
                <div className="relative aspect-[1/1.414] w-full overflow-hidden rounded-lg border bg-muted/30">
                  {pdfInstance.url ? (
                    <iframe title="Invoice preview" src={`${pdfInstance.url}#toolbar=0&navpanes=0`}
                      className="h-full w-full" />
                  ) : null}
                  {pdfInstance.loading || !pdfInstance.url ? (
                    <div className="absolute inset-0 flex items-center justify-center"><Spinner /></div>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
