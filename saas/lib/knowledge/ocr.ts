import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const execAsync = promisify(execFile);

const OCR_SCRIPT = join(process.cwd(), "scripts", "ocr.py");

type OcrResult =
  | { ok: true; text: string; pages: number; source: string }
  | { ok: false; error: string };

export async function runOcr(filePath: string): Promise<OcrResult> {
  const pythonBin = process.env.PYTHON_BIN || "python3";
  try {
    const { stdout } = await execAsync(pythonBin, [
      OCR_SCRIPT,
      filePath,
      "--format",
      "json",
    ]);
    return JSON.parse(stdout);
  } catch (err) {
    return {
      ok: false,
      error: (err as Error).message,
    };
  }
}

export async function runOcrBuffer(
  buffer: Buffer,
  filename: string,
): Promise<OcrResult> {
  const tmp = join(tmpdir(), `ocr-${Date.now()}-${filename}`);
  try {
    await writeFile(tmp, buffer);
    return await runOcr(tmp);
  } finally {
    unlink(tmp).catch(() => {});
  }
}
