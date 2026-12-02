import { afterEach, describe, expect, it } from "vitest";

import { isMcpFinanceEnabled } from "./finance-service";

describe("isMcpFinanceEnabled", () => {
  const original = process.env.MCP_FINANCE_ENABLED;

  afterEach(() => {
    if (original === undefined) delete process.env.MCP_FINANCE_ENABLED;
    else process.env.MCP_FINANCE_ENABLED = original;
  });

  it("is true only when env is exactly true", () => {
    process.env.MCP_FINANCE_ENABLED = "true";
    expect(isMcpFinanceEnabled()).toBe(true);
    process.env.MCP_FINANCE_ENABLED = "false";
    expect(isMcpFinanceEnabled()).toBe(false);
    delete process.env.MCP_FINANCE_ENABLED;
    expect(isMcpFinanceEnabled()).toBe(false);
  });
});
