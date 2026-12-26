export type TikkQuality = Readonly<{
  name: 'desktop' | 'balanced' | 'economy'; maxDpr: number; antialias: boolean;
  shadows: boolean; environment: boolean; anisotropy: number; skinnedPeds: number; pedRadius: number;
}>;

const DESKTOP: TikkQuality = { name: 'desktop', maxDpr: 2, antialias: true, shadows: true, environment: true, anisotropy: 8, skinnedPeds: 10, pedRadius: 62 };
const BALANCED: TikkQuality = { name: 'balanced', maxDpr: 1.25, antialias: false, shadows: false, environment: false, anisotropy: 2, skinnedPeds: 3, pedRadius: 37 };
const ECONOMY: TikkQuality = { ...BALANCED, name: 'economy', maxDpr: 1, anisotropy: 1, skinnedPeds: 0 };

export function chooseTikkQuality(mode: string | null, mobile: boolean): TikkQuality {
  if (mode === 'high') return DESKTOP;
  if (mode === 'low') return ECONOMY;
  if (mode === 'medium' || mobile) return BALANCED;
  return DESKTOP;
}

export function getTikkQuality(params: URLSearchParams): TikkQuality {
  const touch = globalThis.navigator?.maxTouchPoints ?? 0;
  const narrowTouch = touch > 0 && Math.min(globalThis.screen?.width ?? Infinity, globalThis.screen?.height ?? Infinity) < 820;
  const coarse = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
  return chooseTikkQuality(params.get('quality'), narrowTouch || coarse);
}
