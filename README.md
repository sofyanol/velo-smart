<p align="center">
  <img src="assets/banner.jpg" alt="Velo Smart Hero Banner" width="100%" />
</p>

<h1 align="center">✦ Velo Smart</h1>

<p align="center">
  <strong>The blazing-fast Rust desktop email client supercharged with AI OTP Capture, a Floating Cursor Orb, smooth Unicode auto-typing, and safe activation link verification.</strong>
</p>

<p align="center">
  <a href="https://github.com/sofyanol/velo-smart/releases/latest/download/VeloSmart-Setup.exe">
    <img src="https://img.shields.io/badge/Download-VeloSmart--Setup.exe-6366f1?style=for-the-badge&logo=windows&logoColor=white" alt="Download Single Installer" />
  </a>
  <a href="https://github.com/sofyanol/velo-smart/releases/latest">
    <img src="https://img.shields.io/github/v/release/sofyanol/velo-smart?style=for-the-badge&color=818cf8&label=Release" alt="Latest Release" />
  </a>
  <img src="https://img.shields.io/badge/Stack-Rust%20%2B%20Tauri%20v2%20%2B%20AI-0f172a?style=for-the-badge&logo=rust&logoColor=white" alt="Tech Stack" />
  <a href="https://www.paypal.com/ncp/payment/HZXA4F94TEA2A">
    <img src="https://img.shields.io/badge/Support-PayPal-0070ba?style=for-the-badge&logo=paypal&logoColor=white" alt="Support on PayPal" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-Apache--2.0-10b981?style=for-the-badge" alt="License Apache-2.0" />
  </a>
</p>

<p align="center">
  <a href="#-quick-start-30-seconds">⬇ Download</a> •
  <a href="#-why-velo-smart">✨ Why</a> •
  <a href="#-visual-showcase">📸 Showcase</a> •
  <a href="#-quick-start-30-seconds">🛠️ Quick Start</a> •
  <a href="#-effortless-upstream-sync">🔄 Upstream Sync</a> •
  <a href="#-support">☕ Support</a>
</p>

---

## ✨ Why Velo Smart?

