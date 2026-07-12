// Demo por terminal: analiza los leads de ejemplo y los imprime bonito.
// Uso: npm run demo
import { analyzeLeads } from "./agent.js";
import { sampleLeads } from "./leads.js";
import { config } from "./config.js";

const line = "─".repeat(60);

function icon(label) {
  return { caliente: "🔥", tibio: "🌤️", frío: "❄️" }[label] || "•";
}

async function main() {
  console.log(`\n🤖 LeadGen Agent — ${config.despacho.nombre}`);
  console.log(`Modelo: ${config.model} · Leads: ${sampleLeads.length}\n`);
  console.log("Analizando...\n");

  const results = await analyzeLeads(sampleLeads);

  for (const r of results) {
    console.log(line);
    if (r.error) {
      console.log(`❌ ${r.lead.nombre} — error: ${r.error}`);
      continue;
    }
    console.log(`${icon(r.fit_label)} ${r.lead.nombre}  [fit ${r.fit_score}/100 · ${r.fit_label}]`);
    console.log(`   ${r.reasoning}`);
    console.log(`   Dolores: ${r.pain_points.join(" · ")}`);
    console.log(`   Canal: ${r.recommended_channel} · Seguimiento en ${r.follow_up_days} días`);
    console.log(`\n   ✉️  ${r.email_subject}`);
    console.log(
      r.email_body
        .split("\n")
        .map((l) => "   " + l)
        .join("\n"),
    );
    console.log("");
  }
  console.log(line);
  const promedio =
    results.filter((r) => r.fit_score != null).reduce((a, r) => a + r.fit_score, 0) /
    results.filter((r) => r.fit_score != null).length;
  console.log(`\n✅ Listo. Fit promedio: ${Math.round(promedio)}/100`);
  console.log("Prioriza los 🔥 para tu outreach de esta semana.\n");
}

main().catch((err) => {
  console.error("\n💥", err.message, "\n");
  process.exit(1);
});
