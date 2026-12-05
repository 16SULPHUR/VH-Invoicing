import { useState } from "react";
import { Link2, Pencil, Printer, QrCode, Share2, Trash2, X } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DialogPanel, DialogStack, DialogStackTitle } from "@/components/common/DialogStack";
import { OfflineBadge } from "@/components/common/OfflineBadge";
import { useToast } from "@/hooks/use-toast";
import { formatRupees } from "@/utils/formatters";
import { parseInvoiceLines } from "@/utils/invoice";
import { PAYMENT_METHODS, STORE_CREDIT_METHOD } from "../paymentMethods";
import { PrintableInvoice } from "./PrintableInvoice";
import { UpiPaymentCard } from "./UpiPaymentCard";
import { usePrintDocument } from "../hooks/useInvoicePrinting";
import { useShareInvoicePdf } from "../hooks/useInvoiceSharing";
import { ICON_STROKE } from "@/config/navigation";
import { formatDateDDMMMYYYY, formatInvoiceDate } from "@/utils/date";
import { BillWhatsAppButton, OffersSwitch } from "@/features/whatsapp/components/BillWhatsApp";
import { useWhatsAppSettings } from "@/features/whatsapp/hooks/useWhatsApp";
import { appOrigin } from "@/features/whatsapp/lib/rules";
import { useBillLink, useBillSeen } from "../hooks/useBillLink";
import { SeenTicks } from "./SeenTicks";
import { billShareText } from "../billShareText";
import { useBillReturns } from "@/features/returns/hooks/useBillReturns";
import { ReturnAction } from "@/features/returns/components/ReturnAction";
import { ReturnsSummary } from "@/features/returns/components/ReturnsSummary";
import { ReturnsList } from "@/features/returns/components/ReturnsDialog";
import { PaymentHistory, PaymentHistoryButton } from "./PaymentHistory";

