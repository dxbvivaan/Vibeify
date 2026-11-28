import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const AUDIO_DIR = path.join(ROOT, 'public', 'audio');
const COVER_DIR = path.join(ROOT, 'public', 'covers');

fs.mkdirSync(AUDIO_DIR, { recursive: true });
fs.mkdirSync(COVER_DIR, { recursive: true });

const SAMPLE_RATE = 44100;

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function softClip(x) {
  return Math.tanh(x * 0.92);
}

function writeWavStereo(filepath, left, right) {
  const numSamples = left.length;
  const dataSize = numSamples * 4;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(2, 22); // Stereo
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 4, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, softClip(left[i])));
    const r = Math.max(-1, Math.min(1, softClip(right[i])));
    buffer.writeInt16LE(Math.round(l * 32767), offset);
    buffer.writeInt16LE(Math.round(r * 32767), offset + 2);
    offset += 4;
  }

  fs.writeFileSync(filepath, buffer);
}

function addStereoReverb(left, right, delayMs = 78, feedback = 0.28, mix = 0.22) {
  const d1 = Math.floor((delayMs / 1000) * SAMPLE_RATE);
  const d2 = Math.floor(((delayMs * 1.37) / 1000) * SAMPLE_RATE);
  const outL = new Float32Array(left);
  const outR = new Float32Array(right);

  for (let i = 0; i < left.length; i++) {
    const tap1 = i >= d1 ? outR[i - d1] * feedback : 0;
    const tap2 = i >= d2 ? outL[i - d2] * feedback : 0;
    outL[i] = left[i] * (1 - mix) + (left[i] + tap1) * mix;
    outR[i] = right[i] * (1 - mix) + (right[i] + tap2) * mix;
  }
  return [outL, outR];
}

function addNote(bufL, bufR, startSample, durSamples, freq, amp, pan, synthType) {
  const end = Math.min(bufL.length, startSample + durSamples);
  const panL = Math.cos(((pan + 1) * Math.PI) / 4);
  const panR = Math.sin(((pan + 1) * Math.PI) / 4);

  for (let i = Math.max(0, startSample); i < end; i++) {
    const t = (i - startSample) / SAMPLE_RATE;
    const norm = (i - startSample) / Math.max(1, durSamples);
    let env = 1;
    let sig = 0;

    if (synthType === 'rhodes') {
      const attack = Math.min(1, t / 0.015);
      const decay = Math.exp(-t * 2.2);
      const release = norm > 0.85 ? (1 - norm) / 0.15 : 1;
      env = attack * decay * release;
      const bell = Math.sin(2 * Math.PI * freq * 4 * t) * Math.exp(-t * 14) * 0.22;
      sig = (Math.sin(2 * Math.PI * freq * t) + 0.35 * Math.sin(2 * Math.PI * freq * 2 * t) + bell) * 0.65;
    } else if (synthType === 'pad') {
      const attack = Math.min(1, t / 0.35);
      const release = norm > 0.7 ? (1 - norm) / 0.3 : 1;
      env = attack * release;
      const det1 = Math.sin(2 * Math.PI * freq * 0.996 * t);
      const det2 = Math.sin(2 * Math.PI * freq * 1.004 * t);
      const oct = 0.25 * Math.sin(2 * Math.PI * freq * 2 * t);
      sig = (det1 + det2 + oct) * 0.42;
    } else if (synthType === 'pluck') {
      const attack = Math.min(1, t / 0.006);
      const decay = Math.exp(-t * 5.2);
      env = attack * decay;
      sig =
        (Math.sin(2 * Math.PI * freq * t) +
          0.45 * Math.sin(2 * Math.PI * freq * 2 * t) * Math.exp(-t * 8) +
          0.2 * Math.sin(2 * Math.PI * freq * 3 * t) * Math.exp(-t * 12)) *
        0.6;
    } else if (synthType === 'bass') {
      const attack = Math.min(1, t / 0.012);
      const release = norm > 0.85 ? (1 - norm) / 0.15 : 1;
      env = attack * Math.exp(-t * 1.4) * release;
      sig = (Math.sin(2 * Math.PI * freq * t) * 0.8 + Math.sin(2 * Math.PI * freq * 2 * t) * 0.22);
    } else if (synthType === 'sawLead') {
      const attack = Math.min(1, t / 0.02);
      const release = norm > 0.78 ? (1 - norm) / 0.22 : 1;
      env = attack * Math.exp(-t * 1.8) * release;
      let s = 0;
      for (let h = 1; h <= 5; h++) {
        s += (Math.sin(2 * Math.PI * freq * h * t) / h) * Math.exp(-t * h * 0.4);
      }
      sig = s * 0.45;
    } else if (synthType === 'piano') {
      const attack = Math.min(1, t / 0.008);
      const decay = Math.exp(-t * 1.75);
      const release = norm > 0.85 ? (1 - norm) / 0.15 : 1;
      env = attack * decay * release;
      sig =
        (Math.sin(2 * Math.PI * freq * t) * 0.7 +
          Math.sin(2 * Math.PI * freq * 2 * t) * 0.28 * Math.exp(-t * 3) +
          Math.sin(2 * Math.PI * freq * 3 * t) * 0.1 * Math.exp(-t * 6));
    } else if (synthType === 'marimba') {
      const attack = Math.min(1, t / 0.004);
      const decay = Math.exp(-t * 7.0);
      env = attack * decay;
      sig = Math.sin(2 * Math.PI * freq * t) + 0.18 * Math.sin(2 * Math.PI * freq * 4 * t) * Math.exp(-t * 18);
    }

    const v = sig * env * amp;
    bufL[i] += v * panL;
    bufR[i] += v * panR;
  }
}

