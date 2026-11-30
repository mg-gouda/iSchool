// Template CSV. UTF-8 BOM so Excel opens Arabic correctly; headers are the API's column keys.
const columns = [
  "student_code", "full_name", "full_name_ar", "national_id", "birth_date", "gender", "grade", "homeroom", "admitted_on",
  "guardian1_name", "guardian1_name_ar", "guardian1_relation", "guardian1_phone", "guardian1_email", "guardian1_national_id",
  "guardian2_name", "guardian2_name_ar", "guardian2_relation", "guardian2_phone", "guardian2_email", "guardian2_national_id",
]
const examples = [
  ["", "Youssef Ahmed Mahmoud", "يوسف أحمد محمود", "31601010112345", "01/09/2016", "male", "Grade 4", "4A", "", "Ahmed Mahmoud", "أحمد محمود", "father", "01012345678", "", "", "Heba Ali", "هبة علي", "mother", "", "heba@example.com", ""],
  ["", "Mariam Ahmed Mahmoud", "مريم أحمد محمود", "31803150154321", "15/03/2018", "female", "Grade 2", "", "", "Ahmed Mahmoud", "أحمد محمود", "father", "01012345678", "", "", "", "", "", "", "", ""],
]
const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

export function GET() {
  const csv = "﻿" + [columns, ...examples].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n"
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="ischool-students-template.csv"' } })
}
