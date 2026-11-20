import assert from "node:assert/strict"

export const DEMO = "10000000-0000-4000-8000-000000000001"
export const DEMO_SCHOOL = "20000000-0000-4000-8000-000000000001"
export const OTHER_SCHOOL = "20000000-0000-4000-8000-000000000002"
const base = `http://localhost:${process.env.API_PORT ?? 4000}/v1`

// One login per user per process: repeated rapid logins trip Keycloak brute-force lockout (user_temporarily_disabled).
const cache = new Map()
export async function token(username) {
  if (cache.has(username)) return cache.get(username)
  const res = await fetch(`${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM}/protocol/openid-connect/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "password", client_id: "ischool-dev", username, password: "dev" }),
  })
  assert.equal(res.status, 200, await res.clone().text())
  const t = (await res.json()).access_token
  cache.set(username, t)
  return t
}

// call("admin@demo.school", "POST", "/schools/x/subjects", {...}) → { status, body }
export async function call(user, method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { authorization: `Bearer ${await token(user)}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, body: await res.json().catch(() => null) }
}

export const run = Date.now().toString(36) // unique suffix: tests re-run against the same dev DB
