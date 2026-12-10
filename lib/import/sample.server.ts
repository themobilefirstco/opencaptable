import "server-only";
// Recognise the fictional sample file (lib/import/sample.ts) by its bytes: the staging handle is
// "<sha256>.<ext>", so a handle equal to the sample's hash is the unchanged sample.
import { createHash } from "node:crypto";
import { SAMPLE_CSV } from "./sample";

export const SAMPLE_SHA256 = createHash("sha256").update(Buffer.from(SAMPLE_CSV, "utf8")).digest("hex");

/** Is this staging handle the unchanged sample CSV? */
export function isSampleStaging(handle: string | null | undefined): boolean {
  return handle === `${SAMPLE_SHA256}.csv`;
}
