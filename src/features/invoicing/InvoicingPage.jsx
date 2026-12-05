import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useIsMobile } from "@/hooks/useMediaQuery";
import { useToast } from "@/hooks/use-toast";
import { usePrintStation } from "@/features/printing/usePrintStation";
import { useInvoiceWorkspace } from "./hooks/useInvoiceWorkspace";
import { useCreditNotePayment } from "./hooks/useCreditNotePayment";
import { DesktopInvoicing } from "./components/DesktopInvoicing";
import { MobileInvoicing } from "./components/MobileInvoicing";
import { InvoiceModal } from "./components/InvoiceModal";
import { MobileInvoiceSheet } from "./components/MobileInvoiceSheet";

export default function InvoicingPage() {
  const isMobile = useIsMobile();
  const station = usePrintStation();
  const workspace = useInvoiceWorkspace({
    acceptRemotePrint: !isMobile && Boolean(station?.queueMissing),
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast } = useToast();
  const { setCustomerName, setCustomerNumber, setNote } = workspace.draft;
  const applyCreditNote = useCreditNotePayment(workspace.draft);
  const { closeInvoice } = workspace;

  // Other screens hand a customer to the till with /?name=&phone=&note=, and an exchange's credit note with &cn=.
  useEffect(() => {
    const name = searchParams.get("name");
    const phone = searchParams.get("phone");
    const note = searchParams.get("note");
    const creditNote = searchParams.get("cn");
    if (!name && !phone && !note && !creditNote) return;
    if (name) setCustomerName(name);
    if (phone) setCustomerNumber(phone);
    if (note) setNote(note);
    setSearchParams({}, { replace: true });
    if (!creditNote) return;
    closeInvoice();
    applyCreditNote(creditNote, { acceptExpired: true }).then((result) => {
      toast(
        result.error
          ? { title: "Credit note not added", description: result.error, variant: "destructive" }
          : { title: `${result.note.token} is on the bill`, description: "Scan the new pieces. The till asks only for the difference." }
      );
    });
  }, [searchParams, setSearchParams, setCustomerName, setCustomerNumber, setNote, closeInvoice, applyCreditNote, toast]);
  const Layout = isMobile ? MobileInvoicing : DesktopInvoicing;
  const InvoiceView = isMobile ? MobileInvoiceSheet : InvoiceModal;

  return (
    <div className="h-full min-h-0">
      <Layout workspace={workspace} />

      {workspace.selectedInvoice && (
        <InvoiceView
          invoice={workspace.selectedInvoice}
          onClose={workspace.closeInvoice}
          onEdit={workspace.editInvoice}
          onDelete={workspace.deleteInvoice}
          onChanged={workspace.refreshInvoice}
        />
      )}
    </div>
  );
}
