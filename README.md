# OpenClaw AIAgent (Pailing) Plugin

[简体中文](./README.zh_CN.md)

This plugin connects OpenClaw to AIAgent pairing APIs with:
- one-command install via `npx`
- no built-in secrets in plugin package
- backend-side authentication

Compatible OpenClaw versions: `>= 2026.3.22`

## One-command install

```bash
npx -y @pailngtech/openclaw-pailing install --baseUrl http://127.0.0.1:3000 --apiPathPrefix /api/ai-agent-channel
```

Then run:

```bash
openclaw channels login --channel openclaw-pailing
openclaw gateway restart
```

## Fresh environment commands

```bash
node -v
openclaw --version
npx -y @pailngtech/openclaw-pailing install --baseUrl http://127.0.0.1:3000 --apiPathPrefix /api/ai-agent-channel
openclaw channels login --channel openclaw-pailing
openclaw gateway restart
openclaw config get channels.openclaw-pailing
```

## Config example

```json
{
  "plugins": {
    "entries": {
      "openclaw-pailing": {
        "enabled": true
      }
    }
  },
  "channels": {
    "openclaw-pailing": {
      "apiBaseUrl": "http://127.0.0.1:3000",
      "apiPathPrefix": "/api/ai-agent-channel",
      "accounts": {
        "default": {
          "baseUrl": "http://127.0.0.1:3000",
          "apiPathPrefix": "/api/ai-agent-channel"
        }
      }
    }
  }
}
```

Inject token externally (never hardcode in package):

```bash
export AIA_BOT_TOKEN="your-runtime-token"
```

## Security and cost guardrails

- Never ship API keys/private keys/database DSN in package artifacts.
- Do all authentication checks in backend; plugin only forwards/displays.
- Polling recommendations:
  - `poll_pairing` interval >= 1.5s
  - `pull_updates` long-poll 30~35s
  - exponential backoff on failures (1s/2s/4s... max 30s)
- Backend rate limits:
  - per account `poll_pairing`: `QPS <= 1`
  - per account `send_message`: cap by business load (for example 5~10 QPS)

## Packaging verification

```bash
npm install
npm run typecheck
npm run build
npm run pack:check
npm pack
```

Local tarball install validation:

```bash
openclaw plugins install ./pailngtech-openclaw-pailing-2.1.7.tgz
```

## Minimal acceptance

Built-in script: `scripts/acceptance-smoke.mjs`

```bash
export AIA_BASE_URL="http://127.0.0.1:3000"
export AIA_API_PATH_PREFIX="/api/ai-agent-channel"
export AIA_BOT_TOKEN="your-runtime-token"
export AIA_TO_USER_ID="target-user-id"
node ./scripts/acceptance-smoke.mjs
```

Checks:
1. `start_pairing` returns `pairing_id`
2. `poll_pairing` transitions `wait -> confirmed`
3. `send_message` and `pull_updates` both succeed

## Troubleshooting

```bash
openclaw config set log.level debug
openclaw gateway restart
curl -i http://127.0.0.1:3000/health
curl -i -X POST http://127.0.0.1:3000/api/ai-agent-channel/start_pairing -H 'Content-Type: application/json' -d '{}'
```

Common issues:
- `openclaw: command not found`: install OpenClaw CLI first.
- `pairing_id missing`: backend `start_pairing` response schema mismatch.
- `poll_pairing always wait`: pairing not confirmed or backend state not persisted.
- `401/403`: missing token injection or backend auth failure.

## Upgrade and rollback

Upgrade:

```bash
openclaw plugins install @pailngtech/openclaw-pailing@latest
openclaw gateway restart
```

Rollback:

```bash
openclaw plugins uninstall @pailngtech/openclaw-pailing
openclaw plugins install @pailngtech/openclaw-pailing@2.1.7
openclaw gateway restart
```
