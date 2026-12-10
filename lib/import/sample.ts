// The import template and the "try with sample data" file: the same fictional CSV. Its header row is
// exactly the columns the spreadsheet importer reads (lib/import/columns.ts guesses every one of them),
// and every person, address (example.com, reserved for examples) and figure in it is made up.
//
// Uploaded unchanged (same bytes), it is recognised by its SHA-256 (lib/import/sample.server.ts): its
// drafts are proposed via "onboarding:sample", shown with a SAMPLE label, can never be applied
// (lib/agent/approvals.ts) and are discarded in one click. Edited and re-saved, it is a real file.

export const SAMPLE_FILE_NAME = "opencaptable-sample.csv";
export const SAMPLE_VIA = "onboarding:sample";

/** Header row: one column per field the importer reads, in the order of IMPORT_FIELDS. */
export const SAMPLE_HEADERS = [
  "Email",
  "Full name",
  "Shares",
  "Type",
  "Grant date",
  "Strike price",
  "Vesting start",
  "Plan",
  "Status",
  "Cliff (months)",
  "Vesting (months)",
  "Subscription price",
  "Vesting schedule",
] as const;

const ROWS: string[][] = [
  ["maya.fontaine@example.com", "Maya Fontaine", "12000", "BSPCE", "2024-02-01", "0.85", "2024-01-15", "BSPCE 2024", "signed", "12", "48", "", ""],
  ["theo.marchal@example.com", "Theo Marchal", "8000", "BSPCE", "2024-02-01", "0.85", "2024-02-01", "BSPCE 2024", "signed", "12", "48", "", ""],
  ["ines.carvalho@example.com", "Ines Carvalho", "5000", "BSPCE", "2024-09-01", "1.20", "2024-09-01", "BSPCE 2024", "signed", "12", "48", "", ""],
  ["samuel.okafor@example.com", "Samuel Okafor", "2500", "BSA", "2024-09-01", "1.20", "2024-09-01", "BSA Advisors", "signed", "0", "24", "0.12", ""],
  ["lea.brunet@example.com", "Lea Brunet", "4000", "SO", "2025-03-01", "1.60", "2025-03-01", "Stock options 2025", "signed", "12", "48", "", "10/20/30/40"],
  ["victor.hale@example.com", "Victor Hale", "3000", "BSPCE", "2025-06-01", "1.60", "2025-06-01", "BSPCE 2025", "promised", "12", "48", "", ""],
];

/** The CSV, LF line ends, no BOM. Do not edit casually: its hash is what marks a sample upload. */
export const SAMPLE_CSV = [SAMPLE_HEADERS.join(","), ...ROWS.map((r) => r.join(","))].join("\n") + "\n";

/** What the importer reads, for the "what we read" note. */
export const WHAT_WE_READ = {
  required: ["Email", "Full name", "Shares", "Grant date"],
  optional: ["Type (BSPCE, BSA, SO)", "Strike price", "Vesting start", "Plan", "Status (signed or promised)", "Cliff and vesting in months", "Subscription price", "Vesting schedule"],
} as const;
