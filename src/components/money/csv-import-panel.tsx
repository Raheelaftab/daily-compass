"use client";

import { useMemo, useState, useTransition } from "react";
import Papa from "papaparse";
import { toast } from "sonner";

import {
  findExistingImportHashes,
  importFinTransactions,
} from "@/actions/finance";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  selectIdItems,
  selectItems,
} from "@/components/ui/select";
import {
  computeImportHash,
  dropAccountNumberColumns,
  mapDebitCreditAmount,
  matchCategoryRule,
  normalizeCsvDate,
  type CategoryRule,
} from "@/lib/money/csv-import";
import type {
  FinAccountOption,
  FinCategoryOption,
} from "@/lib/money/transaction-queries";
import { cn } from "@/lib/utils";

const MAPPING_STORAGE_PREFIX = "dc-fin-csv-map:";

type ColumnMapping = {
  date: string;
  description: string;
  amount: string;
  debit: string;
  credit: string;
  category: string;
};

type PreviewRow = {
  date: string;
  description: string;
  amountCents: number;
  kind: "income" | "expense";
  categoryId: number | null;
  note: string | null;
  importHash: string;
  duplicate: boolean;
  invalid?: string;
};

type CsvImportPanelProps = {
  accounts: FinAccountOption[];
  categories: FinCategoryOption[];
  rules: CategoryRule[];
};

const NONE = "__none__";

function loadMapping(accountId: string): Partial<ColumnMapping> {
  try {
    const raw = localStorage.getItem(`${MAPPING_STORAGE_PREFIX}${accountId}`);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<ColumnMapping>;
  } catch {
    return {};
  }
}

function saveMapping(accountId: string, mapping: ColumnMapping) {
  localStorage.setItem(
    `${MAPPING_STORAGE_PREFIX}${accountId}`,
    JSON.stringify(mapping),
  );
}

function guessColumn(headers: string[], patterns: RegExp[]): string {
  for (const header of headers) {
    for (const re of patterns) {
      if (re.test(header)) return header;
    }
  }
  return NONE;
}

