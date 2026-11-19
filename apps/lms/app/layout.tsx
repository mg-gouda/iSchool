import type { Metadata } from "next"
import "./globals.css"

export const metadata: Metadata = { title: "iSchool LMS" }

// ponytail: locale/dir hardcoded until next-intl lands in P0
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body className="min-h-dvh bg-neutral-950 text-neutral-100 antialiased">{children}</body>
    </html>
  )
}
