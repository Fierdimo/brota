import { describe, it, expect } from "vitest";
import {
  formatsForPlatform,
  isFormatValidForPlatform,
  isPlatform,
  isContentFormat,
  buildDraftInstructions,
  buildContentFormatInstructions,
} from "@/lib/content-format";

describe("formatsForPlatform", () => {
  it("linkedin y twitter ofrecen post de texto + imagen gratis", () => {
    expect(formatsForPlatform("linkedin")).toEqual(["post", "template_image"]);
    expect(formatsForPlatform("twitter")).toEqual(["post", "template_image"]);
  });

  it("tiktok, instagram y facebook ofrecen guion + los dos proveedores pagos + los dos gratis", () => {
    for (const platform of ["tiktok", "instagram", "facebook"] as const) {
      expect(formatsForPlatform(platform)).toEqual([
        "video_script",
        "avatar_video",
        "generative_clip",
        "template_video",
        "template_image",
      ]);
    }
  });
});

describe("isFormatValidForPlatform", () => {
  it("rechaza combinaciones que no tienen sentido", () => {
    expect(isFormatValidForPlatform("linkedin", "avatar_video")).toBe(false);
    expect(isFormatValidForPlatform("tiktok", "post")).toBe(false);
  });

  it("acepta las combinaciones válidas", () => {
    expect(isFormatValidForPlatform("linkedin", "post")).toBe(true);
    expect(isFormatValidForPlatform("tiktok", "avatar_video")).toBe(true);
  });
});

describe("isPlatform / isContentFormat", () => {
  it("rechazan valores fuera de la lista", () => {
    expect(isPlatform("youtube")).toBe(false);
    expect(isPlatform("linkedin")).toBe(true);
    expect(isContentFormat("full_video")).toBe(false);
    expect(isContentFormat("post")).toBe(true);
  });
});

describe("buildContentFormatInstructions", () => {
  it("post: pide JSON con body y hashtags, sin mencionar escenas", () => {
    const block = buildContentFormatInstructions("linkedin", "post");
    expect(block).toContain('"body"');
    expect(block).not.toContain("scenes");
  });

  it("post en twitter menciona el límite de 280 caracteres", () => {
    expect(buildContentFormatInstructions("twitter", "post")).toMatch(/280 caracteres/);
  });

  it("video_script/avatar_video/generative_clip piden el MISMO guion (hook+scenes+caption)", () => {
    for (const format of ["video_script", "avatar_video", "generative_clip"] as const) {
      const block = buildContentFormatInstructions("tiktok", format);
      expect(block).toContain('"hook"');
      expect(block).toContain('"scenes"');
      expect(block).toContain('"caption"');
      expect(block).toMatch(/NO podés\s+generar un video/);
    }
  });

  it("template_video: pide CONTENIDO estructurado (slides/foto), no HTML", () => {
    const block = buildContentFormatInstructions("tiktok", "template_video");
    expect(block).toContain("===SLIDES===");
    expect(block).toContain("===PHOTO_QUERY===");
    expect(block).toContain("===DURATION===");
    expect(block).not.toContain("===HTML===");
    expect(block).not.toContain('"scenes"');
  });

  it("template_image: pide headline/subtext estructurado, sin HTML ni escenas", () => {
    const block = buildContentFormatInstructions("linkedin", "template_image");
    expect(block).toContain("===HEADLINE===");
    expect(block).toContain("===SUBTEXT===");
    expect(block).not.toContain("===HTML===");
    expect(block).not.toContain("scenes");
  });

  it("sin libreto (2 argumentos) no antepone ningún bloque de contexto", () => {
    const block = buildContentFormatInstructions("linkedin", "post");
    expect(block).not.toContain("Libreto ya aprobado");
  });

  it("con libreto aprobado, antepone su contexto para que el LLM lo adapte en vez de inventar", () => {
    const block = buildContentFormatInstructions("linkedin", "post", {
      keyMessage: "Nuestro nuevo servicio ahorra tiempo",
      talkingPoints: "Rápido de configurar; Sin costo de instalación",
      hashtags: "negocio, productividad",
      cta: "Escribinos para una demo",
    });
    expect(block).toContain("Libreto ya aprobado");
    expect(block).toContain("Nuestro nuevo servicio ahorra tiempo");
    expect(block).toContain("Rápido de configurar; Sin costo de instalación");
    expect(block).toContain("Escribinos para una demo");
  });
});

describe("buildDraftInstructions", () => {
  it("pide key_message/talking_points/hashtags/cta a partir del objetivo", () => {
    const block = buildDraftInstructions("promocionar el nuevo menú de la semana");
    expect(block).toContain("promocionar el nuevo menú de la semana");
    expect(block).toContain('"key_message"');
    expect(block).toContain('"talking_points"');
    expect(block).toContain('"cta"');
  });

  it("es platform-agnóstico: no pide ninguna de las estructuras específicas de la etapa 2 (post o guion con escenas)", () => {
    const block = buildDraftInstructions("cualquier objetivo");
    expect(block).not.toContain('"scenes"');
    expect(block).not.toContain('"body"');
    expect(block).not.toMatch(/280 caracteres/);
  });
});
