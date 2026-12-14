---
name: VaultShard
description: Daylight-precision distributed cloud storage ledger and fault-tolerant telemetry console.
colors:
  primary: "#1d4ed8"
  primary-hover: "#1e40af"
  primary-soft: "#eff6ff"
  canvas: "#f5f7fa"
  rail: "#eceff4"
  surface: "#ffffff"
  surface-subtle: "#f8fafc"
  border-hairline: "#dce1ea"
  border-strong: "#c5cdd9"
  ink-primary: "#0f172a"
  ink-secondary: "#334155"
  ink-muted: "#526075"
  ok: "#0f766e"
  ok-bg: "#f0fdfa"
  ok-border: "#99f6e4"
  warn: "#92400e"
  warn-bg: "#fffbeb"
  warn-border: "#fde68a"
  crit: "#b91c1c"
  crit-bg: "#fef2f2"
  crit-border: "#fecaca"
  selection-bg: "#dbeafe"
  scrollbar-thumb: "#cbd5e1"
  scrollbar-thumb-hover: "#94a3b8"
typography:
  headline:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.025em"
  wordmark:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.025em"
  metric:
    fontFamily: "Geist Mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
    fontFeature: "tnum"
  title:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.4286
  nav:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "13.5px"
    fontWeight: 500
    lineHeight: 1.4
  body:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.3333
  label:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.3333
  mono-micro:
    fontFamily: "Geist Mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.35
    fontFeature: "tnum"
rounded:
  xs: "2px"
  sm: "4px"
  md: "6px"
  full: "9999px"
spacing:
  px: "1px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "6px 10px"
  button-warning:
    backgroundColor: "{colors.warn-bg}"
    textColor: "{colors.warn}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
  button-danger:
    backgroundColor: "{colors.crit-bg}"
    textColor: "{colors.crit}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
  badge-ok:
    backgroundColor: "{colors.ok-bg}"
    textColor: "{colors.ok}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  badge-warn:
    backgroundColor: "{colors.warn-bg}"
    textColor: "{colors.warn}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  badge-crit:
    backgroundColor: "{colors.crit-bg}"
    textColor: "{colors.crit}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  badge-neutral:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  panel-ledger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "16px"
  input-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
  nav-rail:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.ink-secondary}"
    width: "228px"
  nav-item-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    typography: "{typography.nav}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  topbar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-primary}"
    height: "52px"
    padding: "0 24px"
---

# Design System: VaultShard

## Overview

**Creative North Star: "The Daylight Infrastructure Rack Ledger"**

VaultShard is built as a daylight-precision operational ledger rather than a decorative SaaS dashboard. Every screen foregrounds verifiable storage truth—chunk sizes, SHA-256 checksums, weighted node scores, cross-provider replica placement, and real transfer latencies—through dense hairline tables, crisp white work planes, and cool slate navigation rails.

Rather than dark-purple hero gradients, floating drop shadows, or marketing chrome, depth and hierarchy come from stepping between four flat alabaster-to-white planes separated by 1px hairline borders. Interactive cobalt signal blue is rationed strictly for active selection and primary actions so that healthy emerald, warning amber, and fault crimson read immediately across rack telemetry.

**Key Characteristics:**
- Daylight alabaster slate canvas (`#f5f7fa`) paired with pure white ledger planes (`#ffffff`) and 1px hairline rules (`#dce1ea`)
- Single cobalt accent (`#1d4ed8`) reserved for active navigation, selected node slots, progress fills, and primary triggers
- Semantic node and replica health encoded simultaneously by dot indicator, tinted badge surface, border, and explicit state label
- Paired `Geist` UI typography and `Geist Mono` tabular telemetry across all digests, node identifiers, byte footprints, and scores
- Compact operational shell anchored by a fixed 228px left rail and 52px top status bar across all authenticated and demo views

## Colors

A daylight neutral hierarchy anchored by cool slate surfaces and high-contrast carbon ink, punctuated by one interactive cobalt signal and three high-contrast operational health states.

### Primary
- **Cobalt Signal** (`#1d4ed8`, `--accent`): Active left-rail navigation text, active tab underlines, primary action triggers (`Audit & Heal`, form submits, share issuance), active topology slot ring, healthy node capacity bar fills, upload chart bars, and global keyboard focus outlines (`2px solid`).
- **Cobalt Deep** (`#1e40af`, `--accent-hover`): Hover state fill for solid primary action buttons.
- **Cobalt Mist** (`#eff6ff`, `--accent-soft`): Active topology slot fill tint (at 55% opacity), active file row tint, active version badge background, and upload dropzone drag-over surface.

