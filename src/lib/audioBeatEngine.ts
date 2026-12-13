import type { ClipAudioSettings, Marker } from '../types/amv';
import { generateId } from './templates';

export interface BeatGridPoint {
  time: number;
  beatIndex: number;
  barNumber: number;
  beatInBar: number;
  isDownbeat: boolean;
  bpm: number;
}

export interface AudioAnalysisResult {
  bpm: number;
  offsetSec: number;
  sections: Marker[];
}

export async function analyzeAudioStructure(blob: Blob): Promise<AudioAnalysisResult> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();

  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const channel = audioBuffer.getChannelData(0);
    const sampleRate = audioBuffer.sampleRate;
    const duration = audioBuffer.duration;

    // 1. Compute 20ms window RMS energy
    const winSize = Math.max(256, Math.floor(sampleRate * 0.02));
    const energies: number[] = [];
    for (let i = 0; i < channel.length; i += winSize) {
      let sum = 0;
      const end = Math.min(channel.length, i + winSize);
      for (let j = i; j < end; j++) {
        sum += channel[j] * channel[j];
      }
      energies.push(Math.sqrt(sum / Math.max(1, end - i)));
    }

    // 2. Onset peak picking
    const onsets: number[] = [];
    const localSpan = 12;
    let lastOnsetTime = -1;
    for (let i = localSpan; i < energies.length - 1; i++) {
      let localSum = 0;
      for (let k = i - localSpan; k < i; k++) localSum += energies[k];
      const localAvg = localSum / localSpan;
      const t = (i * winSize) / sampleRate;
      if (
        energies[i] > localAvg * 1.45 &&
        energies[i] > 0.04 &&
        energies[i] >= energies[i - 1] &&
        energies[i] >= energies[i + 1] &&
        t - lastOnsetTime > 0.22
      ) {
        onsets.push(t);
        lastOnsetTime = t;
      }
    }

    // 3. Inter-onset interval histogram folded into 75..175 BPM
    const bpmBuckets = new Map<number, number>();
    for (let i = 0; i < Math.min(onsets.length, 180); i++) {
      for (let j = i + 1; j < Math.min(onsets.length, i + 6); j++) {
        const dt = onsets[j] - onsets[i];
        if (dt < 0.2 || dt > 1.8) continue;
        let bpm = 60 / dt;
        while (bpm < 78) bpm *= 2;
        while (bpm > 172) bpm /= 2;
        const rounded = Math.round(bpm);
        bpmBuckets.set(rounded, (bpmBuckets.get(rounded) || 0) + 1);
      }
    }

    let bestBpm = 128;
    let bestScore = -1;
    for (const [bpm, count] of bpmBuckets.entries()) {
      // Favor neighboring +/- 1 BPM cluster support
      const cluster =
        count + (bpmBuckets.get(bpm - 1) || 0) * 0.5 + (bpmBuckets.get(bpm + 1) || 0) * 0.5;
      if (cluster > bestScore) {
        bestScore = cluster;
        bestBpm = bpm;
      }
    }

    const offsetSec = onsets.length > 0 ? Number((onsets[0] % (60 / bestBpm)).toFixed(3)) : 0;

    // 4. Macro section segmentation (2-second blocks)
    const blockSec = 2;
    const blocksPerWin = Math.max(1, Math.round((blockSec * sampleRate) / winSize));
    const macroEnergy: number[] = [];
    for (let i = 0; i < energies.length; i += blocksPerWin) {
      let sum = 0;
      const end = Math.min(energies.length, i + blocksPerWin);
      for (let j = i; j < end; j++) sum += energies[j];
      macroEnergy.push(sum / Math.max(1, end - i));
    }

    const sortedMacro = [...macroEnergy].sort((a, b) => a - b);
    const highThresh = sortedMacro[Math.floor(sortedMacro.length * 0.65)] || 0.15;
    const lowThresh = sortedMacro[Math.floor(sortedMacro.length * 0.28)] || 0.05;

    const sections: Marker[] = [];
    let currentLabel = '';
    for (let i = 0; i < macroEnergy.length; i++) {
      const t = i * blockSec;
      const e = macroEnergy[i];
      let label = 'Verse';
      if (t < 4 && e < highThresh) label = 'Intro';
      else if (t > duration - 6 && e < highThresh) label = 'Outro';
      else if (e >= highThresh) label = 'Chorus / Drop';
      else if (e <= lowThresh) label = 'Bridge / Break';

      if (label !== currentLabel && (sections.length === 0 || t - sections[sections.length - 1].time >= 6)) {
        sections.push({
          id: generateId('sec'),
          time: t,
          label,
          kind: 'section',
        });
        currentLabel = label;
      }
    }

    return { bpm: bestBpm, offsetSec, sections };
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function buildBeatGridTimes(
  durationSec: number,
  baseBpm: number,
  offsetSec: number,
  beatsPerBar: number,
  tempoMarkers: Marker[],
): BeatGridPoint[] {
  const safeBaseBpm = Math.max(30, Math.min(300, baseBpm || 128));
  const safeBeatsPerBar = Math.max(2, Math.min(12, beatsPerBar || 4));
  const sortedTempos = [...tempoMarkers]
    .filter((m) => m.kind === 'tempo' && (m.bpm || 0) >= 30)
    .sort((a, b) => a.time - b.time);

  const points: BeatGridPoint[] = [];
  let t = Math.max(0, offsetSec || 0);
  let beatIndex = 0;
  let barNumber = 1;
  let beatInBar = 1;

  while (t <= durationSec && points.length < 2400) {
    let activeBpm = safeBaseBpm;
    let activeBarLen = safeBeatsPerBar;
    for (const tm of sortedTempos) {
      if (t + 0.001 >= tm.time) {
        activeBpm = tm.bpm || safeBaseBpm;
        activeBarLen = tm.beatsPerBar || safeBeatsPerBar;
      }
    }

    points.push({
      time: Number(t.toFixed(4)),
      beatIndex,
      barNumber,
      beatInBar,
      isDownbeat: beatInBar === 1,
      bpm: activeBpm,
    });

    const stepSec = 60 / activeBpm;
    t += stepSec;
    beatIndex += 1;
    beatInBar += 1;
    if (beatInBar > activeBarLen) {
      beatInBar = 1;
      barNumber += 1;
    }
  }

  return points;
}

