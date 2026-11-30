import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"

// Monorepo keeps one .env at the root.
try {
  process.loadEnvFile("../../.env")
} catch {}

const config: NextConfig = {
  transpilePackages: ["@ischool/auth", "@ischool/ui"],
  // CSV imports upload the file through a server action (default limit is 1 MB).
  experimental: { serverActions: { bodySizeLimit: "8mb" } },
}

export default createNextIntlPlugin("./i18n/request.ts")(config)