### Semantic Health
- **Verified Emerald** (`#0f766e`, `--ok`), **Emerald Tint** (`#f0fdfa`, `--ok-bg`), **Emerald Rule** (`#99f6e4`, `--ok-border`): Healthy nodes, active replicas, verified SHA-256 confirmation banners, online recovery buttons, download latency bars, and healthy topology trunk paths.
- **Replicated Amber** (`#92400e`, `--warn`), **Amber Tint** (`#fffbeb`, `--warn-bg`), **Amber Rule** (`#fde68a`, `--warn-border`): Under-replicated, recovering, and degraded badges, bit-rot injection triggers, recovery operation bars, and partial-cluster topbar warnings. Note: `--warn` shifted from `#b45309` in the initial surface brief to `#92400e` in shipped CSS for 6.84:1 contrast against `#fffbeb`.
- **Fault Crimson** (`#b91c1c`, `--crit`), **Crimson Tint** (`#fef2f2`, `--crit-bg`), **Crimson Rule** (`#fecaca`, `--crit-border`): Offline nodes, corrupted SHA-256 replicas, revoked share links, node shutdown buttons, destructive delete/revoke controls, and error banners.

### Neutral
- **Alabaster Canvas** (`#f5f7fa`, `--bg-canvas`): Global page viewport background behind main workspace containers and standalone `/s/[token]` share views.
- **Rack Rail Slate** (`#eceff4`, `--bg-rail`): Left navigation rail surface, capacity bar tracks, inline role/password tags, and table header fill (at 65% opacity).
- **Ledger White** (`#ffffff`, `--bg-surface`): Primary panels, KPI cells, tables, drawers, form controls, and active navigation tile.
- **Mist Plane** (`#f8fafc`, `--bg-subtle`): Secondary inspector panes, upload dropzone resting interior, chunk detail blocks, table row hover background, and Prometheus `<pre>` feed surface.
- **Hairline Rule** (`#dce1ea`, `--border-hairline`): Default 1px structural divider for panels, rail/header edges, table rows, and `1px` grid gaps.
- **Strong Rule** (`#c5cdd9`, `--border-strong`): Resting dashed dropzone stroke, orchestrator badge frame, and secondary button hover border.
- **Carbon Ink** (`#0f172a`, `--ink-primary`): Primary headings, KPI values, filenames, active control labels, and selected text.
- **Slate Ink** (`#334155`, `--ink-secondary`): Section subtitles, navigation labels, table values, and event descriptions.
- **Muted Telemetry Slate** (`#526075`, `--ink-muted`): Definition-list keys, timestamps, checksum metadata, and placeholder/empty states.
- **Browser Chrome Accents** (`#dbeafe`, `#cbd5e1`, `#94a3b8`): Text selection highlight (`#dbeafe`), custom 7px scrollbar thumb and SVG chart/trunk neutral connectors (`#cbd5e1`), and scrollbar thumb hover (`#94a3b8`).

### Named Rules
**The Cobalt Signal Rule.** Primary Cobalt (`--accent`) is reserved strictly for active navigation selection, active tab underlines, primary action triggers (`Audit & Heal`, form submits), upload progress, and healthy capacity bars; never use it as decorative fill.

**The Fault-First Semantic Rule.** Health states never rely on color alone: every status badge and node indicator pairs a 6px circular dot, tinted background + 1px border (`--ok-*`, `--warn-*`, `--crit-*`), and an explicit state label (`Healthy`, `Under-Replicated`, `Corrupted`, `Offline`, `Orphaned`).

**The Surface-Tinted Hairline Rule.** Depth comes from stepping between Canvas (`--bg-canvas`), Rail (`--bg-rail`), Ledger White (`--bg-surface`), and Mist Plane (`--bg-subtle`) separated by 1px `--border-hairline` dividers rather than drop shadows.

## Typography

**Display / Heading Font:** `Geist` (`var(--font-geist-sans)`, fallback `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`)
**Body Font:** `Geist` (`var(--font-geist-sans)`, fallback `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`)
**Label / Mono Font:** `Geist Mono` (`var(--font-geist-mono)`, fallback `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`)

**Character:** Compact daylight engineering typography where tight geometric `Geist` headings frame dense 12px operational tables and `Geist Mono` locks every SHA-256 hash, node ID, latency, and allocation score onto fixed tabular widths.