export function InvoiceModal({ invoice, onClose, onEdit, onDelete, onChanged }) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [side, setSide] = useState(null);
  const printDocument = usePrintDocument();
  const shareInvoicePdf = useShareInvoicePdf();
  const { toast } = useToast();
  const { rules } = useWhatsAppSettings();
  const link = useBillLink(invoice, appOrigin(rules));
  const seen = useBillSeen(invoice, Boolean(link));
  const { notes: returns } = useBillReturns(invoice);

  if (!invoice) return null;
  const hasReturns = returns.length > 0;
  const toggleSide = (name) => setSide((current) => (current === name ? null : name));
  const returned = returns.reduce((sum, note) => sum + Number(note.amount || 0), 0);

  const printable = (
    <PrintableInvoice
      invoiceId={invoice.id}
      invoiceDate={formatInvoiceDate(invoice.date)}
      customerName={invoice.customerName}
      customerContact={invoice.customerNumber}
      products={parseInvoiceLines(invoice.products)}
      total={invoice.total}
      payments={invoice}
      note={invoice.note}
    />
  );

  const handlePrint = () => {
    if (!printDocument(printable)) {
      toast({
        title: "Print blocked",
        description: "Allow pop-ups for this site to print invoices.",
        variant: "destructive",
      });
    }
  };

  const handleShare = async () => {
    setIsSharing(true);
    try {
      await shareInvoicePdf(invoice, link);
    } catch (error) {
      if (error.name !== "AbortError") {
        toast({ title: "Share failed", description: error.message, variant: "destructive" });
      }
    } finally {
      setIsSharing(false);
    }
  };

  const handleShareLink = async () => {
    const text = billShareText(invoice, link);
    if (navigator.share) {
      try {
        await navigator.share({ title: `Bill #${invoice.id}`, text });
      } catch (error) {
        if (error.name !== "AbortError") {
          toast({ title: "Share failed", description: error.message, variant: "destructive" });
        }
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Bill link copied", description: link });
    } catch {
      toast({ title: "Couldn't copy", description: link, variant: "destructive" });
    }
  };

  return (
    <>
      <DialogStack onClose={onClose}>
        <DialogPanel
          className={side ? "max-w-5xl flex-1" : "w-full max-w-5xl"}
          titleAs={DialogStackTitle}
          title={
            <>
              Bill #{invoice.id}
              {invoice._syncStatus && invoice._syncStatus !== "synced" && <OfflineBadge syncStatus={invoice._syncStatus} />}
            </>
          }
          onClose={onClose}
        >
          <div className="grid gap-4 p-4 lg:grid-cols-[1fr_16rem]">
            <div className="max-h-[72dvh] min-w-0 overflow-auto rounded-2xl bg-secondary p-4">{printable}</div>

            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-2 lg:grid-cols-1">
                <div className="motif-overlay col-span-2 rounded-2xl bg-rani px-4 py-3 text-white lg:col-span-1">
                  <dt className="text-[11px] font-bold uppercase tracking-[0.08em] opacity-80">Total</dt>
                  <dd className="font-display text-3xl font-extrabold tabular-nums">
                    {formatRupees(invoice.total)}
                  </dd>
                </div>
                {[...PAYMENT_METHODS, ...(Number(invoice.store_credit) > 0 ? [STORE_CREDIT_METHOD] : [])].map(({ key, label, icon: Icon, text }) => (
                  <div key={key} className="rounded-xl border border-border/70 bg-surface px-3 py-2">
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Icon size={13} strokeWidth={ICON_STROKE} className={text} aria-hidden />
                      {label}
                    </dt>
                    <dd className={`font-display text-lg font-bold tabular-nums ${text}`}>
                      {formatRupees(invoice[key])}
                    </dd>
                    {key === STORE_CREDIT_METHOD.key && invoice.store_credit_note && (
                      <dd className="text-xs text-muted-foreground">{invoice.store_credit_note}</dd>
                    )}
                  </div>
                ))}
              </dl>

              <PaymentHistoryButton invoice={invoice} active={side === "history"} onOpen={() => toggleSide("history")} />
              <ReturnsSummary invoice={invoice} notes={returns} onChanged={onChanged} active={side === "returns"} onOpen={() => toggleSide("returns")} />

              <div className="grid gap-2">
                <BillWhatsAppButton invoice={invoice} />
                <OffersSwitch name={invoice.customerName} phone={invoice.customerNumber} />
                {link && (
                  <>
                    <Button variant="outline" className="press" onClick={handleShareLink}>
                      <Link2 size={16} strokeWidth={ICON_STROKE} className="mr-2" aria-hidden />
                      {navigator.share ? "Share bill link" : "Copy bill link"}
                    </Button>
                    <SeenTicks count={seen?.seen_count} lastSeen={seen?.last_seen_at} className="justify-center" />
                  </>
                )}
                <Button variant="outline" className="press" onClick={() => setShowQR((v) => !v)}>
                  <QrCode size={16} strokeWidth={ICON_STROKE} className="mr-2" aria-hidden />
                  {showQR ? "Hide QR" : "Payment QR"}
                </Button>
                <Button
                  variant="outline"
                  className="press"
                  onClick={handleShare}
                  disabled={isSharing}
                >
                  <Share2 size={16} strokeWidth={ICON_STROKE} className="mr-2" aria-hidden />
                  {isSharing ? "Preparing…" : "Share PDF"}
                </Button>
                <Button variant="outline" className="press" onClick={handlePrint}>
                  <Printer size={16} strokeWidth={ICON_STROKE} className="mr-2" aria-hidden />
                  Print
                </Button>
                <ReturnAction invoice={invoice} notes={returns} onReturned={() => onChanged?.(invoice.date)} />
                {hasReturns ? (
                  <p className="rounded-xl bg-secondary px-3 py-2 text-xs text-muted-foreground">
                    This bill has returns, so it can no longer be edited or deleted.
                  </p>
                ) : (
                  <>
                    <Button variant="rani" className="press" onClick={() => onEdit(invoice)}>
                      <Pencil size={16} strokeWidth={ICON_STROKE} className="mr-2" aria-hidden />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      className="press text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setShowDeleteDialog(true)}
                    >
                      <Trash2 size={16} strokeWidth={ICON_STROKE} className="mr-2" aria-hidden />
                      Delete
                    </Button>
                  </>
                )}
                <Button variant="ghost" className="press" onClick={onClose}>
                  <X size={16} strokeWidth={ICON_STROKE} className="mr-2" aria-hidden />
                  Close
                </Button>
              </div>

              {showQR && <UpiPaymentCard amount={invoice.total} />}
            </div>
          </div>
        </DialogPanel>

        {side === "history" && (
          <DialogPanel className="w-[26rem] shrink-0" title="Payment history" description={`Bill #${invoice.id} · ${invoice.customerName || "Walk-in"}`} closeLabel="Close payment history" onClose={() => setSide(null)}>
            <div className="p-4">
              <PaymentHistory invoice={invoice} />
            </div>
          </DialogPanel>
        )}
        {side === "returns" && hasReturns && (
          <DialogPanel
            className="w-[26rem] shrink-0"
            title="Returns"
            description={`${formatDateDDMMMYYYY(invoice.date)} · returned ${formatRupees(returned)} of ${formatRupees(invoice.total)}`}
            closeLabel="Close returns"
            onClose={() => setSide(null)}
          >
            <div className="p-4">
              <ReturnsList invoice={invoice} notes={returns} onEmpty={() => setSide(null)} onChanged={onChanged} />
            </div>
          </DialogPanel>
        )}
      </DialogStack>

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete invoice #{invoice.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. The invoice for {invoice.customerName || "this customer"},
              totalling {formatRupees(invoice.total)}, is removed and its items return to stock.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                onDelete(invoice.date);
                setShowDeleteDialog(false);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
