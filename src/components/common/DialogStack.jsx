import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ICON_STROKE } from "@/config/navigation";

/** One modal holding several dialog boxes side by side; the overlay or Escape closes them all. */
export function DialogStack({ onClose, children, className }) {
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-indigo/55 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onPointerDownOutside={(event) => event.target.closest?.("[data-dialog-panel]") && event.preventDefault()}
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex max-h-[94dvh] w-[min(98vw,96rem)] -translate-x-1/2 -translate-y-1/2 items-start justify-center gap-4 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
            className
          )}
        >
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** A dialog box inside a DialogStack. */
export function DialogPanel({ title, description, onClose, closeLabel = "Close", className, children, titleAs: Title = "h2" }) {
  return (
    <section
      data-dialog-panel
      className={cn(
        "flex max-h-[94dvh] min-w-0 flex-col overflow-hidden rounded-2xl border border-border/70 bg-surface shadow-[0_24px_60px_-20px_hsl(var(--indigo)/0.45)] animate-in fade-in-0 slide-in-from-left-4 duration-200",
        className
      )}
    >
      <header className="flex items-start justify-between gap-3 border-b border-border p-4">
        <div className="min-w-0">
          <Title className="flex items-center gap-2 text-2xl font-extrabold">{title}</Title>
          {description && <p className="truncate text-sm text-muted-foreground">{description}</p>}
        </div>
        <button type="button" onClick={onClose} className="press rounded-full p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label={closeLabel}>
          <X size={18} strokeWidth={ICON_STROKE} aria-hidden />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </section>
  );
}

export const DialogStackTitle = DialogPrimitive.Title;