### Hierarchy
- **Headline** (`600` weight, `17px` desktop / `14.5px` below `640px`, `-0.025em` tracking): Top operational bar view titles (`<h1>`) across all console routes; pairs with the `15px` (`600` weight, `-0.025em` tracking) `VaultShard` wordmark.
- **Metric / KPI** (`600` weight, `20px` / `1.25rem` on Overview and `18px` / `1.125rem` on Analytics, `1.4` line-height, `Geist Mono` with `tabular-nums`): Primary ledger figures in the hairline KPI strips (`Logical Data Stored`, `Physical Replicated Storage`, `Chunk Integrity Rate`, `Mean Download Latency`).
- **Title** (`600` weight, `14px` / `0.875rem`, `1.4286` line-height): Section headings (`<h2>`) for `Distributed Storage Topology`, `Chunked File Ingest`, `Recent Distributed Objects`, `Cluster Event Log`, inspector drawers, and share cards.
- **Navigation** (`500` weight, `13.5px`, `1.4` line-height): Left rail route links (`Cluster Overview`, `Files & Shares`, `Fault Lab`, `Analytics`, `Account`), with dropzone prompt copy at `13px`.
- **Body** (`400`–`500` weight, `12px` / `0.75rem`, `1.3333` line-height, `1.625` relaxed leading in event log prose): Section descriptions, table rows, alert banners, form inputs, and operational messages.
- **Label** (`500` weight, `12px` / `0.75rem`, `1.3333` line-height): Button labels, table column headers, status badges, and form field labels.
- **Monospace Micro-Data** (`500`–`600` weight, `10.5px`–`11.5px`, `Geist Mono` with `tabular-nums`): Node IDs (`node-iad1`), SHA-256 hex digests, chunk offsets, `v1` version markers, HTTP `GET` badges, Prometheus exposition (`11px`, `1.625` leading), and SVG chart data labels (`8.5px`).

### Named Rules
**The Earned Monospace Rule.** `Geist Mono` is used exclusively for machine identifiers (`node-iad1`), SHA-256 digests, file versions (`v1`), counts (`4/4`), metrics, HTTP verbs (`GET`), and Prometheus exposition—never as decorative styling on prose headings or action labels.

**The Tabular Telemetry Rule.** Every monospace element, inline code snippet, preformatted feed, and numeric readout enforces `font-variant-numeric: tabular-nums` in `globals.css` so live counters, latencies, byte footprints, and 4-decimal scores align vertically without horizontal jitter.

## Layout

VaultShard operates inside a fixed-rail console shell:
- **Left Navigation Rail:** Sticky `228px` width (`#eceff4`) at `1024px` and above, bounded by a `1px` `--border-hairline` right border. Houses the `52px` brand header, primary navigation (`8px` vertical / `12px` horizontal item padding), live `Storage Nodes` quick-readout inset list, and `Prometheus /api/metrics` link. Below `1024px`, it slides in as a fixed drawer (`200ms` transform) over a `rgba(15, 23, 42, 0.25)` scrim.
- **Top Operational Bar:** `52px` height (`#ffffff`) with `12px` mobile / `16px` tablet-small / `24px` desktop horizontal padding and a `1px` `--border-hairline` bottom border. Progressively surfaces controls across breakpoints: mobile menu toggle (`<1024px`), view heading + `Nodes Online` badge (text label hidden `<640px`), `Target R=2/3/4` selector (`>=1280px`), session badge (`>=768px`), `Upload File` trigger (`>=640px`), `Refresh`, and primary `Audit & Heal` trigger (`Heal` `<640px`).
- **Workspace Canvas & Rhythm:** Main content wraps inside `max-width: 1440px` centered with `16px` padding (`24px` at `>=1024px`) and consistent `20px` vertical and grid gap rhythm.
- **Ledger Grid Patterns:**
  - Overview KPI strip: `1` column -> `2` columns (`>=640px`) -> `4` columns (`>=1024px`) separated by `1px` `--border-hairline` grid gaps.
  - Analytics summary strip: `1` column -> `3` columns (`>=640px`) separated by `1px` grid gaps.
  - Topology Map: `12`-column asymmetric split at `>=1280px` (`8` columns for the orchestrator trunk + `2x2` hairline node matrix, `4` columns for the selected node score inspector).
  - Overview lower split: `12`-column asymmetric split at `>=1280px` (`7` columns for chunked upload + recent objects table, `5` columns for the `540px`-max-height cluster event log).
  - Files explorer split: full-width table expanding to `6` / `6` columns at `>=1280px` when `FileInspectorDrawer` opens.
  - Standalone `/s/[token]` share page: centered `448px` max-width single ledger card in a `16px` padded viewport.

