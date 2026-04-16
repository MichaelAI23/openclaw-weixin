# OpenClaw AIAgent（拍灵）插件

[English](./README.md)

本插件提供 OpenClaw 与 AIAgent 配对通道的接入能力，支持：
- `npx` 一条命令安装
- 后端鉴权、插件无内置密钥
- 基于 `apiPathPrefix=/api/ai-agent-channel` 的标准接口路由

兼容 OpenClaw 版本：`>= 2026.3.22`

## 一条命令安装

```bash
npx -y @pailngtech/openclaw-pailing install --baseUrl http://127.0.0.1:3000 --apiPathPrefix /api/ai-agent-channel
```

安装命令会自动执行：
1. `openclaw plugins install @pailngtech/openclaw-pailing`
2. `openclaw config set plugins.entries.openclaw-pailing.enabled true`
3. 写入 `channels.openclaw-pailing.apiBaseUrl`
4. 写入 `channels.openclaw-pailing.apiPathPrefix`

完成后执行：

```bash
openclaw channels login --channel openclaw-pailing
openclaw gateway restart
```

## 从全新环境到安装完成

```bash
node -v
openclaw --version
npx -y @pailngtech/openclaw-pailing install --baseUrl http://127.0.0.1:3000 --apiPathPrefix /api/ai-agent-channel
openclaw channels login --channel openclaw-pailing
openclaw gateway restart
openclaw config get channels.openclaw-pailing
```

## 配置样例

`~/.openclaw/openclaw.json` 示例：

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

token 必须外部注入，不写死到插件包中：

```bash
export AIA_BOT_TOKEN="your-runtime-token"
```

## 安全与成本约束建议

- 不把任何 `API Key` / 私钥 / 数据库串打进 npm 包。
- 鉴权全部在后端执行；插件只做转发与展示。
- 轮询建议：
  - `poll_pairing` 间隔 >= 1.5s
  - `pull_updates` 使用 30~35s 长轮询
  - 失败重试使用指数退避（1s/2s/4s... 最大 30s）
- 建议后端限流：
  - 单账号 `poll_pairing`: `QPS <= 1`
  - 单账号 `send_message`: 按业务峰值限制（例如 5~10 QPS）

## 打包与发布前验证

```bash
npm install
npm run typecheck
npm run build
npm run pack:check
npm pack
```

本地 tar 包安装验证：

```bash
openclaw plugins install ./pailngtech-openclaw-pailing-2.1.7.tgz
```

## 最小验收脚本

仓库内置：`scripts/acceptance-smoke.mjs`

```bash
export AIA_BASE_URL="http://127.0.0.1:3000"
export AIA_API_PATH_PREFIX="/api/ai-agent-channel"
export AIA_BOT_TOKEN="your-runtime-token"
export AIA_TO_USER_ID="target-user-id"
node ./scripts/acceptance-smoke.mjs
```

验收项：
1. `start_pairing` 返回 `pairing_id`
2. `poll_pairing` 状态从 `wait` 到 `confirmed`
3. `send_message` 与 `pull_updates` 成功

## 故障排查

```bash
openclaw config set log.level debug
openclaw gateway restart
curl -i http://127.0.0.1:3000/health
curl -i -X POST http://127.0.0.1:3000/api/ai-agent-channel/start_pairing -H 'Content-Type: application/json' -d '{}'
```

常见报错：
- `openclaw: command not found`：先安装 OpenClaw CLI。
- `pairing_id missing`：后端 `start_pairing` 响应结构不符合协议。
- `poll_pairing always wait`：未扫码确认或后端状态未更新。
- `401/403`：token 未注入或后端鉴权失败。

## 升级与回滚

升级：

```bash
openclaw plugins install @pailngtech/openclaw-pailing@latest
openclaw gateway restart
```

回滚：

```bash
openclaw plugins uninstall @pailngtech/openclaw-pailing
openclaw plugins install @pailngtech/openclaw-pailing@2.1.7
openclaw gateway restart
```

## 给业务方的一键安装说明（5 步）

1. 打开终端，执行一条安装命令。  
2. 按提示扫码完成账号配对。  
3. 重启 OpenClaw 网关。  
4. 在业务系统里发送一条测试消息确认可达。  
5. 若失败，提供日志与健康检查结果给技术支持。  
