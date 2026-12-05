import { ArrowDownLeft, ArrowUpRight, ChevronRight, History, Receipt, Repeat, Undo2 } from "lucide-react";
import { formatRupees } from "@/utils/formatters";
import { formatDateDDMMMYYYY } from "@/utils/date";
import { ICON_STROKE } from "@/config/navigation";
import { useBillHistory } from "../hooks/useBillHistory";

const KIND = {
  sale: { icon: Receipt, ring: "bg-rani text-white" },
  collection: { icon: ArrowDownLeft, ring: "bg-cash text-white" },
  return: { icon: Undo2, ring: "bg-marigold text-marigold-foreground" },
  exchange: { icon: Repeat, ring: "bg-indigo text-indigo-foreground" },
};

const TONE = { cash: "text-cash", upi: "text-upi", credit: "text-credit", indigo: "text-indigo" };

const timeFormatter = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });

function Stat({ label, value, className = "" }) {
  return (
    <div className="rounded-xl border border-border/70 bg-surface px-3 py-2">
      <dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{label}</dt>
      <dd className={`font-display text-lg font-bold tabular-nums ${className}`}>{value}</dd>
    </div>
  );
}

/** One tappable line on a bill that opens its payment history. */
export function PaymentHistoryButton({ invoice, onOpen, active = false }) {
  const { history } = useBillHistory(invoice);
  const steps = history?.events.length ?? 0;
  const due = history?.due ?? 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={active}
      className={`press flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left ${active ? "border-rani bg-rani/10" : "border-border bg-surface"}`}
    >
      <History className={`h-5 w-5 shrink-0 ${active ? "text-rani" : "text-indigo"}`} strokeWidth={ICON_STROKE} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold">Payment history</span>
        <span className="block text-xs text-muted-foreground">
          {steps} {steps === 1 ? "step" : "steps"} · {due > 0 ? `${formatRupees(due)} due` : "nothing due"}
        </span>
      </span>
      <ChevronRight className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${active ? "rotate-180" : ""}`} aria-hidden />
    </button>
  );
}

export function PaymentHistory({ invoice }) {
  const { history, isLoading } = useBillHistory(invoice);
  if (!history) return null;
  const { events, paid, returned, due } = history;

  return (
    <div className="space-y-3">
      {isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}

      <dl className="grid grid-cols-2 gap-2">
        <Stat label="Bill" value={formatRupees(invoice.total)} />
        <Stat label="Paid" value={formatRupees(paid)} className="text-cash" />
        <Stat label="Returned" value={formatRupees(returned)} className={returned > 0 ? "text-warning" : ""} />
        <Stat label="Due now" value={formatRupees(due)} className={due > 0 ? "text-credit" : ""} />
      </dl>

      <ol className="relative space-y-0">
        {events.map((event, index) => {
          const { icon: Icon, ring } = KIND[event.kind];
          const last = index === events.length - 1;
          return (
            <li key={event.key} className="relative grid grid-cols-[2rem_1fr] gap-3 pb-4 last:pb-0">
              {!last && <span className="absolute left-4 top-8 bottom-0 w-px -translate-x-1/2 bg-border" aria-hidden />}
              <span className={`flex h-8 w-8 items-center justify-center rounded-full ${ring}`}>
                <Icon size={15} strokeWidth={ICON_STROKE} aria-hidden />
              </span>
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="font-bold">
                    {event.title} <span className="tabular-nums">{formatRupees(event.amount)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateDDMMMYYYY(event.at)}
                    {!event.dayOnly && ` · ${timeFormatter.format(event.at)}`}
                    {event.who && <> · {event.who}</>}
                  </p>
                </div>
                {event.lines.length > 0 && (
                  <ul className="space-y-0.5 text-sm">
                    {event.lines.map((line) => (
                      <li key={line.label} className="flex justify-between gap-3">
                        <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
                          {line.out && <ArrowUpRight size={12} strokeWidth={ICON_STROKE} aria-hidden />}
                          <span className="truncate">{line.label}</span>
                        </span>
                        <span className={`shrink-0 font-semibold tabular-nums ${TONE[line.tone]}`}>{formatRupees(line.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {event.note && <p className="rounded-lg bg-secondary px-2 py-1 text-xs">{event.note}</p>}
                <p className="text-xs">
                  <span className="text-muted-foreground">Due after </span>
                  <b className={`tabular-nums ${event.dueAfter > 0 ? "text-credit" : "text-cash"}`}>
                    {event.dueAfter > 0 ? formatRupees(event.dueAfter) : "Nil"}
                  </b>
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