## Elevation & Depth

VaultShard is a flat hairline-layered system with no ambient shadow hierarchy. Depth and grouping are communicated strictly by tonal plane shifts (`#eceff4` rail -> `#f5f7fa` canvas -> `#f8fafc` subtle wells -> `#ffffff` primary planes) and `1px` hairline rules (`#dce1ea` default, `#c5cdd9` emphasized).

### Shadow Vocabulary
- **Active Rail Tile** (`box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04)`): The single shadow token in the codebase, applied exclusively to the active route item in the left navigation rail (`ShellLayout.tsx`) to lift the white active tile cleanly off the `#eceff4` rail surface.

### Named Rules
**The Hairline Ledger Rule.** Multi-cell KPI strips, `2x2` topology slots, and data tables achieve cell separation via `1px` grid tracks over `--border-hairline` or `1px` horizontal dividers rather than floating spaced card grids with ambient shadows.

## Shapes

The form language is strictly rectilinear and mechanical:
- **Container Radius (`6px`):** Gently rounded edges on outer ledger sections, KPI strips, topology frame, upload dropzone shell, `FileInspectorDrawer`, and page-level alert banners.
- **Control & Inset Radius (`4px`):** Crisp control corners on buttons, inputs, `<select>` controls, `StatusBadge` pills, left-rail node readout block, dashed dropzone target, and inner table/score boxes.
- **Micro Chip Radius (`2px`):** Analytics chart legend color swatches (`8px x 8px`), while custom scrollbar thumbs use `4px`.
- **Circular / Pill Radius (`9999px`):** Used exclusively for `6px` status dots and `4px`/`6px` capacity and upload progress tracks—never for buttons or badges.
- **Border & Ring Language:** `1px solid var(--border-hairline)` everywhere; `1px dashed var(--border-strong)` on the resting upload dropzone (shifting to `--accent` on drag/hover); `1px` inset Cobalt ring (`inset 0 0 0 1px var(--accent)`) on the selected topology node slot; `2px solid var(--accent)` active bottom underline on drawer and auth tabs.
- **Iconography:** Unified `lucide-react` stroke icons (`1.75px` stroke width, `12px`–`20px`) paired with crisp geometric inline SVGs (2x2 VaultShard brand mark, 2-column rack trunk interconnect, and latency bar chart).

## Components

Every component keeps compact padding, `1px` hairline framing, and clear hover, disabled, and semantic feedback states.

### Buttons
- **Shape:** Rectilinear crisp controls (`4px` radius).
- **Primary (`Audit & Heal`, form submits):** Solid Cobalt Signal (`#1d4ed8`) background, white text, `6px 12px` padding (`8px 16px` on auth/share forms), transitions to Cobalt Deep (`#1e40af`) on hover and `60%` opacity when disabled.
- **Secondary (`Refresh`, `Inspect`, `Get`, `Rebalance Cluster`):** Ledger White (`#ffffff`) background, `1px` `--border-hairline` border, Carbon Ink (`#0f172a`) or Slate Ink (`#334155`) text, `6px 10px` padding (`4px 8px` inside dense tables), shifting border to `--accent` or `--border-strong` on hover.
- **Warning (`Inject Bit-Rot`):** Amber Tint (`#fffbeb`) background, Amber Rule (`#fde68a`) border, Replicated Amber (`#92400e`) text, `6px 12px` padding (`2px 8px` per-replica in drawer).
- **Danger / Recovery (`Simulate Node Failure`, `Delete`, `Revoke`, `Bring Node Online`):** Crimson Tint (`#fef2f2`) / `--crit-border` / `--crit` for destructive or offline actions; Emerald Tint (`#f0fdfa`) / `--ok-border` / `--ok` for node restoration, with `8px 12px` padding on full-width topology toggles and `4px 8px` on table/drawer actions.

### Chips & Status Badges
- **Style:** Compact inline pill (`4px` radius, `2px 8px` padding, `12px` weight `500`, `1px` semantic border) pairing a `6px` circular status dot with a concise label (`Healthy`, `Active`, `Under-Replicated`, `Recovering`, `Degraded`, `Corrupted`, `Offline`, `Orphaned`).
- **Secondary Metadata Tags:** `Rack Rail Slate` (`#eceff4`) background, `10.5px` `Geist Mono` text, `2px 6px` padding (`4px` radius) for replica roles (`primary`/`replica`) and `Password` indicators.

