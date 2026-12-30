# myAllChannel — Design System

## Visual Direction

**Mode:** Operate (Desktop Broadcast Monitor Workbench)
**Principle:** The live video frame provides all chromatic energy. The surrounding interface uses a calibrated cool-charcoal monochrome tonal ramp with a single functional signal crimson reserved strictly for live on-air indicators and stream errors.

## Color Tokens (`src/index.css`)

| Role | Token | Hex | Usage |
| :--- | :--- | :--- | :--- |
| Canvas | `--surface-0` | `#0a0b0d` | App shell & root background |
| Primary panel | `--surface-1` | `#101216` | Left channel rail, dialogs |
| Elevated surface | `--surface-2` | `#16181e` | Inputs, subtle chips, hover panels |
| Active control | `--surface-3` | `#1d2028` | Selected channel row, active tabs, secondary buttons |
| Interactive hover | `--surface-4` | `#252933` | Elevated hover states |
| Hairline border | `--border-subtle` | `#1f222a` | Structural pane dividers |
| Control border | `--border-default` | `#2a2e39` | Buttons, inputs, popovers, dialogs |
| Primary ink | `--ink-primary` | `#eef0f4` | Headings, channel names, primary CTA fill |
| Secondary ink | `--ink-secondary` | `#98a0ae` | Descriptions, metadata, icons |
| Muted ink | `--ink-muted` | `#68707f` | Keyboard hints, inactive icons |
| On-air signal | `--signal-live` | `#dc3848` | Active live indicator dot, `DIRECT` badge, stream error state |

## Typography

- **UI Sans:** `Inter`, system sans-serif fallback (`cv02`, `cv03`, `cv04`, `cv11`).
- **Data / Codes:** `JetBrains Mono` (`font-mono-tabular`, `font-variant-numeric: tabular-nums`) exclusively for ISO country codes (`FR`, `US`), stream qualities (`1080p`), channel counts, and crypto wallet addresses.
- **Scale:** Compact fixed product scale (`10px–11px` metadata/badges, `13px` controls and list rows, `14px–15px` brand and active channel heading, `20px` idle stage title).

## Layout Architecture

- **Full-viewport fixed workbench (`100vw × 100vh`)**: Zero outer page scroll.
- **Top Bar (`52px`)**: Brand mark, active channel status indicator, M3U import, Crypto support, Clerk auth actions (`Connexion`, `Créer un compte`, or `UserButton`).
- **Left Channel Rail (`340px–360px`)**: Instant search input (`/` or `Ctrl+K`), side-by-side Country and Category popover filters positioned directly above the list they scope, 4 segmented source tabs (`Toutes`, `Favoris`, `Récents`, `M3U`), count/refresh strip, and fixed-height (`60px`) virtualized channel list for 10,000+ entries.
- **Right Video Stage**: Edge-to-edge black playback frame with auto-hiding overlay controls, honest error recovery card, and a single-row broadcast metadata footer.

## Component Standards

- Built on **shadcn/ui** primitives (`src/components/ui/*`) with Radix UI portals for dialogs and popovers so overlays never clip inside scrollable panels.
- Consistent `150ms` state transitions, themed scrollbars, `1.5px` keyboard focus rings, and zero decorative gradients or shadows.
