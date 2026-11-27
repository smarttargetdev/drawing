import { EasingType, PlatformPreset } from './editor';

export type AiModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export type AiThinkingLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type SettingsScreenId = 'ai' | 'canvas' | 'animation' | 'system';

export interface AiModelOption {
  id: AiModelId;
  name: string;
  summary: string;
  speedLabel: string;
}

export const AI_MODEL_CATALOG: AiModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    summary: 'Balanced speed and precision for SVG generation, path math, and vector cleanup.',
    speedLabel: 'Default · Fast',
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    summary: 'Ultra-low latency model ideal for rapid iterations and lightweight SVG optimization.',
    speedLabel: 'Ultra-Fast',
  },
];

export interface SystemSettings {
  // AI & Generative Model
  aiModel: AiModelId;
  aiThinkingLevel: AiThinkingLevel;
  aiDecimalPrecision: number;
  aiIncludeCanvasContext: boolean;
  aiCustomSystemDirectives: string;

  // Canvas & Workspace Defaults
  defaultCanvasWidth: number;
  defaultCanvasHeight: number;
  defaultCanvasBackground: string;
  defaultShowGrid: boolean;
  defaultSnapToGrid: boolean;
  defaultGridSize: number;
  defaultShowRulers: boolean;
  defaultShowGuides: boolean;
  defaultSnapToGuides: boolean;

  // Animation & History
  defaultFps: number;
  defaultDurationMs: number;
  defaultLooping: boolean;
  defaultEasing: EasingType;
  historyMaxDepth: number;

  // System & Interface
  defaultPlatform: PlatformPreset;
  showSplashOnStartup: boolean;
  svgExportStandalone: boolean;
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  aiModel: 'gemini-4-hydrogen',
  aiThinkingLevel: 'HIGH',
  aiDecimalPrecision: 2,
  aiIncludeCanvasContext: true,
  aiCustomSystemDirectives: '',

  defaultCanvasWidth: 800,
  defaultCanvasHeight: 600,
  defaultCanvasBackground: '#0B0F17',
  defaultShowGrid: true,
  defaultSnapToGrid: false,
  defaultGridSize: 20,
  defaultShowRulers: true,
  defaultShowGuides: true,
  defaultSnapToGuides: true,

  defaultFps: 60,
  defaultDurationMs: 3000,
  defaultLooping: true,
  defaultEasing: 'ease-in-out',
  historyMaxDepth: 60,

  defaultPlatform: 'web',
  showSplashOnStartup: true,
  svgExportStandalone: true,
};
