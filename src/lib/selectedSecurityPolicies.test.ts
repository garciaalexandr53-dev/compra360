import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Integration checks against the project's public API. Every attempted insert
// is deliberately invalid, so the checks never leave records behind.
const env = Object.fromEntries(readFileSync(".env", "utf8").split("\n").map(line => {
  const index = line.indexOf("=");
  return [line.slice(0, index), line.slice(index + 1).trim().replace(/^['"]|['"]$/g, "")];
}));
const url = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
const lead = { nome: "Teste de segurança", email: "security-check@example.com", perfil: "outro" };

async function rejeitado(dados: Record<string, unknown>) {
  const response = await fetch(`${url}/rest/v1/leads_whitepaper`, {
    method: "POST", headers: { ...headers, Prefer: "return=minimal" }, body: JSON.stringify(dados),
  });
  expect([400, 401, 403]).toContain(response.status);
}

describe("selected security policies — live API", () => {
  it("public submissions cannot supply their own record identifier", async () => {
    await rejeitado({ ...lead, id: "ca14c3ae-a51a-4a18-b384-c2420e4f775d" });
  });
  it("public submissions cannot forge the registration date", async () => {
    await rejeitado({ ...lead, created_at: "2000-01-01T00:00:00Z" });
  });
  it("requires a meaningful trimmed name", async () => { await rejeitado({ ...lead, nome: "   " }); });
  it("rejects invalid email addresses", async () => { await rejeitado({ ...lead, email: "invalid" }); });
  it("requires one of the four public form profiles", async () => { await rejeitado({ ...lead, perfil: null }); });
  it("rejects arbitrary profiles", async () => { await rejeitado({ ...lead, perfil: "admin" }); });
  for (const bucket of ["email-assets", "logoatualizada"]) {
    it(`anonymous users cannot list objects in ${bucket}`, async () => {
      const response = await fetch(`${url}/storage/v1/object/list/${bucket}`, {
        method: "POST", headers, body: JSON.stringify({ prefix: "", limit: 100, offset: 0 }),
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual([]);
    });
  }
});