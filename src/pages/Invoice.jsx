import { useState, useEffect } from "react";
import { Document, Font, Image, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { getInvoicePDFData } from "../../services/api";
import { formatDate, formatLineDiscount, isHexColor, tintOf } from "../../services/utils"
import {
  RLM, termLines, URDU_FONT_FAMILY, URDU_FONT_URL, URDU_TERMS_HEADING,
} from "@/lib/urdu-terms"

// Urdu terms print as real text in Lateef (lib/urdu-terms says why that font).
Font.register({ family: URDU_FONT_FAMILY, src: URDU_FONT_URL })

/* MarketPro theme, resolved from the HSL tokens in index.css */
const COLORS = {
  primary: "#7C3AED",      // --primary
  primarySoft: "#F5F3FF",  // violet tint for the table head
  text: "#030712",         // --foreground
  muted: "#6B7280",        // --muted-foreground
  border: "#E5E7EB",       // --border
  wordmark: "#9CA3AF",     // ghosted, but dark enough to actually read
};

/* The business's own colour (invoice.branding, plans/invoice-personalization.md).
   No colour, or MarketPro's own, keeps the theme above exactly; any other gets
   a light tint worked out from it. Only accents change: the business name, the
   rule, the table head and the NET AMOUNT row. */
const themeFor = (brandColor) => {
  if (!isHexColor(brandColor) || brandColor.toUpperCase() === COLORS.primary) {
    return { primary: COLORS.primary, soft: COLORS.primarySoft }
  }
  return { primary: brandColor, soft: tintOf(brandColor) }
}

const money = (amount) => `PKR ${Number(amount || 0).toLocaleString()}`;

const styles = StyleSheet.create({
  page: {
    paddingTop: 40,
    // room for the two-line footer
    paddingBottom: 72,
    paddingHorizontal: 40,
    fontSize: 9,
    fontFamily: "Helvetica",
    color: COLORS.text,
  },

  /* ---------- HEADER ---------- */
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  businessName: {
    fontSize: 17,
    fontFamily: "Helvetica-Bold",
    color: COLORS.primary,
    marginBottom: 4,
  },
  headerLeft: {
    width: "62%",
  },
  // No lineHeight anywhere on a Text: this version of react-pdf reserves two
  // line boxes for any Text that sets one, leaving a blank line under it.
  businessMeta: {
    color: COLORS.muted,
  },
  invoiceWord: {
    fontSize: 22,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 4,
    color: COLORS.wordmark,
    textAlign: "right",
  },
  rule: {
    height: 2,
    backgroundColor: COLORS.primary,
    marginTop: 14,
    marginBottom: 18,
  },

  /* ---------- BILL TO / META ---------- */
  columns: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 22,
  },
  label: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 1.2,
    color: COLORS.muted,
    marginBottom: 5,
  },
  partyName: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    marginBottom: 3,
  },
  billedTo: {
    width: "58%",
  },
  partyMeta: {
    color: COLORS.muted,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: 3,
  },
  metaLabel: {
    color: COLORS.muted,
    marginRight: 10,
  },
  metaValue: {
    fontFamily: "Helvetica-Bold",
    width: 90,
    textAlign: "right",
  },

  /* ---------- TABLE ---------- */
  tableHead: {
    flexDirection: "row",
    backgroundColor: COLORS.primarySoft,
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  headCell: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 1.2,
    color: COLORS.primary,
  },
  row: {
    flexDirection: "row",
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderBottom: `0.5 solid ${COLORS.border}`,
  },
  colSno: { width: "6%", color: COLORS.muted },
  colItem: { width: "48%", paddingRight: 8 },
  // Narrower when a Disc. column is printed: only when some line has one.
  colItemWithDisc: { width: "38%", paddingRight: 8 },
  colDisc: { width: "10%", textAlign: "right" },
  colQty: { width: "10%", textAlign: "right" },
  colRate: { width: "16%", textAlign: "right" },
  colAmount: { width: "20%", textAlign: "right" },
  variant: {
    color: COLORS.muted,
    fontSize: 8,
    marginTop: 2,
  },

  /* ---------- TOTALS ---------- */
  totals: {
    marginTop: 18,
    marginLeft: "auto",
    width: "48%",
  },
  // Every totals row carries the same horizontal padding as the tinted net
  // row, so all labels share a left edge and all amounts share a right one.
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  totalLabel: { color: COLORS.muted },
  netRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginTop: 8,
    paddingTop: 9,
    paddingBottom: 9,
    paddingHorizontal: 10,
    backgroundColor: COLORS.primarySoft,
  },
  netLabel: {
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 1,
    color: COLORS.primary,
  },
  netValue: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    color: COLORS.primary,
  },
  dueRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  dueLabel: { fontFamily: "Helvetica-Bold" },
  // How Amount Paid came in (paid_by): small rows tucked under it.
  paidByRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingLeft: 18,
    paddingRight: 10,
    paddingVertical: 1,
    fontSize: 8,
    color: COLORS.muted,
  },

  /* ---------- FOOTER ---------- */
  footer: {
    position: "absolute",
    bottom: 30,
    left: 40,
    right: 40,
    paddingTop: 10,
    borderTop: `0.5 solid ${COLORS.border}`,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.5,
    color: COLORS.muted,
  },
  footerLine: {
    marginBottom: 2,
  },

  /* ---------- BUSINESS BRANDING ---------- */
  // With a logo the left of the header is logo + details side by side.
  headerLeftWithLogo: {
    width: "78%",
    flexDirection: "row",
    alignItems: "flex-start",
  },
  // At most 120 x 48: a logo keeps its shape, never stretched, and a narrow
  // one takes only the width it needs.
  logo: {
    height: 48,
    maxWidth: 120,
    objectFit: "contain",
    objectPosition: "left",
    marginRight: 12,
  },
  headerDetails: {
    flex: 1,
  },
  // Pushed to the foot of the last page, just above the footer (owner,
  // 2026-12-29); the padding keeps it clear of the totals when the page is full.
  terms: {
    marginTop: "auto",
    paddingTop: 22,
  },
  termsText: {
    fontSize: 8,
    color: COLORS.muted,
  },
  // English on the left half, Urdu on the right (owner, 2026-12-28).
  termsColumns: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  termsHalf: {
    width: "48%",
  },
  termRow: {
    marginBottom: 2,
  },
  // Lateef runs small: 12pt sits beside the 8pt English.
  urduText: {
    fontFamily: URDU_FONT_FAMILY,
    fontSize: 12,
    color: COLORS.muted,
    textAlign: "right",
  },
  urduHeading: {
    fontFamily: URDU_FONT_FAMILY,
    fontSize: 11,
    color: COLORS.muted,
    textAlign: "right",
  },
});

