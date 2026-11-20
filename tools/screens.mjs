// Visual smoke: logs in, screenshots SMS/LMS in EN/AR, light/dark, desktop/mobile. Needs Keycloak + API + both apps running.
// Usage: pnpm screens [outDir]   (default tools/.screens, gitignored)
import { chromium } from "playwright-core"
const out = process.argv[2] ?? "tools/.screens"
await import("node:fs").then((fs) => fs.mkdirSync(out, { recursive: true }))
const browser = await chromium.launch()
const log = (...a) => console.log(...a)
async function session(opts) {
  const ctx = await browser.newContext(opts)
  const page = await ctx.newPage()
  page.on("console", (m) => m.type() === "error" && !m.text().includes("hydrated") && log("console:", m.text().slice(0, 300)))
  page.on("pageerror", (e) => log("pageerror:", e.message))
  await page.goto("http://localhost:3200/")
  await page.waitForSelector("#kc-form-login")
  await page.fill("#username", "admin@demo.school")
  await page.fill("#password", "dev")
  await page.click("#kc-login")
  await page.waitForURL("http://localhost:3200/")
  return { ctx, page }
}
const clean = (page) => page.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((n) => n.remove()))
const desk = { viewport: { width: 1440, height: 900 } }
{
  const { page } = await session({ ...desk, colorScheme: "light" })
  await clean(page); await page.screenshot({ path: `${out}/1-sms-en-light.png` })
  await page.goto("http://localhost:3200/design")
  await clean(page); await page.screenshot({ path: `${out}/2-design-light.png`, fullPage: true })
  await clean(page); await page.locator('aside button[value="ar"]').click()
  await page.waitForFunction(() => document.documentElement.dir === "rtl")
  log("after switch dir:", await page.getAttribute("html", "dir"), "lang:", await page.getAttribute("html", "lang"))
  await page.goto("http://localhost:3200/")
  await clean(page); await page.screenshot({ path: `${out}/3-sms-ar-light.png` })
  await page.goto("http://localhost:3201/")
  log("lms lang (shared cookie):", await page.getAttribute("html", "lang"))
  await clean(page); await page.screenshot({ path: `${out}/4-lms-ar-light.png` })
  await clean(page); await page.click("text=تسجيل الخروج")
  await page.waitForSelector("#kc-form-login")
  log("KC login lang after AR:", await page.getAttribute("html", "lang"))
  await clean(page); await page.screenshot({ path: `${out}/5-kc-ar.png` })
}
{
  const { page } = await session({ ...desk, colorScheme: "dark" })
  await clean(page); await page.locator('aside button[value="en"]').click().catch(() => {})
  await page.waitForLoadState("networkidle")
  await clean(page); await page.screenshot({ path: `${out}/6-sms-dark.png` })
  await page.goto("http://localhost:3200/design")
  await clean(page); await page.screenshot({ path: `${out}/7-design-dark.png`, fullPage: true })
}
{
  const { page } = await session({ viewport: { width: 375, height: 740 }, deviceScaleFactor: 2, colorScheme: "light" })
  await clean(page); await page.screenshot({ path: `${out}/8-mobile.png` })
  await clean(page); await page.click('button[popovertarget="app-nav"]')
  await page.waitForTimeout(300)
  await clean(page); await page.screenshot({ path: `${out}/9-mobile-menu.png` })
  log("mobile hscroll:", await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
}
await browser.close()
