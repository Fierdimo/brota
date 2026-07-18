import type { VideoProvider, VideoProviderKey } from "./types";
import { heygenProvider } from "./heygen";
import { klingProvider } from "./kling";

export type { VideoProvider, VideoProviderKey, VideoGenRequest, VideoGenJob, VideoGenStatus } from "./types";

const PROVIDERS: Record<VideoProviderKey, VideoProvider> = {
  heygen: heygenProvider,
  kling: klingProvider,
};

export function getVideoProvider(key: VideoProviderKey): VideoProvider {
  return PROVIDERS[key];
}
