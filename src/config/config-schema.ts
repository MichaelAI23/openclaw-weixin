import { z } from "zod";

import { CDN_BASE_URL } from "../auth/accounts.js";
import { DEFAULT_API_PATH_PREFIX } from "../api/api-routing.js";

// ---------------------------------------------------------------------------
// Zod config schema
// ---------------------------------------------------------------------------

const pailingEndpointsSchema = z
  .object({
    start_pairing: z.string().optional(),
    poll_pairing: z.string().optional(),
    pull_updates: z.string().optional(),
    send_message: z.string().optional(),
    get_config: z.string().optional(),
    send_typing: z.string().optional(),
    get_upload_url: z.string().optional(),
  })
  .optional();

const weixinAccountSchema = z.object({
  name: z.string().optional(),
  enabled: z.boolean().optional(),
  /** Optional per-account API origin override (`scheme://host:port`). */
  baseUrl: z.string().optional(),
  cdnBaseUrl: z.string().default(CDN_BASE_URL),
  routeTag: z.number().optional(),
  apiPathPrefix: z.string().optional(),
  endpoints: pailingEndpointsSchema,
});

/** Top-level pailing config schema (token is stored in credentials file, not config). */
export const WeixinConfigSchema = weixinAccountSchema.extend({
  accounts: z.record(z.string(), weixinAccountSchema).optional(),
  /** ISO 8601; bumped on each successful login to refresh gateway config from disk. */
  channelConfigUpdatedAt: z.string().optional(),
  /**
   * Pailing backend API origin (e.g. `http://127.0.0.1:3000`). Override with env `PAILING_API_BASE_URL`.
   * Required for requests unless set via env or per-account `baseUrl`.
   */
  apiBaseUrl: z.string().optional(),
  /** Path prefix prepended before each endpoint segment (default `/api/ai-agent-channel`). */
  apiPathPrefix: z.string().default(DEFAULT_API_PATH_PREFIX),
  /** Override individual endpoint path segments (relative to `apiPathPrefix`). */
  endpoints: pailingEndpointsSchema,
});
