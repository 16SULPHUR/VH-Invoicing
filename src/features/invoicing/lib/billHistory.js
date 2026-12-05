const num = (value) => Number(value) || 0;

export function staffName(email) {
  const local = String(email ?? "").split("@")[0].trim();
  return local ? local[0].toUpperCase() + local.slice(1) : null;
}

// A backdated collection sorts on its paid-on day, not the day it was typed in.
function collectionTime(payment) {
  const typed = new Date(payment.created_at);
  if (!payment.paid_on) return { at: typed };
  const [y, m, d] = payment.paid_on.split("-").map(Number);
  const sameDay = typed.getFullYear() === y && typed.getMonth() === m - 1 && typed.getDate() === d;
  return sameDay ? { at: typed } : { at: new Date(y, m - 1, d, 23, 59), dayOnly: true };
}

const methodLabel = (method) => (method === "upi" ? "UPI" : "Cash");

/**
 * Builds a bill's money timeline. invoices.cash/upi/credit already include later collections
 * and returns, so what was paid at the counter is worked back from them.
 */
export function buildBillHistory(invoice, { collections = [], returns = [], paidWith = null } = {}) {
  const collected = { cash: 0, upi: 0 };
  for (const payment of collections) collected[payment.method === "upi" ? "upi" : "cash"] += num(payment.amount);
  const takenOffDue = returns.reduce((sum, note) => sum + num(note.refund_due), 0);
  const openingDue = num(invoice.credit) + collected.cash + collected.upi + takenOffDue;

  const events = [];

  events.push({
    key: "sale",
    kind: "sale",
    at: new Date(invoice.date),
    title: "Billed",
    amount: num(invoice.total),
    who: staffName(invoice.billed_by),
    lines: [
      { label: "Cash", amount: Math.max(0, num(invoice.cash) - collected.cash), tone: "cash" },
      { label: "UPI", amount: Math.max(0, num(invoice.upi) - collected.upi), tone: "upi" },
      {
        label: paidWith?.source_bill
          ? `Credit note ${invoice.store_credit_note} (return on #${paidWith.source_bill})`
          : `Credit note ${invoice.store_credit_note ?? ""}`.trim(),
        amount: num(invoice.store_credit),
        tone: "indigo",
      },
      { label: "Left due", amount: openingDue, tone: "credit" },
    ].filter((line) => line.amount > 0),
    dueChange: openingDue,
  });

  for (const payment of collections) {
    events.push({
      key: `pay-${payment.id}`,
      kind: "collection",
      ...collectionTime(payment),
      title: "Due collected",
      amount: num(payment.amount),
      who: staffName(payment.author),
      note: payment.note,
      lines: [{ label: methodLabel(payment.method), amount: num(payment.amount), tone: payment.method === "upi" ? "upi" : "cash" }],
      dueChange: -num(payment.amount),
    });
  }

  for (const note of returns) {
    const kept = num(note.amount) - num(note.refund_cash) - num(note.refund_upi) - num(note.refund_due);
    events.push({
      key: `ret-${note.id}`,
      kind: "return",
      at: new Date(note.created_at),
      title: `Return ${note.token}`,
      amount: num(note.amount),
      who: staffName(note.refunded_by),
      note: note.note,
      lines: [
        { label: "Cash given back", amount: num(note.refund_cash), tone: "cash", out: true },
        { label: "UPI given back", amount: num(note.refund_upi), tone: "upi", out: true },
        { label: "Taken off due", amount: num(note.refund_due), tone: "credit", out: true },
        { label: `Credit note ${note.token}`, amount: kept, tone: "indigo" },
      ].filter((line) => line.amount > 0),
      dueChange: -num(note.refund_due),
    });

    (note.redemptions ?? []).forEach((use, index) => {
      events.push({
        key: `use-${note.id}-${index}`,
        kind: "exchange",
        at: new Date(use.at),
        title: use.bill_no ? `${note.token} used on bill #${use.bill_no}` : `${note.token} used`,
        amount: num(use.amount),
        lines: [
          { label: "Cash given back", amount: num(use.change_cash), tone: "cash", out: true },
          { label: "UPI given back", amount: num(use.change_upi), tone: "upi", out: true },
        ].filter((line) => line.amount > 0),
        dueChange: 0,
      });
    });
  }

  events.sort((a, b) => (a.kind === "sale" ? -1 : b.kind === "sale" ? 1 : a.at - b.at));
  let due = 0;
  for (const event of events) {
    due += event.dueChange;
    event.dueAfter = Math.max(0, due);
  }

  const paid =
    Math.max(0, num(invoice.cash) - collected.cash) +
    Math.max(0, num(invoice.upi) - collected.upi) +
    num(invoice.store_credit) +
    collected.cash +
    collected.upi;
  const returned = returns.reduce((sum, note) => sum + num(note.amount), 0);
  return { events, paid, returned, due: num(invoice.credit) };
}
