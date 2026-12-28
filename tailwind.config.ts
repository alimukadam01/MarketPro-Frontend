import type { Config } from "tailwindcss";

export default {
	darkMode: ["class"],
	content: [
		"./pages/**/*.{ts,tsx,jsx}",
		"./components/**/*.{ts,tsx,jsx}",
		"./app/**/*.{ts,tsx,jsx}",
		"./src/**/*.{ts,tsx,jsx}",
	],
	safelist: [
    // grid column counts you need. DataTable interpolates grid-cols-${n} from
    // the column count, and a value missing here is purged silently with no
    // build error - the table just loses its grid. Purchases is at 12.
    ...Array.from({ length: 16 }, (_, i) => `grid-cols-${i + 1}`),
    // any other dynamic classes you rely on, e.g. custom borders
	// Sales invoice listing: 13 tracks. Fixed widths for S.no, the invoice
	// number, the customer, both dates and the three small numeric columns, so
	// the five money columns divide what is left. Kept in step with
	// COLS_CONFIG in src/pages/Sales.tsx.
	"grid-cols-[48px_120px_240px_1fr_1fr_88px_88px_72px_88px_84px_1fr_1fr_1fr]",
	// Purchase invoice listing: 13 tracks. Kept in step
	// with COLS_CONFIG in src/pages/Purchases.tsx.
	"grid-cols-[48px_120px_240px_96px_1fr_1fr_96px_96px_56px_80px_1fr_1fr_1fr]",
	"grid-cols-[48px_240px_1fr_1fr_1fr_1fr_1fr_1fr_1fr_1fr]",
	"grid-cols-[48px_240px_1fr_1fr_1fr_1fr_1fr_1fr_1fr]",
	// Returned items listing: 10 tracks (fix plan 6.3). Kept in step with
	// COLS_CONFIG in src/pages/ReturnedItems.tsx.
	"grid-cols-[48px_120px_1fr_240px_72px_96px_96px_1fr_1fr_1fr]",
	// Inventory listing: 8 tracks (On Hand and Reserved dropped), the last
	// being "Counted". Kept in step with colsConfig in
	// src/pages/InventoryOverview.tsx.
	"grid-cols-[48px_512px_1fr_1fr_1fr_1fr_1fr_1fr]",
	"grid-cols-[48px_512px_1fr]",
	// Cost history (Update Inventory Item, Inventory side panel): 7 tracks. Kept in
	// step with COLS_CONFIG in src/components/ui/cost-history.jsx.
	"grid-cols-[48px_120px_minmax(0,1.4fr)_minmax(0,1.2fr)_88px_72px_88px]",
	// Stock counts dialog (Update Inventory Item): S.no, Counted at, Counted,
	// Saved by, Saved on (the delete icon sits outside the row). Kept in step
	// with COLS_CONFIG in src/components/inventory/count-history-dialog.tsx.
	"grid-cols-[48px_150px_80px_minmax(0,1fr)_96px]",
	// Transfer details dialog (Transfers): S.no, Product, Quantity, Unit. Kept
	// in step with COLS_CONFIG in src/components/inventory/transfer-detail-dialog.tsx.
	"grid-cols-[48px_minmax(0,1fr)_96px_80px]",
	// Worker rates (Update Job): S.no, Worker, Rate, From (the delete
	// icon sits outside the row). Kept in step with RATE_COLS in src/pages/JobForm.tsx.
	"grid-cols-[48px_minmax(0,1fr)_128px_160px]",
	"grid-cols-[48px_1fr_1fr_1fr_1fr_512px]",
	// Service invoices listing: S.no and nine columns. Kept in step with
	// COLS_CONFIG in src/pages/ServiceInvoices.tsx.
	"grid-cols-[48px_1fr_1fr_1fr_1fr_1fr_1fr_1fr_1fr_1fr]",
    "border-2",
    "border-2",
    "border-border",
    "hover:bg-muted/20",
	"bg-green-100 text-green-700",
	"bg-yellow-100 text-yellow-700",
	"bg-red-100 text-red-700",
	"bg-gray-100 text-gray-700"
  ],
	prefix: "",
	theme: {
		container: {
			center: true,
			padding: '2rem',
			screens: {
				'2xl': '1400px'
			}
		},
		extend: {
			colors: {
				border: 'hsl(var(--border))',
				input: 'hsl(var(--input))',
				ring: 'hsl(var(--ring))',
				background: 'hsl(var(--background))',
				foreground: 'hsl(var(--foreground))',
				primary: {
					DEFAULT: 'hsl(var(--primary))',
					foreground: 'hsl(var(--primary-foreground))'
				},
				secondary: {
					DEFAULT: 'hsl(var(--secondary))',
					foreground: 'hsl(var(--secondary-foreground))'
				},
				destructive: {
					DEFAULT: 'hsl(var(--destructive))',
					foreground: 'hsl(var(--destructive-foreground))'
				},
				muted: {
					DEFAULT: 'hsl(var(--muted))',
					foreground: 'hsl(var(--muted-foreground))'
				},
				accent: {
					DEFAULT: 'hsl(var(--accent))',
					foreground: 'hsl(var(--accent-foreground))'
				},
				popover: {
					DEFAULT: 'hsl(var(--popover))',
					foreground: 'hsl(var(--popover-foreground))'
				},
				card: {
					DEFAULT: 'hsl(var(--card))',
					foreground: 'hsl(var(--card-foreground))'
				},
				success: {
					DEFAULT: 'hsl(var(--success))',
					foreground: 'hsl(var(--success-foreground))'
				},
				warning: {
					DEFAULT: 'hsl(var(--warning))',
					foreground: 'hsl(var(--warning-foreground))'
				},
				info: {
					DEFAULT: 'hsl(var(--info))',
					foreground: 'hsl(var(--info-foreground))'
				},
				sidebar: {
					DEFAULT: 'hsl(var(--sidebar-background))',
					foreground: 'hsl(var(--sidebar-foreground))',
					primary: 'hsl(var(--sidebar-primary))',
					'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
					accent: 'hsl(var(--sidebar-accent))',
					'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
					border: 'hsl(var(--sidebar-border))',
					ring: 'hsl(var(--sidebar-ring))'
				}
			},
			borderRadius: {
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			keyframes: {
				'accordion-down': {
					from: {
						height: '0'
					},
					to: {
						height: 'var(--radix-accordion-content-height)'
					}
				},
				'accordion-up': {
					from: {
						height: 'var(--radix-accordion-content-height)'
					},
					to: {
						height: '0'
					}
				},
				'marquee': {
					'0%, 15%': {
						transform: 'translateX(0)'
					},
					'85%, 100%': {
						transform: 'translateX(var(--marquee-shift, 0px))'
					}
				},
				// Skeleton placeholders. The sweep moves the BACKGROUND rather
				// than a child element, so Skeleton stays a single div that
				// cn() can restyle - a translating inner element would need a
				// wrapper and would break every `className` a caller passes.
				'shimmer': {
					'0%': {
						backgroundPosition: '140% 0'
					},
					'100%': {
						backgroundPosition: '-40% 0'
					}
				}
			},
			animation: {
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out',
				'marquee': 'marquee 6s ease-in-out infinite alternate',
				// 700ms delay, and `backwards` so the delay renders the 0% keyframe
				// instead of the unanimated default - without it the sweep would snap
				// from position 0% to 140% the moment it started. Both live in the
				// shorthand rather than as fill-mode-*/[animation-delay:] utilities
				// because those are longhands in the same layer as this shorthand, so
				// which one wins depends on stylesheet order. Keep the delay in step
				// with SKELETON_ANIMATION_DELAY_MS in src/components/ui/skeleton.tsx.
				'shimmer': 'shimmer 2.2s ease-in-out 700ms infinite alternate backwards'
			}
		}
	},
	plugins: [require("tailwindcss-animate")],
} satisfies Config;
