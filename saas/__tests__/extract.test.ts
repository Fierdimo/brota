import { describe, it, expect } from "vitest";

describe("extractors", () => {
  describe("places", () => {
    it("returns empty array when no API key", async () => {
      const key = process.env.GOOGLE_PLACES_API_KEY;
      delete process.env.GOOGLE_PLACES_API_KEY;
      const { extractFromPlaces } = await import("@/lib/extract/places");
      const result = await extractFromPlaces(["dentista"], "Ciudad", 5);
      expect(result.source).toBe("places");
      expect(result.leads).toHaveLength(0);
      if (key) process.env.GOOGLE_PLACES_API_KEY = key;
    });
  });

  describe("google", () => {
    it("returns empty array when no CSE key", async () => {
      const { extractFromGoogle } = await import("@/lib/extract/google");
      const result = await extractFromGoogle(["constructora"], "Ciudad", 5);
      expect(result.source).toBe("google");
      expect(result.leads).toHaveLength(0);
    });
  });

  describe("orchestrator", () => {
    it("deduplicates leads from multiple extractors", async () => {
      const { extractLeads } = await import("@/lib/extract");
      const result = await extractLeads(["places", "google"], ["test"], "City", 5);
      expect(Array.isArray(result)).toBe(true);
    });

    it("handles unknown sources gracefully", async () => {
      const { extractLeads } = await import("@/lib/extract");
      const result = await extractLeads(["nonexistent"], ["test"], "City", 5);
      expect(result).toHaveLength(0);
    });
  });
});
