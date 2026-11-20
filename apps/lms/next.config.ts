import type { NextConfig } from "next"

// Monorepo keeps one .env at the root.
try {
  process.loadEnvFile("../../.env")
} catch {}

const config: NextConfig = { transpilePackages: ["@ischool/auth"] }

export default config
