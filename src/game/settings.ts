export type MatrixColorMode =
  | 'matrix'
  | 'cyan'
  | 'amber'
  | 'crimson'
  | 'violet'
  | 'white'
  | 'sector';

export type FxQuality = 'standard' | 'ultra' | 'hyper';
export type ZoomPreset = 'close' | 'normal' | 'tactical' | 'wide' | 'command';

export interface VisualSettings {
  matrixLines: number; // 0..240
  matrixSpeed: number; // 0.2..3.0
  matrixColor: MatrixColorMode;
  spaceIntensity: number; // 0..1.5
  fxQuality: FxQuality;
  zoomPreset: ZoomPreset;
}

const SETTINGS_KEY = 'rerun_visual_settings_v1';

export const ZOOM_PRESETS: Array<{ id: ZoomPreset; label: string; short: string; mult: number }> = [
  { id: 'close', label: 'CLOSE', short: '1.3×', mult: 1.3 },
  { id: 'normal', label: 'NORMAL', short: '1.0×', mult: 1.0 },
  { id: 'tactical', label: 'TACTICAL', short: '0.8×', mult: 0.82 },
  { id: 'wide', label: 'WIDE', short: '0.7×', mult: 0.68 },
  { id: 'command', label: 'COMMAND', short: '0.5×', mult: 0.54 },
];

export function getZoomMult(preset: ZoomPreset): number {
  return ZOOM_PRESETS.find((z) => z.id === preset)?.mult ?? 1.0;
}

export const MATRIX_COLOR_PRESETS: Array<{ id: MatrixColorMode; label: string; hex: string; hue: number | null }> = [
  { id: 'matrix', label: 'MATRIX GREEN', hex: '#10b981', hue: 148 },
  { id: 'cyan', label: 'CYBER CYAN', hex: '#38bdf8', hue: 196 },
  { id: 'amber', label: 'SOLAR GOLD', hex: '#facc15', hue: 46 },
  { id: 'crimson', label: 'CRIMSON', hex: '#f43f5e', hue: 348 },
  { id: 'violet', label: 'NEBULA VIOLET', hex: '#a855f7', hue: 274 },
  { id: 'white', label: 'STARLIGHT', hex: '#e2e8f0', hue: 210 },
  { id: 'sector', label: 'SECTOR SYNC', hex: 'linear-gradient(90deg,#38bdf8,#f97316)', hue: null },
];

export const DEFAULT_VISUAL_SETTINGS: VisualSettings = {
  matrixLines: 96,
  matrixSpeed: 1.0,
  matrixColor: 'matrix',
  spaceIntensity: 1.0,
  fxQuality: 'ultra',
  zoomPreset: 'normal',
};

export function loadVisualSettings(): VisualSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_VISUAL_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<VisualSettings>;
    return {
      matrixLines: Math.max(0, Math.min(240, Number(parsed.matrixLines ?? DEFAULT_VISUAL_SETTINGS.matrixLines))),
      matrixSpeed: Math.max(0.2, Math.min(3.0, Number(parsed.matrixSpeed ?? DEFAULT_VISUAL_SETTINGS.matrixSpeed))),
      matrixColor: MATRIX_COLOR_PRESETS.some((p) => p.id === parsed.matrixColor)
        ? (parsed.matrixColor as MatrixColorMode)
        : DEFAULT_VISUAL_SETTINGS.matrixColor,
      spaceIntensity: Math.max(0, Math.min(1.5, Number(parsed.spaceIntensity ?? DEFAULT_VISUAL_SETTINGS.spaceIntensity))),
      fxQuality:
        parsed.fxQuality === 'standard' || parsed.fxQuality === 'ultra' || parsed.fxQuality === 'hyper'
          ? parsed.fxQuality
          : DEFAULT_VISUAL_SETTINGS.fxQuality,
      zoomPreset: ZOOM_PRESETS.some((z) => z.id === parsed.zoomPreset)
        ? (parsed.zoomPreset as ZoomPreset)
        : DEFAULT_VISUAL_SETTINGS.zoomPreset,
    };
  } catch {
    return { ...DEFAULT_VISUAL_SETTINGS };
  }
}

export function saveVisualSettings(settings: VisualSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}
