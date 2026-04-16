#!/usr/bin/env node

const REQUIRED_ENVS = ["AIA_BASE_URL"];
for (const key of REQUIRED_ENVS) {
  if (!process.env[key]?.trim()) {
    console.error(`Missing env: ${key}`);
    process.exit(1);
  }
}

const baseUrl = process.env.AIA_BASE_URL.trim().replace(/\/+$/, "");
const apiPathPrefix = (process.env.AIA_API_PATH_PREFIX || "/api/ai-agent-channel").trim();
const token = process.env.AIA_BOT_TOKEN?.trim();
const pairingPollIntervalMs = Number(process.env.AIA_POLL_INTERVAL_MS || 1500);
const pairingPollTimeoutMs = Number(process.env.AIA_POLL_TIMEOUT_MS || 120000);

function endpoint(segment) {
  const prefix = apiPathPrefix.startsWith("/") ? apiPathPrefix : `/${apiPathPrefix}`;
  return `${baseUrl}${prefix}/${segment}`;
}

function headers() {
  const common = { "Content-Type": "application/json" };
  if (!token) return common;
  return {
    ...common,
    AuthorizationType: "ilink_bot_token",
    Authorization: `Bearer ${token}`,
  };
}

async function post(segment, body) {
  const response = await fetch(endpoint(segment), {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${segment} failed: ${response.status} ${text}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${segment} returned invalid JSON: ${text}`);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function inferStatus(resp) {
  return (
    resp?.status ||
    resp?.pairing_status ||
    resp?.data?.status ||
    resp?.result?.status ||
    "unknown"
  );
}

async function main() {
  console.log("1) call start_pairing");
  const startResp = await post("start_pairing", { base_info: { channel_version: "smoke" } });
  const pairingId = startResp?.pairing_id || startResp?.data?.pairing_id || startResp?.result?.pairing_id;
  if (!pairingId) {
    throw new Error(`start_pairing response missing pairing_id: ${JSON.stringify(startResp)}`);
  }
  console.log(`   pairing_id=${pairingId}`);

  console.log("2) poll_pairing until confirmed");
  const startTime = Date.now();
  let latestPoll = null;
  while (Date.now() - startTime < pairingPollTimeoutMs) {
    latestPoll = await post("poll_pairing", { pairing_id: pairingId, base_info: { channel_version: "smoke" } });
    const status = inferStatus(latestPoll);
    console.log(`   status=${status}`);
    if (status === "confirmed") break;
    if (status !== "wait") {
      throw new Error(`poll_pairing returned unexpected status: ${status}`);
    }
    await sleep(pairingPollIntervalMs);
  }
  const finalStatus = inferStatus(latestPoll);
  if (finalStatus !== "confirmed") {
    throw new Error(`pairing not confirmed within timeout, final status=${finalStatus}`);
  }

  const messageToken =
    latestPoll?.token ||
    latestPoll?.data?.token ||
    latestPoll?.result?.token ||
    process.env.AIA_BOT_TOKEN ||
    "";
  if (!messageToken) {
    throw new Error("No token available after confirmed pairing. Provide AIA_BOT_TOKEN.");
  }

  const toUserId = process.env.AIA_TO_USER_ID?.trim();
  if (!toUserId) {
    console.log("3) skip send_message/pull_updates (missing AIA_TO_USER_ID)");
    return;
  }

  console.log("3) send_message and pull_updates");
  await post("send_message", {
    msg: {
      to_user_id: toUserId,
      item_list: [{ type: 1, text_item: { text: "openclaw acceptance ping" } }],
    },
    base_info: { channel_version: "smoke" },
  });
  const updates = await post("pull_updates", {
    get_updates_buf: "",
    base_info: { channel_version: "smoke" },
  });
  const msgCount = Array.isArray(updates?.msgs) ? updates.msgs.length : 0;
  console.log(`   pull_updates ok, msgs=${msgCount}`);
}

main()
  .then(() => {
    console.log("Acceptance passed.");
  })
  .catch((err) => {
    console.error(`Acceptance failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
