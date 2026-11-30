// Guardian notices, in the school's language. Short enough for one SMS segment in Arabic (≤70 chars) where possible.
type Kind = "absence" | "late"
type Vars = { student: string; school: string; date: string }

const t: Record<"en" | "ar", Record<Kind, (v: Vars) => { subject: string; body: string }>> = {
  en: {
    absence: (v) => ({ subject: `${v.student} was absent today`, body: `${v.school}: ${v.student} was marked absent on ${v.date}. Please contact the school if this is wrong.` }),
    late: (v) => ({ subject: `${v.student} arrived late`, body: `${v.school}: ${v.student} was marked late on ${v.date}.` }),
  },
  ar: {
    absence: (v) => ({ subject: `غياب ${v.student} اليوم`, body: `${v.school}: تم تسجيل غياب ${v.student} يوم ${v.date}. يرجى التواصل مع المدرسة إذا كان ذلك غير صحيح.` }),
    late: (v) => ({ subject: `تأخر ${v.student}`, body: `${v.school}: تم تسجيل تأخر ${v.student} يوم ${v.date}.` }),
  },
}

export function render(kind: Kind, locale: string, v: Omit<Vars, "date"> & { date: string }) {
  const lang = locale === "ar" ? "ar" : "en"
  // Weekday + day + month, Latin digits (matches the app's date display).
  const date = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${v.date}T12:00:00Z`))
  return t[lang][kind]({ ...v, date })
}
