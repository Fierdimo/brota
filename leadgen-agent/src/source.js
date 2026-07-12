// Pipeline completo por terminal: descubre negocios reales (Google Places) y
// los califica con el agente.
// Uso: npm run source -- "restaurantes" "Bogotá" [límite]
import { sourceLeads } from "./sourcing.js";
import { analyzeLeads } from "./agent.js";
import { config } from "./config.js";
import { getCountry } from "./countries.js";

const line = "─".repeat(60);
const icon = (l) => ({ caliente: "🔥", tibio: "🌤️", frío: "❄️" }[l] || "•");

async function main() {
  const giro = process.argv[2];
  const ciudad = process.argv[3] || getCountry(config.country).ciudadPrincipal;
  const limit = Number(process.argv[4]) || 10;

  if (!giro) {
    console.log('Uso: npm run source -- "<giro>" "<ciudad>" [límite]');
    console.log('Ej:  npm run source -- "restaurantes" "Bogotá" 10');
    process.exit(1);
  }

  console.log(`\n🔎 Buscando "${giro}" en ${ciudad} (${getCountry(config.country).nombre})...`);
  const leads = await sourceLeads({ giro, ciudad, limit });
  console.log(`Encontrados: ${leads.length}. Calificando con ${config.model}...\n`);

  const results = await analyzeLeads(leads);

  for (const r of results) {
    console.log(line);
    if (r.error) {
      console.log(`❌ ${r.lead.nombre} — ${r.error}`);
      continue;
    }
    console.log(`${icon(r.fit_label)} ${r.lead.nombre}  [fit ${r.fit_score}/100]`);
    if (r.lead.web) console.log(`   ${r.lead.web}${r.lead.telefono ? " · " + r.lead.telefono : ""}`);
    console.log(`   Dolores: ${r.pain_points.join(" · ")}`);
    console.log(`   ✉️  ${r.email_subject}`);
  }
  console.log(line);
  console.log(`\n✅ ${results.length} leads generados y calificados. Prioriza los 🔥.\n`);
}

main().catch((err) => {
  console.error("\n💥", err.message, "\n");
  process.exit(1);
});
