import { supabase, unwrap } from "@/lib/supabase";
import { isMissingColumn, isMissingTable } from "@/lib/supabaseErrors";

async function optional(request) {
  try {
    return unwrap(await request) || [];
  } catch (error) {
    if (isMissingTable(error) || isMissingColumn(error)) return [];
    throw error;
  }
}

export const billHistoryService = {
  /** Everything that moved money on one bill after it was saved. */
  async forInvoice(invoice) {
    const [collections, returns, paidWith] = await Promise.all([
      optional(
        supabase
          .from("credit_payments")
          .select("id, amount, method, paid_on, note, author, created_at")
          .eq("invoice_id", invoice.id)
          .eq("invoice_date", invoice.date)
          .order("created_at", { ascending: true })
      ),
      optional(
        supabase
          .from("credit_notes")
          .select("id, token, amount, status, refund_cash, refund_upi, refund_due, refunded_by, redemptions, note, created_at")
          .eq("source_bill", invoice.id)
          .eq("source_invoice_date", invoice.date)
          .neq("status", "void")
          .order("created_at", { ascending: true })
      ),
      invoice.store_credit_note
        ? optional(
            supabase.from("credit_notes").select("token, source_bill, refunded_by, created_at").eq("token", invoice.store_credit_note)
          )
        : [],
    ]);
    return { collections, returns, paidWith: paidWith[0] ?? null };
  },
};