/**
 * Renders the invoice PDF. Pass `invoice` when the page has already loaded the
 * data - the PDF is also generated programmatically for sharing, where an
 * internal fetch would not have resolved before the document renders.
 */
const Invoice = ({ token, invoice_id, invoice: invoiceProp = null }) => {
  const [fetched, setFetched] = useState(null)
  const invoice = invoiceProp || fetched

  useEffect(() => {
    const fetchInvoice = async () => {
      if (invoiceProp) return
      if (!token || !invoice_id) {
        return
      }

      try {
        const data = await getInvoicePDFData(token, invoice_id)
        setFetched(data)
      } catch (error) {
        console.log("Error fetching invoice details:", error)
      }
    }

    fetchInvoice()
  }, [token, invoice_id, invoiceProp])

  if (!invoice) {
    return <Document><Page size="A4" style={styles.page} /></Document>
  }

  const business = invoice.business || {}
  const customer = invoice.customer || {}
  const items = invoice.invoice_items || []
  // A Disc. column only when some line carries a discount; the line amount is
  // after it either way (line_total, sales/lines.py).
  const anyLineDiscount = items.some((item) => formatLineDiscount(item.discount))
  const itemCol = anyLineDiscount ? styles.colItemWithDisc : styles.colItem

  const paid = Number(invoice.amount_paid || 0)
  // How it was paid (owner, 2026-12-28); absent on older print data.
  const paidBy = Array.isArray(invoice.paid_by) ? invoice.paid_by : []
  const balance = Number(invoice.total || 0) - paid

  // Mirrors SalesInvoice.adjust_totals: both are worked out on sub_total -
  // the lines after their own discounts - and tax is NOT charged on the
  // figure after the invoice's discount; and
  // total = subtotal + tax - discount + extra charges. Kept in step so the
  // lines add up.
  //
  // The extra charges sit outside sub_total on purpose, which is what lets a
  // percentage tax be recomputed here from sub_total without taxing a
  // delivery fee.
  const modifierAmount = (entry) => {
    if (!entry || !entry.value) return 0
    return entry.type === "percentage"
      ? (Number(invoice.sub_total) || 0) * entry.value / 100
      : Number(entry.value)
  }

  const rate = (entry) =>
    entry?.type === "percentage" ? ` (${entry.value}%)` : ""

  const discountAmount = modifierAmount(invoice.discount)
  // The tax as adjust_totals worked it out (fix plan 5.1, 5.3): after the
  // discount on a new invoice, before it on an old one. Worked out here only
  // if the server has not sent it.
  const taxAmount = invoice.tax_total != null
    ? Number(invoice.tax_total)
    : modifierAmount(invoice.tax)

  // Printed one per line rather than as a single "Charges" figure: a customer
  // asked to pay a delivery fee should see that is what it is. The rows are
  // already cleaned and totalled server-side.
  const extraCharges = (invoice.extra_charges || []).filter(
    (charge) => charge && Number(charge.amount)
  )

  // The business's look; none of it touches a figure. An invoice without
  // `branding` prints in MarketPro's colours with no logo, numbers or terms.
  const branding = invoice.branding || {}
  const theme = themeFor(branding.brand_color)
  const logo = branding.show_logo !== false ? branding.logo_data : null
  const terms = (branding.terms || "").trim()
  const urdu = (branding.terms_ur || "").trim()
  // One row per term: English line i beside Urdu line i (blank lines skipped).
  const englishLines = termLines(terms)
  const urduLines = termLines(urdu)
  const termRows = urdu
    ? Array.from(
        { length: Math.max(englishLines.length, urduLines.length) },
        (_, i) => ({ english: englishLines[i] || "", urdu: urduLines[i] || "" }),
      )
    : []
  const contact = [business.address, business.phone].filter(Boolean).join("   ·   ")

  const businessDetails = (
    <>
      <Text style={[styles.businessName, { color: theme.primary }]}>{business.name}</Text>
      <Text style={styles.businessMeta}>{business.address}</Text>
      <Text style={styles.businessMeta}>{business.phone}</Text>
    </>
  )

  return (
    <Document>
      <Page size="A4" style={styles.page}>

        {/* Header */}
        <View style={styles.header} fixed>
          {logo ? (
            <View style={styles.headerLeftWithLogo}>
              <Image src={logo} style={styles.logo} />
              <View style={styles.headerDetails}>{businessDetails}</View>
            </View>
          ) : (
            <View style={styles.headerLeft}>{businessDetails}</View>
          )}
          <Text style={styles.invoiceWord}>INVOICE</Text>
        </View>
        <View style={[styles.rule, { backgroundColor: theme.primary }]} fixed />

        {/* Bill to + invoice meta */}
        <View style={styles.columns}>
          <View style={styles.billedTo}>
            <Text style={styles.label}>BILLED TO</Text>
            <Text style={styles.partyName}>{customer.name}</Text>
            {customer.phone ? (
              <Text style={styles.partyMeta}>{customer.phone}</Text>
            ) : null}
            {customer.email ? (
              <Text style={styles.partyMeta}>{customer.email}</Text>
            ) : null}
            {customer.address ? (
              <Text style={styles.partyMeta}>{customer.address}</Text>
            ) : null}
          </View>

          <View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Invoice No.</Text>
              <Text style={styles.metaValue}>
                {invoice.invoice_number || invoice.id}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Date</Text>
              <Text style={styles.metaValue}>
                {formatDate(invoice.date_issued || invoice.created_at)}
              </Text>
            </View>
          </View>
        </View>

        {/* Items. Head and rows sit in one View, so the fixed head repeats
            only on pages the table runs onto, never above terms that spill
            onto a page of their own. (Rows left at their old indent on
            purpose: their lines are unchanged.) */}
        <View>
        <View style={[styles.tableHead, { backgroundColor: theme.soft }]} fixed>
          <Text style={[styles.headCell, styles.colSno, { color: theme.primary }]}>#</Text>
          <Text style={[styles.headCell, itemCol, { color: theme.primary }]}>ITEM</Text>
          <Text style={[styles.headCell, styles.colQty, { color: theme.primary }]}>QTY</Text>
          <Text style={[styles.headCell, styles.colRate, { color: theme.primary }]}>RATE</Text>
          {anyLineDiscount ? <Text style={[styles.headCell, styles.colDisc, { color: theme.primary }]}>DISC.</Text> : null}
          <Text style={[styles.headCell, styles.colAmount, { color: theme.primary }]}>AMOUNT</Text>
        </View>

        {items.map((item, index) => (
          <View style={styles.row} key={index} wrap={false}>
            <Text style={styles.colSno}>{index + 1}</Text>
            <View style={itemCol}>
              <Text>{item.product?.base?.name}</Text>
              {/* "default" is the placeholder name for a variant-less
                  product — printing it under every line is just noise. */}
              {item.product?.name && item.product.name !== "default" ? (
                <Text style={styles.variant}>{item.product.name}</Text>
              ) : null}
              {/* The product's extra fields: "Colour code: 5674". */}
              {(item.extra_fields_display || []).map((row, n) => (
                <Text key={n} style={styles.variant}>{row.label}: {row.value}</Text>
              ))}
            </View>
            <Text style={styles.colQty}>{item.net_quantity}</Text>
            <Text style={styles.colRate}>{money(item.unit_price)}</Text>
            {anyLineDiscount ? (
              <Text style={styles.colDisc}>{formatLineDiscount(item.discount)}</Text>
            ) : null}
            <Text style={styles.colAmount}>
              {money(item.line_total ?? item.unit_price * item.net_quantity)}
            </Text>
          </View>
        ))}
        </View>

        {/* Totals */}
        <View style={styles.totals} wrap={false}>
          {discountAmount > 0 ? (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>
                Discount{rate(invoice.discount)}
              </Text>
              <Text>- {money(discountAmount)}</Text>
            </View>
          ) : null}

          {taxAmount > 0 ? (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Tax{rate(invoice.tax)}</Text>
              <Text>{money(taxAmount)}</Text>
            </View>
          ) : null}

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Subtotal</Text>
            <Text>{money(invoice.sub_total)}</Text>
          </View>

          {extraCharges.map((charge, index) => (
            <View style={styles.totalRow} key={`${charge.label}-${index}`}>
              <Text style={styles.totalLabel}>{charge.label}</Text>
              <Text>{money(charge.amount)}</Text>
            </View>
          ))}

          <View style={[styles.netRow, { backgroundColor: theme.soft }]}>
            <Text style={[styles.netLabel, { color: theme.primary }]}>NET AMOUNT</Text>
            <Text style={[styles.netValue, { color: theme.primary }]}>{money(invoice.total)}</Text>
          </View>

          {paid > 0 ? (
            <View style={styles.dueRow}>
              <Text style={styles.totalLabel}>Amount Paid</Text>
              <Text>{money(paid)}</Text>
            </View>
          ) : null}

          {paid > 0
            ? paidBy.map((row, index) => (
                <View style={styles.paidByRow} key={`${row.label}-${index}`}>
                  <Text>{row.label}</Text>
                  <Text>{money(row.amount)}</Text>
                </View>
              ))
            : null}

          {balance > 0 ? (
            <View style={styles.dueRow}>
              <Text style={styles.dueLabel}>Balance Due</Text>
              <Text style={styles.dueLabel}>{money(balance)}</Text>
            </View>
          ) : null}
        </View>

        {/* Terms: once, at the foot of the last page, just above the footer
            (owner, 2026-12-29). Terms longer than the room left under the
            totals start there and run on to the next page, breaking only
            between terms (owner, 2026-12-28). With Urdu, each
            term is a row: English on the left, its Urdu on the right, so the
            two stay side by side across a page break. */}
        {urdu ? (
          <View style={styles.terms}>
            {termRows.map((row, index) => {
              const english = row.english ? (
                <Text style={styles.termsText}>{row.english}</Text>
              ) : null
              const urduLine = row.urdu ? (
                <Text style={styles.urduText}>{RLM}{row.urdu}</Text>
              ) : null
              const line = terms ? (
                <View style={styles.termsColumns}>
                  <View style={styles.termsHalf}>{english}</View>
                  <View style={styles.termsHalf}>{urduLine}</View>
                </View>
              ) : urduLine
              const urduHeading = (
                <Text style={styles.urduHeading}>{RLM}{URDU_TERMS_HEADING}</Text>
              )
              // The headings never sit alone at the foot of a page: they
              // travel with the first term.
              return (
                <View key={index} style={styles.termRow} wrap={false}>
                  {index === 0 ? (
                    terms ? (
                      <View style={styles.termsColumns}>
                        <View style={styles.termsHalf}>
                          <Text style={styles.label}>TERMS & CONDITIONS</Text>
                        </View>
                        <View style={styles.termsHalf}>{urduHeading}</View>
                      </View>
                    ) : urduHeading
                  ) : null}
                  {line}
                </View>
              )
            })}
          </View>
        ) : terms ? (
          <View style={styles.terms}>
            <Text style={styles.label} minPresenceAhead={24}>TERMS & CONDITIONS</Text>
            <Text style={styles.termsText}>{terms}</Text>
          </View>
        ) : null}

        {/* Footer */}
        <View style={styles.footer} fixed>
          <View>
            {contact ? <Text style={styles.footerLine}>{contact}</Text> : null}
            <Text>Generated by Market Pro</Text>
          </View>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  )
};

export default Invoice;
