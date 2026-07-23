import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const OUT = "/private/tmp/claude-501/-Users-gregoriomorales-Documents-projects-brota/0ad23475-314a-4f19-9242-d15eb091d10c/scratchpad";
const projectRef = "lyghmkcceoqommfdkoze";
const BASE = "http://localhost:3737";
const AGENT_ID = "45539a34-0d86-4ded-9d81-952ef3b316ae";

const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const { data } = await anon.auth.signInWithPassword({ email: "verify-agents-ui@example.com", password: "Verify1234!" });
const s = data.session;
const cookieValue = "base64-" + Buffer.from(JSON.stringify({
  access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at,
  expires_in: s.expires_in, token_type: "bearer", user: s.user,
})).toString("base64");

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript(() => {
  const st = document.createElement("style");
  st.textContent = "nextjs-portal{display:none!important}";
  document.head.appendChild(st);
});
await ctx.addCookies([{ name: `sb-${projectRef}-auth-token`, value: cookieValue,
  domain: "localhost", path: "/", httpOnly: false, secure: false, sameSite: "Lax" }]);

const p = await ctx.newPage();
p.on("console", m => { if (m.type() === "error") console.log("  [console.error]", m.text().slice(0,160)); });

// ── /agents list: check the entry label ──
await p.goto(`${BASE}/agents`, { waitUntil: "networkidle" });
await p.waitForFunction(() => document.querySelector("h1")?.textContent?.includes("Mis agentes"), { timeout: 20000 }).catch(()=>{});
await p.waitForTimeout(1500);
await p.screenshot({ path: `${OUT}/F1-agents-list.png`, fullPage: true });
const cardActions = await p.$$eval('.card a, .card button', els => els.map(e=>(e.textContent||"").trim()).filter(Boolean));
console.log("CARD ACTIONS:", JSON.stringify(cardActions));
console.log("says 'Configurar'?", cardActions.some(t=>/Configurar/.test(t)));
console.log("says 'Abrir'?", cardActions.some(t=>/Abrir/.test(t)));

// ── agent detail: outputs organization + repeat generation ──
await p.goto(`${BASE}/agents/${AGENT_ID}`, { waitUntil: "networkidle" });
await p.waitForTimeout(3500);
await p.screenshot({ path: `${OUT}/F2-agent-detail.png`, fullPage: true });
const txt = await p.$eval("body", e => e.innerText);
console.log("---- DETAIL (from 'Definí') ----");
console.log(txt.slice(txt.indexOf("Definí")).slice(0, 1200));
const btns = await p.$$eval("button", els => els.map(e=>(e.textContent||"").trim()).filter(Boolean));
console.log("BUTTONS:", JSON.stringify(btns));

await browser.close();
console.log("done");
