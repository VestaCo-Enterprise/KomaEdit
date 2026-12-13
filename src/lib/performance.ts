import { useCallback, useEffect, useState } from 'react';

const LOW_RAM_STORAGE_KEY = 'koma_low_ram_mode';

export interface PerformanceProfile {
  lowRam: boolean;
  maxUndoSteps: number;
  previewMaxFps: number;
  proxyWidth: number;
  proxyFps: number;
  proxyBitrate: number;
  keyingWidth: number;
  keyingHeight: number;
  keyingFps: number;
  maxVideoDecoders: number;
  maxSequenceWindow: number;
  maxScrubCacheItems: number;
  simplifyEffects: boolean;
}

export function detectLowRamHardware(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) {
    return true;
  }
  if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4) {
    return true;
  }
  return false;
}

export function getStoredLowRamPreference(): boolean {
  try {
    const saved = localStorage.getItem(LOW_RAM_STORAGE_KEY);
    if (saved === 'on') return true;
    if (saved === 'off') return false;
  } catch {
    // ignore storage access errors
  }
  return detectLowRamHardware();
}

export function getPerformanceProfile(lowRam: boolean): PerformanceProfile {
  if (lowRam) {
    return {
      lowRam: true,
      maxUndoSteps: 15,
      previewMaxFps: 24,
      proxyWidth: 426,
      proxyFps: 15,
      proxyBitrate: 280_000,
      keyingWidth: 240,
      keyingHeight: 135,
      keyingFps: 15,
      maxVideoDecoders: 3,
      maxSequenceWindow: 6,
      maxScrubCacheItems: 10,
      simplifyEffects: true,
    };
  }
  return {
    lowRam: false,
    maxUndoSteps: 30,
    previewMaxFps: 60,
    proxyWidth: 640,
    proxyFps: 24,
    proxyBitrate: 450_000,
    keyingWidth: 480,
    keyingHeight: 270,
    keyingFps: 30,
    maxVideoDecoders: 6,
    maxSequenceWindow: 12,
    maxScrubCacheItems: 24,
    simplifyEffects: false,
  };
}

export function useLowRamMode() {
  const [lowRam, setLowRamState] = useState<boolean>(getStoredLowRamPreference);

  useEffect(() => {
    try {
      localStorage.setItem(LOW_RAM_STORAGE_KEY, lowRam ? 'on' : 'off');
    } catch {
      // ignore
    }
  }, [lowRam]);

  const toggleLowRam = useCallback(() => {
    setLowRamState((prev) => !prev);
  }, []);

  const profile = getPerformanceProfile(lowRam);
  return { lowRam, setLowRam: setLowRamState, toggleLowRam, profile };
}
