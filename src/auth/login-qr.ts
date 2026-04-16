import { randomUUID } from "node:crypto";

import type { PailingApiRouting } from "../api/api-routing.js";
import { pollPairing, startPairing } from "../api/api.js";
import { logger } from "../util/logger.js";
import { redactToken } from "../util/redact.js";

type ActiveLogin = {
  sessionKey: string;
  pairingId?: string;
  id: string;
  qrcode: string;
  qrcodeUrl: string;
  startedAt: number;
  botToken?: string;
  status?: "wait" | "scaned" | "scanned" | "confirmed" | "expired" | "scaned_but_redirect";
  error?: string;
  /** The current effective polling API origin; may be updated on redirect. */
  currentApiBaseUrl?: string;
  apiRouting?: PailingApiRouting;
};

const ACTIVE_LOGIN_TTL_MS = 5 * 60_000;
/** Client-side timeout for the long-poll poll_pairing request. */
const QR_LONG_POLL_TIMEOUT_MS = 35_000;

/** Default `bot_type` for pairing start (channel build). */
export const DEFAULT_ILINK_BOT_TYPE = "3";

const activeLogins = new Map<string, ActiveLogin>();

function buildPairingQrContent(pairingId: string): string {
  const id = pairingId.trim();
  if (!id) throw new Error("missing pairing_id");
  // Must contain `pairing_id=` so mobile app can parse it reliably.
  return `manusapp://ai-agent-pair?pairing_id=${encodeURIComponent(id)}`;
}

interface QRCodeResponse {
  pairing_id?: string;
  qrcode?: string;
  qrcode_url?: string;
  qrcode_img_content?: string;
  message?: string;
}

interface StatusResponse {
  status: "wait" | "scaned" | "scanned" | "confirmed" | "expired" | "scaned_but_redirect";
  bot_token?: string;
  ilink_bot_id?: string;
  baseurl?: string;
  /** The user ID of the person who scanned the QR code. */
  ilink_user_id?: string;
  /** New host to redirect polling to when status is scaned_but_redirect. */
  redirect_host?: string;
}

function isLoginFresh(login: ActiveLogin): boolean {
  return Date.now() - login.startedAt < ACTIVE_LOGIN_TTL_MS;
}

/** Remove all expired entries from the activeLogins map to prevent memory leaks. */
function purgeExpiredLogins(): void {
  for (const [id, login] of activeLogins) {
    if (!isLoginFresh(login)) {
      activeLogins.delete(id);
    }
  }
}

async function fetchQRCode(
  apiBaseUrl: string,
  botType: string,
  apiRouting?: PailingApiRouting,
): Promise<QRCodeResponse> {
  logger.info(`Fetching QR code from: ${apiBaseUrl} bot_type=${botType}`);
  return await startPairing({
    baseUrl: apiBaseUrl,
    apiRouting,
    body: { bot_type: botType },
  });
}

async function pollQRStatus(
  apiBaseUrl: string,
  apiRouting: PailingApiRouting | undefined,
  params: { pairingId?: string; sessionKey: string },
): Promise<StatusResponse> {
  logger.debug(`Long-poll QR status from: ${apiBaseUrl} pairing=***`);
  try {
    const resp = await pollPairing({
      baseUrl: apiBaseUrl,
      apiRouting,
      body: { pairing_id: params.pairingId, session_key: params.sessionKey },
      timeoutMs: QR_LONG_POLL_TIMEOUT_MS,
    });
    return { ...resp, status: (resp.status ?? "wait") as StatusResponse["status"] };
  } catch (err) {
    // 网关超时（如 Cloudflare 524）或其他网络错误，视为等待状态继续轮询
    logger.warn(`pollQRStatus: network/gateway error, will retry: ${String(err)}`);
    return { status: "wait" };
  }
}

function normalizeQrStatus(status: StatusResponse["status"]): "wait" | "scanned" | "confirmed" | "expired" | "scaned_but_redirect" {
  if (status === "scaned") return "scanned";
  return status;
}

export type WeixinQrStartResult = {
  qrcodeUrl?: string;
  message: string;
  sessionKey: string;
};

export type WeixinQrWaitResult = {
  connected: boolean;
  botToken?: string;
  accountId?: string;
  baseUrl?: string;
  /** The user ID of the person who scanned the QR code; add to allowFrom. */
  userId?: string;
  message: string;
};