### Cards / Containers
- **Corner Style:** Gently curved edges (`6px` radius) on all primary ledger sections and drawers.
- **Background:** Ledger White (`#ffffff`), with `#eceff4` at 65% opacity on table header rows and Mist Plane (`#f8fafc`) on inspector side panes and detail wells.
- **Shadow Strategy:** Flat (`none`), separated by `1px solid var(--border-hairline)` borders and `1px` internal cell dividers.
- **Internal Padding:** `12px 16px` section headers, `16px` card bodies, and `10px 16px` (or `10px 12px`) table data cells.

### Inputs / Fields
- **Style:** Ledger White (`#ffffff`) or Mist Plane (`#f8fafc`) fill, `1px solid var(--border-hairline)` border, `4px` radius, `6px 12px` padding (`8px 12px` on auth/share inputs, `32px` left padding with search icon).
- **Focus & Browser Surfaces:** Cobalt caret (`caret-color: var(--accent)`), `#dbeafe` selection highlight, custom `7px` `#cbd5e1` scrollbar, and global `2px solid var(--accent)` `:focus-visible` outline with `2px` offset.
- **Dropzone Well:** `1px dashed var(--border-strong)` border on `#f8fafc` (`4px` radius, `20px 16px` padding), shifting to `--accent` border and `--accent-soft` fill during drag-over and exposing a `6px`-tall progress bar (`--accent` active -> `--ok` complete) with live chunk hash logs.

### Navigation
- **Left Rail:** `228px` sticky sidebar (`#eceff4`) with `1px` right hairline, `13.5px` weight-`500` items (`8px 12px` padding, `6px` radius). Active route renders white background, Cobalt text, `1px` `--border-hairline` border, and `0 1px 2px rgba(15,23,42,0.04)` shadow; inactive routes step from `--ink-secondary` to `--ink-primary` over `60%` white on hover.
- **Top Bar & Underline Tabs:** `52px` white top bar (`1px` bottom hairline) for global actions; `FileInspectorDrawer` and `/auth` use `12px` weight-`500` horizontal tabs with a `2px` bottom border shifting to `--accent` on the active tab.

### Signature Component: Distributed Topology Map
Orchestrates cluster awareness in one cohesive panel (`TopologyMap.tsx`): a Mist Plane orchestrator header displaying the exact 4-factor scoring formula (`0.35 Free + 0.25 Headroom + 0.20 Latency + 0.20 Anti-Affinity`), an inline SVG 2-column rack trunk whose branches flip between Emerald (`#0f766e`) and dashed Crimson (`#b91c1c`) on node outage, a flat `2x2` `1px`-hairline ledger grid of selectable node slots (`1px` inset Cobalt ring when selected, `14px` padding, capacity bar, and `Score · ms` footer), and a right-hand inspector exposing driver, bucket, endpoint URI, weighted score breakdown, and node outage simulation button.

## Do's and Don'ts

### Do:
- **Do** use `1px` hairline grid tracks over `--border-hairline` for multi-column KPI strips and the `2x2` topology matrix instead of spaced card grids.
- **Do** pair every status color with both a `6px` status dot and an explicit text label inside `StatusBadge`, keeping all semantic pairs at ≥4.5:1 contrast.
- **Do** enforce `font-variant-numeric: tabular-nums` on every byte count, latency, SHA-256 hash, version, and weight score.
- **Do** reserve Cobalt Signal (`#1d4ed8`) for interactive triggers, active routes/tabs, selected topology slots, and primary progress tracks so fault states command immediate attention.
- **Do** preserve browser-surface theming (`--accent` caret, `#dbeafe` selection, `7px` `#cbd5e1` scrollbars, and `2px` `:focus-visible` outlines).

### Don't:
- **Don't** introduce dark-purple gradients, backdrop blur glassmorphism, or decorative ambient drop shadows onto ledger panels or cards.
- **Don't** apply `Geist Mono` as decorative styling on prose headings, page titles, or narrative descriptions (`The Earned Monospace Rule`).
- **Don't** nest bordered cards inside other bordered cards or add colored `border-left` / `border-right` stripes above `1px` on alerts or list items.
- **Don't** replace drawn `lucide-react` (`1.75px` stroke width) or authored geometric SVGs with emoji or Unicode glyphs.
- **Don't** suppress `:focus-visible` outlines with `outline: none` on inputs or `<select>` controls without providing an equivalent high-contrast focus indicator.