export function findNearestBeatTime(time: number, beatGrid: BeatGridPoint[]): number | null {
  if (beatGrid.length === 0) return null;
  let best = beatGrid[0].time;
  let minDist = Math.abs(time - best);
  for (const pt of beatGrid) {
    const d = Math.abs(time - pt.time);
    if (d < minDist) {
      minDist = d;
      best = pt.time;
    }
  }
  return best;
}

function parseSrtTimestamp(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return Number(clean) || 0;
}

export function parseSubtitleFile(content: string): Marker[] {
  const normalized = content.replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n+/, '').trim();
  const blocks = normalized.split(/\n\s*\n/);
  const cues: Marker[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;

    const [startRaw, endRaw] = lines[timeLineIdx].split('-->');
    if (!startRaw || !endRaw) continue;

    const startSec = parseSrtTimestamp(startRaw);
    const endSec = parseSrtTimestamp(endRaw.split(/\s+/)[0]);
    const text = lines
      .slice(timeLineIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (!text) continue;
    cues.push({
      id: generateId('lyr'),
      time: Number(startSec.toFixed(3)),
      endTime: Number(Math.max(startSec + 0.4, endSec).toFixed(3)),
      label: text.slice(0, 48),
      kind: 'lyric',
      commentText: text,
      karaoke: true,
    });
  }

  return cues;
}

export function computeFadeGain(
  localTime: number,
  clipDuration: number,
  audio?: ClipAudioSettings,
): number {
  if (!audio) return 1;
  let gain = 1;

  if (audio.fadeInSec > 0 && localTime < audio.fadeInSec) {
    const p = Math.max(0, Math.min(1, localTime / audio.fadeInSec));
    if (audio.fadeCurve === 'exponential') gain *= p * p;
    else if (audio.fadeCurve === 's-curve') gain *= 0.5 - 0.5 * Math.cos(Math.PI * p);
    else gain *= p;
  }

  const remaining = clipDuration - localTime;
  if (audio.fadeOutSec > 0 && remaining < audio.fadeOutSec) {
    const p = Math.max(0, Math.min(1, remaining / audio.fadeOutSec));
    if (audio.fadeCurve === 'exponential') gain *= p * p;
    else if (audio.fadeCurve === 's-curve') gain *= 0.5 - 0.5 * Math.cos(Math.PI * p);
    else gain *= p;
  }

  return Math.max(0, Math.min(1, gain));
}