export function CsvImportPanel({
  accounts,
  categories,
  rules,
}: CsvImportPanelProps) {
  const [accountId, setAccountId] = useState(
    accounts[0] ? String(accounts[0].id) : "",
  );
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    date: NONE,
    description: NONE,
    amount: NONE,
    debit: NONE,
    credit: NONE,
    category: NONE,
  });
  const [invert, setInvert] = useState(false);
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [pending, startTransition] = useTransition();

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.kind === "expense"),
    [categories],
  );
  const incomeCategories = useMemo(
    () => categories.filter((c) => c.kind === "income"),
    [categories],
  );

  function onFile(file: File | null) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("CSV must be 2 MB or smaller");
      return;
    }
    Papa.parse<string[]>(file, {
      header: false,
      skipEmptyLines: true,
      complete: (result) => {
        const data = result.data.filter((row) =>
          row.some((cell) => String(cell).trim() !== ""),
        );
        if (data.length < 2) {
          toast.error("CSV needs a header row and at least one data row");
          return;
        }
        const headerRow = (data[0] ?? []).map((h) => String(h).trim());
        const body = data.slice(1).map((row) =>
          headerRow.map((_, i) => String(row[i] ?? "").trim()),
        );
        const cleaned = dropAccountNumberColumns(headerRow, body);
        setHeaders(cleaned.headers);
        setRawRows(cleaned.rows);

        const saved = accountId ? loadMapping(accountId) : {};
        const next: ColumnMapping = {
          date:
            saved.date && cleaned.headers.includes(saved.date)
              ? saved.date
              : guessColumn(cleaned.headers, [/^date$/i, /posted/i, /trans/i]),
          description:
            saved.description && cleaned.headers.includes(saved.description)
              ? saved.description
              : guessColumn(cleaned.headers, [
                  /^desc/i,
                  /memo/i,
                  /payee/i,
                  /narrative/i,
                ]),
          amount:
            saved.amount && cleaned.headers.includes(saved.amount)
              ? saved.amount
              : guessColumn(cleaned.headers, [/^amount$/i, /^amt$/i]),
          debit:
            saved.debit && cleaned.headers.includes(saved.debit)
              ? saved.debit
              : guessColumn(cleaned.headers, [/debit/i, /withdrawal/i]),
          credit:
            saved.credit && cleaned.headers.includes(saved.credit)
              ? saved.credit
              : guessColumn(cleaned.headers, [/credit/i, /deposit/i]),
          category:
            saved.category && cleaned.headers.includes(saved.category)
              ? saved.category
              : guessColumn(cleaned.headers, [/^category$/i]),
        };
        setMapping(next);
        setPreview([]);
      },
      error: () => toast.error("Could not parse CSV"),
    });
  }

  function buildPreview() {
    if (!accountId) {
      toast.error("Pick an account");
      return;
    }
    if (mapping.date === NONE || mapping.description === NONE) {
      toast.error("Map date and description columns");
      return;
    }
    if (
      mapping.amount === NONE &&
      mapping.debit === NONE &&
      mapping.credit === NONE
    ) {
      toast.error("Map amount or debit/credit columns");
      return;
    }

    saveMapping(accountId, mapping);
    const dateIdx = headers.indexOf(mapping.date);
    const descIdx = headers.indexOf(mapping.description);
    const amountIdx =
      mapping.amount === NONE ? -1 : headers.indexOf(mapping.amount);
    const debitIdx =
      mapping.debit === NONE ? -1 : headers.indexOf(mapping.debit);
    const creditIdx =
      mapping.credit === NONE ? -1 : headers.indexOf(mapping.credit);
    const catIdx =
      mapping.category === NONE ? -1 : headers.indexOf(mapping.category);

    const built: PreviewRow[] = [];
    for (const row of rawRows) {
      const date = normalizeCsvDate(row[dateIdx] ?? "");
      const description = (row[descIdx] ?? "").trim();
      if (!date) {
        built.push({
          date: row[dateIdx] ?? "",
          description,
          amountCents: 0,
          kind: "expense",
          categoryId: null,
          note: description || null,
          importHash: "0".repeat(64),
          duplicate: false,
          invalid: "Bad date",
        });
        continue;
      }

      const mapped = mapDebitCreditAmount({
        amountRaw: amountIdx >= 0 ? row[amountIdx]! : null,
        debitRaw: debitIdx >= 0 ? row[debitIdx]! : null,
        creditRaw: creditIdx >= 0 ? row[creditIdx]! : null,
        invert,
      });
      if (!mapped) {
        built.push({
          date,
          description,
          amountCents: 0,
          kind: "expense",
          categoryId: null,
          note: description || null,
          importHash: "0".repeat(64),
          duplicate: false,
          invalid: "Bad amount",
        });
        continue;
      }

      const hint = catIdx >= 0 ? (row[catIdx] ?? "").trim() : "";
      let categoryId: number | null = null;
      if (hint) {
        const list =
          mapped.kind === "expense" ? expenseCategories : incomeCategories;
        const match = list.find(
          (c) => c.name.toLowerCase() === hint.toLowerCase(),
        );
        categoryId = match?.id ?? null;
      }
      if (categoryId == null && mapped.kind === "expense") {
        categoryId = matchCategoryRule(description, rules);
      }

      const importHash = computeImportHash({
        date,
        amountCents: mapped.amountCents,
        description,
        accountId: Number(accountId),
      });

      built.push({
        date,
        description,
        amountCents: mapped.amountCents,
        kind: mapped.kind,
        categoryId,
        note: description || null,
        importHash,
        duplicate: false,
      });
    }

    startTransition(async () => {
      const hashes = built
        .filter((r) => !r.invalid)
        .map((r) => r.importHash);
      const result = await findExistingImportHashes(hashes);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const existing = new Set(result.existing);
      setPreview(
        built.map((row) => ({
          ...row,
          duplicate: !row.invalid && existing.has(row.importHash),
        })),
      );
    });
  }

  function onConfirm() {
    const rows = preview
      .filter((r) => !r.invalid)
      .map((r) => ({
        date: r.date,
        kind: r.kind,
        amountCents: r.amountCents,
        categoryId: r.categoryId,
        note: r.note,
        importHash: r.importHash,
        skip: r.duplicate,
      }));
    if (rows.length === 0) {
      toast.error("Nothing to import");
      return;
    }
    startTransition(async () => {
      const result = await importFinTransactions({
        accountId: Number(accountId),
        currency: "USD",
        rows,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        `Imported ${result.imported}, skipped ${result.skipped} duplicates`,
      );
      if (result.alerts && result.alerts.length > 0) {
        toast.warning(result.alerts.join("\n"), { duration: 10_000 });
      }
      setPreview([]);
      setRawRows([]);
      setHeaders([]);
    });
  }

  const headerOptions = [NONE, ...headers];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          items={selectIdItems(accounts)}
          value={accountId}
          onValueChange={(v) => {
            if (v == null) return;
            setAccountId(v);
            const saved = loadMapping(v);
            setMapping((prev) => ({ ...prev, ...saved }));
          }}
        >
          <SelectTrigger className="h-11 w-full">
            <SelectValue placeholder="Account" />
          </SelectTrigger>
          <SelectContent>
            {accounts.map((a) => (
              <SelectItem key={a.id} value={String(a.id)}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex h-11 cursor-pointer items-center justify-center rounded-lg border border-dashed text-sm">
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => onFile(e.target.files?.[0] ?? null)}
          />
          Upload CSV (≤ 2 MB)
        </label>
      </div>

      {headers.length > 0 ? (
        <div className="space-y-3 rounded-xl border p-4">
          <p className="text-sm font-medium">Column mapping</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["date", "Date"],
                ["description", "Description"],
                ["amount", "Amount"],
                ["debit", "Debit"],
                ["credit", "Credit"],
                ["category", "Category"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1">
                <p className="text-xs text-muted-foreground">{label}</p>
                <Select
                  items={selectItems(
                    headerOptions.map((h) => ({
                      value: h,
                      label: h === NONE ? "(none)" : h,
                    })),
                  )}
                  value={mapping[key]}
                  onValueChange={(v) => {
                    if (v == null) return;
                    setMapping((prev) => ({ ...prev, [key]: v }));
                  }}
                >
                  <SelectTrigger className="h-11 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {headerOptions.map((h) => (
                      <SelectItem key={h} value={h}>
                        {h === NONE ? "(none)" : h}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={invert}
              onChange={(e) => setInvert(e.target.checked)}
              className="size-4"
            />
            Invert debit/credit (credit cards)
          </label>
          <Button
            type="button"
            className="h-11"
            disabled={pending}
            onClick={buildPreview}
          >
            Preview
          </Button>
        </div>
      ) : (
        <EmptyState>Upload a bank CSV to map columns and preview.</EmptyState>
      )}

      {preview.length > 0 ? (
        <div className="space-y-3">
          <div className="max-h-80 overflow-auto rounded-xl border">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-muted">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Description</th>
                  <th className="px-3 py-2">Kind</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">Category</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((row, idx) => (
                  <tr
                    key={`${row.importHash}-${idx}`}
                    className={cn(
                      "border-t",
                      (row.duplicate || row.invalid) &&
                        "bg-muted/50 text-muted-foreground",
                    )}
                  >
                    <td className="px-3 py-2 tabular-nums">{row.date}</td>
                    <td className="max-w-[10rem] truncate px-3 py-2">
                      {row.description}
                      {row.invalid ? ` (${row.invalid})` : ""}
                      {row.duplicate ? " · duplicate" : ""}
                    </td>
                    <td className="px-3 py-2">{row.kind}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {(row.amountCents / 100).toFixed(2)}
                    </td>
                    <td className="px-3 py-2">
                      <Select
                        items={selectIdItems(
                          row.kind === "expense"
                            ? expenseCategories
                            : incomeCategories,
                          [{ value: NONE, label: "(none)" }],
                        )}
                        value={
                          row.categoryId != null
                            ? String(row.categoryId)
                            : NONE
                        }
                        onValueChange={(v) => {
                          if (v == null) return;
                          setPreview((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? {
                                    ...r,
                                    categoryId:
                                      v === NONE ? null : Number(v),
                                  }
                                : r,
                            ),
                          );
                        }}
                        disabled={!!row.invalid || row.duplicate}
                      >
                        <SelectTrigger className="h-9 w-full min-w-[8rem]">
                          <SelectValue placeholder="Category" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>(none)</SelectItem>
                          {(row.kind === "expense"
                            ? expenseCategories
                            : incomeCategories
                          ).map((c) => (
                            <SelectItem key={c.id} value={String(c.id)}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button
            type="button"
            className="h-11"
            disabled={pending}
            onClick={onConfirm}
          >
            Confirm import
          </Button>
        </div>
      ) : null}
    </div>
  );
}
