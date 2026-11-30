// Minimal RFC 4180 CSV reader + the normalizations Egyptian school spreadsheets need.

// Excel saves ";"-separated CSV in some locales: pick whichever separator the header uses more.
export function parseCsv(text: string): string[][] {
  text = text.replace(/^﻿/, "")
  const header = text.slice(0, text.search(/\r?\n|$/))
  const sep = (header.match(/;/g)?.length ?? 0) > (header.match(/,/g)?.length ?? 0) ? ";" : ","
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') field += c
      else if (text[i + 1] === '"') (field += '"'), i++
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === sep) row.push(field), (field = "")
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++
      row.push(field), rows.push(row), (row = []), (field = "")
    } else field += c
  }
  if (field || row.length) row.push(field), rows.push(row)
  return rows
}

// ٠١٢٣ (Arabic-Indic) and ۰۱۲ (Persian) digits → 0-9; phones, IDs and dates are often typed that way.
export const latinDigits = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))

// YYYY-MM-DD as-is; DD/MM/YYYY (Egyptian order) → ISO. Anything else passes through for validation to reject.
export function isoDateFrom(v: string) {
  const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : v
}

const genders: Record<string, string> = { m: "male", male: "male", ذكر: "male", f: "female", female: "female", أنثى: "female", انثى: "female" }
const relations: Record<string, string> = {
  father: "father", أب: "father", الأب: "father", اب: "father",
  mother: "mother", أم: "mother", الأم: "mother", ام: "mother",
  guardian: "guardian", "ولي أمر": "guardian", "ولي الأمر": "guardian", ولي: "guardian",
}
export const gender = (v: string) => genders[v.trim().toLowerCase()] ?? v
export const relation = (v: string) => relations[v.trim().toLowerCase()] ?? v
