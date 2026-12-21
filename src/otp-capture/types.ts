export type DetectionMode = "hybrid" | "aiOnly" | "localOnly";
export type AiSource = "reuseAppAi" | "dedicatedApi";
export type AiProvider = "openAi" | "gemini" | "anthropic" | "openRouter" | "ollama" | "custom";
export type CodeAction = "autoCopy" | "copyOnClick" | "autoType";
export type OrbAction = "autoType" | "copyOnly";
export type AutoTypeSpeed = "fast" | "smooth" | "classic";
export type SoundStyle = "modernGlass" | "softWarm" | "system" | "off";

export interface OtpCaptureConfig {
  enabled: boolean;
  captureCodes: boolean;
  captureLinks: boolean;
  detectionMode: DetectionMode;
  aiSource: AiSource;
  aiProvider: AiProvider;
  aiBaseUrl: string;
  aiModel: string;
  codeAction: CodeAction;
  secretClipboard: boolean;
  clipboardClearSecs: number;
  privacyScreenShareMode: boolean;
  cursorOrbEnabled: boolean;
  cursorOrbAction: OrbAction;
  cursorOrbTimeoutSecs: number;
  cursorOrbForLinks: boolean;
  autoTypeSpeed: AutoTypeSpeed;
  autoTypeBrowsersOnly: boolean;
  autoTypePressEnter: boolean;
  requireLinkConfirmation: boolean;
  soundStyle: SoundStyle;
  soundVolume: number;
  markReadAfterCapture: boolean;
  autoArchiveAfterMins: number;
  includedAccountIds: number[];
  ignoredSenders: string[];
}

export interface LiveOrbTheme {
  surface: [number, number, number];
  border: [number, number, number];
  accent: [number, number, number];
  title: [number, number, number];
  muted: [number, number, number];
  dark: boolean;
  cornerRadius: number;
  reducedMotion: boolean;
}

export interface RecentCaptureDto {
  messageId: number;
  serviceName: string;
  senderEmail: string;
  subject: string;
  code: string | null;
  activationUrl: string | null;
  activationDomain: string | null;
  activationButtonText: string | null;
  actionLabel: string;
  expiresInMinutes: number | null;
  riskLevel: "safe" | "caution" | "suspicious";
  riskReason: string | null;
  usedAi: boolean;
  elapsedMs: number;
  capturedAtMs: number;
}

export interface SimulationResultDto {
  detected: boolean;
  code: string | null;
  serviceName: string | null;
  activationDomain: string | null;
  usedAi: boolean;
  elapsedMs: number;
  fallbackReason: string | null;
}

export interface LinkConfirmPayload {
  serviceName: string;
  senderEmail: string;
  subject: string;
  actionLabel: string;
  buttonText: string;
  realDomain: string;
  fullUrl: string;
  riskReason: string;
  isSuspicious: boolean;
  isCaution: boolean;
}

export const PROVIDER_PRESETS: Record<AiProvider, { label: string; url: string; model: string; needsKey: boolean }> = {
  openAi: { label: "OpenAI", url: "https://api.openai.com/v1", model: "gpt-4o-mini", needsKey: true },
  gemini: { label: "Google Gemini", url: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.5-flash-lite", needsKey: true },
  anthropic: { label: "Anthropic Claude", url: "https://api.anthropic.com/v1", model: "claude-3-5-haiku-latest", needsKey: true },
  openRouter: { label: "OpenRouter", url: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini", needsKey: true },
  ollama: { label: "Ollama (Local)", url: "http://localhost:11434/v1", model: "qwen2.5:7b", needsKey: false },
  custom: { label: "Custom OpenAI-Compatible", url: "", model: "", needsKey: true },
};