export async function startWeixinLoginWithQr(opts: {
  verbose?: boolean;
  timeoutMs?: number;
  force?: boolean;
  accountId?: string;
  apiBaseUrl: string;
  apiRouting?: PailingApiRouting;
  botType?: string;
}): Promise<WeixinQrStartResult> {
  const sessionKey = opts.accountId || randomUUID();

  purgeExpiredLogins();

  const existing = activeLogins.get(sessionKey);
  if (!opts.force && existing && isLoginFresh(existing) && existing.qrcodeUrl) {
    return {
      qrcodeUrl: existing.qrcodeUrl,
      message: "二维码已就绪，请使用拍灵扫描。",
      sessionKey,
    };
  }

  try {
    const botType = opts.botType || DEFAULT_ILINK_BOT_TYPE;
    logger.info(`Starting Pailing login with bot_type=${botType}`);

    const qrResponse = await startPairing({
      baseUrl: opts.apiBaseUrl,
      apiRouting: opts.apiRouting,
      body: { bot_type: botType, session_key: sessionKey, force: opts.force },
    });
    const pairingId = qrResponse.pairing_id?.trim() || "";
    const qrcode = qrResponse.qrcode ?? pairingId;
    if (!pairingId) {
      return {
        message: qrResponse.message ?? "Failed to start pairing: missing pairing_id",
        sessionKey,
      };
    }
    const qrcodeUrl = buildPairingQrContent(pairingId);
    logger.info(
      `QR code received, qrcode=${redactToken(qrcode)} imgContentLen=${qrcodeUrl.length}`,
    );

    const login: ActiveLogin = {
      sessionKey,
      id: randomUUID(),
      pairingId,
      qrcode,
      qrcodeUrl,
      startedAt: Date.now(),
      currentApiBaseUrl: opts.apiBaseUrl,
      apiRouting: opts.apiRouting,
    };

    activeLogins.set(sessionKey, login);

    return {
      qrcodeUrl,
      message: "使用拍灵扫描以下二维码，以完成连接。",
      sessionKey,
    };
  } catch (err) {
    logger.error(`Failed to start Pailing login: ${String(err)}`);
    return {
      message: `Failed to start login: ${String(err)}`,
      sessionKey,
    };
  }
}

const MAX_QR_REFRESH_COUNT = 3;

