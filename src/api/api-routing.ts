/**
 * Pailing channel HTTP routing: configurable base URL + path prefix + per-endpoint overrides.
 * No default Tencent/ilink paths — callers must set `channels.openclaw-pailing.apiBaseUrl` or `PAILING_API_BASE_URL`.
 */

export type PailingEndpointKey =
  | "start_pairing"
  | "poll_pairing"
  | "pull_updates"
  | "send_message"
  | "get_config"
  | "send_typing"
  | "get_upload_url";

export type PailingEndpointsOverrides = Partial<Record<PailingEndpointKey, string>>;

export type PailingApiRouting = {
  apiPathPrefix: string;
  endpoints?: PailingEndpointsOverrides;
};

export const DEFAULT_API_PATH_PREFIX = "/api/openclaw-channel";

/** Default segment names appended after `apiPathPrefix`. */
export const DEFAULT_PAILING_ENDPOINT_SEGMENTS: Record<PailingEndpointKey, string> = {
  start_pairing: "start_pairing",
  poll_pairing: "poll_pairing",
  pull_updates: "pull_updates",
  send_message: "send_message",
  get_config: "get_config",
  send_typing: "send_typing",
  get_upload_url: "get_upload_url",
};

/**
 * Normalize to origin only (`scheme://host:port`, drops path/query/hash).
 * Use for API base URL so path prefix is always joined predictably.
 */
export function normalizePailingApiOrigin(input: string): string {
  const u = new URL(input.trim());
  return u.origin;
}

function joinPathSegments(prefix: string, segment: string): string {
  const p = prefix.startsWith("/") ? prefix : `/${prefix}`;
  const s = segment.replace(/^\/+/, "");
  if (!s) return p || "/";
  return `${p.replace(/\/+$/, "")}/${s}`;
}

/**
 * Full URL for one logical endpoint: `origin` + `apiPathPrefix` + segment (or override).
 */
export function buildPailingApiUrl(
  apiBaseUrl: string,
  routing: PailingApiRouting | undefined,
  key: PailingEndpointKey,
): string {
  const prefix = routing?.apiPathPrefix?.trim() || DEFAULT_API_PATH_PREFIX;
  const override = routing?.endpoints?.[key]?.trim();
  const segment = override || DEFAULT_PAILING_ENDPOINT_SEGMENTS[key];
  const origin = normalizePailingApiOrigin(apiBaseUrl);
  const path = joinPathSegments(prefix, segment);
  return new URL(path, `${origin}/`).toString();
}