Built on top of the sleek open-source **[Velo](https://github.com/avihaymenahem/velo)** desktop email client, **✦ Velo Smart** keeps every feature you love about Velo while adding a cleanly isolated, **upgrade-proof Smart Verification Capture** engine right inside **one unified app**.

| Feature | Traditional Email Clients | ✦ Velo Smart |
| :--- | :--- | :--- |
| **OTP Code Detection** | Manual copy-paste hunting through emails | Instant Arabic & English OTP capture (`٠١٢٣ → 0123`) |
| **Multi-Box OTP Inputs** | `Ctrl+V` breaks across 6 separate boxes | Floating **Cursor Orb** + smooth `KEYEVENTF_UNICODE` auto-type |
| **Focus Safety** | Notification popups steal focus or blind-type | `WS_EX_NOACTIVATE` Cursor Orb never steals focus |
| **Activation Link Buttons** | Hidden inside HTML boxes, risky one-click opens | Extracts styled HTML button boxes + **mandatory domain safety modal** |
| **AI Provider Choice** | Locked to one cloud or no AI at all | Unified **OpenAI · Gemini · Claude · OpenRouter · Ollama (Local)** |
| **Clipboard Privacy** | Codes linger in `Win+V` & cloud clipboard | Excluded from history/cloud + configurable auto-clear timer |
| **Micro-Sounds** | Harsh OS beeps | Pure-Rust synthesized **Modern Glass** & **Soft Warm** chimes |
| **Future App Updates** | Forks rot and break on upstream releases | **95%+ isolated crate** — merge upstream in seconds |

---

## 📸 Visual Showcase

### 1. Floating Cursor Orb + Smooth Unicode Auto-Type
When a verification email arrives, a translucent glass **Cursor Orb** pops up gently beside your mouse cursor — matching Velo's live light/dark theme tokens automatically. One click smoothly injects every digit into the focused input field (even across 6 separate boxes and regardless of Arabic/English keyboard layout), then flashes a subtle confirmation checkmark.

<p align="center">
  <img src="assets/showcase-orb.jpg" alt="Floating Cursor Orb and Animated Auto-Type Showcase" width="100%" />
</p>

### 2. Safe HTML Button Link Verification
Verification emails often hide activation links inside styled HTML buttons (`Verify Email`, `تأكيد البريد الإلكتروني`). Velo Smart extracts the button label, checks sender-vs-link domain mismatches and insecure `http://` links, and **never opens the site directly** — it opens a clean confirmation dialog with **Cancel (Safe)** as the default action so accidental sign-ups triggered by someone else are never confirmed.

<p align="center">
  <img src="assets/showcase-safety.jpg" alt="Safe Activation Link Confirmation Modal Showcase" width="100%" />
</p>

---

## 🧠 Everything in One Place: `Settings → Smart Capture`

* **Interactive Test Playground:** Test Arabic OTP (`٤٨٢٩١٠`), English OTP (`739412`), HTML Button Box Links, or your own pasted text/HTML — **without connecting an email account first**.
* **Unified AI API Setup:** Pick **Hybrid (Smart & Private)**, **AI Only**, or **Local Only (Offline)** with presets for **OpenAI**, **Google Gemini**, **Anthropic Claude**, **OpenRouter**, **Ollama (100% Local)**, or any OpenAI-compatible server. Keys are stored securely in **Windows Credential Manager**.
* **Screen-Share Privacy Mode:** Hide code digits (`••••••`) inside notifications and the Cursor Orb while presenting or streaming.
* **Ephemeral 15-Minute History:** Recover any recent code or review any recent link strictly from memory (never written to disk).
* **Built-In Silent Auto-Updater:** Checks GitHub Releases once on startup (5s delay) and hourly when idle, downloads safely to `.tmp`, and applies updates cleanly with `/S`.

---

## 🛠️ Quick Start (30 Seconds)

1. **Download** the single Windows installer: **[`VeloSmart-Setup.exe`](https://github.com/sofyanol/velo-smart/releases/latest/download/VeloSmart-Setup.exe)**.
2. **Run** `VeloSmart-Setup.exe` (lightweight per-user install, full UniGetUI / WinGet icon & version metadata, silent `/S` support).
3. **Open `Settings → Smart Capture`** and click **`Simulate incoming email (3s)`** in the Interactive Test Playground to experience the Floating Cursor Orb right away!

---

## 🧩 Plug Into Any Email Client (`otp-capture` Crate)

The entire Smart Verification Capture engine lives in the standalone, zero-UI-dependency **[`src-tauri/otp-capture`](src-tauri/otp-capture/README.md)** crate. You can embed it into **any** Rust email client (Tauri, Slint, Qt/QML, Iced, egui, or a headless IMAP sync daemon) in under 20 lines of code by implementing the **`OtpHostAdapter`** trait (`live_theme`, `on_review_link`, `on_toast`).

See [`src-tauri/otp-capture/README.md`](src-tauri/otp-capture/README.md) for the complete drop-in integration guide.

---

## 🔄 Effortless Upstream Sync

Smart Verification Capture lives in isolated modules so pulling new features and fixes from [`avihaymenahem/velo`](https://github.com/avihaymenahem/velo) stays fast and conflict-free:

* **`src-tauri/otp-capture/`** — Standalone Rust engine (HTML extractor, multilingual analyzer, AI client, WAV synthesizer, `SendInput` auto-typer, Win32 layered Cursor Orb, secret clipboard, auto-updater).
* **`src-tauri/src/otp_capture_commands.rs`** — Thin Tauri command bridge.
* **`src/otp-capture/`** — React UI inheriting Velo's live CSS theme tokens automatically.

To pull the latest upstream updates and verify everything still builds cleanly:

```powershell
.\scripts\sync-upstream.ps1
```

---

## ☕ Support

If **✦ Velo Smart** saves you time every day, consider supporting its development:

<p align="left">
  <a href="https://www.paypal.com/ncp/payment/HZXA4F94TEA2A">
    <img src="https://img.shields.io/badge/Support%20on-PayPal-0070ba?style=for-the-badge&logo=paypal&logoColor=white" alt="Support on PayPal" />
  </a>
</p>

---

## 📄 Attribution & License

**✦ Velo Smart** is an enhanced fork of **[Velo](https://github.com/avihaymenahem/velo)** by Avihay Menahem and contributors, maintained independently by **sofyanol**.  
Licensed under the **Apache License 2.0** — see [LICENSE](LICENSE) for details.
