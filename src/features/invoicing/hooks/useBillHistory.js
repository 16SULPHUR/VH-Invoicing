import { useQuery } from "@tanstack/react-query";
import { billHistoryService } from "@/services/billHistoryService";
import { useQueryErrorToast } from "@/hooks/useQueryErrorToast";
import { buildBillHistory } from "../lib/billHistory";

export function useBillHistory(invoice) {
  const synced = Boolean(invoice) && (!invoice._syncStatus || invoice._syncStatus === "synced");
  const query = useQuery({
    queryKey: ["invoices", "history", invoice?.id, invoice?.date],
    queryFn: () => billHistoryService.forInvoice(invoice),
    enabled: synced,
    staleTime: 15_000,
  });
  useQueryErrorToast(query.error, "Couldn't load payment history");
  return {
    history: invoice ? buildBillHistory(invoice, query.data) : null,
    isLoading: synced && query.isLoading,
  };
}
