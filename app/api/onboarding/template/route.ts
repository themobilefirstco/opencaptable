// GET -> the import template: a CSV with every column the importer reads and fictional rows
// (lib/import/sample.ts). Public: it holds no company data.
import { SAMPLE_CSV, SAMPLE_FILE_NAME } from "@/lib/import/sample";

export const dynamic = "force-static";

export function GET() {
  return new Response(SAMPLE_CSV, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${SAMPLE_FILE_NAME}"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
