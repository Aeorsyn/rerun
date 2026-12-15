export type MatrixColorMode =
  | 'matrix'
  | 'cyan'
  | 'amber'
  | 'crimson'
  | 'violet'
  | 'white'
  | 'sector';

export type FxQuality = 'standard' | 'ultra' | 'hyper';

export interface VisualSettings {
  matrixLines: number; // 0..240
  matrixSpeed: number; // 0.2..3.0
  matrixColor: MatrixColorMode;
  spaceIntensity: number; // 0..1.5
  fxQuality: FxQuality;
}

const SETTINGS_KEY = 'rerun_visual_settings_v1';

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
