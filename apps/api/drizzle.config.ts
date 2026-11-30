import { defineConfig } from "drizzle-kit"

// drizzle-kit needs schema-owner rights → admin URL, not the app role.
try { process.loadEnvFile("../../.env") } catch {}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/*.ts",
  out: "./drizzle",
  schemaFilter: ["core", "sms", "lms"],
  dbCredentials: { url: process.env.DATABASE_ADMIN_URL! },
})
