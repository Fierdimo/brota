import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const OUT = "/private/tmp/claude-501/-Users-gregoriomorales-Documents-projects-brota/0ad23475-314a-4f19-9242-d15eb091d10c/scratchpad";
const email = "verify-agents-ui@example.com";
const password = "Verify1234!";
const projectRef = "lyghmkcceoqommfdkoze";
const BASE = "http://localhost:3737";
const AGENT_ID = "45539a34-0d86-4ded-9d81-952ef3b316ae";

const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const { data } = await anon.auth.signInWithPassword({ email, password });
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
p.on("console", m => { if (m.type() === "error") console.log("  [console.error]", m.text().slice(0,200)); });
// log API responses for content-outputs
p.on("response", async r => {
  const u = r.url();
  if (u.includes("content-outputs") || u.includes("content-drafts")) {
    let bodyTxt = "";
    try { bodyTxt = (await r.text()).slice(0, 300); } catch {}
    console.log(`  [API ${r.request().method()} ${r.status()}] ${u.split("/agents/")[1]} -> ${bodyTxt}`);
  }
});

await p.goto(`${BASE}/agents/${AGENT_ID}`, { waitUntil: "networkidle" });
await p.waitForTimeout(2500);
await p.screenshot({ path: `${OUT}/03-draft-list.png`, fullPage: true });

const t0 = await p.$eval("body", e => e.innerText);
console.log("STEP0 draft visible?:", /Aprobado|Agregar plataforma/.test(t0));

// Click "+ Agregar plataforma"
const addBtn = await p.$('button:has-text("Agregar plataforma")');
if (!addBtn) { console.log("!! no 'Agregar plataforma' button found"); await browser.close(); process.exit(1); }
await addBtn.click();
await p.waitForTimeout(1000);
await p.screenshot({ path: `${OUT}/04-wizard-platform.png`, fullPage: true });
console.log("STEP1 wizard text:", (await p.$eval("body", e=>e.innerText)).match(/Paso[^\n]*/)?.[0]);

// select platform + format
const selects = await p.$$("select");
console.log("selects on page:", selects.length);
// platform select is first inside wizard
await selects[0].selectOption("instagram").catch(async()=>{ console.log("platform opts:", await selects[0].$$eval("option", o=>o.map(x=>x.value))); });
await p.waitForTimeout(300);
// re-query selects (format enabled now)
const selects2 = await p.$$("select");
const fmtOpts = await selects2[1].$$eval("option", o=>o.map(x=>x.value));
console.log("format options:", JSON.stringify(fmtOpts));
await selects2[1].selectOption("video_script"); // no external cost, fast-ish (still LLM)
await p.waitForTimeout(300);

// click + Agregar
await p.click('button:has-text("Agregar")');
await p.waitForTimeout(500);
await p.screenshot({ path: `${OUT}/05-selection-added.png`, fullPage: true });

// click Generar
const genBtn = await p.$('button:has-text("Generar")');
console.log("Generar button text:", genBtn ? await genBtn.textContent() : "none");
await genBtn.click();
console.log("clicked Generar, waiting for API...");
await p.waitForTimeout(12000);
await p.screenshot({ path: `${OUT}/06-after-generate.png`, fullPage: true });
console.log("STEP-final wizard text:", (await p.$eval("body", e=>e.innerText)).slice(0,800));

await browser.close();
console.log("done");
