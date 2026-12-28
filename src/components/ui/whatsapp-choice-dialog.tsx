import { Globe, MonitorSmartphone } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Props = {
  open: boolean;
  setOpen: (open: boolean) => void;
  customerName?: string;
  /** The system share window can carry the PDF itself. */
  canShareFile?: boolean;
  onApp?: () => void;
  onWeb?: () => void;
};

/**
 * Asked once the invoice is ready (owner, 2026-12-28): the WhatsApp app, or
 * WhatsApp Web. The system share window can't be given a "WhatsApp Web"
 * entry, so the choice is made here. Each option runs from this click, which
 * is what lets the browser open the share window or the new tab.
 */
const WhatsAppChoiceDialog = ({
  open, setOpen, customerName, canShareFile, onApp, onWeb,
}: Props) => {
  const choose = (action?: () => void) => {
    setOpen(false);
    action?.();
  };

  const optionClass =
    "flex w-full items-start gap-3 rounded-md border border-border p-3 text-left transition-colors hover:bg-muted";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Send on WhatsApp</DialogTitle>
          <DialogDescription>
            The invoice is ready{customerName ? ` for ${customerName}` : ""}. How do you want to send it?
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <button type="button" className={optionClass} onClick={() => choose(onApp)}>
            <MonitorSmartphone className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <span>
              <span className="block text-sm font-medium">WhatsApp app</span>
              <span className="block text-xs text-muted-foreground">
                {canShareFile
                  ? "Opens the share window with the PDF attached. Choose WhatsApp there."
                  : "Downloads the PDF and opens the chat in the app. Attach the file there."}
              </span>
            </span>
          </button>
          <button type="button" className={optionClass} onClick={() => choose(onWeb)}>
            <Globe className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <span>
              <span className="block text-sm font-medium">WhatsApp Web</span>
              <span className="block text-xs text-muted-foreground">
                Downloads the PDF and opens the chat in your browser with the message
                typed. Attach the file there.
              </span>
            </span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default WhatsAppChoiceDialog;
