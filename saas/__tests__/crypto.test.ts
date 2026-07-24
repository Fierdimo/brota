import { describe, it, expect, beforeAll } from "vitest";

beforeAll(() => {
  process.env.ENCRYPTION_KEY = "clave-de-prueba-suficientemente-larga-1234567890";
});

describe("cifrado de credenciales", () => {
  it("ida y vuelta devuelve el original", async () => {
    const { encrypt, decrypt } = await import("@/lib/crypto");
    const token = "EAAG1234567890abcdefTOKEN";
    expect(decrypt(encrypt(token))).toBe(token);
  });

  it("el texto cifrado no contiene el original", async () => {
    const { encrypt } = await import("@/lib/crypto");
    const token = "secreto-que-no-debe-verse";
    expect(encrypt(token)).not.toContain(token);
  });

  it("dos cifrados del mismo valor dan distinto (IV aleatorio)", async () => {
    const { encrypt, decrypt } = await import("@/lib/crypto");
    const a = encrypt("mismo-valor");
    const b = encrypt("mismo-valor");
    // Si fueran iguales, comparar dos filas revelaría que guardan lo mismo.
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe(decrypt(b));
  });

  it("deja pasar el texto plano: convive con lo ya guardado", async () => {
    const { decrypt, isEncrypted } = await import("@/lib/crypto");
    const viejo = "token-guardado-antes-de-cifrar";
    expect(isEncrypted(viejo)).toBe(false);
    expect(decrypt(viejo)).toBe(viejo);
  });

  it("cifrar dos veces no anida", async () => {
    const { encrypt, decrypt } = await import("@/lib/crypto");
    const una = encrypt("token");
    expect(encrypt(una)).toBe(una);
    expect(decrypt(una)).toBe("token");
  });

  it("un valor manipulado falla en vez de devolver basura", async () => {
    const { encrypt, decrypt } = await import("@/lib/crypto");
    const cifrado = encrypt("token-original");
    // Cambiar un carácter de los datos: GCM lo detecta por el tag.
    const partes = cifrado.split(":");
    partes[4] = Buffer.from("otra-cosa-distinta").toString("base64");
    expect(() => decrypt(partes.join(":"))).toThrow();
  });

  it("los strings vacíos no se rompen", async () => {
    const { encrypt, decrypt } = await import("@/lib/crypto");
    expect(encrypt("")).toBe("");
    expect(decrypt("")).toBe("");
  });

  it("encryptFields conserva la forma y no toca los no-string", async () => {
    const { encryptFields, decryptFields } = await import("@/lib/crypto");
    const creds = { phone_number_id: "123456", access_token: "EAAG-secreto", activo: true };
    const cifrado = encryptFields(creds);

    expect(Object.keys(cifrado).sort()).toEqual(["access_token", "activo", "phone_number_id"]);
    expect(cifrado.activo).toBe(true);
    expect(cifrado.access_token).not.toBe(creds.access_token);
    expect(decryptFields(cifrado)).toEqual(creds);
  });

  it("sin ENCRYPTION_KEY, cifrar falla con un mensaje que dice qué hacer", async () => {
    const { encrypt } = await import("@/lib/crypto");
    const saved = process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEY = "";
    try {
      // Falla ruidoso en vez de guardar el token en claro sin avisar.
      expect(() => encrypt("token")).toThrow(/ENCRYPTION_KEY/);
    } finally {
      process.env.ENCRYPTION_KEY = saved;
    }
  });
});
