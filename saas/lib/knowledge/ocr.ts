import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const execAsync = promisify(execFile);

type OcrResult =
  | { ok: true; text: string; pages: number; source: string }
  | { ok: false; error: string };

// ── Vision API via Kimi ─────────────────────────────────────

const VISION_MODEL = "kimi-k2.6";
const API_URL = "https://api.moonshot.ai/v1/chat/completions";

async function visionExtractText(
  buffer: Buffer,
  filename: string,
  mimeType: string,
): Promise<{ text: string; pages: number }> {
  const apiKey = process.env.MOONSHOT_API_KEY;
  if (!apiKey) throw new Error("MOONSHOT_API_KEY no configurada");

  const base64 = buffer.toString("base64");
  const dataUrl = `data:${mimeType};base64,${base64}`;

  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: VISION_MODEL,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image_url",
              image_url: { url: dataUrl },
            },
            {
              type: "text",
              text: `Extrae TODO el texto visible de esta imagen de manera precisa y fiel al original.
Reglas:
- Mantén la estructura original (listas, tablas, títulos, etc.)
- Incluye números, precios, teléfonos, direcciones tal cual aparecen
- Si hay texto en múltiples idiomas, extrae todos
- No inventes ni interpretes contenido
- Responde SOLO con el texto extraído, sin comentarios adicionales`,
            },
          ],
        },
      ],
      temperature: 1,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Vision API error ${res.status}: ${err}`);
  }

  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || "";
  const tokens = (data.usage?.total_tokens || 0);

  return { text: text.trim(), pages: 1 };
}

// ── PDF text extraction (pypdf) ──────────────────────────────

async function pdfExtractText(buffer: Buffer, filename: string): Promise<{ text: string; pages: number; needsVision: boolean }> {
  const tmp = join(tmpdir(), `ocr-pdf-${Date.now()}-${filename}`);
  try {
    await writeFile(tmp, buffer);
    const pythonBin = process.env.PYTHON_BIN || "python3";
    const script = join(process.cwd(), "scripts", "ocr.py");
    const { stdout } = await execAsync(pythonBin, [script, tmp, "--format", "json"]);
    const result = JSON.parse(stdout);

    if (!result.ok) {
      return { text: "", pages: 1, needsVision: true };
    }

    // Si pypdf no extrajo texto (PDF escaneado), usar vision
    const hasText = result.text && result.text.trim().length > 10 && !result.text.includes("(imagen escaneada)") && !result.text.includes("(sin texto)");
    return {
      text: result.text || "",
      pages: result.pages || 1,
      needsVision: !hasText,
    };
  } finally {
    unlink(tmp).catch(() => {});
  }
}

// ── Main OCR function ────────────────────────────────────────

const MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".tiff": "image/tiff",
  ".tif": "image/tiff",
  ".bmp": "image/bmp",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".tiff", ".tif", ".bmp", ".webp", ".gif"]);

export async function runOcr(filePath: string): Promise<OcrResult> {
  try {
    const buffer = await readFile(filePath);
    const ext = filePath.substring(filePath.lastIndexOf(".")).toLowerCase();
    const filename = filePath.split("/").pop() || filePath;
    return await runOcrFromBuffer(buffer, filename, MIME_MAP[ext] || "application/octet-stream");
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export async function runOcrBuffer(
  buffer: Buffer,
  filename: string,
): Promise<OcrResult> {
  const ext = filename.substring(filename.lastIndexOf(".")).toLowerCase();
  const mimeType = MIME_MAP[ext] || "application/octet-stream";
  return runOcrFromBuffer(buffer, filename, mimeType);
}

async function runOcrFromBuffer(
  buffer: Buffer,
  filename: string,
  mimeType: string,
): Promise<OcrResult> {
  const ext = filename.substring(filename.lastIndexOf(".")).toLowerCase();

  try {
    // Para PDFs: intentar pypdf primero, si no hay texto usar vision
    if (ext === ".pdf") {
      const pdfResult = await pdfExtractText(buffer, filename);
      if (!pdfResult.needsVision && pdfResult.text) {
        return { ok: true, text: pdfResult.text, pages: pdfResult.pages, source: filename };
      }
      // PDF escaneado o sin texto → vision
      const visionResult = await visionExtractText(buffer, filename, mimeType);
      return { ok: true, text: visionResult.text, pages: pdfResult.pages, source: filename };
    }

    // Para imágenes: vision directamente
    if (IMAGE_EXTS.has(ext)) {
      const visionResult = await visionExtractText(buffer, filename, mimeType);
      return { ok: true, text: visionResult.text, pages: 1, source: filename };
    }

    return { ok: false, error: `Formato no soportado: ${ext}` };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
