import { useEffect, useRef, useState } from "react"
import { ZoomIn, ZoomOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import liberationRegular from "pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf?url"
import liberationBold from "pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf?url"
import liberationItalic from "pdfjs-dist/standard_fonts/LiberationSans-Italic.ttf?url"
import liberationBoldItalic from "pdfjs-dist/standard_fonts/LiberationSans-BoldItalic.ttf?url"

// Draws a PDF's pages as pictures on a white surface, each page with a thin
// border at the paper's edge, sized so a whole page fits the box without
// scrolling. Used instead of an <iframe>, whose browser PDF viewer has a dark
// background that a page cannot restyle (Business settings preview).
//
// pdfjs-dist is loaded on first use only, so other pages never download it.

type PdfJs = typeof import("pdfjs-dist")

let pdfjsPromise: Promise<PdfJs> | null = null

function loadPdfJs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]).then(([pdfjs, worker]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
      return pdfjs
    })
  }
  return pdfjsPromise
}

// The invoice uses the built-in Helvetica, which a PDF does not carry. pdfjs
// would borrow whatever sans-serif font the device has; instead it is handed
// the Liberation Sans files pdfjs ships for Helvetica, so every device draws
// the same page. Only the URLs are bundled here; a file is fetched when used.
const FONT_URLS: Record<string, string> = {
  "LiberationSans-Regular.ttf": liberationRegular,
  "LiberationSans-Bold.ttf": liberationBold,
  "LiberationSans-Italic.ttf": liberationItalic,
  "LiberationSans-BoldItalic.ttf": liberationBoldItalic,
}

class BundledFontData {
  // pdfjs constructs it with { baseUrl }; the URLs above are used instead.
  constructor(_options: { baseUrl: string | null }) {}

  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const url = FONT_URLS[filename]
    if (!url) throw new Error(`No font file for ${filename}`)
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Font ${filename} did not load`)
    return new Uint8Array(await response.arrayBuffer())
  }
}

type DrawnPage = { url: string; width: number; height: number }

// Pixels drawn per PDF point: sharp on high-density screens, still small.
const DRAW_SCALE = 2

async function drawPages(blob: Blob): Promise<DrawnPage[]> {
  const pdfjs = await loadPdfJs()
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    StandardFontDataFactory: BundledFontData,
    useSystemFonts: false,
  }).promise
  const pages: DrawnPage[] = []
  try {
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number)
      const paper = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: DRAW_SCALE })
      const canvas = document.createElement("canvas")
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const context = canvas.getContext("2d")
      if (!context) continue
      context.fillStyle = "#ffffff"
      context.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: context, viewport }).promise
      const picture = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve))
      if (!picture) continue
      pages.push({ url: URL.createObjectURL(picture), width: paper.width, height: paper.height })
    }
  } catch (error) {
    pages.forEach((page) => URL.revokeObjectURL(page.url))
    throw error
  } finally {
    await doc.destroy()
  }
  return pages
}

// Zoom is relative to "whole page fits the box" (100%); pages are drawn at
// DRAW_SCALE, so even 300% stays sharp.
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]

interface PdfPagePreviewProps {
  /** The PDF to show; null while it is first being made. */
  blob: Blob | null
  /** True while a newer PDF is being made: the old pages stay, with a spinner. */
  busy?: boolean
  /** 1 = a whole page fits the box; see ZoomControls. */
  zoom?: number
  /** Sets the box's size, e.g. a height. */
  className?: string
}

export function PdfPagePreview({ blob, busy = false, zoom = 1, className }: PdfPagePreviewProps) {
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ width: 0, height: 0 })
  const [pages, setPages] = useState<DrawnPage[]>([])
  const [drawing, setDrawing] = useState(false)
  const [failed, setFailed] = useState(false)

  // Measure the space a page may take.
  useEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      setRoom({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Draw each new PDF; a newer one makes an older, unfinished drawing moot.
  useEffect(() => {
    if (!blob) return
    let stale = false
    setDrawing(true)
    drawPages(blob)
      .then((drawn) => {
        if (stale) {
          drawn.forEach((page) => URL.revokeObjectURL(page.url))
          return
        }
        setPages((old) => {
          old.forEach((page) => URL.revokeObjectURL(page.url))
          return drawn
        })
        setFailed(false)
      })
      .catch((error) => {
        console.log(error)
        if (!stale) setFailed(true)
      })
      .finally(() => {
        if (!stale) setDrawing(false)
      })
    return () => {
      stale = true
    }
  }, [blob])

  // Free the pictures when the preview closes.
  const pagesRef = useRef(pages)
  pagesRef.current = pages
  useEffect(() => () => pagesRef.current.forEach((page) => URL.revokeObjectURL(page.url)), [])

  return (
    <div className={cn("relative", className)}>
      {/* items-start + mx-auto: centred when smaller than the box, and when
          zoomed wider it scrolls from its left edge instead of being cut off. */}
      <div ref={box}
        className="flex h-full flex-col items-start gap-4 overflow-auto rounded-md bg-white p-3 [scrollbar-gutter:stable]">
        {pages.map((page, index) => {
          const fit = Math.min(room.width / page.width, room.height / page.height) || 0
          const scale = fit * zoom
          return (
            <img key={page.url} src={page.url} alt={`Invoice preview, page ${index + 1}`}
              className="mx-auto shrink-0 border border-border shadow-sm"
              style={{ width: page.width * scale, height: page.height * scale, maxWidth: "none" }} />
          )
        })}
        {failed && !pages.length ? (
          <p className="m-auto text-sm text-muted-foreground">The preview could not be drawn.</p>
        ) : null}
      </div>
      {busy || drawing || (!pages.length && !failed) ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><Spinner /></div>
      ) : null}
    </div>
  )
}

/** Zoom out / level / zoom in / fit, for a PdfPagePreview (1 = whole page fits). */
export function ZoomControls({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  const step = Math.max(0, ZOOM_STEPS.indexOf(zoom))
  const last = ZOOM_STEPS.length - 1
  return (
    <div className="flex items-center gap-1">
      <Button type="button" variant="outline" size="icon" className="h-8 w-8" aria-label="Zoom out"
        disabled={step === 0} onClick={() => onZoom(ZOOM_STEPS[Math.max(0, step - 1)])}>
        <ZoomOut className="h-4 w-4" />
      </Button>
      <span className="w-12 text-center text-xs tabular-nums text-muted-foreground" aria-live="polite">
        {Math.round(zoom * 100)}%
      </span>
      <Button type="button" variant="outline" size="icon" className="h-8 w-8" aria-label="Zoom in"
        disabled={step === last}
        onClick={() => onZoom(ZOOM_STEPS[Math.min(last, step + 1)])}>
        <ZoomIn className="h-4 w-4" />
      </Button>
      <Button type="button" variant="ghost" size="sm" className="h-8"
        disabled={zoom === 1} onClick={() => onZoom(1)}>
        Fit page
      </Button>
    </div>
  )
}
