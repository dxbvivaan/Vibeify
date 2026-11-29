export type EqPresetId =
  | 'flat'
  | 'bass-boost'
  | 'vocal-clarity'
  | 'electronic'
  | 'acoustic'
  | 'late-night'
  | 'custom';

export interface EqBandDef {
  freq: number;
  label: string;
  type: BiquadFilterType;
}

export interface EqPreset {
  id: EqPresetId;
  name: string;
  gains: number[];
}

export const EQ_BANDS: EqBandDef[] = [
  { freq: 60, label: '60Hz', type: 'lowshelf' },
  { freq: 170, label: '170Hz', type: 'peaking' },
  { freq: 400, label: '400Hz', type: 'peaking' },
  { freq: 1000, label: '1kHz', type: 'peaking' },
  { freq: 3500, label: '3.5kHz', type: 'peaking' },
  { freq: 10000, label: '10kHz', type: 'highshelf' },
];

export const EQ_PRESETS: EqPreset[] = [
  { id: 'flat', name: 'Flat', gains: [0, 0, 0, 0, 0, 0] },
  { id: 'bass-boost', name: 'Bass Boost', gains: [8, 5, 1.5, 0, 0, 1] },
  { id: 'vocal-clarity', name: 'Vocal Clarity', gains: [-2, -1, 1.5, 4, 5.5, 3] },
  { id: 'electronic', name: 'Electronic', gains: [6, 3.5, 0, -1, 3.5, 5] },
  { id: 'acoustic', name: 'Acoustic', gains: [2.5, 1.5, 0.5, 1.5, 3, 2.5] },
  { id: 'late-night', name: 'Late Night', gains: [-3, -1, 2, 2.5, 2, -1.5] },
];

const EQ_STORAGE_KEY = 'vibeify_eq_state_v1';

export interface StoredEqState {
  enabled: boolean;
  preset: EqPresetId;
  gains: number[];
}

export function loadSavedEqState(): StoredEqState {
  try {
    const raw = localStorage.getItem(EQ_STORAGE_KEY);
    if (!raw) return { enabled: false, preset: 'flat', gains: [0, 0, 0, 0, 0, 0] };
    const parsed = JSON.parse(raw) as Partial<StoredEqState>;
    const gains =
      Array.isArray(parsed.gains) && parsed.gains.length === EQ_BANDS.length
        ? parsed.gains.map((n) => Math.max(-12, Math.min(12, Number(n) || 0)))
        : [0, 0, 0, 0, 0, 0];
    return {
      enabled: Boolean(parsed.enabled),
      preset: parsed.preset || 'flat',
      gains,
    };
  } catch {
    return { enabled: false, preset: 'flat', gains: [0, 0, 0, 0, 0, 0] };
  }
}

export function saveEqState(state: StoredEqState): void {
  try {
    localStorage.setItem(EQ_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}
