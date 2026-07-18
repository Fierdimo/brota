import { createHmac } from "node:crypto";
import type { VideoProvider, VideoGenRequest, VideoGenJob, VideoGenStatus } from "./types";
import { usdToCredits } from "./types";

// Clip generativo sin diálogo (B-roll/atmósfera), ~$0.075-$0.17/seg. Kling autentica con
// un JWT firmado HS256 (no una API key estática): se genera acá mismo con node:crypto,
// sin agregar una librería de JWT nueva. La duración de Kling text2video es de valores
// fijos (5 o 10 segundos), no arbitraria — se redondea al soportado más cercano.
//
// Mismo disclaimer que en heygen.ts: los endpoints siguen el esquema documentado de la
// API oficial de Kling a julio 2026; verificar contra la documentación vigente al cargar
// credenciales reales.

const API_BASE = "https://api.klingai.com";
const USD_PER_SECOND = 0.1; // punto medio del rango publicado ($0.075-$0.17/seg)
const SUPPORTED_DURATIONS = [5, 10] as const;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable de entorno ${name} para generar video con Kling`);
  return value;
}

function base64url(input: Buffer): string {
  return input.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function signKlingJwt(accessKey: string, secretKey: string): string {
  const header = { alg: "HS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: accessKey, exp: now + 1800, nbf: now - 5 };

  const encodedHeader = base64url(Buffer.from(JSON.stringify(header)));
  const encodedPayload = base64url(Buffer.from(JSON.stringify(payload)));
  const signature = base64url(
    createHmac("sha256", secretKey).update(`${encodedHeader}.${encodedPayload}`).digest()
  );

  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

function nearestSupportedDuration(durationSeconds: number): (typeof SUPPORTED_DURATIONS)[number] {
  return SUPPORTED_DURATIONS.reduce((best, d) =>
    Math.abs(d - durationSeconds) < Math.abs(best - durationSeconds) ? d : best
  );
}

function authHeader(): { Authorization: string } {
  const accessKey = requireEnv("KLING_ACCESS_KEY");
  const secretKey = requireEnv("KLING_SECRET_KEY");
  return { Authorization: `Bearer ${signKlingJwt(accessKey, secretKey)}` };
}

export const klingProvider: VideoProvider = {
  key: "kling",

  async start(req: VideoGenRequest): Promise<VideoGenJob> {
    const duration = nearestSupportedDuration(req.durationSeconds);

    const res = await fetch(`${API_BASE}/v1/videos/text2video`, {
      method: "POST",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({
        model_name: "kling-v1",
        prompt: req.script,
        duration: String(duration),
        aspect_ratio: "9:16",
      }),
    });

    const data = await res.json();
    if (!res.ok || !data?.data?.task_id) {
      throw new Error(`Kling: error iniciando la generación (${res.status}) — ${data?.message || JSON.stringify(data)}`);
    }

    return { providerJobId: data.data.task_id as string };
  },

  async checkStatus(providerJobId: string): Promise<VideoGenStatus> {
    const res = await fetch(`${API_BASE}/v1/videos/text2video/${encodeURIComponent(providerJobId)}`, {
      headers: authHeader(),
    });

    const data = await res.json();
    if (!res.ok) {
      return { status: "failed", error: `Kling: error consultando estado (${res.status}) — ${JSON.stringify(data)}` };
    }

    const taskStatus = data?.data?.task_status as string | undefined;
    if (taskStatus === "succeed") {
      const videoUrl = data?.data?.task_result?.videos?.[0]?.url as string | undefined;
      if (!videoUrl) return { status: "failed", error: "Kling reportó éxito pero sin URL de video" };
      return { status: "done", videoUrl };
    }
    if (taskStatus === "failed") {
      return { status: "failed", error: data?.data?.task_status_msg || "Kling reportó la generación como fallida" };
    }
    return { status: "pending" };
  },

  estimateCredits(durationSeconds: number): number {
    const duration = nearestSupportedDuration(durationSeconds);
    return usdToCredits(USD_PER_SECOND * duration);
  },
};
