import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { LinkConfirmPayload, LiveOrbTheme } from "./types";

function parseRgb(raw: string, fallback: [number, number, number]): [number, number, number] {
  const value = raw.trim();
  if (value.startsWith("#")) {
    const hex = value.slice(1);
    if (hex.length === 6) {
      return [
        parseInt(hex.slice(0, 2), 16) || fallback[0],
        parseInt(hex.slice(2, 4), 16) || fallback[1],
        parseInt(hex.slice(4, 6), 16) || fallback[2],
      ];
    }
  }
  const match = value.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (match) {
    return [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  return fallback;
}

/**
 * Dynamically samples Velo's active CSS theme tokens so the native floating
 * Cursor Orb matches light/dark mode, custom themes, and future upstream redesigns.
 */
export function readLiveOrbTheme(): LiveOrbTheme {
  const html = document.documentElement;
  const style = getComputedStyle(html);
  const dark = html.classList.contains("dark");
  const reducedMotion =
    html.classList.contains("reduce-motion") ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const surfaceFallback: [number, number, number] = dark ? [30, 41, 59] : [250, 250, 249];
  const borderFallback: [number, number, number] = dark ? [71, 85, 105] : [214, 211, 209];
  const accentFallback: [number, number, number] = dark ? [129, 140, 248] : [79, 70, 229];
  const titleFallback: [number, number, number] = dark ? [248, 250, 252] : [28, 25, 23];
  const mutedFallback: [number, number, number] = dark ? [148, 163, 184] : [120, 113, 108];

  return {
    surface: parseRgb(style.getPropertyValue("--color-bg-secondary"), surfaceFallback),
    border: parseRgb(style.getPropertyValue("--color-border-primary"), borderFallback),
    accent: parseRgb(style.getPropertyValue("--color-accent"), accentFallback),
    title: parseRgb(style.getPropertyValue("--color-text-primary"), titleFallback),
    muted: parseRgb(style.getPropertyValue("--color-text-tertiary"), mutedFallback),
    dark,
    cornerRadius: 16,
    reducedMotion,
  };
}

/**
 * Non-blocking hook called whenever a new incoming email arrives during sync.
 */
export function handleIncomingEmailForOtp(email: {
  id: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  textBody: string | null;
  htmlBody: string | null;
}): void {
  invoke("otp_process_email", {
    email,
    theme: readLiveOrbTheme(),
  }).catch((err) => {
    console.warn("[otp-capture] Failed to analyze incoming email:", err);
  });
}

export async function subscribeOtpEvents(handlers: {
  onReviewLink?: (payload: LinkConfirmPayload) => void;
  onHistoryUpdated?: () => void;
}): Promise<() => void> {
  const unlisteners: Array<() => void> = [];
  if (handlers.onReviewLink) {
    unlisteners.push(
      await listen<LinkConfirmPayload>("otp:review-link", (ev) => {
        handlers.onReviewLink?.(ev.payload);
      }),
    );
  }
  if (handlers.onHistoryUpdated) {
    unlisteners.push(
      await listen("otp:history-updated", () => {
        handlers.onHistoryUpdated?.();
      }),
    );
  }
  return () => {
    for (const u of unlisteners) u();
  };
}
