import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
  registerActionTypes,
  onAction,
} from "@tauri-apps/plugin-notification";
import { getSetting } from "../db/settings";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useComposerStore } from "../../stores/composerStore";
import { navigateToLabel } from "../../router/navigate";
import { normalizeEmail } from "@/utils/emailUtils";

let initialized = false;
let notificationsEnabled = true;
let actionTypesSupported = false;

interface NotificationContext {
  threadId?: string;
  accountId?: string;
  fromAddress?: string;
  subject?: string;
}

let lastNotificationContext: NotificationContext | null = null;
const recentContexts = new Map<string, NotificationContext>();

async function ensurePermission(): Promise<boolean> {
  let granted = await isPermissionGranted();
  if (!granted) {
    const permission = await requestPermission();
    granted = permission === "granted";
  }
  return granted;
}

function buildNotificationPayload(
  title: string,
  body: string,
  actionTypeId?: "default" | "email",
): { title: string; body: string; actionTypeId?: string } {
  if (actionTypesSupported && actionTypeId) {
    return { title, body, actionTypeId };
  }
  return { title, body };
}

/**
 * Update the in-memory notifications toggle immediately when changed in Settings.
 */
export async function setNotificationsEnabled(enabled: boolean): Promise<void> {
  if (!enabled) {
    notificationsEnabled = false;
    return;
  }
  try {
    const granted = await ensurePermission();
    notificationsEnabled = granted;
  } catch (err) {
    console.error("[notifications] Failed to verify notification permission:", err);
    notificationsEnabled = true;
  }
}

/**
 * Send a test desktop notification immediately so the user can verify OS alerts work.
 */
export async function sendTestNotification(): Promise<{ ok: boolean; error?: string }> {
  try {
    const granted = await ensurePermission();
    if (!granted) {
      return { ok: false, error: "Notification permission was denied by Windows." };
    }
    sendNotification(
      buildNotificationPayload(
        "Velo",
        "Real-time email notifications are active!",
        "default",
      ),
    );
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[notifications] Test notification failed:", msg);
    return { ok: false, error: msg };
  }
}

async function showAndFocusMainWindow(): Promise<void> {
  const mainWindow = await WebviewWindow.getByLabel("main");
  if (mainWindow) {
    await mainWindow.show();
    await mainWindow.setFocus();
  }
}

/**
 * Initialize notification permissions and action types.
 */
export async function initNotifications(): Promise<void> {
  if (initialized) return;
  initialized = true;

  const setting = await getSetting("notifications_enabled");
  notificationsEnabled = setting !== "false";

  if (!notificationsEnabled) return;

  try {
    const granted = await ensurePermission();
    if (!granted) {
      notificationsEnabled = false;
      return;
    }
  } catch (err) {
    console.warn("[notifications] Permission check failed, continuing:", err);
  }

  // Register action types and handlers (not available on all platforms, e.g. Windows)
  try {
    await registerActionTypes([
      {
        id: "default",
        actions: [],
      },
      {
        id: "email",
        actions: [
          { id: "reply", title: "Reply" },
          { id: "archive", title: "Archive" },
        ],
      },
    ]);
    actionTypesSupported = true;

    await onAction(async (event) => {
      const actionId = event.actionTypeId;
      const ctx = lastNotificationContext;

      if (actionId === "reply" && ctx?.threadId && ctx?.accountId) {
        await showAndFocusMainWindow();
        useComposerStore.getState().openComposer({
          mode: "reply",
          to: ctx.fromAddress ? [ctx.fromAddress] : [],
          subject: ctx.subject ? `Re: ${ctx.subject}` : "",
          threadId: ctx.threadId,
        });
      } else if (actionId === "archive" && ctx?.threadId && ctx?.accountId) {
        try {
          const { archiveThread } = await import("../emailActions");
          await archiveThread(ctx.accountId, ctx.threadId, []);
        } catch (err) {
          console.error("Failed to archive from notification:", err);
        }
      } else {
        await showAndFocusMainWindow();
        if (ctx?.threadId) {
          navigateToLabel("inbox", { threadId: ctx.threadId });
        }
      }
    });
  } catch {
    // registerActionTypes/onAction not available on this platform (e.g. Windows)
  }
}

