import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";

/**
 * Cifrado de credenciales de terceros en reposo.
 *
 * La base guarda tokens que permiten actuar EN NOMBRE del cliente: publicar en
 * su Página de Facebook, escribir en su CRM, mandar WhatsApp desde su número.
 * Un volcado de la base no puede ser suficiente para hacer eso. RLS no alcanza:
 * protege de otros usuarios de la app, no de quien lee la base.
 *
 * AES-256-GCM y no CBC: GCM autentica el texto cifrado, así que un token
 * manipulado falla al descifrar en vez de devolver basura que después se manda
 * a la API de un tercero.
 *
 * ── Formato ──────────────────────────────────────────────────────────────
 *
 *   enc:v1:<iv-b64>:<tag-b64>:<datos-b64>
 *
 * El prefijo existe para poder convivir con lo que ya está guardado en texto
 * plano: `decrypt()` devuelve tal cual lo que no lo tenga. Sin eso, cifrar
 * habría sido un corte — todas las integraciones existentes dejaban de andar en
 * el mismo instante — y la migración tendría que ser perfecta al primer intento.
 * El `v1` deja lugar a rotar el algoritmo sin adivinar qué es cada fila.
 */

const PREFIX = "enc:v1:";

/**
 * Clave de 32 bytes derivada de `ENCRYPTION_KEY`.
 *
 * Se pasa por SHA-256 en vez de exigir 32 bytes exactos: así el valor de env
 * puede ser una frase larga y no un blob en base64 que alguien recorta mal al
 * copiarlo. Lo que NO se puede es cambiarla: cambiar la clave vuelve ilegible
 * todo lo cifrado.
 */
function key(): Buffer {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret || secret.length < 16) {
    throw new Error(
      "ENCRYPTION_KEY no configurada (o muy corta). Es obligatoria para guardar " +
        "credenciales de terceros. Generá una con: openssl rand -base64 48"
    );
  }
  return createHash("sha256").update(secret).digest();
}

export function isEncrypted(value: string): boolean {
  return value.startsWith(PREFIX);
}

export function encrypt(plain: string): string {
  if (!plain) return plain;
  // Idempotente: cifrar dos veces dejaría un valor que hay que descifrar dos
  // veces, y nada en el código lo haría.
  if (isEncrypted(plain)) return plain;

  const iv = randomBytes(12); // 96 bits, el tamaño recomendado para GCM
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${data.toString("base64")}`;
}

/** Devuelve el valor sin tocar si no está cifrado (ver nota de formato). */
export function decrypt(value: string): string {
  if (!value || !isEncrypted(value)) return value;

  const [ivB64, tagB64, dataB64] = value.slice(PREFIX.length).split(":");
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error("Credencial cifrada con formato inválido");
  }

  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

/**
 * Cifra los valores string de un objeto de credenciales.
 *
 * `user_integrations.credentials` es un JSONB con forma distinta por proveedor
 * (`{phone_number_id, access_token}` para WhatsApp, `{bot_token}` para
 * Telegram). Cifrar el objeto entero rompería a quien lee un campo suelto, así
 * que se cifra valor por valor y la forma se conserva.
 */
export function encryptFields<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = typeof v === "string" ? encrypt(v) : v;
  }
  return out as T;
}

export function decryptFields<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = typeof v === "string" ? decrypt(v) : v;
  }
  return out as T;
}
