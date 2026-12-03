import { describe, expect, it } from "vitest";

import { parsePlanMarkdown } from "./saved-plan-card";

describe("parsePlanMarkdown", () => {
  it("parses headings, lists, tables, and paragraphs", () => {
    const blocks = parsePlanMarkdown(
      [
        "# December plan",
        "",
        "Pay bills **first**, then cards.",
        "",
        "## Before payday",
        "| Date | Pay | Left |",
        "|---|---|---|",
        "| Dec 4 | Rent | $2,435 |",
        "| Dec 5 | BofA | $2,335 |",
        "",
        "- Use one card",
        "- Never put rent on a card",
        "",
        "1. Bills",
        "2. Cards",
      ].join("\n"),
    );
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "p",
      "heading",
      "table",
      "ul",
      "ol",
    ]);
    const table = blocks[3];
    expect(table.type === "table" && table.header).toEqual([
      "Date",
      "Pay",
      "Left",
    ]);
    expect(table.type === "table" && table.rows).toHaveLength(2);
    expect(blocks[4].type === "ul" && blocks[4].items).toHaveLength(2);
  });

  it("ignores blank lines and horizontal rules", () => {
    expect(parsePlanMarkdown("\n---\n\nHello\nworld\n")).toEqual([
      { type: "p", text: "Hello world" },
    ]);
  });
});
