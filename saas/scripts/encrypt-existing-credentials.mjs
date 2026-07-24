/**
 * Cifra las credenciales que ya están guardadas en texto plano.
 *
 * Correr desde saas/:
 *   node --env-file=.env.local scripts/encrypt-existing-credentials.mjs          (muestra qué haría)
 *   node --env-file=.env.local scripts/encrypt-existing-credentials.mjs --apply  (lo hace)
 *
 * Es idempotente: `encrypt()` deja pasar lo que ya está cifrado, así que
 * correrlo dos veces no anida nada. Y como `decrypt()` deja pasar el texto
 * plano, la app sigue andando entre que se despliega el código y se corre esto.
 *
 * ⚠️ La clave no se puede cambiar después: `ENCRYPTION_KEY` distinta vuelve
 *    ilegible todo lo cifrado y hay que reconectar cada integración a mano.
 */

import { createClient } from "@supabase/supabase-js";
import { createCipheriv, randomBytes, createHash } from "node:crypto";

const PREFIX = "enc:v1:";

// Copia de lib/crypto.ts: este script corre con node suelto, que no resuelve
// el alias `@/`. Si cambia el formato allá, cambia acá.
function key() {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret || secret.length < 16) {
    console.error("Falta ENCRYPTION_KEY (mín. 16 caracteres). Generá una con: openssl rand -base64 48");
    process.exit(1);
  }
  return createHash("sha256").update(secret).digest();
}
const isEncrypted = (v) => typeof v === "string" && v.startsWith(PREFIX);
function encrypt(plain) {
  if (!plain || isEncrypted(plain)) return plain;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `${PREFIX}${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
}

const APPLY = process.argv.includes("--apply");
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

/** Tablas con columnas de texto que guardan un token. */
const COLUMNAS = [
  { tabla: "google_calendar_integrations", campos: ["access_token", "refresh_token"] },
  { tabla: "crm_integrations", campos: ["access_token", "refresh_token"] },
  { tabla: "social_accounts", campos: ["access_token", "refresh_token"] },
];

/** Tablas con un JSONB de credenciales: se cifra valor por valor. */
const JSONB = [{ tabla: "user_integrations", campo: "credentials" }];

let totalPend = 0;

for (const { tabla, campos } of COLUMNAS) {
  const { data, error } = await admin.from(tabla).select(["id", ...campos].join(", "));
  if (error) {
    console.log(`  ${tabla.padEnd(32)} no se pudo leer (${error.code}) — ¿existe la tabla?`);
    continue;
  }
  const pend = (data ?? []).filter((r) => campos.some((c) => r[c] && !isEncrypted(r[c])));
  console.log(`  ${tabla.padEnd(32)} ${data.length} fila(s), ${pend.length} sin cifrar`);
  totalPend += pend.length;

  if (APPLY) {
    for (const row of pend) {
      const upd = {};
      for (const c of campos) if (row[c]) upd[c] = encrypt(row[c]);
      const { error: e } = await admin.from(tabla).update(upd).eq("id", row.id);
      if (e) console.log(`      ✗ ${row.id}: ${e.message}`);
    }
  }
}

for (const { tabla, campo } of JSONB) {
  const { data, error } = await admin.from(tabla).select(`id, ${campo}`);
  if (error) {
    console.log(`  ${tabla.padEnd(32)} no se pudo leer (${error.code})`);
    continue;
  }
  const pend = (data ?? []).filter((r) =>
    r[campo] && Object.values(r[campo]).some((v) => typeof v === "string" && !isEncrypted(v))
  );
  console.log(`  ${tabla.padEnd(32)} ${data.length} fila(s), ${pend.length} sin cifrar`);
  totalPend += pend.length;

  if (APPLY) {
    for (const row of pend) {
      const out = {};
      for (const [k, v] of Object.entries(row[campo])) out[k] = typeof v === "string" ? encrypt(v) : v;
      const { error: e } = await admin.from(tabla).update({ [campo]: out }).eq("id", row.id);
      if (e) console.log(`      ✗ ${row.id}: ${e.message}`);
    }
  }
}

console.log(
  totalPend === 0
    ? "\nTodo cifrado."
    : APPLY
      ? `\nListo: ${totalPend} fila(s) cifradas.`
      : `\n${totalPend} fila(s) por cifrar. Corré con --apply para hacerlo.`
);
