/**
 * Vacía los buckets de storage antes de aplicar el baseline.
 *
 * Correr desde saas/:
 *   node --env-file=.env.local scripts/reset-storage.mjs          (pregunta antes)
 *   node --env-file=.env.local scripts/reset-storage.mjs --yes    (sin preguntar)
 *
 * Por qué existe: el baseline no puede borrar los archivos por SQL. Supabase
 * protege `storage.objects` con un trigger (`storage.protect_delete()`) que
 * rechaza el DELETE directo, porque borrar la fila dejaría el blob huérfano en
 * el almacenamiento — ocupando espacio que ya nadie puede ver ni liberar. La
 * Storage API borra las dos cosas.
 *
 * ⚠️  DESTRUCTIVO: borra TODOS los archivos de los buckets listados.
 */

import { createClient } from "@supabase/supabase-js";
import { createInterface } from "node:readline/promises";

const BUCKETS = ["documents", "content-videos"];

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");
  console.error("Corré con: node --env-file=.env.local scripts/reset-storage.mjs");
  process.exit(1);
}

const admin = createClient(url, key, { auth: { persistSession: false } });

/**
 * Lista todos los objetos de un bucket, recursivo.
 *
 * `list()` no baja a los subdirectorios solo, y acá los paths son
 * `<user_id>/<archivo>`, así que sin recursión no encontraría nada: solo vería
 * las "carpetas". Se reconocen porque vienen con `id: null`.
 */
async function listAll(bucket, prefix = "") {
  const found = [];
  const PAGE = 100;

  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage
      .from(bucket)
      .list(prefix, { limit: PAGE, offset });

    if (error) throw new Error(`listando ${bucket}/${prefix}: ${error.message}`);
    if (!data || data.length === 0) break;

    for (const entry of data) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) {
        found.push(...(await listAll(bucket, path)));   // es carpeta
      } else {
        found.push(path);
      }
    }

    if (data.length < PAGE) break;
  }

  return found;
}

async function emptyBucket(bucket, dryRun) {
  let paths;
  try {
    paths = await listAll(bucket);
  } catch (err) {
    console.log(`  ${bucket}: no se pudo leer (${err.message}) — puede que no exista todavía`);
    return 0;
  }

  if (paths.length === 0) {
    console.log(`  ${bucket}: ya está vacío`);
    return 0;
  }

  if (dryRun) {
    console.log(`  ${bucket}: ${paths.length} archivo(s)`);
    for (const p of paths.slice(0, 5)) console.log(`      ${p}`);
    if (paths.length > 5) console.log(`      ... y ${paths.length - 5} más`);
    return paths.length;
  }

  // remove() acepta hasta unos cientos por llamada; se va de a 100 para no
  // pasarse con buckets grandes.
  let borrados = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const lote = paths.slice(i, i + 100);
    const { error } = await admin.storage.from(bucket).remove(lote);
    if (error) throw new Error(`borrando de ${bucket}: ${error.message}`);
    borrados += lote.length;
  }
  console.log(`  ${bucket}: ${borrados} archivo(s) borrados`);
  return borrados;
}

// ── main ──

console.log(`Proyecto: ${url}\n`);
console.log("Se va a vaciar:");
let total = 0;
for (const b of BUCKETS) total += await emptyBucket(b, true);

if (total === 0) {
  console.log("\nNo hay nada que borrar.");
  process.exit(0);
}

if (!process.argv.includes("--yes")) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\n¿Borrar ${total} archivo(s)? Esto no se puede deshacer [escribí "si"]: `);
  rl.close();
  if (answer.trim().toLowerCase() !== "si") {
    console.log("Cancelado, no se borró nada.");
    process.exit(0);
  }
}

console.log("\nBorrando...");
for (const b of BUCKETS) await emptyBucket(b, false);
console.log("\nListo. Ahora sí podés correr las 4 partes del baseline.");
