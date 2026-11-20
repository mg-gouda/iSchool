---
name: iSchool
description: Calm, trusted, precise school platform (SMS + LMS), Arabic/English
colors:
  bg: "oklch(1 0 0)"
  surface: "oklch(1 0 0)"
  sunken: "oklch(0.973 0.004 36)"
  ink: "oklch(0.23 0.012 36)"
  ink-muted: "oklch(0.47 0.014 36)"
  line: "oklch(0.915 0.006 36)"
  line-strong: "oklch(0.85 0.008 36)"
  primary: "oklch(0.53 0.165 36)"
  primary-hover: "oklch(0.485 0.155 36)"
  primary-active: "oklch(0.45 0.145 36)"
  primary-soft: "oklch(0.955 0.025 36)"
  primary-strong: "oklch(0.45 0.15 36)"
  on-primary: "oklch(1 0 0)"
  danger: "oklch(0.53 0.19 25)"
  danger-solid: "oklch(0.53 0.19 25)"
  danger-soft: "oklch(0.96 0.025 25)"
  success: "oklch(0.5 0.12 150)"
  success-soft: "oklch(0.96 0.03 150)"
  warning: "oklch(0.55 0.13 75)"
  warning-soft: "oklch(0.965 0.04 85)"
  login-bg: "oklch(0.13 0.008 36)"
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
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    height: "36px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "0 12px"
  nav-item-active:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.primary-strong}"
    rounded: "{rounded.md}"
    height: "36px"
  sidebar:
    backgroundColor: "{colors.sunken}"
    width: "240px"
---

<!-- Source of truth for tokens: packages/ui/src/theme.css (light + dark). Values above are the light theme. -->

## Overview

iSchool runs a school (SMS) and teaches in it (LMS). Users are registrars and accountants at a desk all day, teachers between periods, parents on phones in the evening, in Arabic and English. The interface is **calm, trusted, precise**: a quiet white work surface, one terracotta accent (hue 36) for actions and current location, dense information with clear hierarchy. Light by default because most use is daytime office and classroom light; dark follows the OS.

Two registers live here:
- **App (product):** solid surfaces, Restrained color strategy (accent ≤10% of any screen), no decoration.
- **Login (Keycloak theme, `infra/keycloak/themes/ischool`):** the one brand moment. Always dark: a compact 320px glass card over a black field of blurred ember glows and faint contour rings. Glass is used nowhere else.

Layout: sidebar 240px (`sunken`) + content max 64rem, 40px desktop / 16px mobile gutters. Mobile: top bar and the same sidebar in a native popover drawer. Everything uses logical properties (`start`/`end`, `ms`/`me`) so RTL is a mirror, not a fork.

## Colors

- **Neutrals** are tinted 0.004–0.014 chroma toward the brand hue, so warmth comes from the accent, not a cream background. `bg` is pure white.
- **primary** (terracotta) is for primary actions, the active nav item, focus rings, and the "i" in the wordmark. Never on inactive states or decoration.
- **primary-soft / primary-strong** pair for selected/current states (text on soft ≥ 6.9:1).
- **danger** is text/border; **danger-solid** is button fill. They differ in dark mode, where a red light enough for text is too light under white button text.
- Semantic soft tints (`danger-soft`, `success-soft`, `warning-soft`) back status messages; status always pairs color with an icon or text.
- Dark theme: same roles, `bg` oklch(0.165 0.006 36). Translucent `line`/`primary-soft` composite over the surface.
- All text pairs meet WCAG 2.2 AA in both themes. `pnpm check:contrast` enforces it.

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

- Do keep one accent. A second hue needs a semantic reason (status), never variety.
- Do write empty states that teach the next step, in both languages.
- Do test every screen mirrored in Arabic and with longer Arabic strings.
- Do mirror directional icons (`rtl:-scale-x-100`). Don't mirror non-directional ones.
- Don't use glass, gradients, or blur in the app. That belongs to the login screen only.
- Don't use mascots, rainbow palettes, or gamified badges (childish edtech), or gray ERP density with tiny tabs.
- Don't put hero-metric tiles or identical icon-card grids on dashboards.
- Don't reach for a modal first. Prefer inline or a side panel.
