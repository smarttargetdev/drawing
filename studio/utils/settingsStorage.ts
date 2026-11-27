import {
  AI_MODEL_CATALOG,
  AiModelId,
  AiThinkingLevel,
  DEFAULT_SYSTEM_SETTINGS,
  SystemSettings,
} from '../types/settings';

const STORAGE_KEY = 'drawing_studio_system_settings_v1';

const VALID_MODEL_IDS = new Set<AiModelId>(AI_MODEL_CATALOG.map((m) => m.id));
const VALID_THINKING_LEVELS = new Set<AiThinkingLevel>(['LOW', 'MEDIUM', 'HIGH']);

function sanitizeSettings(raw: Partial<SystemSettings> | null | undefined): SystemSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SYSTEM_SETTINGS };
  }

  const aiModel: AiModelId = VALID_MODEL_IDS.has(raw.aiModel as AiModelId)
    ? (raw.aiModel as AiModelId)
    : DEFAULT_SYSTEM_SETTINGS.aiModel;

  const aiThinkingLevel: AiThinkingLevel = VALID_THINKING_LEVELS.has(raw.aiThinkingLevel as AiThinkingLevel)
    ? (raw.aiThinkingLevel as AiThinkingLevel)
    : DEFAULT_SYSTEM_SETTINGS.aiThinkingLevel;

  const clampNum = (val: unknown, min: number, max: number, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  return {
    aiModel,
    aiThinkingLevel,
    aiDecimalPrecision: clampNum(raw.aiDecimalPrecision, 0, 6, DEFAULT_SYSTEM_SETTINGS.aiDecimalPrecision),
    aiIncludeCanvasContext:
      typeof raw.aiIncludeCanvasContext === 'boolean'
        ? raw.aiIncludeCanvasContext
        : DEFAULT_SYSTEM_SETTINGS.aiIncludeCanvasContext,
    aiCustomSystemDirectives:
      typeof raw.aiCustomSystemDirectives === 'string'
        ? raw.aiCustomSystemDirectives.slice(0, 600)
        : DEFAULT_SYSTEM_SETTINGS.aiCustomSystemDirectives,

    defaultCanvasWidth: clampNum(raw.defaultCanvasWidth, 64, 8192, DEFAULT_SYSTEM_SETTINGS.defaultCanvasWidth),
    defaultCanvasHeight: clampNum(raw.defaultCanvasHeight, 64, 8192, DEFAULT_SYSTEM_SETTINGS.defaultCanvasHeight),
    defaultCanvasBackground:
      typeof raw.defaultCanvasBackground === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.defaultCanvasBackground)
        ? raw.defaultCanvasBackground
        : DEFAULT_SYSTEM_SETTINGS.defaultCanvasBackground,
    defaultShowGrid:
      typeof raw.defaultShowGrid === 'boolean' ? raw.defaultShowGrid : DEFAULT_SYSTEM_SETTINGS.defaultShowGrid,
    defaultSnapToGrid:
      typeof raw.defaultSnapToGrid === 'boolean' ? raw.defaultSnapToGrid : DEFAULT_SYSTEM_SETTINGS.defaultSnapToGrid,
    defaultGridSize: clampNum(raw.defaultGridSize, 4, 200, DEFAULT_SYSTEM_SETTINGS.defaultGridSize),
    defaultShowRulers:
      typeof raw.defaultShowRulers === 'boolean' ? raw.defaultShowRulers : DEFAULT_SYSTEM_SETTINGS.defaultShowRulers,
    defaultShowGuides:
      typeof raw.defaultShowGuides === 'boolean' ? raw.defaultShowGuides : DEFAULT_SYSTEM_SETTINGS.defaultShowGuides,
    defaultSnapToGuides:
      typeof raw.defaultSnapToGuides === 'boolean' ? raw.defaultSnapToGuides : DEFAULT_SYSTEM_SETTINGS.defaultSnapToGuides,

    defaultFps: clampNum(raw.defaultFps, 12, 120, DEFAULT_SYSTEM_SETTINGS.defaultFps),
    defaultDurationMs: clampNum(raw.defaultDurationMs, 500, 60000, DEFAULT_SYSTEM_SETTINGS.defaultDurationMs),
    defaultLooping:
      typeof raw.defaultLooping === 'boolean' ? raw.defaultLooping : DEFAULT_SYSTEM_SETTINGS.defaultLooping,
    defaultEasing: raw.defaultEasing || DEFAULT_SYSTEM_SETTINGS.defaultEasing,
    historyMaxDepth: clampNum(raw.historyMaxDepth, 15, 250, DEFAULT_SYSTEM_SETTINGS.historyMaxDepth),

    defaultPlatform: raw.defaultPlatform || DEFAULT_SYSTEM_SETTINGS.defaultPlatform,
    showSplashOnStartup:
      typeof raw.showSplashOnStartup === 'boolean'
        ? raw.showSplashOnStartup
        : DEFAULT_SYSTEM_SETTINGS.showSplashOnStartup,
    svgExportStandalone:
      typeof raw.svgExportStandalone === 'boolean'
        ? raw.svgExportStandalone
        : DEFAULT_SYSTEM_SETTINGS.svgExportStandalone,
  };
}

export function loadSystemSettings(): SystemSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SYSTEM_SETTINGS };
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SYSTEM_SETTINGS };
  }
}

export function saveSystemSettings(settings: SystemSettings): SystemSettings {
  const sanitized = sanitizeSettings(settings);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors
  }
  return sanitized;
}

export function resetSystemSettings(): SystemSettings {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_SYSTEM_SETTINGS };
}
