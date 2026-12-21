//! Isolated Tauri command layer connecting Velo to the standalone `otp-capture` crate.

use otp_capture::{
    AiProvider, AiSource, AutoTypeSpeed, CodeAction, DetectionMode, EmailInput, OrbAction,
    OrbColor, OrbPayload, OrbTheme, OtpCaptureConfig, OtpCaptureEngine, RiskLevel, SoundEvent,
    SoundStyle, VerificationCapture, autotype, clipboard, cursor_orb, secret, sounds,
};
use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

struct BackendState {
    engine: Mutex<OtpCaptureEngine>,
    data_dir: Mutex<Option<PathBuf>>,
}

fn state() -> &'static BackendState {
    static STATE: OnceLock<BackendState> = OnceLock::new();
    STATE.get_or_init(|| BackendState {
        engine: Mutex::new(OtpCaptureEngine::new(OtpCaptureConfig::default())),
        data_dir: Mutex::new(None),
    })
}

fn ensure_loaded(app: &AppHandle) -> PathBuf {
    let mut dir_slot = state().data_dir.lock().unwrap();
    if let Some(dir) = dir_slot.as_ref() {
        return dir.clone();
    }
    let dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("velo-otp-capture"));
    let loaded = OtpCaptureConfig::load(&dir);
    state().engine.lock().unwrap().config = loaded;
    *dir_slot = Some(dir.clone());
    dir
}

