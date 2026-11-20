---
name: iSchool
description: Calm, trusted, precise school platform (SMS + LMS), Arabic/English
colors:
  bg: "#F7F2EA"
  surface: "oklch(0.99 0.005 80)"
  sunken: "oklch(0.935 0.014 80)"
  ink: "#1C2B5A"
  ink-muted: "oklch(0.47 0.05 267)"
  line: "oklch(0.9 0.015 80)"
  line-strong: "oklch(0.82 0.02 80)"
  nav: "#1C2B5A"
  primary: "#FF7A1A"
  primary-hover: "oklch(0.705 0.195 47)"
  primary-active: "oklch(0.69 0.18 46)"
  primary-soft: "oklch(0.93 0.045 60)"
  primary-strong: "oklch(0.52 0.15 45)"
  on-primary: "#1C2B5A"
  ring: "oklch(0.6 0.17 46)"
  danger: "oklch(0.52 0.19 25)"
  danger-solid: "oklch(0.52 0.19 25)"
  on-danger: "#FFFFFF"
  danger-soft: "oklch(0.94 0.03 25)"
  success: "oklch(0.48 0.12 150)"
  success-soft: "oklch(0.94 0.035 150)"
  warning: "oklch(0.53 0.12 75)"
  warning-soft: "oklch(0.94 0.05 85)"
  login-bg: "oklch(0.12 0.014 268)"
typography:
  title:
    fontFamily: "IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  section:
    fontFamily: "IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.4
  caption:
    fontFamily: "IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "36px"
  button-danger:
    backgroundColor: "{colors.danger-solid}"
    textColor: "{colors.on-danger}"
    rounded: "{rounded.md}"
    height: "36px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "0 12px"
  nav-item-active:
    backgroundColor: "rgba(255,255,255,0.10)"
    textColor: "{colors.bg}"
    rounded: "{rounded.md}"
    height: "36px"
  sidebar:
    backgroundColor: "{colors.nav}"
    width: "240px"
---

<!-- Source of truth for tokens: packages/ui/src/theme.css (light + dark). Values above are the light theme. -->

## Overview

iSchool runs a school (SMS) and teaches in it (LMS). Users are registrars and accountants at a desk all day, teachers between periods, parents on phones in the evening, in Arabic and English. The interface is **calm, trusted, precise**. Brand palette, applied 60/30/10:
- **Cream #F7F2EA (60%)**: page and work surfaces.
- **Navy #1C2B5A (30%)**: sidebar and all text and headings.
- **Orange #FF7A1A (10%)**: actions, the current-location marker, focus, and the wordmark "i".

Light by default because most use is in daytime office and classroom light. Dark follows the OS, derived from the same navy and orange.

Two registers live here:
- **App (product):** solid surfaces, 60/30/10 split held per screen (orange stays ≤10%), no decoration.
- **Login (Keycloak theme, `infra/keycloak/themes/ischool`):** the one brand moment. Always dark: a compact 320px glass card over a black field of blurred orange-ember and navy glows with faint contour rings; orange sign-in button with navy text. Glass is used nowhere else.

Layout: navy sidebar 240px + content max 64rem, 40px desktop / 16px mobile gutters. Mobile: top bar and the same sidebar in a native popover drawer. Everything uses logical properties (`start`/`end`, `ms`/`me`) so RTL is a mirror, not a fork.

## Colors

- **Cream field (60%):** `bg` #F7F2EA. Cards and inputs lift to `surface`, hovers and disabled states sink to `sunken`. Neutrals are tinted toward cream (hue 80).
- **Navy (30%):** the sidebar (`nav`) plus all `ink` text. `ink-muted` is a desaturated navy (≥6.8:1 on cream).
- **Orange (10%):** `primary` #FF7A1A fills primary buttons, the avatar and the current nav icon. White on #FF7A1A is only 2.6:1, so **text on orange is navy** (`on-primary`). Hover and pressed shift chroma, not lightness, so navy text stays ≥4.5:1. As text on cream, orange must be `primary-strong` (deep orange); the raw #FF7A1A is a fill only.
- **Focus `ring`** is a solid deep orange (≥3:1 on cream), not a translucent glow.
- **Sidebar scope** (`.is-nav-scope`): inside the navy sidebar, neutral roles remap to cream-on-navy, so components need no variants. The current item keeps a cream label; only its icon is orange, because orange text on the tinted navy is under 4.5:1.
- **danger** is for text and borders; **danger-solid** + `on-danger` (white) is for button fill. Status always pairs color with an icon or text.
- Dark theme: navy-black `bg` oklch(0.17 0.03 268), cream ink, the same orange.
- `pnpm check:contrast` checks 48 pairs (light, dark, and the sidebar in each) and fails the build below AA.

## Typography

One family: **IBM Plex Sans Arabic** (ships Plex Latin, so Arabic and English share metrics and weight). Fixed rem scale, ratio ≈1.15, no fluid type. Body is 14px because this is a dense working tool. Page title 20/600, section 16/600, labels 13/500, captions 12. Headings use `text-wrap: balance`. Prose is capped near 46–65ch (empty states, help text).

## Elevation

Mostly flat. Depth comes from the `sunken` sidebar layer and 1px `line` borders, not shadows. Shadows are reserved for floating layers (locale menu, mobile drawer backdrop at black/40). Focus is a 3px `ring` (primary at 35% alpha), never a browser default outline. Motion: 150–250ms, ease-out-quart, state changes only. `prefers-reduced-motion` collapses all transitions.

## Components

From `@ischool/ui`:
- **Button** (`button.tsx`): primary / secondary / ghost / danger, sizes sm (32px) and md (36px), loading (spinner + `aria-busy`) and disabled states. `buttonClass()` styles links as buttons.
- **Field** (`field.tsx`): label + input + hint + error, wired with `aria-describedby` / `aria-invalid`. Error turns border and message `danger`.
- **EmptyState** (`empty-state.tsx`): icon in a primary-soft circle, title, and a sentence that says *what will appear and how it gets there*, plus an optional action.
- **AppShell / PageHeader** (`app-shell.tsx`): sidebar with wordmark, app name, tenant, nav, cross-link to the other app, user card, EN/عربي switch, and sign out. A skip link is the first focusable element.
- **NavLink** (`nav-link.tsx`): `aria-current="page"` and the active style, and closes the mobile drawer on navigation.

A live reference is at `/design` in the SMS app (dev only).

## Do's and Don'ts

- Do hold 60/30/10: cream field, navy structure and text, orange only where the eye should go next. A fourth hue needs a semantic reason (status).
- Don't put white text on orange or orange text on cream; use navy on orange and `primary-strong` for orange text.
- Do write empty states that teach the next step, in both languages.
- Do test every screen mirrored in Arabic and with longer Arabic strings.
- Do mirror directional icons (`rtl:-scale-x-100`). Don't mirror non-directional ones.
- Don't use glass, gradients, or blur in the app. That belongs to the login screen only.
- Don't use mascots, rainbow palettes, or gamified badges (childish edtech), or gray ERP density with tiny tabs.
- Don't put hero-metric tiles or identical icon-card grids on dashboards.
- Don't reach for a modal first. Prefer inline or a side panel.
