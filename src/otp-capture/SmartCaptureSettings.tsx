import { useEffect, useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  KeyRound,
  Volume2,
  Play,
  RotateCcw,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Trash2,
  Sparkles,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { readLiveOrbTheme, subscribeOtpEvents } from "./bridge";
import {
  PROVIDER_PRESETS,
  type AiProvider,
  type OtpCaptureConfig,
  type RecentCaptureDto,
  type SimulationResultDto,
} from "./types";

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border-primary bg-bg-secondary/70 p-4 space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-text-tertiary">
        {title}
      </h3>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className={`flex items-center justify-between gap-4 ${disabled ? "opacity-50" : ""}`}>
      <div className="min-w-0">
        <div className="text-sm text-text-primary">{label}</div>
        {description && <div className="text-xs text-text-tertiary">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? "bg-accent" : "bg-bg-tertiary border border-border-primary"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

function SelectRow<T extends string | number>({
  label,
  description,
  value,
  options,
  onChange,
}: {
  label: string;
  description?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-sm text-text-primary">{label}</div>
        {description && <div className="text-xs text-text-tertiary">{description}</div>}
      </div>
      <select
        value={String(value)}
        onChange={(e) => {
          const raw = e.target.value;
          const match = options.find((o) => String(o.value) === raw);
          if (match) onChange(match.value);
        }}
        className="shrink-0 rounded-lg border border-border-primary bg-bg-tertiary px-2.5 py-1.5 text-xs text-text-primary outline-none focus:border-accent"
      >
        {options.map((opt) => (
          <option key={String(opt.value)} value={String(opt.value)}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function SmartCaptureSettings() {
  const [config, setConfig] = useState<OtpCaptureConfig | null>(null);
  const [history, setHistory] = useState<RecentCaptureDto[]>([]);
  const [revealCodes, setRevealCodes] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [apiKeySaved, setApiKeySaved] = useState(false);
  const [apiTesting, setApiTesting] = useState(false);
  const [apiTestMsg, setApiTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string>("");
  const [updateDownloadUrl, setUpdateDownloadUrl] = useState<string | null>(null);

  // Interactive Test Playground state
  const [scenario, setScenario] = useState<number>(0);
  const [customText, setCustomText] = useState("");
  const [testRunning, setTestRunning] = useState(false);
  const [testInput, setTestInput] = useState("");
  const [expectedCode, setExpectedCode] = useState("");
  const [testStatus, setTestStatus] = useState("");
  const [testVerified, setTestVerified] = useState(false);

  const refreshHistory = useCallback(async () => {
    try {
      const items = await invoke<RecentCaptureDto[]>("otp_get_history");
      setHistory(items);
    } catch (err) {
      console.warn(err);
    }
  }, []);

  useEffect(() => {
    invoke<OtpCaptureConfig>("otp_get_config").then(setConfig).catch(console.error);
    invoke<boolean>("otp_has_api_key").then(setApiKeySaved).catch(console.error);
    refreshHistory();

    let cleanup: (() => void) | undefined;
    subscribeOtpEvents({ onHistoryUpdated: refreshHistory }).then((fn) => {
      cleanup = fn;
    });
    return () => cleanup?.();
  }, [refreshHistory]);

  const update = useCallback(
    async (patch: Partial<OtpCaptureConfig>) => {
      if (!config) return;
      const next = { ...config, ...patch };
      setConfig(next);
      try {
        await invoke("otp_save_config", { config: next });
        setStatusMsg("Saved.");
      } catch (err) {
        setStatusMsg(`Save failed: ${String(err)}`);
      }
    },
    [config],
  );

  const handleProviderChange = (provider: AiProvider) => {
    const preset = PROVIDER_PRESETS[provider];
    void update({
      aiProvider: provider,
      aiBaseUrl: preset.url,
      aiModel: preset.model,
    });
  };

  const handleSaveApiKey = async () => {
    try {
      await invoke("otp_save_api_key", { key: apiKeyDraft });
      setApiKeyDraft("");
      setApiKeySaved(true);
      setStatusMsg("API key saved securely in Windows Credential Manager.");
    } catch (err) {
      setStatusMsg(String(err));
    }
  };

  const handleClearApiKey = async () => {
    await invoke("otp_clear_api_key");
    setApiKeySaved(false);
    setStatusMsg("API key removed.");
  };

  const handleTestApi = async () => {
    if (!config) return;
    setApiTesting(true);
    setApiTestMsg(null);
    try {
      const ms = await invoke<number>("otp_test_api_connection", { config });
      setApiTestMsg({ ok: true, text: `Connected successfully (${ms} ms)` });
    } catch (err) {
      setApiTestMsg({ ok: false, text: String(err) });
    } finally {
      setApiTesting(false);
    }
  };

  const handleRunTest = async () => {
    setTestRunning(true);
    setTestVerified(false);
    setTestInput("");
    setExpectedCode("");
    setTestStatus("Incoming simulated email in 3 seconds… click inside the code box below!");
    try {
      const res = await invoke<SimulationResultDto>("otp_simulate_mock", {
        scenarioIndex: scenario,
        customText,
        theme: readLiveOrbTheme(),
      });
      await refreshHistory();
      if (res.detected) {
        setExpectedCode(res.code ?? "");
        const engine = res.usedAi ? "AI" : "Local";
        if (res.code) {
          setTestStatus(
            `Captured code from ${res.serviceName ?? "service"} via ${engine} (${res.elapsedMs} ms). Click the floating Cursor Orb to auto-type!`,
          );
        } else {
          setTestStatus(
            `Captured button activation link (${res.activationDomain ?? "link"}) via ${engine} (${res.elapsedMs} ms). Click Review Link or the Cursor Orb!`,
          );
        }
      } else {
        setTestStatus("No verification code or activation link detected.");
      }
    } catch (err) {
      setTestStatus(`Error: ${String(err)}`);
    } finally {
      setTestRunning(false);
    }
  };

  const handleTestInput = (value: string) => {
    setTestInput(value);
    const clean = value.trim().replace(/[\s-]/g, "");
    if (expectedCode && clean === expectedCode) {
      setTestVerified(true);
      setTestStatus("Verified! Smart Capture, Cursor Orb & Auto-Type worked perfectly.");
    }
  };

  const handleCheckUpdates = async () => {
    setUpdateChecking(true);
    setUpdateMsg("Checking GitHub Releases…");
    setUpdateDownloadUrl(null);
    try {
      const res = await invoke<{
        currentVersion: string;
        latestVersion: string;
        updateAvailable: boolean;
        downloadUrl: string | null;
      }>("otp_check_updates");
      if (res.updateAvailable && res.downloadUrl) {
        setUpdateDownloadUrl(res.downloadUrl);
        setUpdateMsg(`Update available: v${res.latestVersion} (current v${res.currentVersion})`);
      } else if (res.updateAvailable) {
        setUpdateMsg(`v${res.latestVersion} is out on GitHub Releases.`);
      } else {
        setUpdateMsg(`You are up to date (v${res.currentVersion}).`);
      }
    } catch (err) {
      setUpdateMsg(`Could not check updates: ${String(err)}`);
    } finally {
      setUpdateChecking(false);
    }
  };

  if (!config) {
    return <div className="text-sm text-text-tertiary">Loading Smart Capture settings…</div>;
  }

  const aiReady =
    config.detectionMode !== "localOnly" &&
    (config.aiProvider === "ollama" || apiKeySaved);

  return (
    <div className="space-y-5 pb-10">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <KeyRound size={20} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-text-primary">Smart Verification Capture</h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  aiReady
                    ? "bg-success/15 text-success"
                    : "bg-accent/15 text-accent"
                }`}
              >
                {aiReady
                  ? config.detectionMode === "aiOnly"
                    ? "AI Only Active"
                    : "Hybrid AI + Local Active"
                  : "Local Smart Active"}
              </span>
            </div>
            <p className="text-xs text-text-secondary">
              Everything in one place — OTP codes (Arabic & English), HTML button activation links, Floating Cursor Orb, smooth Unicode auto-typing, and built-in AI API.
            </p>
          </div>
        </div>
        <Button
          variant="secondary"
          size="xs"
          disabled={updateChecking}
          onClick={handleCheckUpdates}
        >
          {updateChecking ? "Checking…" : "Check for Updates"}
        </Button>
      </div>
      {(updateMsg || updateDownloadUrl) && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border-primary bg-bg-secondary/70 px-3.5 py-2 text-xs">
          <span className="text-text-secondary">{updateMsg}</span>
          {updateDownloadUrl && (
            <Button
              variant="primary"
              size="xs"
              onClick={() =>
                void invoke("otp_install_update", { downloadUrl: updateDownloadUrl })
              }
            >
              Update Silently
            </Button>
          )}
        </div>
      )}

      {/* Interactive Test Playground (Top for instant testing!) */}
      <Card title="Interactive Test Playground">
        <p className="text-xs text-text-secondary">
          Test the floating Cursor Orb, animated auto-typing, modern chime, and link safety dialog right now without touching your inbox.
        </p>
        <SelectRow
          label="Test scenario"
          value={scenario}
          options={[
            { value: 0, label: "Arabic OTP (٤٨٢٩١٠)" },
            { value: 1, label: "English OTP (739412)" },
            { value: 2, label: "HTML Button Box Activation Link" },
            { value: 3, label: "Custom text / HTML" },
          ]}
          onChange={setScenario}
        />
        {scenario === 3 && (
          <TextField
            label="Custom email text or HTML"
            placeholder="Your verification code is 123456"
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
          />
        )}
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            icon={<Play size={13} />}
            disabled={testRunning}
            onClick={handleRunTest}
          >
            {testRunning ? "Incoming in 3s…" : "Simulate incoming email (3s)"}
          </Button>
          <Button
            variant="secondary"
            icon={<RotateCcw size={13} />}
            onClick={() => {
              setTestRunning(false);
              setTestVerified(false);
              setTestInput("");
              setExpectedCode("");
              setTestStatus("");
            }}
          >
            Reset
          </Button>
        </div>
        <TextField
          label="Simulated verification code input (click here after starting the test)"
          placeholder="Focus here — Cursor Orb will type the code automatically"
          value={testInput}
          onChange={(e) => handleTestInput(e.target.value)}
        />
        {testStatus && (
          <div
            className={`flex items-center gap-1.5 text-xs ${
              testVerified ? "text-success font-medium" : "text-accent"
            }`}
          >
            {testVerified && <CheckCircle2 size={14} />}
            <span>{testStatus}</span>
          </div>
        )}
      </Card>

      {/* General & Privacy */}
      <Card title="General & Privacy">
        <ToggleRow
          label="Enable Smart Verification Capture"
          description="Monitor incoming emails for OTP codes and activation links."
          checked={config.enabled}
          onChange={(enabled) => void update({ enabled })}
        />
        <ToggleRow
          label="Capture verification codes (OTP)"
          description="Supports Arabic & English and normalizes Eastern Arabic digits (٠١٢٣ → 0123)."
          checked={config.captureCodes}
          disabled={!config.enabled}
          onChange={(captureCodes) => void update({ captureCodes })}
        />
        <ToggleRow
          label="Capture activation & magic links"
          description="Detects both plain links and styled HTML button boxes."
          checked={config.captureLinks}
          disabled={!config.enabled}
          onChange={(captureLinks) => void update({ captureLinks })}
        />
        <ToggleRow
          label="Screen-share privacy mode"
          description="Hide code digits in notifications and the Cursor Orb (shows ••••••)."
          checked={config.privacyScreenShareMode}
          disabled={!config.enabled}
          onChange={(privacyScreenShareMode) => void update({ privacyScreenShareMode })}
        />
      </Card>

      {/* Code Handling, Cursor Orb & Auto-Type */}
      <Card title="Cursor Orb, Clipboard & Auto-Type">
        <SelectRow
          label="When a code arrives"
          value={config.codeAction}
          options={[
            { value: "autoCopy", label: "Auto-copy immediately" },
            { value: "copyOnClick", label: "Copy on click only" },
            { value: "autoType", label: "Auto-type immediately" },
          ]}
          onChange={(codeAction) => void update({ codeAction })}
        />
        <ToggleRow
          label="Secret clipboard protection"
          description="Exclude codes from Windows clipboard history (Win+V) and cloud sync."
          checked={config.secretClipboard}
          onChange={(secretClipboard) => void update({ secretClipboard })}
        />
        <SelectRow
          label="Auto-clear clipboard"
          value={config.clipboardClearSecs}
          options={[
            { value: 30, label: "30 seconds" },
            { value: 60, label: "60 seconds" },
            { value: 120, label: "2 minutes" },
            { value: 0, label: "Never" },
          ]}
          onChange={(clipboardClearSecs) => void update({ clipboardClearSecs })}
        />
        <ToggleRow
          label="Floating Cursor Orb near mouse"
          description="Pops up near your cursor without stealing focus. Right-click or Esc to dismiss."
          checked={config.cursorOrbEnabled}
          onChange={(cursorOrbEnabled) => void update({ cursorOrbEnabled })}
        />
        {config.cursorOrbEnabled && (
          <>
            <SelectRow
              label="Clicking the Cursor Orb"
              value={config.cursorOrbAction}
              options={[
                { value: "autoType", label: "Auto-type with animation" },
                { value: "copyOnly", label: "Copy to clipboard only" },
              ]}
              onChange={(cursorOrbAction) => void update({ cursorOrbAction })}
            />
            <SelectRow
              label="Cursor Orb timeout"
              value={config.cursorOrbTimeoutSecs}
              options={[
                { value: 8, label: "8 seconds" },
                { value: 12, label: "12 seconds" },
                { value: 20, label: "20 seconds" },
              ]}
              onChange={(cursorOrbTimeoutSecs) => void update({ cursorOrbTimeoutSecs })}
            />
            <ToggleRow
              label="Show Cursor Orb for activation links"
              description="Clicking always opens the safety confirmation dialog first."
              checked={config.cursorOrbForLinks}
              onChange={(cursorOrbForLinks) => void update({ cursorOrbForLinks })}
            />
          </>
        )}
        <SelectRow
          label="Auto-type animation speed"
          description="Uses KEYEVENTF_UNICODE so Arabic/English keyboard layout never breaks it."
          value={config.autoTypeSpeed}
          options={[
            { value: "fast", label: "Fast (25 ms)" },
            { value: "smooth", label: "Smooth (50 ms)" },
            { value: "classic", label: "Classic (80 ms)" },
          ]}
          onChange={(autoTypeSpeed) => void update({ autoTypeSpeed })}
        />
        <ToggleRow
          label="Restrict auto-type to browsers & test box"
          description="Prevents typing codes accidentally into chat apps or terminals."
          checked={config.autoTypeBrowsersOnly}
          onChange={(autoTypeBrowsersOnly) => void update({ autoTypeBrowsersOnly })}
        />
        <ToggleRow
          label="Press Enter after typing"
          checked={config.autoTypePressEnter}
          onChange={(autoTypePressEnter) => void update({ autoTypePressEnter })}
        />
      </Card>

      {/* Link Safety */}
      <Card title="Activation Link Safety">
        <ToggleRow
          label="Always confirm before opening links"
          description="Shows service, sender, button label, real domain, and phishing alerts."
          checked={config.requireLinkConfirmation}
          onChange={(requireLinkConfirmation) => void update({ requireLinkConfirmation })}
        />
        <TextField
          label="Ignored senders or domains (comma-separated)"
          placeholder="newsletter.example.com, promo@shop.com"
          value={config.ignoredSenders.join(", ")}
          onChange={(e) =>
            void update({
              ignoredSenders: e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
        />
      </Card>

      {/* AI Engine & API */}
      <Card title="AI Engine & API">
        <SelectRow
          label="Detection mode"
          description="Hybrid filters locally first for privacy & cost, calling AI only for likely verification mail."
          value={config.detectionMode}
          options={[
            { value: "hybrid", label: "Hybrid (Smart & Private)" },
            { value: "aiOnly", label: "AI Only (All emails)" },
            { value: "localOnly", label: "Local Only (Offline)" },
          ]}
          onChange={(detectionMode) => void update({ detectionMode })}
        />
        {config.detectionMode !== "localOnly" && (
          <>
            <SelectRow
              label="API Provider"
              value={config.aiProvider}
              options={(Object.keys(PROVIDER_PRESETS) as AiProvider[]).map((k) => ({
                value: k,
                label: PROVIDER_PRESETS[k].label,
              }))}
              onChange={(p) => {
                void update({ aiSource: "dedicatedApi" });
                handleProviderChange(p);
              }}
            />
            <TextField
              label="Base URL"
              placeholder="https://api.openai.com/v1"
              value={config.aiBaseUrl}
              onChange={(e) => void update({ aiBaseUrl: e.target.value, aiSource: "dedicatedApi" })}
            />
            <TextField
              label="Model"
              placeholder="gpt-4o-mini"
              value={config.aiModel}
              onChange={(e) => void update({ aiModel: e.target.value, aiSource: "dedicatedApi" })}
            />
            <TextField
              label={
                apiKeySaved
                  ? "API Key (saved in Windows Credential Manager — enter to replace)"
                  : "API Key (stored securely in Windows Credential Manager)"
              }
              type="password"
              placeholder="sk-..."
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                icon={<Sparkles size={13} />}
                disabled={!apiKeyDraft.trim()}
                onClick={handleSaveApiKey}
              >
                Save key
              </Button>
              {apiKeySaved && (
                <Button variant="danger" onClick={handleClearApiKey}>
                  Remove key
                </Button>
              )}
              <Button
                variant="secondary"
                icon={<ShieldCheck size={13} />}
                disabled={apiTesting}
                onClick={handleTestApi}
              >
                {apiTesting ? "Testing…" : "Test connection"}
              </Button>
            </div>
            {apiTestMsg && (
              <div className={`text-xs ${apiTestMsg.ok ? "text-success" : "text-danger"}`}>
                {apiTestMsg.text}
              </div>
            )}
          </>
        )}
      </Card>

      {/* Sounds */}
      <Card title="Sounds">
        <SelectRow
          label="Micro-sound style"
          description="Modern synthesized chimes generated in memory."
          value={config.soundStyle}
          options={[
            { value: "modernGlass", label: "Modern Glass" },
            { value: "softWarm", label: "Soft Warm" },
            { value: "system", label: "System sound" },
            { value: "off", label: "Silent" },
          ]}
          onChange={(soundStyle) => void update({ soundStyle })}
        />
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1">
            <span className="text-sm text-text-primary">Volume</span>
            <input
              type="range"
              min={0}
              max={100}
              value={config.soundVolume}
              onChange={(e) => void update({ soundVolume: Number(e.target.value) })}
              className="flex-1 accent-[var(--color-accent)]"
            />
            <span className="w-9 text-right text-xs text-text-tertiary">{config.soundVolume}%</span>
          </div>
          <Button
            variant="secondary"
            icon={<Volume2 size={13} />}
            onClick={() =>
              void invoke("otp_preview_sound", {
                style: config.soundStyle,
                volume: config.soundVolume,
              })
            }
          >
            Preview
          </Button>
        </div>
      </Card>

      {/* Ephemeral 15-min History */}
      <Card title="Recent Captures (Last 15 min · Memory only)">
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="ghost"
            icon={revealCodes ? <EyeOff size={13} /> : <Eye size={13} />}
            onClick={() => setRevealCodes((r) => !r)}
          >
            {revealCodes ? "Hide codes" : "Reveal codes"}
          </Button>
          <Button
            variant="ghost"
            icon={<Trash2 size={13} />}
            onClick={() => void invoke("otp_clear_history").then(refreshHistory)}
          >
            Clear
          </Button>
        </div>
        {history.length === 0 ? (
          <div className="text-xs text-text-tertiary">
            No recent captures yet. Run the test playground above or wait for an incoming code.
          </div>
        ) : (
          <div className="space-y-2">
            {history.map((item) => (
              <div
                key={item.messageId}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${
                  item.riskLevel === "suspicious"
                    ? "border-danger/50 bg-danger/10"
                    : "border-border-primary bg-bg-tertiary/50"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-text-primary truncate">
                    {item.serviceName}
                    {item.code ? ` · ${revealCodes ? item.code : "••••••"}` : ""}
                  </div>
                  <div className="text-xs text-text-tertiary truncate">
                    {item.actionLabel} · {item.usedAi ? "AI" : "Local"} · {item.elapsedMs} ms
                    {item.activationDomain ? ` · ${item.activationDomain}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {item.code && (
                    <Button
                      variant="secondary"
                      size="xs"
                      icon={<Copy size={12} />}
                      onClick={() => void invoke("otp_copy_code", { code: item.code })}
                    >
                      Copy
                    </Button>
                  )}
                  {item.activationUrl && (
                    <Button
                      variant={item.riskLevel === "suspicious" ? "danger" : "primary"}
                      size="xs"
                      icon={<ExternalLink size={12} />}
                      onClick={() => void invoke("otp_review_link", { messageId: item.messageId })}
                    >
                      Review Link
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {statusMsg && <div className="text-xs text-text-tertiary">{statusMsg}</div>}
    </div>
  );
}
