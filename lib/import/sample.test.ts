import { describe, expect, it } from "vitest";
import { IMPORT_FIELDS, guessMapping, normalizeRow } from "./columns";
import { SAMPLE_CSV, SAMPLE_HEADERS } from "./sample";

describe("import template / sample file", () => {
  const lines = SAMPLE_CSV.trim().split("\n").map((l) => l.split(","));
  it("has one column per field the importer reads, each guessed to its own column", () => {
    expect(SAMPLE_HEADERS).toHaveLength(IMPORT_FIELDS.length);
    const m = guessMapping(lines[0]);
    IMPORT_FIELDS.forEach((f, i) => expect(m[f], f).toBe(i));
  });
  it("every row is valid as it stands", () => {
    const m = guessMapping(lines[0]);
    for (const [i, cells] of lines.slice(1).entries()) {
      const r = normalizeRow(i + 2, (f) => (m[f] >= 0 ? cells[m[f]] : undefined), { equityType: null });
      expect(r.problems, `line ${i + 2}`).toEqual([]);
    }
  });
  it("uses reserved example addresses only", () => {
    for (const cells of lines.slice(1)) expect(cells[0]).toMatch(/@example\.com$/);
  });
  it("is LF, no BOM, no quotes (its hash marks a sample upload)", () => {
    expect(SAMPLE_CSV).not.toMatch(/\r|"/);
    expect(SAMPLE_CSV.charCodeAt(0)).not.toBe(0xfeff);
  });
});
