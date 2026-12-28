import fontUrl from "@/assets/fonts/Lateef-Regular.ttf?url"

/**
 * Urdu terms (owner, 2026-12-28): the invoice prints English on the left
 * half and Urdu on the right; one alone takes the full width.
 *
 * The Urdu is real text in Lateef (SIL, OFL, src/assets/fonts). Lateef is the
 * one free font react-pdf lays out without losing letters: tested against
 * Noto Naskh Arabic, Noto Sans Arabic, Mirza and Amiri (letters dropped),
 * Scheherazade New and Gulzar (won't load) and Noto Nastaliq Urdu (runs out of
 * memory) - see docs/CONTEXT-LOG.md 2026-12-28. The same font shows in the
 * Urdu text boxes, so what is typed looks like what prints.
 */

export const URDU_FONT_FAMILY = "Lateef"
export const URDU_FONT_URL = fontUrl
export const URDU_TERMS_HEADING = "شرائط و ضوابط"

/**
 * Right-to-left mark: starts a line as Urdu, so a leading "1." stays on the
 * right instead of jumping to the far end.
 */
export const RLM = "\u200F"

/** The terms' lines with something on them: one entry per term. */
export const termLines = (text: string) =>
  (text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean)

let fontReady: Promise<void> | null = null

/** Loads the Urdu font once for the page's Urdu text boxes. */
export const loadUrduFont = () => {
  if (!fontReady) {
    fontReady = (async () => {
      const face = new FontFace(URDU_FONT_FAMILY, `url(${fontUrl})`)
      await face.load()
      document.fonts.add(face)
    })().catch((error) => {
      fontReady = null
      throw error
    })
  }
  return fontReady
}
