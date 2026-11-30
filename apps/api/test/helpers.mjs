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

// DEV ONLY: finish an invitation the way the email link would (set password, clear required actions).
export async function activate(to) {
  const t = (await (await fetch(`${process.env.KEYCLOAK_URL}/realms/master/protocol/openid-connect/token`, { method: "POST", body: new URLSearchParams({ grant_type: "password", client_id: "admin-cli", username: "admin", password: "admin" }) })).json()).access_token
  const h = { authorization: `Bearer ${t}`, "content-type": "application/json" }
  const [u] = await (await fetch(`${process.env.KEYCLOAK_URL}/admin/realms/ischool/users?exact=true&email=${encodeURIComponent(to)}`, { headers: h })).json()
  await fetch(`${process.env.KEYCLOAK_URL}/admin/realms/ischool/users/${u.id}`, { method: "PUT", headers: h, body: JSON.stringify({ requiredActions: [], emailVerified: true }) })
  await fetch(`${process.env.KEYCLOAK_URL}/admin/realms/ischool/users/${u.id}/reset-password`, { method: "PUT", headers: h, body: JSON.stringify({ type: "password", value: "dev", temporary: false }) })
}


// DEV ONLY until student logins exist (P3d): give a person a Keycloak login directly and link it.
export async function loginFor(db, tenantId, personId, email) {
  const KC = process.env.KEYCLOAK_URL
  const t = (await (await fetch(`${KC}/realms/master/protocol/openid-connect/token`, { method: "POST", body: new URLSearchParams({ grant_type: "password", client_id: "admin-cli", username: "admin", password: "admin" }) })).json()).access_token
  const h = { authorization: `Bearer ${t}`, "content-type": "application/json" }
  const res = await fetch(`${KC}/admin/realms/ischool/users`, { method: "POST", headers: h, body: JSON.stringify({ username: email, email, firstName: "Test", lastName: "Student", enabled: true, emailVerified: true, credentials: [{ type: "password", value: "dev", temporary: false }] }) })
  const sub = res.headers.get("location").split("/").pop()
  await db`insert into core.account (tenant_id, person_id, keycloak_sub) values (${tenantId}, ${personId}, ${sub})`
}

// DEV ONLY: do what a first sign-in does (replace the temporary password) for a username-based login.
export async function finishFirstLogin(username, password = "dev") {
  const KC = process.env.KEYCLOAK_URL
  const t = (await (await fetch(`${KC}/realms/master/protocol/openid-connect/token`, { method: "POST", body: new URLSearchParams({ grant_type: "password", client_id: "admin-cli", username: "admin", password: "admin" }) })).json()).access_token
  const h = { authorization: `Bearer ${t}`, "content-type": "application/json" }
  const [u] = await (await fetch(`${KC}/admin/realms/ischool/users?exact=true&username=${encodeURIComponent(username)}`, { headers: h })).json()
  await fetch(`${KC}/admin/realms/ischool/users/${u.id}`, { method: "PUT", headers: h, body: JSON.stringify({ requiredActions: [] }) })
  await fetch(`${KC}/admin/realms/ischool/users/${u.id}/reset-password`, { method: "PUT", headers: h, body: JSON.stringify({ type: "password", value: password, temporary: false }) })
}
