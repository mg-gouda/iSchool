import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"

// Monorepo keeps one .env at the root.
try {
  process.loadEnvFile("../../.env")
} catch {}

const config: NextConfig = { transpilePackages: ["@ischool/auth", "@ischool/ui"] }

export default createNextIntlPlugin("./i18n/request.ts")(config)
