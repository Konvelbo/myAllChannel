# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Tauri v2 desktop application (Rust backend + local HTTP stream proxy) with React 19, Vite, TypeScript, Tailwind CSS v4, shadcn/ui, Clerk (`@clerk/react`), and Convex (`convex/react`), replacing the initial TanStack Start web scaffold while preserving `.env.local` credentials.

## Users

Desktop users (Windows, macOS, Linux) who want to open a fast, uncluttered media application to browse, search, filter, and watch publicly available live television streams (from `iptv-org` or their own `.m3u` playlists) without browser CORS/HTTP playback errors.

## Product Purpose

TVWeb is a desktop live-TV and M3U media player that aggregates publicly accessible streams (`iptv-org` API) alongside user-imported `.m3u` playlists. Success means opening the app, finding a channel by name or country in seconds, playing it reliably via a local Rust proxy, and optionally signing in with Clerk to keep favorites and watch history synced via Convex.

## Positioning

A sober, desktop-first broadcast and M3U player that eliminates web-browser CORS and mixed-content playback failures through a zero-bandwidth local Rust proxy, pairs instant search/country filtering across thousands of channels with cloud-synced favorites, and stays 100% ad-free via transparent crypto support.

## Operating Context

Users run TVWeb on a desktop screen—often full-screen for focused viewing or side-by-side while working—switching rapidly between channels across 250 countries and 30+ categories. Public streams can occasionally be offline or geo-blocked, so fast channel switching, multi-stream fallback, and clear playback states are essential.

## Capabilities and Constraints

- Browse and watch streams from `iptv-org` (`channels.json`, `streams.json`, `countries.json`, `logos.json`, `categories.json`) plus user-imported `.m3u` URLs/files.
- Instant search bar across thousands of channels and country filter (plus category, favorites, and history filters).
- Open access to channels at launch; optional Clerk login and account creation to persist favorites, watch history, and custom playlists in Convex (with local fallback when signed out).
- Built-in local Rust HTTP proxy inside Tauri to resolve CORS, HTTP mixed-content, and `User-Agent`/`Referer` headers without server bandwidth costs.
- Voluntary crypto support dialog (QR codes + copyable wallet addresses, zero ads).
- Visual constraint pinned by user: simple, sober design without excessive colors.
- Form components must use shadcn/ui (`src/components/ui/*` + `components.json` + `src/lib/utils.ts`).

## Brand Commitments

- Name: **myAllChannel**
- Language: French UI copy (`fr`)
- Aesthetic constraint: simple, sober, minimal color palette (video content carries the color; UI stays quiet and legible).

## Evidence on Hand

- Live `iptv-org` JSON API endpoints verified (`32,331` channels, `18,260` streams, `250` countries, `36,144` logos, `31` categories).
- Existing Clerk and Convex environment variables configured in `.env.local` (`VITE_CLERK_PUBLISHABLE_KEY`, `VITE_CONVEX_URL`).

## Product Principles

- Playback first: the video frame owns the visual hierarchy; chrome stays quiet and predictable.
- Speed over spectacle: searching and filtering 10,000+ channels must feel instantaneous.
- Honest failure handling: public streams drop; surface clear status and 1-click recovery (switch stream or next channel).
- Neutral utility: support both public directory streams and personal M3U playlists cleanly.

## Accessibility & Inclusion

- Keyboard-friendly navigation (`Ctrl+K` / `/` for channel search, `Escape` to close overlays, clear focus rings).
- High-contrast neutral typography (`≥ 4.5:1`) for comfortable viewing in dim and lit rooms.
