// WCAG contrast check for packages/ui/src/theme.css token pairs (light + dark). Exit 1 on any failure.
// Usage: pnpm check:contrast
import { readFileSync } from "node:fs"
const css = readFileSync(process.argv[2], "utf8")
const block = (re) => Object.fromEntries([...css.match(re)[1].matchAll(/--is-([\w-]+):\s*oklch\(([^)]+)\)/g)].map(([, k, v]) => [k, v]))
const light = block(/:root \{([\s\S]*?)\n\}/), dark = { ...light, ...block(/prefers-color-scheme: dark\) \{\s*:root \{([\s\S]*?)\n  \}/) }
// Sidebar scope: its overrides sit on top of each theme, with the navy `nav` as background.
const scope = block(/\.is-nav-scope \{([\s\S]*?)\n\}/)
const navOf = (t) => ({ ...t, ...scope, bg: t.nav })
const parse = (s) => { const [l, c, h, a] = s.split(/[\s/]+/).map(Number); return { l, c, h, a: isNaN(a) ? 1 : a } }
const toLin = ({ l, c, h }) => { const hr = (h * Math.PI) / 180, A = c * Math.cos(hr), B = c * Math.sin(hr)
  const L_ = (l + 0.3963377774 * A + 0.2158037573 * B) ** 3, M = (l - 0.1055613458 * A - 0.0638541728 * B) ** 3, S_ = (l - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [4.0767416621 * L_ - 3.3077115913 * M + 0.2309699292 * S_, -1.2684380046 * L_ + 2.6097574011 * M - 0.3413193965 * S_, -0.0041960863 * L_ - 0.7034186147 * M + 1.707614701 * S_].map((v) => Math.min(1, Math.max(0, v))) }
const enc = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055), dec = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const rgb = (t, k, over) => { const p = parse(t[k]); const fg = toLin(p).map(enc); if (p.a === 1) return fg; const bg = rgb(t, over); return fg.map((v, i) => v * p.a + bg[i] * (1 - p.a)) }
const lum = (c) => { const [r, g, b] = c.map(dec); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const pairs = [["ink","bg",4.5],["ink-muted","bg",4.5],["ink-muted","sunken",4.5],["ink","surface",4.5],["on-primary","primary",4.5],["on-primary","primary-hover",4.5],["on-primary","primary-active",4.5],["primary-strong","primary-soft",4.5],["primary-strong","bg",4.5],["danger","bg",4.5],["on-danger","danger-solid",4.5],["on-danger","danger-solid-hover",4.5],["success","bg",4.5],["warning","bg",3],["line-strong","bg",1.3],["ring","bg",3]]
const navPairs = [["ink","bg",4.5],["ink-muted","bg",4.5],["primary-strong","bg",4.5],["ink","primary-soft",4.5],["primary-strong","primary-soft",3],["ink","surface",4.5],["on-primary","primary",4.5],["ring","bg",3]]
const themes = [["light", light, pairs], ["dark", dark, pairs], ["nav-light", navOf(light), navPairs], ["nav-dark", navOf(dark), navPairs]]
for (const [name, t, ps] of themes) for (const [fg, bg, min] of ps) {
  const r = ratio(rgb(t, fg, bg === "bg" ? "bg" : bg), rgb(t, bg, "bg")); if (r < min) process.exitCode = 1; console.log(`${r >= min ? "ok  " : "FAIL"} ${name.padEnd(9)} ${fg} on ${bg}: ${r.toFixed(2)} (min ${min})`) }