function addDrum(bufL, bufR, startSample, type, amp, rand) {
  const durSec = type === 'kick' ? 0.26 : type === 'snare' ? 0.18 : 0.07;
  const durSamples = Math.floor(durSec * SAMPLE_RATE);
  const end = Math.min(bufL.length, startSample + durSamples);

  for (let i = Math.max(0, startSample); i < end; i++) {
    const t = (i - startSample) / SAMPLE_RATE;
    let v = 0;
    if (type === 'kick') {
      const f = 46 + 110 * Math.exp(-t * 28);
      v = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 11) * amp;
      bufL[i] += v;
      bufR[i] += v;
    } else if (type === 'snare') {
      const tone = Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 22);
      const noise = (rand() * 2 - 1) * Math.exp(-t * 18);
      v = (tone * 0.45 + noise * 0.65) * amp;
      bufL[i] += v * 0.95;
      bufR[i] += v * 1.05;
    } else if (type === 'hat') {
      const noise = (rand() * 2 - 1) * Math.exp(-t * 58);
      v = noise * amp;
      bufL[i] += v * 0.85;
      bufR[i] += v * 1.1;
    }
  }
}

const TRACK_SPECS = [
  {
    id: 'midnight-rain-lofi',
    title: 'Midnight Rain Protocol',
    artist: 'Kaito Beats',
    album: 'Late Night Frequencies',
    genre: 'Lo-Fi Beats',
    bpm: 78,
    durationSec: 32,
    synth: 'rhodes',
    chords: [
      [53, 57, 60, 64], // Fmaj7
      [52, 55, 59, 62], // Em7
      [50, 53, 57, 60], // Dm7
      [48, 52, 55, 59], // Cmaj7
    ],
    melody: [72, 76, 74, 72, 69, 72, 74, 71, 69, 67, 69, 72, 74, 76, 72, 67],
    drums: 'lofi',
    colors: ['#1e1b4b', '#312e81', '#1DB954'],
    shape: 'circles',
  },
  {
    id: 'neon-horizon-synthwave',
    title: 'Neon Horizon Drive',
    artist: 'Vespera 1984',
    album: 'Chrome Dreams',
    genre: 'Synthwave',
    bpm: 108,
    durationSec: 32,
    synth: 'sawLead',
    chords: [
      [45, 52, 57, 60], // Am
      [41, 48, 53, 57], // F
      [48, 55, 60, 64], // C
      [43, 50, 55, 59], // G
    ],
    melody: [69, 72, 76, 72, 77, 76, 72, 69, 72, 76, 79, 76, 74, 72, 71, 67],
    drums: 'synthwave',
    colors: ['#3b0764', '#be185d', '#f59e0b'],
    shape: 'grid',
  },
  {
    id: 'amber-coffeehouse',
    title: 'Amber Coffeehouse',
    artist: 'Clara & The Pines',
    album: 'Sunday Morning Tape',
    genre: 'Acoustic',
    bpm: 92,
    durationSec: 32,
    synth: 'pluck',
    chords: [
      [48, 55, 60, 64], // C
      [43, 50, 55, 59], // G
      [45, 52, 57, 60], // Am
      [41, 48, 53, 57], // F
    ],
    melody: [64, 67, 72, 67, 71, 67, 64, 62, 60, 64, 67, 69, 65, 64, 62, 60],
    drums: 'shaker',
    colors: ['#451a03', '#b45309', '#fde68a'],
    shape: 'waves',
  },
  {
    id: 'orbital-drift-ambient',
    title: 'Orbital Drift',
    artist: 'Aetheris',
    album: 'Deep Space Focus',
    genre: 'Ambient',
    bpm: 70,
    durationSec: 36,
    synth: 'pad',
    chords: [
      [50, 57, 62, 65], // Dm9
      [46, 53, 58, 62], // Bbmaj7
      [48, 55, 60, 64], // C
      [45, 52, 57, 60], // Am7
    ],
    melody: [74, 77, 81, 79, 77, 74, 72, 76, 79, 76, 74, 72, 69, 72, 74, 76],
    drums: 'none',
    colors: ['#042f2e', '#0f766e', '#5eead4'],
    shape: 'orbit',
  },
  {
    id: 'velvet-espresso-jazz',
    title: 'Velvet Espresso',
    artist: 'Miles Terrace Trio',
    album: 'Blue Note After Hours',
    genre: 'Jazz & Soul',
    bpm: 86,
    durationSec: 32,
    synth: 'rhodes',
    chords: [
      [50, 53, 57, 60], // Dm7
      [43, 47, 50, 53], // G7
      [48, 52, 55, 59], // Cmaj7
      [45, 49, 52, 55], // A7
    ],
    melody: [69, 72, 74, 76, 74, 71, 67, 64, 67, 71, 72, 74, 72, 69, 67, 64],
    drums: 'jazz',
    colors: ['#1c1917', '#78350f', '#fbbf24'],
    shape: 'vinyl',
  },
  {
    id: 'tokyo-night-drive',
    title: 'Shibuya Neon Rain',
    artist: 'Sora Takahashi',
    album: 'Metropolis 3AM',
    genre: 'Electronic',
    bpm: 116,
    durationSec: 32,
    synth: 'pluck',
    chords: [
      [49, 53, 56, 61], // C#m
      [45, 49, 52, 57], // A
      [47, 51, 54, 59], // B
      [44, 47, 51, 56], // G#m
    ],
    melody: [73, 76, 80, 76, 75, 73, 71, 68, 71, 73, 76, 75, 73, 71, 68, 66],
    drums: 'electronic',
    colors: ['#0f172a', '#4338ca', '#ec4899'],
    shape: 'bars',
  },
  {
    id: 'emerald-canopy-downtempo',
    title: 'Emerald Canopy',
    artist: 'Nadia Verde',
    album: 'Botanical Echoes',
    genre: 'Downtempo',
    bpm: 96,
    durationSec: 32,
    synth: 'marimba',
    chords: [
      [47, 50, 54, 59], // Bm
      [43, 47, 50, 55], // G
      [50, 54, 57, 62], // D
      [45, 49, 52, 57], // A
    ],
    melody: [71, 74, 78, 74, 76, 74, 71, 69, 67, 71, 74, 76, 74, 73, 69, 66],
    drums: 'lofi',
    colors: ['#052e16', '#15803d', '#4ade80'],
    shape: 'leaves',
  },
  {
    id: 'solar-flare-house',
    title: 'Solar Flare Club',
    artist: 'DJ Solace',
    album: 'Ibiza Sunset Sessions',
    genre: 'Deep House',
    bpm: 122,
    durationSec: 32,
    synth: 'sawLead',
    chords: [
      [41, 44, 48, 51], // Fm7
      [46, 49, 53, 56], // Bbm7
      [44, 48, 51, 55], // Abmaj7
      [48, 51, 55, 58], // Cm7
    ],
    melody: [68, 72, 75, 72, 70, 68, 67, 65, 68, 70, 72, 75, 77, 75, 72, 70],
    drums: 'house',
    colors: ['#431407', '#ea580c', '#facc15'],
    shape: 'sun',
  },
  {
    id: 'rainy-window-piano',
    title: 'Glass Rain Study No. 4',
    artist: 'Elena Rostova',
    album: 'Minimalist Piano Works',
    genre: 'Classical Focus',
    bpm: 72,
    durationSec: 36,
    synth: 'piano',
    chords: [
      [48, 55, 60, 64], // C
      [45, 52, 57, 60], // Am
      [41, 48, 53, 57], // F
      [43, 50, 55, 59], // G
    ],
    melody: [72, 76, 79, 76, 74, 72, 69, 72, 74, 77, 76, 74, 72, 71, 69, 67],
    drums: 'none',
    colors: ['#1e293b', '#475569', '#cbd5e1'],
    shape: 'piano',
  },
  {
    id: 'stargazer-cinematic',
    title: 'Stargazer Telemetry',
    artist: 'Horizon Collective',
    album: 'Voyager Soundtrack',
    genre: 'Cinematic',
    bpm: 100,
    durationSec: 32,
    synth: 'pad',
    chords: [
      [45, 52, 57, 60], // Am
      [48, 55, 60, 64], // C
      [43, 50, 55, 59], // G
      [41, 48, 53, 57], // F
    ],
    melody: [76, 79, 81, 79, 76, 72, 74, 76, 79, 83, 81, 79, 76, 74, 72, 69],
    drums: 'electronic',
    colors: ['#090d16', '#1d4ed8', '#38bdf8'],
    shape: 'orbit',
  },
];

