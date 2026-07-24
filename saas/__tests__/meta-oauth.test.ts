import { describe, it, expect, beforeAll, vi, afterEach } from "vitest";

beforeAll(() => {
  process.env.META_APP_ID = "123456";
  process.env.META_APP_SECRET = "secreto-de-prueba-para-firmar-el-state";
});

afterEach(() => {
  vi.useRealTimers();
});

describe("state del OAuth de Meta", () => {
  it("ida y vuelta devuelve el mismo usuario", async () => {
    const { signState, verifyState } = await import("@/lib/social/meta-oauth");
    const uid = "8f14e45f-ceea-467a-9f0f-1c2a3b4c5d6e";
    expect(verifyState(signState(uid))).toBe(uid);
  });

  it("dos states del mismo usuario son distintos", async () => {
    const { signState } = await import("@/lib/social/meta-oauth");
    // Si fueran iguales, uno filtrado serviría para siempre.
    expect(signState("u1")).not.toBe(signState("u1"));
  });

  it("rechaza un state fabricado: el ataque de vinculación de cuentas", async () => {
    const { verifyState } = await import("@/lib/social/meta-oauth");
    // Un atacante que conoce el id de la víctima arma esto e intenta que su
    // Facebook quede conectado a la cuenta de ella.
    const falso = Buffer.from("victima-user-id.9999999999999.abcd").toString("base64url") + ".firmafalsa";
    expect(verifyState(falso)).toBeNull();
  });

  it("rechaza si le cambian el usuario a un state válido", async () => {
    const { signState, verifyState } = await import("@/lib/social/meta-oauth");
    const valido = signState("usuario-real");
    const [, mac] = valido.split(".");
    const manipulado =
      Buffer.from(`otro-usuario.${Date.now()}.aaaa`).toString("base64url") + "." + mac;
    expect(verifyState(manipulado)).toBeNull();
  });

  it("rechaza uno vencido", async () => {
    const { signState, verifyState } = await import("@/lib/social/meta-oauth");
    const s = signState("u1");
    // 11 minutos después: el TTL son 10.
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    expect(verifyState(s)).toBeNull();
  });

  it("no explota con basura", async () => {
    const { verifyState } = await import("@/lib/social/meta-oauth");
    for (const x of [null, "", "sin-punto", "a.b", "...", "%%%.%%%"]) {
      expect(verifyState(x as string | null)).toBeNull();
    }
  });
});

describe("configuración de Meta", () => {
  it("metaConfigured refleja las variables de entorno", async () => {
    const { metaConfigured } = await import("@/lib/social/meta-oauth");
    expect(metaConfigured()).toBe(true);

    const saved = process.env.META_APP_ID;
    process.env.META_APP_ID = "";
    expect(metaConfigured()).toBe(false);
    process.env.META_APP_ID = saved;
  });

  it("la URL de autorización lleva los permisos y el state", async () => {
    const { authUrl, META_SCOPES } = await import("@/lib/social/meta-oauth");
    const url = new URL(authUrl("u1"));

    expect(url.origin + url.pathname).toContain("facebook.com");
    expect(url.searchParams.get("client_id")).toBe("123456");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("state")).toBeTruthy();

    const scopes = (url.searchParams.get("scope") ?? "").split(",");
    for (const s of META_SCOPES) expect(scopes).toContain(s);
    // Sin este, /me/accounts vuelve vacío y no hay Páginas que elegir.
    expect(scopes).toContain("pages_show_list");
  });
});
