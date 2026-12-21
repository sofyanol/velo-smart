import { ShieldAlert, ShieldCheck, ExternalLink, X } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Button } from "@/components/ui/Button";
import type { LinkConfirmPayload } from "./types";

interface Props {
  payload: LinkConfirmPayload | null;
  onClose: () => void;
}

/**
 * Mandatory safety confirmation modal shown before opening any captured
 * activation or magic link. Cancel is always the safest default so accidental
 * sign-ups triggered by someone else are never confirmed.
 */
export function OtpLinkConfirmModal({ payload, onClose }: Props) {
  if (!payload) return null;

  const danger = payload.isSuspicious;
  const caution = payload.isCaution;

  const handleConfirmOpen = async () => {
    try {
      await openUrl(payload.fullUrl);
    } catch (err) {
      console.error("[otp-capture] Could not open URL:", err);
    } finally {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 glass-backdrop p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm activation link"
    >
      <div className="w-full max-w-md rounded-2xl border border-border-primary bg-bg-secondary glass-modal p-6 text-text-primary shadow-2xl">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
              danger
                ? "bg-danger/15 text-danger"
                : caution
                  ? "bg-warning/15 text-warning"
                  : "bg-accent/15 text-accent"
            }`}
          >
            {danger || caution ? <ShieldAlert size={20} /> : <ShieldCheck size={20} />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-text-primary">
              {danger ? "Suspicious Verification Link" : "Confirm Before Opening Link"}
            </h2>
            <p className="mt-0.5 text-xs text-text-tertiary truncate">
              {payload.serviceName} · {payload.senderEmail}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-text-tertiary hover:bg-bg-hover hover:text-text-primary transition-colors"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 space-y-2.5 rounded-xl border border-border-primary bg-bg-tertiary/60 p-3.5 text-xs">
          {payload.buttonText && (
            <div className="flex justify-between gap-2">
              <span className="text-text-tertiary">Button label</span>
              <span className="font-medium text-text-primary truncate">{payload.buttonText}</span>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <span className="text-text-tertiary">Action type</span>
            <span className="font-medium text-text-primary">{payload.actionLabel}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-text-tertiary">Real domain</span>
            <span className={`font-semibold ${danger ? "text-danger" : "text-accent"}`}>
              {payload.realDomain}
            </span>
          </div>
          <div className="border-t border-border-primary pt-2">
            <div className="text-text-tertiary mb-1">Full destination URL</div>
            <div className="break-all rounded-md bg-bg-primary/80 p-2 font-mono text-[11px] text-text-secondary">
              {payload.fullUrl}
            </div>
          </div>
        </div>

        {payload.riskReason && (
          <div
            className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
              danger
                ? "border-danger/40 bg-danger/10 text-danger"
                : "border-warning/40 bg-warning/10 text-warning"
            }`}
          >
            {payload.riskReason}
          </div>
        )}

        <p className="mt-3 text-xs leading-relaxed text-text-secondary">
          Only open this link if <strong>you</strong> requested it. If someone else entered your email address by mistake or without your permission, click <strong>Cancel</strong>.
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          <Button variant="secondary" autoFocus onClick={onClose}>
            Cancel (Safe)
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            icon={<ExternalLink size={14} />}
            onClick={handleConfirmOpen}
          >
            Confirm & Open
          </Button>
        </div>
      </div>
    </div>
  );
}