export async function waitForWeixinLogin(opts: {
  timeoutMs?: number;
  verbose?: boolean;
  sessionKey: string;
  apiBaseUrl: string;
  apiRouting?: PailingApiRouting;
  botType?: string;
}): Promise<WeixinQrWaitResult> {
  let activeLogin = activeLogins.get(opts.sessionKey);

  if (!activeLogin) {
    logger.warn(`waitForWeixinLogin: no active login sessionKey=${opts.sessionKey}`);
    return {
      connected: false,
      message: "当前没有进行中的登录，请先发起登录。",
    };
  }

  if (!isLoginFresh(activeLogin)) {
    logger.warn(`waitForWeixinLogin: login QR expired sessionKey=${opts.sessionKey}`);
    activeLogins.delete(opts.sessionKey);
    return {
      connected: false,
      message: "二维码已过期，请重新生成。",
    };
  }

  const timeoutMs = Math.max(opts.timeoutMs ?? 480_000, 1000);
  const deadline = Date.now() + timeoutMs;
  let scannedPrinted = false;
  let qrRefreshCount = 1;

  activeLogin.currentApiBaseUrl = activeLogin.currentApiBaseUrl ?? opts.apiBaseUrl;
  activeLogin.apiRouting = activeLogin.apiRouting ?? opts.apiRouting;

  logger.info("Starting to poll QR code status...");

  while (Date.now() < deadline) {
    try {
      const currentBaseUrl = activeLogin.currentApiBaseUrl ?? opts.apiBaseUrl;
      const statusResponse = await pollQRStatus(currentBaseUrl, activeLogin.apiRouting, {
        pairingId: activeLogin.pairingId,
        sessionKey: activeLogin.sessionKey,
      });
      logger.debug(`pollQRStatus: status=${statusResponse.status} hasBotToken=${Boolean(statusResponse.bot_token)} hasBotId=${Boolean(statusResponse.ilink_bot_id)}`);
      const normalizedStatus = normalizeQrStatus(statusResponse.status);
      activeLogin.status = normalizedStatus;

      switch (normalizedStatus) {
        case "wait":
          if (opts.verbose) {
            process.stdout.write(".");
          }
          break;
        case "scanned":
          if (!scannedPrinted) {
            process.stdout.write("\n👀 已扫码，请在拍灵继续操作...\n");
            scannedPrinted = true;
          }
          break;
        case "expired": {
          qrRefreshCount++;
          if (qrRefreshCount > MAX_QR_REFRESH_COUNT) {
            logger.warn(
              `waitForWeixinLogin: QR expired ${MAX_QR_REFRESH_COUNT} times, giving up sessionKey=${opts.sessionKey}`,
            );
            activeLogins.delete(opts.sessionKey);
            return {
              connected: false,
              message: "登录超时：二维码多次过期，请重新开始登录流程。",
            };
          }

          process.stdout.write(`\n⏳ 二维码已过期，正在刷新...(${qrRefreshCount}/${MAX_QR_REFRESH_COUNT})\n`);
          logger.info(
            `waitForWeixinLogin: QR expired, refreshing (${qrRefreshCount}/${MAX_QR_REFRESH_COUNT})`,
          );

          try {
            const botType = opts.botType || DEFAULT_ILINK_BOT_TYPE;
            const qrResponse = await fetchQRCode(
              activeLogin.currentApiBaseUrl ?? opts.apiBaseUrl,
              botType,
              activeLogin.apiRouting,
            );
            const pairingId = qrResponse.pairing_id?.trim() || "";
            if (!pairingId) {
              throw new Error("refresh QR failed: missing pairing_id");
            }
            activeLogin.pairingId = pairingId;
            activeLogin.qrcode = qrResponse.qrcode ?? pairingId;
            activeLogin.qrcodeUrl = buildPairingQrContent(pairingId);
            activeLogin.startedAt = Date.now();
            scannedPrinted = false;
            logger.info(`waitForWeixinLogin: new QR code obtained qrcode=${redactToken(activeLogin.qrcode)}`);
            process.stdout.write(`🔄 新二维码已生成，请重新扫描\n\n`);
            try {
              const qrterm = await import("qrcode-terminal");
              qrterm.default.generate(activeLogin.qrcodeUrl, { small: true });
            } catch {
              process.stdout.write(
                `❌ 当前环境无法渲染二维码。请在支持终端渲染的环境运行登录命令（本地 Terminal/iTerm）。\n`,
              );
              return {
                connected: false,
                message:
                  "当前环境无法渲染二维码。请在支持终端渲染的环境运行登录命令（本地 Terminal/iTerm）。",
              };
            }
          } catch (refreshErr) {
            logger.error(`waitForWeixinLogin: failed to refresh QR code: ${String(refreshErr)}`);
            activeLogins.delete(opts.sessionKey);
            return {
              connected: false,
              message: `刷新二维码失败: ${String(refreshErr)}`,
            };
          }
          break;
        }
        case "scaned_but_redirect": {
          const redirectHost = statusResponse.redirect_host;
          if (redirectHost) {
            const newBaseUrl = `https://${redirectHost}`;
            activeLogin.currentApiBaseUrl = newBaseUrl;
            logger.info(`waitForWeixinLogin: IDC redirect, switching polling host to ${redirectHost}`);
          } else {
            logger.warn(`waitForWeixinLogin: received scaned_but_redirect but redirect_host is missing, continuing with current host`);
          }
          break;
        }
        case "confirmed": {
          if (!statusResponse.ilink_bot_id) {
            activeLogins.delete(opts.sessionKey);
            logger.error("Login confirmed but ilink_bot_id missing from response");
            return {
              connected: false,
              message: "登录失败：服务器未返回 ilink_bot_id。",
            };
          }

          activeLogin.botToken = statusResponse.bot_token;
          activeLogins.delete(opts.sessionKey);

          logger.info(
            `✅ Login confirmed! ilink_bot_id=${statusResponse.ilink_bot_id} ilink_user_id=${redactToken(statusResponse.ilink_user_id)}`,
          );

          return {
            connected: true,
            botToken: statusResponse.bot_token,
            accountId: statusResponse.ilink_bot_id,
            baseUrl: statusResponse.baseurl,
            userId: statusResponse.ilink_user_id,
            message: "✅ 与拍灵连接成功！",
          };
        }
      }

    } catch (err) {
      logger.error(`Error polling QR status: ${String(err)}`);
      activeLogins.delete(opts.sessionKey);
      return {
        connected: false,
        message: `Login failed: ${String(err)}`,
      };
    }

    await new Promise((r) => setTimeout(r, 1000));
  }

  logger.warn(
    `waitForWeixinLogin: timed out waiting for QR scan sessionKey=${opts.sessionKey} timeoutMs=${timeoutMs}`,
  );
  activeLogins.delete(opts.sessionKey);
  return {
    connected: false,
    message: "登录超时，请重试。",
  };
}
