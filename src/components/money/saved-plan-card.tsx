import type { ReactNode } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

type SavedPlanCardProps = {
  content: string;
  updatedAt: Date | string | null;
  /** e.g. the Edit plan button */
  action?: ReactNode;
};

type Block =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "table"; header: string[]; rows: string[][] }
  | { type: "p"; text: string };

const TABLE_SEPARATOR = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/** Minimal markdown → blocks (headings, lists, tables, paragraphs). No HTML. */
export function parsePlanMarkdown(content: string): Block[] {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trimEnd();
    const trimmed = line.trim();

    if (trimmed === "" || /^-{3,}$/.test(trimmed)) {
      i++;
      continue;
    }

    const heading = /^(#{1,3})\s+(.*)$/.exec(trimmed);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading[1].length as 1 | 2 | 3,
        text: heading[2],
      });
      i++;
      continue;
    }

    if (trimmed.startsWith("|")) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const [first, ...rest] = tableLines;
      const body = rest.filter((l) => !TABLE_SEPARATOR.test(l));
      blocks.push({
        type: "table",
        header: splitRow(first),
        rows: body.map(splitRow),
      });
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    const para: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,3}\s|[-*]\s|\d+[.)]\s|\|)/.test(lines[i].trim())
    ) {
      para.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: "p", text: para.join(" ") });
  }

  return blocks;
}

/** **bold** only; everything else is plain text. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={idx} className="font-semibold text-foreground">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  );
}

function formatUpdated(value: Date | string | null): string | null {
  if (!value) return null;
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
}

export function SavedPlanCard({
  content,
  updatedAt,
  action,
}: SavedPlanCardProps) {
  const blocks = parsePlanMarkdown(content);
  const updated = formatUpdated(updatedAt);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle>📋 Plan to follow</CardTitle>
          <CardDescription>
            {blocks.length > 0
              ? `Written plan${updated ? ` · updated ${updated}` : ""}`
              : "No written plan for this month yet"}
          </CardDescription>
        </div>
        {action}
      </CardHeader>
      <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
        {blocks.map((block, idx) => {
          switch (block.type) {
            case "heading":
              return (
                <p
                  key={idx}
                  className={cn(
                    "font-semibold text-foreground",
                    block.level === 1 ? "text-base" : "text-sm",
                    idx > 0 && "pt-1",
                  )}
                >
                  {inline(block.text)}
                </p>
              );
            case "ul":
              return (
                <ul key={idx} className="list-disc space-y-1 pl-5">
                  {block.items.map((item, j) => (
                    <li key={j}>{inline(item)}</li>
                  ))}
                </ul>
              );
            case "ol":
              return (
                <ol key={idx} className="list-decimal space-y-1 pl-5">
                  {block.items.map((item, j) => (
                    <li key={j}>{inline(item)}</li>
                  ))}
                </ol>
              );
            case "table":
              return (
                <div key={idx} className="-mx-1 overflow-x-auto">
                  <table className="w-full min-w-max border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b">
                        {block.header.map((cell, j) => (
                          <th
                            key={j}
                            className="px-2 py-1.5 text-left font-medium text-foreground"
                          >
                            {inline(cell)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {block.rows.map((row, r) => (
                        <tr key={r} className="border-b last:border-0">
                          {row.map((cell, j) => (
                            <td key={j} className="px-2 py-1.5 tabular-nums">
                              {inline(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            default:
              return <p key={idx}>{inline(block.text)}</p>;
          }
        })}
      </CardContent>
    </Card>
  );
}
