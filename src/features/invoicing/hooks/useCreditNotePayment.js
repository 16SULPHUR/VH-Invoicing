import { useCallback } from "react";
import { returnService } from "@/services/returnService";
import { creditBalance, isExpired } from "@/features/counter/lib/credit";

/** Finds a credit note and puts it on the till's bill. Resolves to { error } or { expired, note }. */
export function useCreditNotePayment(draft) {
  const { applyCreditNote, customerName, setCustomerName, setCustomerNumber, isEditing } = draft;

  return useCallback(
    async (token, { acceptExpired = false } = {}) => {
      if (isEditing) return { error: "Finish or cancel the bill you are editing first." };
      if (!navigator.onLine) return { error: "Credit notes need a connection." };
      let note;
      try {
        note = await returnService.findCreditNote(token);
      } catch (error) {
        return { error: error.message };
      }
      if (!note) return { error: `No credit note ${String(token).toUpperCase()} found.` };
      if (note.status === "void") return { error: `${note.token} was deleted.` };
      const balance = creditBalance(note);
      if (note.status !== "open" || balance <= 0) return { error: `${note.token} is already used up.` };
      const expired = isExpired(note);
      if (expired && !acceptExpired) return { expired: true, note };

      applyCreditNote({
        id: note.id,
        token: note.token,
        balance,
        customerName: note.customer_name || "",
        customerPhone: note.customer_phone || "",
        expiresOn: note.expires_on,
        expired,
      });
      if (!customerName && note.customer_name) {
        setCustomerName(note.customer_name);
        if (note.customer_phone) setCustomerNumber(note.customer_phone);
      }
      return { note };
    },
    [applyCreditNote, customerName, setCustomerName, setCustomerNumber, isEditing]
  );
}
