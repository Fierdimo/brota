import type { VideoProvider, VideoGenRequest, VideoGenJob, VideoGenStatus } from "./types";
import { usdToCredits } from "./types";

// Avatar hablando con labios sincronizados al guion. Pay-as-you-go real (sin mínimo
// mensual), ~$0.017-$0.067/seg según el avatar — se usa el tier económico por defecto.
// Requiere HEYGEN_API_KEY + un HEYGEN_AVATAR_ID/HEYGEN_VOICE_ID ya elegidos desde el
// dashboard de HeyGen (son IDs propios de la cuenta, no hay forma de adivinarlos).
//
// Los endpoints/payloads siguen el esquema documentado de la API v2 de HeyGen a julio
// 2026 (POST /v2/video/generate + GET /v1/video_status.get). Como no hay credenciales
// reales para probar contra la API en vivo durante esta implementación, conviene
// verificar el shape exacto contra la documentación vigente al cargar las API keys
// reales — si algo cambió, el error de la llamada real lo va a delatar rápido (la
// función no falla en silencio, tira con el mensaje de error de la API).

const API_BASE = "https://api.heygen.com";
const USD_PER_SECOND = 0.02; // tier económico (Avatar III Digital Twin, ~$0.017-$0.02/seg)

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable de entorno ${name} para generar video con HeyGen`);
  return value;
}

export const heygenProvider: VideoProvider = {
  key: "heygen",

  async start(req: VideoGenRequest): Promise<VideoGenJob> {
    const apiKey = requireEnv("HEYGEN_API_KEY");
    const avatarId = requireEnv("HEYGEN_AVATAR_ID");
    const voiceId = requireEnv("HEYGEN_VOICE_ID");

    const res = await fetch(`${API_BASE}/v2/video/generate`, {
      method: "POST",
      headers: {
        "X-Api-Key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        video_inputs: [
          {
            character: { type: "avatar", avatar_id: avatarId, avatar_style: "normal" },
            voice: { type: "text", input_text: req.script, voice_id: voiceId },
          },
        ],
        // Vertical: formato nativo de TikTok/Instagram Reels/Facebook Reels.
        dimension: { width: 720, height: 1280 },
      }),
    });

    const data = await res.json();
    if (!res.ok || !data?.data?.video_id) {
      throw new Error(`HeyGen: error iniciando la generación (${res.status}) — ${data?.error?.message || JSON.stringify(data)}`);
    }

    return { providerJobId: data.data.video_id as string };
  },

  async checkStatus(providerJobId: string): Promise<VideoGenStatus> {
    const apiKey = requireEnv("HEYGEN_API_KEY");

    const res = await fetch(`${API_BASE}/v1/video_status.get?video_id=${encodeURIComponent(providerJobId)}`, {
      headers: { "X-Api-Key": apiKey },
    });

    const data = await res.json();
    if (!res.ok) {
      return { status: "failed", error: `HeyGen: error consultando estado (${res.status}) — ${JSON.stringify(data)}` };
    }

    const status = data?.data?.status as string | undefined;
    if (status === "completed" && data?.data?.video_url) {
      return { status: "done", videoUrl: data.data.video_url as string };
    }
    if (status === "failed") {
      return { status: "failed", error: data?.data?.error?.message || "HeyGen reportó la generación como fallida" };
    }
    return { status: "pending" };
  },

  estimateCredits(durationSeconds: number): number {
    return usdToCredits(USD_PER_SECOND * durationSeconds);
  },
};
