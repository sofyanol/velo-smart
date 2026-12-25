//! Persistent IMAP IDLE (RFC 2177) push watcher for instant email arrival.
//!
//! Maintains one lightweight background Tokio task per IMAP account, watching
//! `INBOX` via `IDLE`. The moment the mail server pushes new mail (`EXISTS` /
//! untagged mailbox data), this module emits `velo:imap-idle-new-mail` with the
//! `accountId` so the frontend immediately runs a delta sync and shows a
//! desktop notification.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use async_imap::extensions::idle::IdleResponse;
use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio::sync::watch;

use super::client as imap_client;
use super::types::ImapConfig;

/// Re-issue IDLE every 10 minutes (RFC 2177 recommends <29m; 10m avoids NAT/firewall drops).
const IDLE_REFRESH_SECS: u64 = 10 * 60;
/// Minimum delay between reconnect attempts after a disconnect/error.
const INITIAL_BACKOFF_SECS: u64 = 5;
/// Maximum reconnect backoff (2 minutes).
const MAX_BACKOFF_SECS: u64 = 120;
/// Cooldown after emitting a push event so rapid server bursts coalesce cleanly.
const EVENT_COOLDOWN_MS: u64 = 600;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImapIdleEvent {
    pub account_id: String,
    pub folder: String,
}

struct WatcherHandle {
    stop_tx: watch::Sender<bool>,
}

fn watchers() -> &'static Mutex<HashMap<String, WatcherHandle>> {
    static WATCHERS: OnceLock<Mutex<HashMap<String, WatcherHandle>>> = OnceLock::new();
    WATCHERS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Start (or restart with fresh config/token) an IMAP IDLE watcher for `account_id`.
pub fn start_watcher(app: AppHandle, account_id: String, config: ImapConfig) {
    // Stop any existing watcher for this account first.
    stop_watcher(&account_id);

    let (stop_tx, stop_rx) = watch::channel(false);
    {
        let mut map = watchers().lock().unwrap();
        map.insert(account_id.clone(), WatcherHandle { stop_tx });
    }

    tauri::async_runtime::spawn(async move {
        run_idle_loop(app, account_id, config, stop_rx).await;
    });
}

/// Stop an active IMAP IDLE watcher for `account_id`.
pub fn stop_watcher(account_id: &str) {
    let handle = {
        let mut map = watchers().lock().unwrap();
        map.remove(account_id)
    };
    if let Some(h) = handle {
        let _ = h.stop_tx.send(true);
    }
}

/// Stop all active IMAP IDLE watchers.
pub fn stop_all_watchers() {
    let handles: Vec<WatcherHandle> = {
        let mut map = watchers().lock().unwrap();
        map.drain().map(|(_, v)| v).collect()
    };
    for h in handles {
        let _ = h.stop_tx.send(true);
    }
}

async fn run_idle_loop(
    app: AppHandle,
    account_id: String,
    config: ImapConfig,
    mut stop_rx: watch::Receiver<bool>,
) {
    let mut backoff_secs = INITIAL_BACKOFF_SECS;

    log::info!("[imap-idle] Starting IDLE watcher for account {account_id} ({})", config.host);

    loop {
        if *stop_rx.borrow() {
            log::info!("[imap-idle] Stopped watcher for account {account_id}");
            return;
        }

        match run_idle_session(&app, &account_id, &config, &mut stop_rx).await {
            Ok(SessionOutcome::Stopped) => {
                log::info!("[imap-idle] Cleanly stopped watcher for account {account_id}");
                return;
            }
            Ok(SessionOutcome::Unsupported) => {
                log::info!(
                    "[imap-idle] Server {} does not support IDLE for {account_id}; relying on fast polling",
                    config.host
                );
                return;
            }
            Ok(SessionOutcome::Reconnect) => {
                // Normal reconnect after server closed connection
                backoff_secs = INITIAL_BACKOFF_SECS;
            }
            Err(err) => {
                log::warn!(
                    "[imap-idle] Watcher error for {account_id} ({}): {err} — retrying in {backoff_secs}s",
                    config.host
                );
                // If auth failed (e.g. expired OAuth2 token), emit an event so frontend can refresh token and restart
                let lower = err.to_lowercase();
                if lower.contains("auth") || lower.contains("login") || lower.contains("xoauth2") {
                    let _ = app.emit(
                        "velo:imap-idle-auth-expired",
                        ImapIdleEvent {
                            account_id: account_id.clone(),
                            folder: "INBOX".to_string(),
                        },
                    );
                }
            }
        }

        // Wait with backoff or exit immediately if stopped
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_secs(backoff_secs)) => {}
            _ = stop_rx.changed() => {
                if *stop_rx.borrow() {
                    return;
                }
            }
        }
        backoff_secs = (backoff_secs * 2).min(MAX_BACKOFF_SECS);
    }
}

