# Design System Specification — Persuratan Subdit 5 (3-Zone Enterprise GovTech Dashboard)

Extracted from visual reference (`media_1796711510061_1d1b3ddc.jpg`) and adapted to Kementerian Perhubungan • Direktorat Jenderal Perhubungan Udara visual standards.

---

## 1. Visual Tokens & Palette

| Token | Hex / Value | Usage |
|---|---|---|
| Sidebar Surface | `#0f172a` (`bg-slate-900`) | Left collapsible navigation rail (`w-[240px]` expanded / `w-[72px]` collapsed) |
| Sidebar Border | `#1e293b` (`border-slate-800`) | Hairline right divider & group separators (`border-slate-800/80`) |
| Sidebar Text (Default) | `#cbd5e1` (`text-slate-300`) | Inactive nav items, group headings (`text-slate-400`) |
| Sidebar Text (Active) | `#ffffff` (`bg-slate-800/90 text-white`) | Active navigation highlight pill |
| Primary Brand Accent | `#1d4ed8` (`bg-blue-700` / `hover:bg-blue-800`) | Primary CTA buttons, active focus accents, report selection checks |
| Canvas Background | `#f8fafc` (`bg-[#f8fafc]`) | Subtle enterprise workspace backdrop |
| Card Surface | `#ffffff` (`bg-white`) | Main workspace panels, top action bar, KPI secondary card |
| Card Hairline Border | `rgba(226, 232, 240, 0.8)` (`border-slate-200/80`) | Crisp non-heavy borders instead of blurred drop shadows |
| Dark Highlight KPI Card | `#0f172a` (`bg-slate-900 text-white`) | Primary completeness / active metric card in Right Rail |
| Light Secondary KPI Card | `#f8fafc` (`bg-slate-50 border-slate-200`) | Pending items metric card in Right Rail |
| Status — Emerald | `bg-emerald-50 text-emerald-800 border-emerald-200` | Dokumen Lengkap (WCAG AA >= 4.5:1) |
| Status — Amber | `bg-amber-50 text-amber-800 border-amber-200` | Menunggu Surat Direktur |
| Status — Rose | `bg-rose-50 text-rose-800 border-rose-200` | Belum Ada Berkas / Pending |

---

## 2. Typography (SRIKANDI-Style Poppins Standard)

- **Body & UI Sans (`--font-sans`):** `'Poppins', -apple-system, BlinkMacSystemFont, sans-serif` (`letter-spacing: 0`)
- **Tabular Numbers / Dates / Letter Numbers (`.font-data-tabular`):** `'Poppins', -apple-system, BlinkMacSystemFont, sans-serif` (`font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1;`)
- **Exceptions:** Sidebar Brand Header (`.font-brand-arial`, `Arial, Helvetica, sans-serif`) and IATA Map Marker Capsules (`--font-mono`: `'JetBrains Mono', ui-monospace, SFMono-Regular, monospace`, `font-bold`)
- **Panel Titles & Table `<th>`:** `font-sans font-semibold text-slate-800` / `text-[11px] font-semibold uppercase tracking-wide text-slate-600`
- **Micro Labels:** `text-[11px] font-semibold tracking-wider text-slate-600 uppercase`
- **KPI Metric Values & Counters:** `font-sans font-data-tabular font-semibold tabular-nums`

---

## 3. 3-Zone SaaS Layout Architecture

1. **Zone 1 — Left Collapsible Sidebar (`#appSidebar`)**
   - Desktop: fixed/sticky rail `w-[240px]`, collapses to `w-[72px]` via circular edge toggle button (`-right-3 top-6 w-6 h-6 rounded-full bg-white border border-slate-300 text-slate-700`).
   - Mobile (`< 1024px`): off-canvas slide-over drawer (`-translate-x-full` -> `translate-x-0`) with backdrop overlay (`#sidebarBackdrop`).
   - Brand header (`Subdit 5 • Hubud`), 3 navigation groups separated by `border-slate-800/80`, and footer connection/pending status bar.

2. **Zone 2 — Top Action Bar (`h-16 bg-white border-b border-slate-200 sticky top-0 z-30`)**
   - Left: mobile drawer hamburger (`lg:hidden min-h-[44px] min-w-[44px]`), context selector dropdown (`Semua Data 2026` / `Bulan Berjalan`), and unified responsive search input (`Ctrl+K`).
   - Right: crisp solid primary CTA (`+ CATAT SURAT KELUAR` / `+ CATAT BA JASA TERKAIT`, `min-h-[44px]`, dynamically synced with active workspace).

3. **Zone 3 — Main Asymmetric 2-Column Workspace (`grid-cols-1 lg:grid-cols-12 gap-6`)**
   - **Left Primary Column (`lg:col-span-8 space-y-6`):**
     - Top Panel: Main Table (`Surat Keluar 2026` or `BA Jasa Terkait`) with `LIHAT SEMUA / FILTER` toggle button revealing multi-parameter filters, rounded index badges (`rounded-md px-2 py-0.5 font-mono text-xs font-semibold` in slate/blue/emerald tints), clean hairline rows, and full Pagination Footer (`5, 10, 25, 50, 100, Semua`).
     - Bottom Panel: **Antrean Berkas Pending** (up to 5 recent incomplete items with bold date block `08 / Des`, subject/PT + number, status sub-label, and quick `Kelola` button).
   - **Right Rail (`lg:col-span-4 space-y-6`):**
     - Top Block (**Report / Ringkasan KPI**): Dark Highlight KPI Card + Light Secondary KPI Card + full-width `EXPORT AS PDF / CETAK REPORT` button (`min-h-[44px]`).
     - Bottom Block (**Dokumen Terbaru**): 4–5 latest uploaded PDFs with PDF icon, truncated file/number label, `Buka` link button, and bottom `LIHAT SEMUA BERKAS` button.

---

## 4. Accessibility & Print Standards

- All interactive buttons, pagination controls, selects, and checkboxes enforce `min-h-[44px]` touch targets.
- `@media print` uses `@page { size: A4 portrait; margin: 12mm 15mm; }`, `#000000` text on `#ffffff` background, solid `border-black` 3-column table (`No.`, `Nama Bandara`, `Nama Badan Usaha`), and renders `./assets/kop-surat.jpeg` uncropped at full width.
