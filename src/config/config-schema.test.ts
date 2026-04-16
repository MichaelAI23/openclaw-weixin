import { describe, it, expect } from "vitest";
import { WeixinConfigSchema } from "./config-schema.js";

describe("WeixinConfigSchema", () => {
  it("parses minimal config with defaults", () => {
    const result = WeixinConfigSchema.parse({});
    expect(result.apiPathPrefix).toBe("/api/ai-agent-channel");
    expect(result.cdnBaseUrl).toBe("https://novac2c.cdn.weixin.qq.com/c2c");
  });

  it("accepts apiBaseUrl, custom path prefix, and cdnBaseUrl", () => {
    const result = WeixinConfigSchema.parse({
      apiBaseUrl: "http://127.0.0.1:3000",
      apiPathPrefix: "/custom/prefix",
      cdnBaseUrl: "https://custom.cdn.com",
      endpoints: { pull_updates: "my-pull" },
    });
    expect(result.apiBaseUrl).toBe("http://127.0.0.1:3000");
    expect(result.apiPathPrefix).toBe("/custom/prefix");
    expect(result.endpoints?.pull_updates).toBe("my-pull");
    expect(result.cdnBaseUrl).toBe("https://custom.cdn.com");
  });

  it("accepts optional name and enabled fields", () => {
    const result = WeixinConfigSchema.parse({
      name: "my-bot",
      enabled: false,
    });
    expect(result.name).toBe("my-bot");
    expect(result.enabled).toBe(false);
  });

  it("accepts accounts map", () => {
    const result = WeixinConfigSchema.parse({
      accounts: {
        "acc1": { name: "Bot 1", enabled: true },
        "acc2": { name: "Bot 2" },
      },
    });
    expect(result.accounts?.acc1?.name).toBe("Bot 1");
    expect(result.accounts?.acc2?.name).toBe("Bot 2");
  });

  it("rejects invalid types", () => {
    expect(() => WeixinConfigSchema.parse({ enabled: "yes" })).toThrow();
  });
});
