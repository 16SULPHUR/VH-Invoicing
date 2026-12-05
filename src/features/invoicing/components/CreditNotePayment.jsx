import { useState } from "react";
import { Ticket, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chips } from "@/features/counter/components/Chips";
import { longDateYear } from "@/features/counter/lib/slips";
import { formatRupees } from "@/utils/formatters";
import { useCreditNotePayment } from "../hooks/useCreditNotePayment";

const GIVE_BACK = [
  { value: "keep", label: "Keep on the note" },
  { value: "cash", label: "Give back in cash" },
  { value: "upi", label: "Give back by UPI" },
];

/** Pay part or all of the bill with a credit note (an exchange), and settle what is left on it. */
export function CreditNotePayment({ draft }) {
  const apply = useCreditNotePayment(draft);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [expiredNote, setExpiredNote] = useState(null);
  const { creditNote, storeCredit, creditLeft, giveBack } = draft;

  const submit = async (acceptExpired = false) => {
    setBusy(true);
    setProblem(null);
    const result = await apply(code, { acceptExpired });
    setBusy(false);
    if (result.error) setProblem(result.error);
    else if (result.expired) setExpiredNote(result.note);
    else {
      setOpen(false);
      setCode("");
      setExpiredNote(null);
    }
  };

  if (creditNote) {
    return (
      <div className="space-y-2 rounded-2xl border-[1.5px] border-indigo bg-indigo/10 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Ticket className="h-4 w-4 shrink-0 text-indigo" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">Credit note {creditNote.token}</p>
            <p className="truncate text-xs text-muted-foreground">
              {creditNote.locked
                ? "Used on this bill. It cannot be changed."
                : [creditNote.customerName, `${formatRupees(creditNote.balance)} available`].filter(Boolean).join(" · ")}
            </p>
          </div>
          <span className="font-display text-lg font-bold tabular-nums text-indigo">−{formatRupees(storeCredit)}</span>
          {!creditNote.locked && (
            <button
              type="button"
              onClick={draft.removeCreditNote}
              className="press grid h-7 w-7 place-items-center rounded-lg hover:bg-indigo/15"
              aria-label="Remove the credit note"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
        {creditNote.expired && (
          <p className="text-xs font-semibold text-destructive">Expired on {longDateYear(creditNote.expiresOn)}, accepted anyway.</p>
        )}
        {creditLeft > 0 && (
          <div className="space-y-1.5 border-t border-indigo/20 pt-2">
            <p className="text-xs font-semibold">
              The note is worth {formatRupees(creditLeft)} more than this bill.
            </p>
            <Chips label="What to do with the rest" value={giveBack} onChange={draft.setGiveBack} options={GIVE_BACK} />
            {giveBack === "keep" ? (
              <p className="text-xs text-muted-foreground">
                {formatRupees(creditLeft)} stays on {creditNote.token} for next time.
              </p>
            ) : (
              <p className="rounded-xl bg-marigold/25 px-3 py-2 text-sm font-bold">
                Give {formatRupees(creditLeft)} back {giveBack === "cash" ? "in cash" : "by UPI"}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  if (draft.isEditing) return null;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press flex w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-border px-3 py-2 text-sm font-semibold text-muted-foreground hover:border-indigo/50 hover:text-foreground"
      >
        <Ticket className="h-4 w-4" aria-hidden /> Pay with a credit note (exchange)
      </button>
    );
  }

  return (
    <form
      className="space-y-2 rounded-2xl border-[1.5px] border-indigo/50 px-3 py-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (code.trim()) submit();
      }}
    >
      <label htmlFor="credit-note-code" className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
        Credit note number
      </label>
      <div className="flex gap-2">
        <input
          id="credit-note-code"
          autoFocus
          autoComplete="off"
          placeholder="CN102"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setProblem(null);
            setExpiredNote(null);
          }}
          className="h-10 w-full min-w-0 rounded-xl border-[1.5px] border-border bg-surface px-3 font-display text-base font-bold uppercase outline-none focus:border-indigo"
        />
        <Button type="submit" disabled={!code.trim() || busy}>
          {busy ? "Finding…" : "Use"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => {
            setOpen(false);
            setProblem(null);
            setExpiredNote(null);
          }}
          aria-label="Cancel"
        >
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      {problem && <p role="alert" className="text-xs text-destructive">{problem}</p>}
      {expiredNote && (
        <div className="flex items-center gap-2 text-xs text-destructive">
          <span className="flex-1">
            {expiredNote.token} expired on {longDateYear(expiredNote.expires_on)}.
          </span>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => submit(true)}>
            Accept anyway
          </Button>
        </div>
      )}
    </form>
  );
}
