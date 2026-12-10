// The only personal words a reminder may carry: the founder's first name and the company's short
// name, each dropped when it reads as a link or an email address (our email must never carry one a
// user typed). Pure, tested.
import { containsLinkOrEmail } from "@/lib/validation";

/** First word of the member's name, letters only (accents, hyphen, apostrophe kept), or null. */
export function firstNameOf(fullName: string | null | undefined): string | null {
  const raw = (fullName ?? "").normalize("NFKC").trim();
  if (!raw || containsLinkOrEmail(raw)) return null;
  const first = raw.split(/\s+/)[0] ?? "";
  if (!/^[\p{L}][\p{L}'’-]{0,39}$/u.test(first)) return null;
  return first;
}

/** The company's short name for an email, or "your company". */
export function companyNameForEmail(shortName: string | null | undefined): string {
  const raw = (shortName ?? "").normalize("NFKC").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 80);
  if (!raw || containsLinkOrEmail(raw)) return "your company";
  return raw;
}