fn stable_message_id(raw_id: &str) -> i64 {
    let mut hasher = DefaultHasher::new();
    raw_id.hash(&mut hasher);
    (hasher.finish() & 0x7FFF_FFFF_FFFF_FFFF) as i64
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveOrbThemeDto {
    pub surface: [u8; 3],
    pub border: [u8; 3],
    pub accent: [u8; 3],
    pub title: [u8; 3],
    pub muted: [u8; 3],
    pub dark: bool,
    pub corner_radius: f32,
    pub reduced_motion: bool,
}

impl From<LiveOrbThemeDto> for OrbTheme {
    fn from(d: LiveOrbThemeDto) -> Self {
        Self {
            surface: OrbColor::new(d.surface[0], d.surface[1], d.surface[2]),
            border: OrbColor::new(d.border[0], d.border[1], d.border[2]),
            accent: OrbColor::new(d.accent[0], d.accent[1], d.accent[2]),
            title: OrbColor::new(d.title[0], d.title[1], d.title[2]),
            muted: OrbColor::new(d.muted[0], d.muted[1], d.muted[2]),
            dark: d.dark,
            corner_radius: d.corner_radius,
            reduced_motion: d.reduced_motion,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IncomingEmailDto {
    pub id: String,
    pub sender_name: String,
    pub sender_email: String,
    pub subject: String,
    pub text_body: Option<String>,
    pub html_body: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentCaptureDto {
    pub message_id: i64,
    pub service_name: String,
    pub sender_email: String,
    pub subject: String,
    pub code: Option<String>,
    pub activation_url: Option<String>,
    pub activation_domain: Option<String>,
    pub activation_button_text: Option<String>,
    pub action_label: String,
    pub expires_in_minutes: Option<u32>,
    pub risk_level: String,
    pub risk_reason: Option<String>,
    pub used_ai: bool,
    pub elapsed_ms: u64,
    pub captured_at_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SimulationResultDto {
    pub detected: bool,
    pub code: Option<String>,
    pub service_name: Option<String>,
    pub activation_domain: Option<String>,
    pub used_ai: bool,
    pub elapsed_ms: u64,
    pub fallback_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkConfirmPayload {
    pub service_name: String,
    pub sender_email: String,
    pub subject: String,
    pub action_label: String,
    pub button_text: String,
    pub real_domain: String,
    pub full_url: String,
    pub risk_reason: String,
    pub is_suspicious: bool,
    pub is_caution: bool,
}

fn to_dto(cap: &VerificationCapture, used_ai: bool, elapsed_ms: u64, captured_at_ms: i64) -> RecentCaptureDto {
    RecentCaptureDto {
        message_id: cap.message_id,
        service_name: cap.service_name.clone(),
        sender_email: cap.sender_email.clone(),
        subject: cap.subject.clone(),
        code: cap.code.clone(),
        activation_url: cap.activation_url.clone(),
        activation_domain: cap.activation_domain.clone(),
        activation_button_text: cap.activation_button_text.clone(),
        action_label: cap.action_intent.label().to_owned(),
        expires_in_minutes: cap.expires_in_minutes,
        risk_level: match cap.risk_level {
            RiskLevel::Safe => "safe".into(),
            RiskLevel::Caution => "caution".into(),
            RiskLevel::Suspicious => "suspicious".into(),
        },
        risk_reason: cap.risk_reason.clone(),
        used_ai,
        elapsed_ms,
        captured_at_ms,
    }
}

fn emit_link_confirm(app: &AppHandle, cap: &VerificationCapture) {
    let Some(url) = cap.activation_url.clone() else {
        return;
    };
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
    let payload = LinkConfirmPayload {
        service_name: cap.service_name.clone(),
        sender_email: cap.sender_email.clone(),
        subject: cap.subject.clone(),
        action_label: cap.action_intent.label().to_owned(),
        button_text: cap.activation_button_text.clone().unwrap_or_default(),
        real_domain: cap.activation_domain.clone().unwrap_or_default(),
        full_url: url,
        risk_reason: cap.risk_reason.clone().unwrap_or_default(),
        is_suspicious: cap.risk_level == RiskLevel::Suspicious,
        is_caution: cap.risk_level == RiskLevel::Caution,
    };
    let _ = app.emit("otp:review-link", payload);
}

fn execute_capture_actions(
    app: &AppHandle,
    cap: VerificationCapture,
    cfg: &OtpCaptureConfig,
    theme: OrbTheme,
) {
    let has_code = cap.code.is_some();
    let has_link = cap.activation_url.is_some();

    // 1. Modern synthesized micro-sound.
    if has_code {
        sounds::play(cfg.sound_style, SoundEvent::CodeCaptured, cfg.sound_volume);
    } else if has_link {
        sounds::play(cfg.sound_style, SoundEvent::LinkAlert, cfg.sound_volume);
    }

    // 2. Primary code handling.
    if let Some(code) = cap.code.clone() {
        match cfg.code_action {
            CodeAction::AutoCopy => {
                let _ = clipboard::copy_code(&code, cfg.secret_clipboard, cfg.clipboard_clear_secs);
            }
            CodeAction::CopyOnClick => {}
            CodeAction::AutoType => {
                let speed = cfg.auto_type_speed;
                let browsers_only = cfg.auto_type_browsers_only;
                let press_enter = cfg.auto_type_press_enter;
                let secret_cb = cfg.secret_clipboard;
                let clear_secs = cfg.clipboard_clear_secs;
                std::thread::spawn(move || {
                    if autotype::type_text(&code, speed, browsers_only, press_enter)
                        != autotype::AutoTypeOutcome::Typed
                    {
                        let _ = clipboard::copy_code(&code, secret_cb, clear_secs);
                    }
                });
            }
        }
    }

    // 3. Floating non-focus-stealing Cursor Orb styled with Velo's live theme tokens.
    if cfg.cursor_orb_enabled && (has_code || (has_link && cfg.cursor_orb_for_links)) {
        let payload = if let Some(code) = &cap.code {
            let shown = if cfg.privacy_screen_share_mode {
                "••••••".to_owned()
            } else {
                code.clone()
            };
            let hint = match cfg.cursor_orb_action {
                OrbAction::AutoType => format!("{} · Click to type", cap.service_name),
                OrbAction::CopyOnly => format!("{} · Click to copy", cap.service_name),
            };
            OrbPayload {
                primary_text: shown,
                secondary_text: hint,
                is_link: false,
                timeout_secs: cfg.cursor_orb_timeout_secs,
                theme,
            }
        } else {
            OrbPayload {
                primary_text: "Verify Link".to_owned(),
                secondary_text: format!(
                    "{} · Click to review",
                    cap.activation_domain.as_deref().unwrap_or(&cap.service_name)
                ),
                is_link: true,
                timeout_secs: cfg.cursor_orb_timeout_secs,
                theme,
            }
        };

        let app_cb = app.clone();
        let cap_cb = cap.clone();
        let cfg_cb = cfg.clone();
        cursor_orb::show(
            payload,
            Arc::new(move || {
                if let Some(code) = &cap_cb.code {
                    match cfg_cb.cursor_orb_action {
                        OrbAction::AutoType => {
                            let outcome = autotype::type_text(
                                code,
                                cfg_cb.auto_type_speed,
                                cfg_cb.auto_type_browsers_only,
                                cfg_cb.auto_type_press_enter,
                            );
                            if outcome != autotype::AutoTypeOutcome::Typed {
                                let _ = clipboard::copy_code(
                                    code,
                                    cfg_cb.secret_clipboard,
                                    cfg_cb.clipboard_clear_secs,
                                );
                            }
                            sounds::play(
                                cfg_cb.sound_style,
                                SoundEvent::ActionSuccess,
                                cfg_cb.sound_volume,
                            );
                        }
                        OrbAction::CopyOnly => {
                            let _ = clipboard::copy_code(
                                code,
                                cfg_cb.secret_clipboard,
                                cfg_cb.clipboard_clear_secs,
                            );
                            sounds::play(
                                cfg_cb.sound_style,
                                SoundEvent::ActionSuccess,
                                cfg_cb.sound_volume,
                            );
                        }
                    }
                } else if cap_cb.activation_url.is_some() {
                    emit_link_confirm(&app_cb, &cap_cb);
                }
            }),
        );
    }

    // 4. Native desktop notification via Tauri notification plugin.
    let _ = app.emit("otp:history-updated", ());
    let notif_title = if let Some(code) = &cap.code {
        let shown = if cfg.privacy_screen_share_mode {
            "••••••"
        } else {
            code.as_str()
        };
        format!(
            "{}{} — {}",
            if cap.risk_level == RiskLevel::Suspicious { "⚠ " } else { "" },
            cap.service_name,
            shown
        )
    } else {
        format!("{} — Activation Link", cap.service_name)
    };
    let notif_body = if cap.code.is_some() {
        match cfg.code_action {
            CodeAction::AutoCopy => "Copied securely to clipboard.".to_owned(),
            CodeAction::CopyOnClick => "Click Smart Capture or Cursor Orb to copy.".to_owned(),
            CodeAction::AutoType => "Ready for auto-type.".to_owned(),
        }
    } else {
        format!(
            "Domain: {} — Review before opening.",
            cap.activation_domain.as_deref().unwrap_or("link")
        )
    };
    let _ = app.emit(
        "otp:toast",
        serde_json::json!({ "title": notif_title, "body": notif_body }),
    );
}

#[tauri::command]
pub fn otp_get_config(app: AppHandle) -> OtpCaptureConfig {
    ensure_loaded(&app);
    state().engine.lock().unwrap().config.clone()
}

#[tauri::command]
pub fn otp_save_config(app: AppHandle, config: OtpCaptureConfig) -> Result<(), String> {
    let dir = ensure_loaded(&app);
    config.save(&dir)?;
    state().engine.lock().unwrap().config = config;
    Ok(())
}

#[tauri::command]
pub fn otp_has_api_key() -> bool {
    secret::has_api_key()
}

#[tauri::command]
pub fn otp_save_api_key(key: String) -> Result<(), String> {
    secret::save_api_key(&key)
}

#[tauri::command]
pub fn otp_clear_api_key() -> Result<(), String> {
    secret::clear_api_key()
}

#[tauri::command]
pub async fn otp_test_api_connection(config: OtpCaptureConfig) -> Result<u64, String> {
    let key = secret::load_api_key();
    otp_capture::ai_analyzer::test_connection(&config, key.as_deref()).await
}

#[tauri::command]
pub fn otp_preview_sound(style: SoundStyle, volume: u8) {
    sounds::play(style, SoundEvent::CodeCaptured, volume);
}

#[tauri::command]
pub fn otp_get_history() -> Vec<RecentCaptureDto> {
    state()
        .engine
        .lock()
        .unwrap()
        .recent()
        .into_iter()
        .map(|entry| to_dto(&entry.capture, entry.used_ai, entry.elapsed_ms, entry.captured_at_ms))
        .collect()
}

#[tauri::command]
pub fn otp_clear_history(app: AppHandle) {
    state().engine.lock().unwrap().clear_history();
    let _ = app.emit("otp:history-updated", ());
}

#[tauri::command]
pub fn otp_copy_code(app: AppHandle, code: String) -> Result<(), String> {
    ensure_loaded(&app);
    let cfg = state().engine.lock().unwrap().config.clone();
    clipboard::copy_code(&code, cfg.secret_clipboard, cfg.clipboard_clear_secs)?;
    sounds::play(cfg.sound_style, SoundEvent::ActionSuccess, cfg.sound_volume);
    Ok(())
}

#[tauri::command]
pub fn otp_auto_type_code(app: AppHandle, code: String) -> String {
    ensure_loaded(&app);
    let cfg = state().engine.lock().unwrap().config.clone();
    match autotype::type_text(
        &code,
        cfg.auto_type_speed,
        cfg.auto_type_browsers_only,
        cfg.auto_type_press_enter,
    ) {
        autotype::AutoTypeOutcome::Typed => {
            sounds::play(cfg.sound_style, SoundEvent::ActionSuccess, cfg.sound_volume);
            "typed".into()
        }
        _ => {
            let _ = clipboard::copy_code(&code, cfg.secret_clipboard, cfg.clipboard_clear_secs);
            "copied_fallback".into()
        }
    }
}

#[tauri::command]
pub fn otp_review_link(app: AppHandle, message_id: i64) {
    if let Some(cap) = state().engine.lock().unwrap().latest_by_message(message_id) {
        emit_link_confirm(&app, &cap);
    }
}

#[tauri::command]
pub async fn otp_process_email(
    app: AppHandle,
    email: IncomingEmailDto,
    theme: LiveOrbThemeDto,
) -> Option<RecentCaptureDto> {
    ensure_loaded(&app);
    let cfg = state().engine.lock().unwrap().config.clone();
    if !cfg.enabled {
        return None;
    }
    let msg_id = stable_message_id(&email.id);
    if !state().engine.lock().unwrap().mark_seen(msg_id) {
        return None;
    }
    let input = EmailInput {
        account_id: 0,
        message_id: msg_id,
        thread_id: None,
        sender_name: email.sender_name,
        sender_email: email.sender_email,
        subject: email.subject,
        text_body: email.text_body,
        html_body: email.html_body,
    };

    let mut effective_cfg = cfg.clone();
    effective_cfg.ai_source = AiSource::DedicatedApi;
    if effective_cfg.detection_mode != DetectionMode::LocalOnly
        && effective_cfg.ai_provider.requires_api_key()
        && !secret::has_api_key()
    {
        effective_cfg.detection_mode = DetectionMode::LocalOnly;
    }

    let report = otp_capture::analyze_email(&effective_cfg, &input, |_, _| async {
        Err("Add an API key inside Smart Capture to enable AI analysis".to_owned())
    })
    .await?;

    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    let dto = to_dto(
        &report.capture,
        report.used_ai,
        report.elapsed_ms,
        now_ms,
    );
    state().engine.lock().unwrap().record(&report);
    execute_capture_actions(&app, report.capture, &cfg, theme.into());
    Some(dto)
}

#[tauri::command]
pub async fn otp_simulate_mock(
    app: AppHandle,
    scenario_index: i32,
    custom_text: String,
    theme: LiveOrbThemeDto,
) -> SimulationResultDto {
    ensure_loaded(&app);
    tokio::time::sleep(Duration::from_secs(3)).await;

    let mut cfg = state().engine.lock().unwrap().config.clone();
    // Always allow testing even if global toggle was paused momentarily.
    cfg.enabled = true;
    cfg.ai_source = AiSource::DedicatedApi;
    // Use AI when Ollama is chosen or an API key is saved; otherwise fall back cleanly to Local Smart.
    if cfg.detection_mode != DetectionMode::LocalOnly
        && cfg.ai_provider.requires_api_key()
        && !secret::has_api_key()
    {
        cfg.detection_mode = DetectionMode::LocalOnly;
    }

    let email = otp_capture::mock_email(scenario_index, &custom_text);
    let report = otp_capture::analyze_email(&cfg, &email, |_, _| async {
        Err("Dedicated API not selected".to_owned())
    })
    .await;

    if let Some(report) = report {
        let dto = SimulationResultDto {
            detected: true,
            code: report.capture.code.clone(),
            service_name: Some(report.capture.service_name.clone()),
            activation_domain: report.capture.activation_domain.clone(),
            used_ai: report.used_ai,
            elapsed_ms: report.elapsed_ms,
            fallback_reason: report.fallback_reason.clone(),
        };
        state().engine.lock().unwrap().record(&report);
        execute_capture_actions(&app, report.capture, &cfg, theme.into());
        dto
    } else {
        SimulationResultDto {
            detected: false,
            code: None,
            service_name: None,
            activation_domain: None,
            used_ai: false,
            elapsed_ms: 0,
            fallback_reason: None,
        }
    }
}

#[tauri::command]
pub async fn otp_check_updates(app: AppHandle) -> Result<otp_capture::updater::UpdateCheckResult, String> {
    let version = app.package_info().version.to_string();
    otp_capture::updater::check_latest_release(&version).await
}

#[tauri::command]
pub async fn otp_install_update(download_url: String) -> Result<String, String> {
    let path = otp_capture::updater::download_and_silent_install(&download_url).await?;
    Ok(path.display().to_string())
}

/// Starts the silent periodic auto-updater (5s startup delay, then every 60 minutes).
pub fn start_periodic_update_checker(app: AppHandle) {
    let version = app.package_info().version.to_string();
    std::thread::Builder::new()
        .name("velo-smart-updater".into())
        .spawn(move || {
            let Ok(rt) = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
            else {
                return;
            };
            rt.block_on(async move {
                tokio::time::sleep(Duration::from_secs(5)).await;
                loop {
                    if let Ok(result) = otp_capture::updater::check_latest_release(&version).await {
                        if result.update_available {
                            let _ = app.emit("otp:update-available", &result);
                        }
                    }
                    tokio::time::sleep(Duration::from_secs(60 * 60)).await;
                }
            });
        })
        .ok();
}

/// Helper re-export so unused enum variants stay known.
#[allow(dead_code)]
fn _provider_refs() -> (AiProvider, AutoTypeSpeed, SoundStyle) {
    (AiProvider::OpenAi, AutoTypeSpeed::Smooth, SoundStyle::ModernGlass)
}