function synthesizeTrack(spec, idx) {
  const totalSamples = spec.durationSec * SAMPLE_RATE;
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rand = seededRand(1000 + idx * 77);

  const beatSec = 60 / spec.bpm;
  const stepSec = beatSec / 2; // eighth note
  const totalSteps = Math.floor(spec.durationSec / stepSec);

  for (let step = 0; step < totalSteps; step++) {
    const startSample = Math.floor(step * stepSec * SAMPLE_RATE);
    const barStep = step % 8;
    const chordIdx = Math.floor(step / 8) % spec.chords.length;
    const chord = spec.chords[chordIdx];

    // Chord on downbeat (and gentle pulse on step 4)
    if (barStep === 0) {
      chord.forEach((note, nIdx) => {
        const pan = (nIdx - 1.5) * 0.25;
        addNote(
          left,
          right,
          startSample,
          Math.floor(stepSec * 7.8 * SAMPLE_RATE),
          midiToFreq(note),
          spec.synth === 'pad' ? 0.14 : 0.11,
          pan,
          spec.synth === 'piano' ? 'piano' : spec.synth === 'pluck' ? 'pluck' : 'pad'
        );
      });
      // Bass root
      addNote(
        left,
        right,
        startSample,
        Math.floor(stepSec * 3.8 * SAMPLE_RATE),
        midiToFreq(chord[0] - 12),
        0.24,
        0,
        'bass'
      );
    } else if (barStep === 4 && spec.drums !== 'none') {
      addNote(
        left,
        right,
        startSample,
        Math.floor(stepSec * 3.5 * SAMPLE_RATE),
        midiToFreq(chord[0] - 12 + (chordIdx % 2 === 0 ? 7 : 0)),
        0.18,
        0,
        'bass'
      );
    }

    // Melody / Arpeggio
    const melNote = spec.melody[step % spec.melody.length];
    if (step % 2 === 0 || (spec.synth === 'pluck' || spec.synth === 'marimba')) {
      const pan = Math.sin(step * 0.6) * 0.35;
      addNote(
        left,
        right,
        startSample,
        Math.floor(stepSec * (spec.synth === 'pad' ? 3.5 : 1.7) * SAMPLE_RATE),
        midiToFreq(melNote),
        spec.synth === 'pad' ? 0.12 : 0.17,
        pan,
        spec.synth
      );
    }

    // Drums
    if (spec.drums === 'lofi' || spec.drums === 'jazz') {
      if (barStep === 0 || barStep === 5) addDrum(left, right, startSample, 'kick', 0.28, rand);
      if (barStep === 2 || barStep === 6) addDrum(left, right, startSample, 'snare', 0.16, rand);
      if (step % 1 === 0) addDrum(left, right, startSample, 'hat', barStep % 2 === 0 ? 0.06 : 0.035, rand);
    } else if (spec.drums === 'synthwave' || spec.drums === 'electronic') {
      if (barStep === 0 || barStep === 4) addDrum(left, right, startSample, 'kick', 0.32, rand);
      if (barStep === 2 || barStep === 6) addDrum(left, right, startSample, 'snare', 0.2, rand);
      addDrum(left, right, startSample, 'hat', barStep % 2 === 1 ? 0.08 : 0.04, rand);
    } else if (spec.drums === 'house') {
      if (barStep % 2 === 0) addDrum(left, right, startSample, 'kick', 0.35, rand);
      if (barStep % 2 === 1) addDrum(left, right, startSample, 'hat', 0.09, rand);
      if (barStep === 2 || barStep === 6) addDrum(left, right, startSample, 'snare', 0.14, rand);
    } else if (spec.drums === 'shaker') {
      addDrum(left, right, startSample, 'hat', barStep % 2 === 0 ? 0.045 : 0.025, rand);
    }
  }

  // Subtle vinyl warmth for lofi
  if (spec.id === 'midnight-rain-lofi') {
    for (let i = 0; i < totalSamples; i++) {
      if (rand() > 0.9992) {
        const pop = (rand() * 2 - 1) * 0.035;
        left[i] += pop;
        right[i] += pop;
      }
    }
  }

  const [revL, revR] = addStereoReverb(left, right, 85, 0.28, 0.24);

  // Smooth fade in (0.4s) & fade out (1.4s)
  const fadeIn = Math.floor(0.4 * SAMPLE_RATE);
  const fadeOut = Math.floor(1.4 * SAMPLE_RATE);
  for (let i = 0; i < fadeIn; i++) {
    const g = i / fadeIn;
    revL[i] *= g;
    revR[i] *= g;
  }
  for (let i = 0; i < fadeOut; i++) {
    const idxOut = totalSamples - 1 - i;
    const g = i / fadeOut;
    revL[idxOut] *= g;
    revR[idxOut] *= g;
  }

  const wavPath = path.join(AUDIO_DIR, `${spec.id}.wav`);
  const m4aPath = path.join(AUDIO_DIR, `${spec.id}.m4a`);
  writeWavStereo(wavPath, revL, revR);

  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '128000', wavPath, m4aPath]);
  fs.unlinkSync(wavPath);
  return fs.statSync(m4aPath).size;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function generateCoverSvg(spec) {
  const [c1, c2, c3] = spec.colors;
  let artLayer = '';
  if (spec.shape === 'circles' || spec.shape === 'orbit') {
    artLayer = `
      <circle cx="300" cy="300" r="210" fill="none" stroke="${c3}" stroke-opacity="0.35" stroke-width="2"/>
      <circle cx="300" cy="300" r="145" fill="none" stroke="${c3}" stroke-opacity="0.55" stroke-width="3"/>
      <circle cx="300" cy="300" r="78" fill="${c3}" fill-opacity="0.22"/>
      <circle cx="448" cy="195" r="18" fill="${c3}" fill-opacity="0.9"/>
    `;
  } else if (spec.shape === 'grid' || spec.shape === 'bars') {
    artLayer = `
      <g stroke="${c3}" stroke-opacity="0.32" stroke-width="2">
        <line x1="60" y1="360" x2="540" y2="360"/>
        <line x1="60" y1="410" x2="540" y2="410"/>
        <line x1="60" y1="460" x2="540" y2="460"/>
        <line x1="150" y1="360" x2="80" y2="560"/>
        <line x1="300" y1="360" x2="300" y2="560"/>
        <line x1="450" y1="360" x2="520" y2="560"/>
      </g>
      <circle cx="300" cy="240" r="110" fill="${c3}" fill-opacity="0.85"/>
      <rect x="160" y="255" width="280" height="16" fill="${c1}"/>
      <rect x="160" y="285" width="280" height="12" fill="${c1}"/>
    `;
  } else if (spec.shape === 'vinyl') {
    artLayer = `
      <circle cx="300" cy="290" r="175" fill="#111111" stroke="#333333" stroke-width="3"/>
      <circle cx="300" cy="290" r="135" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1.5"/>
      <circle cx="300" cy="290" r="100" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1.5"/>
      <circle cx="300" cy="290" r="62" fill="${c3}"/>
      <circle cx="300" cy="290" r="14" fill="#111111"/>
    `;
  } else {
    artLayer = `
      <path d="M0,380 Q150,290 300,370 T600,340 L600,600 L0,600 Z" fill="${c3}" fill-opacity="0.22"/>
      <path d="M0,430 Q180,360 360,430 T600,400 L600,600 L0,600 Z" fill="${c3}" fill-opacity="0.35"/>
      <circle cx="430" cy="175" r="82" fill="${c3}" fill-opacity="0.28"/>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="bg-${spec.id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="55%" stop-color="${c2}"/>
      <stop offset="100%" stop-color="#09090b"/>
    </linearGradient>
    <radialGradient id="glow-${spec.id}" cx="0.35" cy="0.3" r="0.7">
      <stop offset="0%" stop-color="${c3}" stop-opacity="0.4"/>
      <stop offset="100%" stop-color="${c3}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="600" height="600" fill="url(#bg-${spec.id})"/>
  <rect width="600" height="600" fill="url(#glow-${spec.id})"/>
  ${artLayer}
  <rect x="36" y="36" width="128" height="32" rx="16" fill="#000000" fill-opacity="0.45"/>
  <text x="100" y="57" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="14" font-weight="700" fill="#ffffff" letter-spacing="1.2">${escapeXml(spec.genre.toUpperCase())}</text>
  <text x="38" y="520" font-family="system-ui,-apple-system,sans-serif" font-size="34" font-weight="800" fill="#ffffff">${escapeXml(spec.title)}</text>
  <text x="38" y="558" font-family="system-ui,-apple-system,sans-serif" font-size="22" font-weight="500" fill="#e5e7eb" fill-opacity="0.85">${escapeXml(spec.artist)}</text>
</svg>`;
  fs.writeFileSync(path.join(COVER_DIR, `${spec.id}.svg`), svg);
}

const PLAYLIST_COVERS = [
  { id: 'pl-daily-mix', title: 'Daily Mix 1', sub: 'Kaito Beats, Sora Takahashi', c1: '#14532d', c2: '#1DB954', accent: '#bbf7d0' },
  { id: 'pl-night-drive', title: 'Night Drive', sub: 'Synthwave & Future Garage', c1: '#4c1d95', c2: '#be185d', accent: '#fbcfe8' },
  { id: 'pl-deep-focus', title: 'Deep Focus', sub: 'Ambient & Neo-Classical', c1: '#0c4a6e', c2: '#0f766e', accent: '#99f6e4' },
  { id: 'pl-lofi-study', title: 'Lo-Fi Beats', sub: 'Chill study & coding flows', c1: '#312e81', c2: '#7c2d12', accent: '#fde68a' },
];

for (const pl of PLAYLIST_COVERS) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="g-${pl.id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${pl.c1}"/>
      <stop offset="100%" stop-color="${pl.c2}"/>
    </linearGradient>
  </defs>
  <rect width="600" height="600" fill="url(#g-${pl.id})"/>
  <circle cx="480" cy="130" r="190" fill="${pl.accent}" fill-opacity="0.14"/>
  <circle cx="140" cy="480" r="220" fill="#000000" fill-opacity="0.22"/>
  <rect x="44" y="44" width="40" height="40" rx="20" fill="#000000" fill-opacity="0.45"/>
  <circle cx="64" cy="64" r="10" fill="#1DB954"/>
  <text x="44" y="340" font-family="system-ui,-apple-system,sans-serif" font-size="68" font-weight="900" fill="#ffffff" letter-spacing="-2">${escapeXml(pl.title)}</text>
  <text x="44" y="395" font-family="system-ui,-apple-system,sans-serif" font-size="24" font-weight="500" fill="#ffffff" fill-opacity="0.85">${escapeXml(pl.sub)}</text>
</svg>`;
  fs.writeFileSync(path.join(COVER_DIR, `${pl.id}.svg`), svg);
}

if (process.argv.includes('--covers-only')) {
  for (const spec of TRACK_SPECS) {
    generateCoverSvg(spec);
  }
  console.log('Regenerated SVG covers:', TRACK_SPECS.length + PLAYLIST_COVERS.length);
  process.exit(0);
}

console.log('Generating 10 royalty-free studio audio tracks & covers...');
const manifest = TRACK_SPECS.map((spec, idx) => {
  const size = synthesizeTrack(spec, idx);
  generateCoverSvg(spec);
  return {
    id: spec.id,
    title: spec.title,
    artist: spec.artist,
    album: spec.album,
    genre: spec.genre,
    duration: spec.durationSec,
    audioUrl: `/audio/${spec.id}.m4a`,
    coverUrl: `/covers/${spec.id}.svg`,
    accentColor: spec.colors[1],
    fileSize: size,
  };
});

fs.writeFileSync(
  path.join(ROOT, 'src', 'data', 'generatedManifest.json'),
  JSON.stringify(manifest, null, 2)
);
console.log('Done generating tracks:', manifest.length);
