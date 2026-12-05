import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeftRight, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ICON_STROKE } from "@/config/navigation";
import { ReturnSheet } from "./ReturnSheet";

/** The Return and Exchange buttons for a bill, with their sheet. Needs the bill to be saved (not queued offline). */
export function ReturnAction({ invoice, notes, onReturned, className = "", variant = "outline" }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState(null);
  const queued = Boolean(invoice._syncStatus) && invoice._syncStatus !== "synced";
  const title = queued ? "Wait for this bill to sync first" : undefined;

  const exchanged = ({ note }) => {
    const params = new URLSearchParams(
      Object.entries({ name: invoice.customerName, phone: invoice.customerNumber, cn: note.token }).filter(([, value]) => value)
    );
    navigate(`/?${params}`);
  };

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Button variant={variant} className={`press px-2 ${className}`} disabled={queued} onClick={() => setMode("return")} title={title}>
          <Undo2 size={16} strokeWidth={ICON_STROKE} className="mr-1.5" aria-hidden />
          Return
        </Button>
        <Button variant={variant} className={`press px-2 ${className}`} disabled={queued} onClick={() => setMode("exchange")} title={title}>
          <ArrowLeftRight size={16} strokeWidth={ICON_STROKE} className="mr-1.5" aria-hidden />
          Exchange
        </Button>
      </div>
      {mode && (
        <ReturnSheet
          open
          mode={mode}
          invoice={invoice}
          notes={notes}
          onClose={() => setMode(null)}
          onReturned={mode === "exchange" ? exchanged : onReturned}
        />
      )}
    </>
  );
}