/**
 * Show a notification for new emails.
 * Uses a short 350ms micro-batch window so single emails notify almost instantly
 * while multi-email bursts coalesce cleanly without spamming.
 */
let pendingCount = 0;
let pendingLastFrom = "";
let pendingLastSubject = "";
let pendingLastSnippet = "";
let notifyTimer: ReturnType<typeof setTimeout> | null = null;

export function queueNewEmailNotification(
  from: string,
  subject: string,
  threadId?: string,
  accountId?: string,
  fromAddress?: string,
  snippet?: string,
): void {
  if (!notificationsEnabled) return;

  pendingCount++;
  pendingLastFrom = from;
  pendingLastSubject = subject;
  pendingLastSnippet = snippet?.trim() ?? "";

  // Store context for action handling
  const ctx = { threadId, accountId, fromAddress, subject };
  lastNotificationContext = ctx;
  if (threadId) recentContexts.set(threadId, ctx);

  // Micro-batch: 350ms feels instant for 1 email while coalescing simultaneous arrivals
  if (notifyTimer) clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => {
    const count = pendingCount;
    const titleFrom = pendingLastFrom;
    const subj = pendingLastSubject || "(No subject)";
    const preview = pendingLastSnippet;
    pendingCount = 0;
    pendingLastFrom = "";
    pendingLastSubject = "";
    pendingLastSnippet = "";
    notifyTimer = null;

    try {
      if (count === 1) {
        const body = preview
          ? `${subj}\n${preview.slice(0, 120)}`
          : subj;
        sendNotification(buildNotificationPayload(titleFrom, body, "email"));
      } else if (count > 1) {
        sendNotification(
          buildNotificationPayload(
            `Velo (${count} new emails)`,
            `${titleFrom}: ${subj}`,
            "email",
          ),
        );
      }
    } catch (err) {
      console.error("[notifications] Failed to send email notification:", err);
    }
  }, 350);
}

/**
 * Determine if a new email should trigger a notification based on smart notification settings.
 * Pure function — no I/O, all config is passed in from the sync cycle.
 */
export function shouldNotifyForMessage(
  smartEnabled: boolean,
  allowedCategories: Set<string>,
  vipSenders: Set<string>,
  threadCategory: string | null,
  fromAddress?: string,
): boolean {
  if (!smartEnabled) return true; // Smart notifications off → notify everything
  if (fromAddress && vipSenders.has(normalizeEmail(fromAddress))) return true; // VIP always notifies
  const category = threadCategory ?? "Primary"; // uncategorized defaults to Primary
  return allowedCategories.has(category);
}

/**
 * Show a notification for a follow-up reminder that fired.
 */
export function notifyFollowUpDue(
  subject: string,
  threadId?: string,
  accountId?: string,
): void {
  if (!notificationsEnabled) return;
  const ctx = { threadId, accountId, subject };
  lastNotificationContext = ctx;
  if (threadId) recentContexts.set(threadId, ctx);
  try {
    sendNotification(
      buildNotificationPayload("Follow up needed", subject || "(No subject)", "email"),
    );
  } catch (err) {
    console.error("[notifications] Failed to send follow-up notification:", err);
  }
}

/**
 * Show a notification for a snoozed email returning.
 */
export function notifySnoozeReturn(subject: string): void {
  if (!notificationsEnabled) return;
  try {
    sendNotification(
      buildNotificationPayload("Snoozed email returned", subject || "(No subject)", "default"),
    );
  } catch (err) {
    console.error("[notifications] Failed to send snooze notification:", err);
  }
}
