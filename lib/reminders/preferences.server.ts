import "server-only";
// Reminder opt-out (email_preferences, service role only). A login's own preference: identity data,
// not company data. The caller has already checked the signed link (lib/reminders/unsubscribe.ts).
import { createAdminClient } from "@/lib/supabase/admin";

export async function optOutOfReminders(userId: string): Promise<boolean> {
  const { error } = await createAdminClient()
    .from("email_preferences")
    .upsert({ user_id: userId, reminders_opt_out: true, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) {
    // 23503: the login no longer exists. Nothing to email anyway.
    if (error.code === "23503") return true;
    console.error("[reminders] opt-out", error.code ?? "error");
    return false;
  }
  return true;
}
