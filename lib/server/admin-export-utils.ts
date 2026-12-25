import { createHash } from "crypto";

// Pure helpers for admin data export (CSV + anonymisation). No DB, no
// Next.js imports, so they are unit-testable with plain node:
//   node scripts/test-admin-export-utils.mjs

export type ExportRow = Record<string, unknown>;

/** Salt for anonymised-export hashing. Server env only, never shipped. */
export function exportSalt(): string {
  return (
    process.env.ADMIN_EXPORT_SALT ||
    process.env.AUTH_SECRET ||
    "talaash-admin-export-fallback-salt"
  );
}

/**
 * Stable salted SHA-256 of an identifier (email / phone / roll / name / id).
 * Same input + same salt => same hash across datasets, so anonymised
 * users/applications/opportunities exports stay joinable for model
 * training without carrying the raw identifier. Returns null for empty.
 */
export function hashIdentifier(value: unknown, salt: string = exportSalt()): string | null {
  if (value === null || value === undefined) return null;
  const normalised = String(value).trim().toLowerCase();
  if (!normalised) return null;
  return createHash("sha256").update(`${salt}:${normalised}`).digest("hex");
}

/** Fields that must never appear in an anonymised export, even hashed. */
export const ANON_DROP_FIELDS = [
  "phone",
  "whatsapp",
  "payer_number",
  "student_card_url",
  "student_card_upload_id",
  "card_url",
] as const;

/**
 * Copy of `row` with `hashFields` replaced by salted hashes and every
 * ANON_DROP_FIELDS key removed. Original row is not mutated.
 */
export function anonymizeRow(
  row: ExportRow,
  hashFields: readonly string[],
  salt: string = exportSalt(),
): ExportRow {
  const out: ExportRow = { ...row };
  for (const field of ANON_DROP_FIELDS) delete out[field];
  for (const field of hashFields) {
    if (field in out) out[field] = hashIdentifier(out[field], salt);
  }
  return out;
}

/** One CSV cell: RFC-4180 quoting + spreadsheet formula-injection guard. */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text: string;
  if (value instanceof Date) text = value.toISOString();
  else if (Array.isArray(value)) text = value.map((v) => String(v ?? "")).join("; ");
  else if (typeof value === "object") text = JSON.stringify(value);
  else text = String(value);
  // A cell starting with = + - @ (or tab/CR) can execute as a formula
  // when the export is opened in Excel/Sheets; neutralise with a quote.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Rows -> CSV text with a header line, CRLF line endings. */
export function toCsv(rows: ExportRow[], columns: readonly string[]): string {
  const lines = [columns.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(columns.map((column) => escapeCsvCell(row[column])).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}
