import type { SocialPlatform, SocialPublisher } from "./types";
import { facebookPublisher, instagramPublisher } from "./meta";

export type {
  SocialPlatform,
  SocialPublisher,
  PublishRequest,
  PublishResult,
} from "./types";

/**
 * Plataformas que se pueden publicar hoy.
 *
 * TikTok, LinkedIn y Twitter están en el CHECK de `social_accounts` porque el
 * esquema los contempla, pero todavía no tienen publicador: conectarlos sin
 * poder publicar sería prometer algo que no existe.
 */
const PUBLISHERS: Partial<Record<SocialPlatform, SocialPublisher>> = {
  facebook: facebookPublisher,
  instagram: instagramPublisher,
};

export function getPublisher(platform: string): SocialPublisher | null {
  return PUBLISHERS[platform as SocialPlatform] ?? null;
}

export function isPublishablePlatform(platform: string): boolean {
  return getPublisher(platform) !== null;
}

/** Las que la UI puede ofrecer para conectar. */
export const PUBLISHABLE_PLATFORMS = Object.keys(PUBLISHERS) as SocialPlatform[];
