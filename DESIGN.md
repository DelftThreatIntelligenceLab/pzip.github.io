# DESIGN.md — pzip.eu

Design system as built (derived from the shipped artifact). A single scroll-driven
explainer for **pzip**, a tool from the **Delft Threat Intelligence Lab (TU Delft)**.
Mode: **Persuade**. It applies the lab's own design system: **Delft blue on
porcelain, heavy Archivo, square corners, and ochre reserved for "observed in the
wild."** One dark **capture scope** (the lab's dark theme) carries the argument in
canvas motion.

> Source of truth: the lab's design-system artifact (Delft Threat Intelligence Lab).
> When in doubt, match its tokens, type and components — not TU Delft's institutional
> house style (which uses cyan + Roboto Slab; this product follows the *lab*).

## Color

Light page = porcelain; the one accent is Delft blue; ochre means threat only.

| Token | Value | Role |
|---|---|---|
| `--surface` | `#F7F5F0` | porcelain page ground |
| `--surface-raised` | `#FFFFFF` | cards / table body |
| `--surface-sunken` | `#ECE8DE` | code / data panels, footer band |
| `--ink` | `#14213D` | headlines, body |
| `--ink-2` | `#505A6E` | metadata, captions (ink-muted, ≥4.5:1) |
| `--ink-3` | `#5B6579` | fainter meta (≥4.5:1 on porcelain) |
| `--line` / `--line-strong` | `#D6D0C2` / `#8A8577` | hairlines / control borders |
| `--accent` | `#1D3F9E` | **Delft blue** — the identity colour (buttons, links, pzip accents) |
| `--accent-soft` | `#E2E8F6` | tinted rows, best-value band, inline code bg |
| `--signal` | `#A4500A` | **ochre — observed in the wild only** (the searched threat host) |
| `--header-bg` | `#1D3F9E` | the Delft-blue site-header band |
| `--header-ink` / `--header-muted` | `#FFFFFF` / `#DBE3F7` | header text / nav links (7.2:1) |
| `--landmark-red` | `#D7322B` | the EWI logo's orange-red end wall — nowhere else |

Capture scope = the lab's **dark theme**: surface `#0E1526`, ink `#EEF1F7`/`#A8B1C6`,
accent `#93ACF2` (Delft blue, dark), signal `#F0A65C` (ochre).

Flow colours (canvas): benign flows in the cool Delft-blue family —
`#93ACF2` blue · `#6FC7BD` teal · `#B9A7EE` violet · `#5A8AE6` deep blue ·
`#E38FB4` pink — and the **one host observed in the wild** (the searched threat,
`198.51.100.7`) in **ochre `#F0A65C`**, the lab's single warning hue. The search
hit, the index highlight and the 5→6 handoff all arrive ochre.

Browser surfaces (selection, scrollbar, focus ring, caret) are themed from the
palette; focus = 2px accent, offset 2–3px.

## Type

- **Archivo** (self-hosted, variable 400–800) — everything people read. Hero =
  `display` 800, tracking `-0.03em`; section titles 700/800. The lab uses heavy
  Archivo headlines (not a slab serif).
- **JetBrains Mono** (self-hosted) — data only: byte counts, ratios, scope readouts
  and chrome labels, inline CLI/flags, the CLI block. Never prose.
- Body ~42ch in the narrative, ~56–70ch in prose; fluid `clamp()` sizing.

## Logo

- The **EWI tower mark** — TU Delft's EWI high-rise drawn as a skewed window grid:
  perspective rows, a bright left column, the orange-red end wall (`landmark-red`),
  one lit ochre window. Authored inline SVG from the lab system's exact geometry
  (`viewBox 72×100`). On the blue header the mark re-themes to header colours (rows
  turn white / `#5F7FD6`, edges `header-muted`); the red wall always stays red.
- Lockup: EWI mark + **pzip** (Archivo 800) with **Delft Threat Intelligence Lab**
  beneath — in the header and footer, so the lab authorship is explicit. Favicon =
  the EWI tower on a Delft-blue tile.

## Layout & motion

- **Square corners** everywhere (`radius: 0`); hairlines (`--line`) carry structure,
  not shadows. A thin accent bar tops the scope and the CLI panel.
- **The instrument**: a `position: sticky` 100vh stage inside a 520vh track (480vh
  mobile). Scroll → scene-time `t ∈ [0,6]`; a rAF loop eases `tNow → t` and lerps
  every packet between per-stage layouts. Phase snap markers
  (`scroll-snap-stop: always`) stop a fast fling at the next stage. Arrow step-nav
  (fixed, shown while the instrument is on screen).
- Honors `prefers-reduced-motion` (settles to static states, snapping off).

## Components

- **Header**: the lab's Delft-blue site-header band — EWI wordmark left, nav +
  square white "View on GitHub" button right (white fill, Delft-blue label).
- **Buttons**: square, flat, 42px. `--primary` (Delft blue, white label),
  `--ghost` (hairline), `--text` (accent link), `--onhead` (white on the blue bar).
- **Benchmark table**: square CSS-grid data table, hairline rules, tabular mono
  numerals; pzip columns Delft blue, best value in an `--accent-soft` band. Reflows
  to labelled cards below 880px.
- **Capture scope**: dark panel (lab dark theme), mono chrome, accent top bar, a
  canvas measurement grid, and a per-stage legend.
- **CLI panel** (close): the lab's light data-panel style — `surface-sunken`,
  hairline, accent top bar, mono, Delft-blue string tokens.

## Debug hooks (inert in normal use)
`?stage=0..6` pins a scene; `?review=1` flattens the sticky track; both add
`is-frozen` / `is-review` and disable scroll-snapping.
