#!/usr/bin/env node

import { spawnSync } from "node:child_process";

const PACKAGE_NAME = "@pailngtech/openclaw-pailing";
const CHANNEL_ID = "openclaw-pailing";

type InstallOptions = {
  baseUrl?: string;
  apiPathPrefix?: string;
};

function printHelp(): void {
  console.log(`openclaw-pailing CLI

Usage:
  npx -y ${PACKAGE_NAME} install [--baseUrl <url>] [--apiPathPrefix <prefix>]
  npx -y ${PACKAGE_NAME} help

Examples:
  npx -y ${PACKAGE_NAME} install
  npx -y ${PACKAGE_NAME} install --baseUrl http://127.0.0.1:3000 --apiPathPrefix /api/ai-agent-channel
`);
}

function runOpenclaw(args: string[]): void {
  const result = spawnSync("openclaw", args, { stdio: "inherit" });
  if (result.error) {
    throw result.error;
  }
  if (typeof result.status === "number" && result.status !== 0) {
    throw new Error(`openclaw ${args.join(" ")} failed with exit code ${result.status}`);
  }
}

function runOpenclawLogin(): void {
  // Note: current OpenClaw CLI expects `--channel`, i.e. it does not accept a
  // positional channel argument like `openclaw channels login pailing`.
  const args = ["channels", "login", "--channel", CHANNEL_ID];
  const result = spawnSync("openclaw", args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`openclaw ${args.join(" ")} failed with exit code ${result.status ?? "?"}`);
  }
}

function parseInstallOptions(argv: string[]): InstallOptions {
  const options: InstallOptions = {};
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (flag === "--baseUrl") {
      if (!value) throw new Error("--baseUrl requires a value");
      options.baseUrl = value;
      i += 1;
      continue;
    }
    if (flag === "--apiPathPrefix") {
      if (!value) throw new Error("--apiPathPrefix requires a value");
      options.apiPathPrefix = value;
      i += 1;
      continue;
    }
    throw new Error(`Unsupported option: ${flag}`);
  }
  return options;
}

function install(options: InstallOptions): void {
  console.log(`[1/5] install plugin: ${PACKAGE_NAME}`);
  runOpenclaw(["plugins", "install", PACKAGE_NAME]);

  console.log("[2/5] enable plugin entry");
  runOpenclaw(["config", "set", `plugins.entries.${CHANNEL_ID}.enabled`, "true"]);

  if (options.baseUrl?.trim()) {
    console.log("[3/5] set channels.openclaw-pailing.apiBaseUrl");
    runOpenclaw(["config", "set", `channels.${CHANNEL_ID}.apiBaseUrl`, options.baseUrl.trim()]);
  } else {
    console.log("[3/5] skip apiBaseUrl (use existing config or env PAILING_API_BASE_URL)");
  }

  const apiPathPrefix = options.apiPathPrefix?.trim() || "/api/ai-agent-channel";
  console.log("[4/5] set channels.openclaw-pailing.apiPathPrefix");
  runOpenclaw(["config", "set", `channels.${CHANNEL_ID}.apiPathPrefix`, apiPathPrefix]);

  console.log(`[5/5] login (show QR code in this terminal)`);
  runOpenclawLogin();

  console.log("\nInstall + login complete. Next step:");
  console.log("  1) openclaw gateway restart");
}

function main(): void {
  const [, , command, ...restArgs] = process.argv;
  if (!command || command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return;
  }

  if (command === "install") {
    const options = parseInstallOptions(restArgs);
    install(options);
    return;
  }

  throw new Error(`Unsupported command: ${command}`);
}

try {
  main();
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`openclaw-pailing CLI error: ${message}`);
  process.exit(1);
}