enum SessionOutcome {
    Stopped,
    Unsupported,
    Reconnect,
}

async fn run_idle_session(
    app: &AppHandle,
    account_id: &str,
    config: &ImapConfig,
    stop_rx: &mut watch::Receiver<bool>,
) -> Result<SessionOutcome, String> {
    let mut session = imap_client::connect(config).await?;

    // Check server capabilities for IDLE support
    let caps = session
        .capabilities()
        .await
        .map_err(|e| format!("CAPABILITY failed: {e}"))?;
    if !caps.has_str("IDLE") {
        let _ = session.logout().await;
        return Ok(SessionOutcome::Unsupported);
    }

    // Select INBOX (read-only EXAMINE is sufficient for IDLE and doesn't touch \Seen flags)
    session
        .examine("INBOX")
        .await
        .map_err(|e| format!("EXAMINE INBOX failed: {e}"))?;

    log::info!("[imap-idle] Connected and idling on INBOX for {account_id}");

    loop {
        if *stop_rx.borrow() {
            let _ = session.logout().await;
            return Ok(SessionOutcome::Stopped);
        }

        let mut idle = session.idle();
        idle.init()
            .await
            .map_err(|e| format!("IDLE init failed: {e}"))?;

        let (wait_fut, interrupt) = idle.wait_with_timeout(Duration::from_secs(IDLE_REFRESH_SECS));

        let wait_result = tokio::select! {
            res = wait_fut => res,
            _ = stop_rx.changed() => {
                drop(interrupt);
                return Ok(SessionOutcome::Stopped);
            }
        };

        // End IDLE cleanly to reclaim the IMAP session
        session = idle
            .done()
            .await
            .map_err(|e| format!("IDLE done failed: {e}"))?;

        match wait_result {
            Ok(IdleResponse::NewData(_data)) => {
                log::info!("[imap-idle] Server push received on INBOX for {account_id}!");
                let _ = app.emit(
                    "velo:imap-idle-new-mail",
                    ImapIdleEvent {
                        account_id: account_id.to_string(),
                        folder: "INBOX".to_string(),
                    },
                );
                // Small cooldown so multi-line bursts from the server coalesce
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_millis(EVENT_COOLDOWN_MS)) => {}
                    _ = stop_rx.changed() => {
                        if *stop_rx.borrow() {
                            let _ = session.logout().await;
                            return Ok(SessionOutcome::Stopped);
                        }
                    }
                }
            }
            Ok(IdleResponse::Timeout) => {
                // Keepalive refresh: send NOOP then re-enter IDLE
                session
                    .noop()
                    .await
                    .map_err(|e| format!("NOOP keepalive failed: {e}"))?;
            }
            Ok(IdleResponse::ManualInterrupt) => {
                let _ = session.logout().await;
                return Ok(SessionOutcome::Stopped);
            }
            Err(e) => {
                log::warn!("[imap-idle] IDLE wait ended with error for {account_id}: {e}");
                return Ok(SessionOutcome::Reconnect);
            }
        }
    }
}
