import { initMatrixStudio } from './matrix-studio.js';
import { initDeploymentStudio, initStandaloneI18n } from './deployment-studio.js';
import { initAdultStudio } from './adult-studio.js';
import { initMelodyMatrix } from './melody-matrix.js';
import { initPageNavigation } from './page-navigation.js';
import { initVoiceStudio } from './voice-studio.js';

const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;

const TRACKS = [
  { id: 'kick', key: 'tracks.kick', color: '#c7f36b', steps: [0, 4, 8, 10, 12] },
  { id: 'snare', key: 'tracks.snare', color: '#ff806d', steps: [4, 12] },
  { id: 'hat', key: 'tracks.hat', color: '#7dd8d2', steps: [0, 2, 4, 6, 8, 10, 12, 14] },
  { id: 'bass', key: 'tracks.bass', color: '#c69cff', steps: [0, 3, 6, 8, 11, 14] },
];

const PADS = [
  { id: 'kick', key: 'pads.kick', note: 'C1', keyCode: 'a' },
  { id: 'snare', key: 'pads.snare', note: 'D1', keyCode: 's' },
  { id: 'hat', key: 'pads.hat', note: 'F#1', keyCode: 'd' },
  { id: 'bass', key: 'pads.bass', note: 'A0', keyCode: 'f' },
  { id: 'clap', key: 'pads.clap', note: 'E1', keyCode: 'g' },
  { id: 'rim', key: 'pads.rim', note: 'G1', keyCode: 'h' },
  { id: 'tom', key: 'pads.tom', note: 'C2', keyCode: 'j' },
  { id: 'zap', key: 'pads.zap', note: 'D2', keyCode: 'k' },
];

const KIT_TONES = {
  neon: { kick: 54, bass: 92, hat: 0.32 },
  dust: { kick: 47, bass: 78, hat: 0.22 },
  pulse: { kick: 65, bass: 116, hat: 0.42 },
};

const KEY_OFFSETS = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const SCALE_STEPS = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  majorPentatonic: [0, 2, 4, 7, 9],
  minorPentatonic: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};

let state = {
  pattern: Object.fromEntries(TRACKS.map((track) => [track.id, [...track.steps]])),
  playing: false,
  currentStep: -1,
  kit: 'neon',
  swing: 54,
  padHits: 0,
  levels: { kick: 82, snare: 68, hat: 54, bass: 63, master: 78 },
  saved: [],
  mix: { a: 'neonSoul', b: 'clubRap' },
  media: [],
  music: { key: 'C', scale: 'minor' },
  melody: [],
  generatedAudio: null,
};

let audio = null;
let scheduler = null;
let meterAnimation = null;
let toastTimer = null;
let adultStudio = null;
let melodyStudio = null;
let pageNavigation = null;
let voiceStudio = null;

function $(id) { return document.getElementById(id); }
function clonePattern(pattern) { return Object.fromEntries(Object.entries(pattern).map(([key, value]) => [key, [...value]])); }
function getTempo() { return Math.max(60, Math.min(180, Number($('tempo').value) || 112)); }
function getBassPitch(step = 0) {
  const scale = SCALE_STEPS[state.music.scale] || SCALE_STEPS.minor;
  const degrees = [0, 2, 4, 1, 4, 3, 2, 1];
  const degree = degrees[Math.floor(step / 2) % degrees.length] % scale.length;
  return 36 + (KEY_OFFSETS[state.music.key] ?? 0) + scale[degree];
}
function midiFrequency(note) { return 440 * (2 ** ((note - 69) / 12)); }
function bassFrequency(step = 0) {
  const kit = KIT_TONES[state.kit] || KIT_TONES.neon;
  return midiFrequency(getBassPitch(step)) * (kit.bass / KIT_TONES.neon.bass);
}
function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2200);
}

function renderTimeline() {
  const timeline = $('timeline');
  timeline.replaceChildren();
  for (let i = 0; i < 16; i += 1) {
    const label = document.createElement('span');
    label.textContent = String(i + 1).padStart(2, '0');
    timeline.appendChild(label);
  }
}

function renderSequencer() {
  const root = $('sequencer');
  root.replaceChildren();
  TRACKS.forEach((track) => {
    const row = document.createElement('div');
    row.className = 'step-row';
    row.setAttribute('role', 'row');
    const label = document.createElement('div');
    label.className = 'row-label';
    label.style.setProperty('--row-color', track.color);
    const swatch = document.createElement('i');
    swatch.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.textContent = t(track.key);
    label.append(swatch, name);
    row.appendChild(label);
    for (let step = 0; step < 16; step += 1) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'step';
      button.dataset.track = track.id;
      button.dataset.step = String(step);
      button.setAttribute('role', 'gridcell');
      button.setAttribute('aria-label', `${t(track.key)} ${t('sequencer.step')} ${step + 1}`);
      button.setAttribute('aria-pressed', String(state.pattern[track.id].includes(step)));
      if (state.pattern[track.id].includes(step)) button.classList.add('active');
      if (step % 4 === 0) button.classList.add('beat');
      button.addEventListener('click', () => toggleStep(track.id, step));
      row.appendChild(button);
    }
    root.appendChild(row);
  });
  updateCurrentStep(state.currentStep);
}

function updateCurrentStep(step) {
  document.querySelectorAll('.step.current').forEach((item) => item.classList.remove('current'));
  if (step >= 0) document.querySelectorAll(`.step[data-step="${step}"]`).forEach((item) => item.classList.add('current'));
  $('stepReadout').textContent = `${String(Math.max(0, step + 1)).padStart(2, '0')} / 16`;
  melodyStudio?.setPlayhead(step);
}

function toggleStep(trackId, step) {
  const steps = state.pattern[trackId];
  const index = steps.indexOf(step);
  if (index >= 0) steps.splice(index, 1); else steps.push(step);
  steps.sort((a, b) => a - b);
  renderSequencer();
  ensureAudio().then(() => playSound(trackId, audio.context.currentTime)).catch(() => showToast(t('errors.audio')));
}

function renderPads() {
  const root = $('pads');
  root.replaceChildren();
  PADS.forEach((pad) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pad';
    button.dataset.pad = pad.id;
    button.setAttribute('aria-label', `${t(pad.key)} ${t('pads.trigger')}`);
    const top = document.createElement('span');
    top.className = 'pad-top';
    const name = document.createElement('span');
    name.className = 'pad-name';
    name.textContent = t(pad.key);
    const key = document.createElement('span');
    key.className = 'pad-key';
    key.textContent = pad.keyCode.toUpperCase();
    top.append(name, key);
    const note = document.createElement('span');
    note.className = 'pad-note';
    note.textContent = pad.note;
    button.append(top, note);
    button.addEventListener('pointerdown', () => triggerPad(pad));
    root.appendChild(button);
  });
}

function updatePadCount() { $('padCount').textContent = `${state.padHits} / 8`; }
function triggerPad(pad) {
  ensureAudio().then(() => playSound(pad.id, audio.context.currentTime)).catch(() => showToast(t('errors.audio')));
  state.padHits = (state.padHits + 1) % 9;
  updatePadCount();
  const element = document.querySelector(`[data-pad="${pad.id}"]`);
  if (element) {
    element.classList.add('hit');
    window.setTimeout(() => element.classList.remove('hit'), 130);
  }
}

function createNoiseBuffer(context) {
  const buffer = context.createBuffer(1, context.sampleRate * 0.5, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function startMeter() {
  if (!meterAnimation) drawWaveform();
}

async function ensureAudio() {
  if (audio) {
    if (audio.context.state === 'suspended') await audio.context.resume();
    return audio;
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error('Audio unavailable');
  const context = new AudioContextClass();
  const master = context.createGain();
  const analyser = context.createAnalyser();
  analyser.fftSize = 256;
  master.gain.value = state.levels.master / 100;
  master.connect(analyser);
  analyser.connect(context.destination);
  audio = { context, master, analyser, noise: createNoiseBuffer(context) };
  $('audioStatus').classList.remove('offline');
  startMeter();
  return audio;
}

function level(trackId) { return (state.levels[trackId] ?? 70) / 100; }
function playSound(type, when, frequencyOverride) {
  if (!audio) return;
  const { context, master, noise } = audio;
  const kit = KIT_TONES[state.kit] || KIT_TONES.neon;
  const gain = context.createGain();
  gain.connect(master);
  gain.gain.setValueAtTime(type === 'melody' ? Math.max(.02, level('bass') * .24) : Math.max(.01, level(type)), when);
  if (type === 'kick' || type === 'bass' || type === 'tom' || type === 'melody') {
    const osc = context.createOscillator();
    osc.type = type === 'bass' ? 'sawtooth' : type === 'melody' ? 'triangle' : 'sine';
    const start = type === 'kick' ? kit.kick : type === 'bass' ? (frequencyOverride || bassFrequency()) : type === 'melody' ? (frequencyOverride || 440) : 140;
    const end = type === 'kick' ? 36 : type === 'bass' ? kit.bass / 2 : type === 'melody' ? start : 70;
    osc.frequency.setValueAtTime(start, when);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), when + (type === 'tom' ? .18 : type === 'melody' ? .02 : .28));
    const noteDuration = type === 'melody' ? .22 : type === 'bass' ? .32 : .4;
    gain.gain.exponentialRampToValueAtTime(.001, when + noteDuration);
    osc.connect(gain); osc.start(when); osc.stop(when + noteDuration + .02);
  } else if (type === 'zap') {
    const osc = context.createOscillator();
    osc.type = 'square'; osc.frequency.setValueAtTime(880, when); osc.frequency.exponentialRampToValueAtTime(120, when + .12);
    gain.gain.exponentialRampToValueAtTime(.001, when + .14);
    osc.connect(gain); osc.start(when); osc.stop(when + .16);
  } else {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    source.buffer = noise; filter.type = type === 'hat' ? 'highpass' : 'bandpass'; filter.frequency.value = type === 'hat' ? 6500 : 1800;
    gain.gain.setValueAtTime(type === 'hat' ? KIT_TONES[state.kit].hat : level(type), when);
    gain.gain.exponentialRampToValueAtTime(.001, when + (type === 'hat' ? .055 : .16));
    source.connect(filter); filter.connect(gain); source.start(when); source.stop(when + .2);
  }
}

function scheduleStep(step, when) {
  TRACKS.forEach((track) => { if (state.pattern[track.id].includes(step)) playSound(track.id, when, track.id === 'bass' ? bassFrequency(step) : undefined); });
  const melodyNote = state.melody.find((note) => note.step === step);
  if (melodyNote) playSound('melody', when, midiFrequency(melodyNote.midi));
  window.setTimeout(() => { if (state.playing) { state.currentStep = step; updateCurrentStep(step); } }, Math.max(0, (when - audio.context.currentTime) * 1000));
}
function schedulerTick() {
  if (!audio || !state.playing) return;
  const stepDuration = 60 / getTempo() / 4;
  while (state.nextNoteTime < audio.context.currentTime + .1) {
    state.currentStep = (state.currentStep + 1) % 16;
    const swingOffset = state.currentStep % 2 ? (state.swing - 50) / 1000 : 0;
    scheduleStep(state.currentStep, state.nextNoteTime + swingOffset);
    state.nextNoteTime += stepDuration;
  }
}

async function togglePlayback() {
  try {
    await ensureAudio();
    if (state.playing) stopPlayback();
    else {
      state.playing = true; state.currentStep = -1; state.nextNoteTime = audio.context.currentTime + .05;
      scheduler = window.setInterval(schedulerTick, 25);
      $('playButton').classList.add('playing'); $('playButton').setAttribute('aria-pressed', 'true');
      $('playLabel').textContent = t('controls.pause');
      melodyStudio?.setPlaying(true);
    }
  } catch (error) { $('audioStatus').classList.add('offline'); showToast(t('errors.audio')); }
}
function stopPlayback() {
  state.playing = false;
  if (scheduler) window.clearInterval(scheduler);
  scheduler = null; state.currentStep = -1; updateCurrentStep(-1);
  $('playButton').classList.remove('playing'); $('playButton').setAttribute('aria-pressed', 'false'); $('playLabel').textContent = t('controls.play');
  melodyStudio?.setPlaying(false);
}

function randomizePattern() {
  TRACKS.forEach((track, trackIndex) => {
    state.pattern[track.id] = [];
    for (let step = 0; step < 16; step += 1) {
      const chance = trackIndex === 0 ? .32 : trackIndex === 1 ? .16 : trackIndex === 2 ? .52 : .25;
      if (Math.random() < chance) state.pattern[track.id].push(step);
    }
  });
  renderSequencer(); showToast(t('messages.randomized'));
}
function loadDemo() {
  state.pattern = Object.fromEntries(TRACKS.map((track) => [track.id, [...track.steps]]));
  state.kit = 'neon'; $('kitSelect').value = state.kit; renderSequencer(); showToast(t('messages.demo'));
}

const MIX_PROFILES = [
  { id: 'neonSoul', name: 'matrix.artist.neonSoul', hint: 'matrix.artist.neonSoulHint', color: '#c7f36b', steps: { kick: [0, 6, 8, 12], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], bass: [0, 3, 8, 11] } },
  { id: 'clubRap', name: 'matrix.artist.clubRap', hint: 'matrix.artist.clubRapHint', color: '#ff806d', steps: { kick: [0, 3, 8, 10, 14], snare: [4, 12], hat: [0, 1, 2, 4, 6, 8, 9, 10, 12, 14], bass: [0, 4, 7, 10, 14] } },
  { id: 'dustyFunk', name: 'matrix.artist.dustyFunk', hint: 'matrix.artist.dustyFunkHint', color: '#c69cff', steps: { kick: [0, 5, 8, 13], snare: [4, 12], hat: [0, 3, 6, 8, 11, 14], bass: [0, 2, 6, 8, 10, 14] } },
  { id: 'futurePop', name: 'matrix.artist.futurePop', hint: 'matrix.artist.futurePopHint', color: '#7dd8d2', steps: { kick: [0, 4, 8, 12], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], bass: [0, 4, 8, 12] } },
];

function getMixProfile(id) { return MIX_PROFILES.find((item) => item.id === id) || MIX_PROFILES[0]; }
function formatBytes(bytes) { if (bytes < 1024) return `${bytes} B`; if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`; return `${(bytes / 1024 / 1024).toFixed(1)} MB`; }
function updateMixReadout() {
  const a = getMixProfile(state.mix.a); const b = getMixProfile(state.mix.b); const aWeight = Number($('mixA').value); const bWeight = 100 - aWeight;
  $('mixA').value = String(aWeight); $('mixB').value = String(bWeight); $('mixAValue').textContent = `${aWeight}%`; $('mixBValue').textContent = `${bWeight}%`; $('mixRatio').textContent = `${aWeight} / ${bWeight}`;
  $('mixResult').textContent = `${t(a.name)} × ${t(b.name)}`; $('mixDescription').textContent = t('matrix.mixDescription', { first: t(a.name), second: t(b.name) });
  document.querySelectorAll('.mix-option').forEach((card) => { card.classList.toggle('selected', card.dataset.mix === state.mix.a || card.dataset.mix === state.mix.b); });
}
function renderMixCards() {
  const root = $('mixCards'); root.replaceChildren();
  MIX_PROFILES.forEach((profile) => {
    const card = document.createElement('article'); card.className = 'mix-option'; card.dataset.mix = profile.id;
    const top = document.createElement('div'); top.className = 'mix-option-top';
    const title = document.createElement('strong'); title.textContent = t(profile.name);
    const dot = document.createElement('i'); dot.className = 'mix-dot'; dot.style.setProperty('--mix-color', profile.color); dot.setAttribute('aria-hidden', 'true'); top.append(title, dot);
    const hint = document.createElement('small'); hint.textContent = t(profile.hint);
    const actions = document.createElement('div'); actions.className = 'media-actions';
    [['a', 'matrix.chooseA'], ['b', 'matrix.chooseB']].forEach(([slot, key]) => { const button = document.createElement('button'); button.type = 'button'; button.textContent = t(key); button.addEventListener('click', () => { state.mix[slot] = profile.id; updateMixReadout(); }); actions.appendChild(button); });
    card.append(top, hint, actions); root.appendChild(card);
  });
  updateMixReadout();
}
function applyMix() {
  const a = getMixProfile(state.mix.a); const b = getMixProfile(state.mix.b); const wa = Number($('mixA').value) / 100; const wb = 1 - wa;
  TRACKS.forEach((track) => {
    const setA = new Set(a.steps[track.id] || []); const setB = new Set(b.steps[track.id] || []); const steps = [];
    for (let step = 0; step < 16; step += 1) { const score = (setA.has(step) ? wa : 0) + (setB.has(step) ? wb : 0); if (score >= .5 || (score >= .35 && (step + track.id.length) % 5 === 0)) steps.push(step); }
    state.pattern[track.id] = steps;
  });
  renderSequencer(); showToast(t('matrix.mixApplied', { name: `${t(a.name)} × ${t(b.name)}` }));
}
function downloadBlob(name, data, type) { const blob = data instanceof Blob ? data : new Blob([data], { type }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = name; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1200); }
function setExportStatus(message, tone = '') { const status = $('exportStatus'); status.textContent = message; status.className = `export-status${tone ? ` ${tone}` : ''}`; }
function sessionData() { return { name: 'Beat Forge session', version: 2, exportedAt: new Date().toISOString(), tempo: getTempo(), kit: state.kit, swing: state.swing, key: state.music.key, scale: state.music.scale, levels: { ...state.levels }, mix: { ...state.mix }, pattern: clonePattern(state.pattern), melody: state.melody.map((note) => ({ ...note })) }; }
function exportPattern() { downloadBlob('beat-forge-pattern.json', JSON.stringify(sessionData(), null, 2), 'application/json'); setExportStatus(t('matrix.exported', { name: 'Pattern JSON' }), 'success'); }
function encodeVarLen(value) { let buffer = value & 0x7f; const output = []; while ((value >>= 7)) { buffer <<= 8; buffer |= (value & 0x7f) | 0x80; } while (true) { output.push(buffer & 0xff); if (buffer & 0x80) buffer >>= 8; else break; } return output; }
function buildMidi() {
  const ticksPerBeat = 480; const events = [{ tick: 0, order: 0, bytes: [0xff, 0x51, 0x03, ...[(60000000 / getTempo()) >> 16, (60000000 / getTempo()) >> 8, 60000000 / getTempo()].map((byte) => byte & 0xff)] }]; const pitches = { kick: 36, snare: 38, hat: 42, bass: 45 };
  TRACKS.forEach((track, channel) => state.pattern[track.id].forEach((step) => { const tick = step * 120; const length = track.id === 'hat' ? 65 : 105; const pitch = track.id === 'bass' ? getBassPitch(step) : pitches[track.id]; events.push({ tick, order: 2, bytes: [0x90 | channel, pitch, Math.round(82 * level(track.id))] }); events.push({ tick: tick + length, order: 1, bytes: [0x80 | channel, pitch, 0] }); }));
  state.melody.forEach(({ step, midi }) => { const tick = step * 120; const length = 105; events.push({ tick, order: 2, bytes: [0x94, midi, Math.round(90 * level('bass'))] }); events.push({ tick: tick + length, order: 1, bytes: [0x84, midi, 0] }); });
  events.sort((a, b) => a.tick - b.tick || a.order - b.order); const body = []; let previous = 0; events.forEach((event) => { body.push(...encodeVarLen(Math.max(0, event.tick - previous)), ...event.bytes); previous = event.tick; }); body.push(...encodeVarLen(0), 0xff, 0x2f, 0x00);
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0]; const chunk = [0x4d, 0x54, 0x72, 0x6b, (body.length >>> 24) & 0xff, (body.length >>> 16) & 0xff, (body.length >>> 8) & 0xff, body.length & 0xff]; return new Uint8Array([...header, ...chunk, ...body]);
}
function writeAscii(view, offset, value) { for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i)); }
function audioBufferToWav(buffer) { const channels = Math.min(2, buffer.numberOfChannels); const frames = buffer.length; const bytes = new ArrayBuffer(44 + frames * channels * 2); const view = new DataView(bytes); writeAscii(view, 0, 'RIFF'); view.setUint32(4, 36 + frames * channels * 2, true); writeAscii(view, 8, 'WAVE'); writeAscii(view, 12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true); view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * channels * 2, true); view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true); writeAscii(view, 36, 'data'); view.setUint32(40, frames * channels * 2, true); let offset = 44; for (let i = 0; i < frames; i += 1) for (let channel = 0; channel < channels; channel += 1) { const sample = Math.max(-1, Math.min(1, buffer.getChannelData(channel)[i])); view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true); offset += 2; } return new Blob([bytes], { type: 'audio/wav' }); }
async function renderWav() { const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!Offline) throw new Error('Offline audio unavailable'); const sampleRate = 44100; const stepDuration = 60 / getTempo() / 4; const duration = 16 * stepDuration + .65; const context = new Offline(2, Math.ceil(duration * sampleRate), sampleRate); const master = context.createGain(); master.gain.value = state.levels.master / 100 * .52; master.connect(context.destination); const noise = context.createBuffer(1, sampleRate, sampleRate); const noiseData = noise.getChannelData(0); for (let i = 0; i < noiseData.length; i += 1) noiseData[i] = Math.random() * 2 - 1;
  TRACKS.forEach((track) => state.pattern[track.id].forEach((step) => { const when = step * stepDuration; const gain = context.createGain(); gain.connect(master); const amount = Math.max(.01, level(track.id)); if (track.id === 'kick' || track.id === 'bass') { const oscillator = context.createOscillator(); oscillator.type = track.id === 'bass' ? 'sawtooth' : 'sine'; const start = track.id === 'kick' ? (KIT_TONES[state.kit] || KIT_TONES.neon).kick : bassFrequency(step); oscillator.frequency.setValueAtTime(start, when); oscillator.frequency.exponentialRampToValueAtTime(track.id === 'kick' ? 38 : start / 2, when + .25); gain.gain.setValueAtTime(amount, when); gain.gain.exponentialRampToValueAtTime(.001, when + .34); oscillator.connect(gain); oscillator.start(when); oscillator.stop(when + .36); } else { const source = context.createBufferSource(); const filter = context.createBiquadFilter(); source.buffer = noise; filter.type = track.id === 'hat' ? 'highpass' : 'bandpass'; filter.frequency.value = track.id === 'hat' ? 6800 : 1800; gain.gain.setValueAtTime(track.id === 'hat' ? .23 : amount, when); gain.gain.exponentialRampToValueAtTime(.001, when + (track.id === 'hat' ? .06 : .16)); source.connect(filter); filter.connect(gain); source.start(when); source.stop(when + .2); } }));
  state.melody.forEach((note) => {
    const when = note.step * stepDuration;
    const oscillator = context.createOscillator(); const gain = context.createGain();
    const duration = Math.max(.14, stepDuration * 1.55);
    oscillator.type = 'triangle'; oscillator.frequency.setValueAtTime(midiFrequency(note.midi), when);
    gain.gain.setValueAtTime(Math.max(.02, level('bass') * .24), when);
    gain.gain.exponentialRampToValueAtTime(.001, when + duration);
    oscillator.connect(gain); gain.connect(master); oscillator.start(when); oscillator.stop(when + duration + .02);
  });
  return audioBufferToWav(await context.startRendering()); }
async function exportWav() { setExportStatus(t('matrix.exporting', { name: 'WAV preview' })); try { downloadBlob('beat-forge-preview.wav', await renderWav()); setExportStatus(t('matrix.exported', { name: 'WAV preview' }), 'success'); } catch (error) { setExportStatus(t('matrix.errors.wav'), 'error'); } }
function renderMediaList() { const root = $('mediaList'); root.replaceChildren(); $('mediaCount').textContent = `${state.media.length} ${t('matrix.media.audio').replace('AUDIO', 'FILES')}`; if (!state.media.length) { const empty = document.createElement('div'); empty.className = 'media-empty'; empty.textContent = t('matrix.media.empty'); root.appendChild(empty); return; } state.media.forEach((item) => { const row = document.createElement('article'); row.className = 'media-item'; const preview = item.kind === 'video' ? document.createElement('video') : document.createElement('audio'); preview.className = item.kind === 'video' ? 'media-thumb' : 'media-thumb'; preview.src = item.url; preview.controls = true; preview.preload = 'metadata'; const info = document.createElement('div'); info.className = 'media-info'; const name = document.createElement('strong'); name.textContent = item.name; const meta = document.createElement('small'); meta.textContent = `${item.kind === 'video' ? t('matrix.media.video') : t('matrix.media.audio')} · ${formatBytes(item.size)}`; info.append(name, meta); const actions = document.createElement('div'); actions.className = 'media-actions'; const download = document.createElement('button'); download.type = 'button'; download.textContent = t('matrix.media.download'); download.addEventListener('click', () => { downloadBlob(item.name, item.file); showToast(t('matrix.media.downloaded', { name: item.name })); }); const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-media'; remove.textContent = t('matrix.media.remove'); remove.addEventListener('click', () => { URL.revokeObjectURL(item.url); state.media = state.media.filter((media) => media.id !== item.id); renderMediaList(); }); actions.append(download, remove); row.append(preview, info, actions); root.appendChild(row); }); }
function addMediaFiles(fileList) { Array.from(fileList).forEach((file) => { const valid = file.type === 'audio/mpeg' || file.type === 'audio/mp3' || file.type === 'video/mp4' || /\.(mp3|mp4)$/i.test(file.name); if (!valid) { showToast(t('matrix.media.unsupported')); return; } if (file.size > 50 * 1024 * 1024) { showToast(t('matrix.media.tooLarge')); return; } const item = { id: `${file.name}-${file.lastModified}-${Math.random()}`, name: file.name, size: file.size, type: file.type, kind: file.type === 'video/mp4' || /\.mp4$/i.test(file.name) ? 'video' : 'audio', file, url: URL.createObjectURL(file) }; state.media.push(item); showToast(t('matrix.media.added', { name: file.name })); }); renderMediaList(); }
function bindMatrixLab() { renderMixCards(); $('mixA').addEventListener('input', (event) => { $('mixB').value = String(100 - Number(event.target.value)); updateMixReadout(); }); $('mixB').addEventListener('input', (event) => { $('mixA').value = String(100 - Number(event.target.value)); updateMixReadout(); }); $('applyMixButton').addEventListener('click', applyMix); $('mediaInput').addEventListener('change', (event) => { addMediaFiles(event.target.files); event.target.value = ''; }); const drop = $('dropZone'); ['dragenter', 'dragover'].forEach((eventName) => drop.addEventListener(eventName, (event) => { event.preventDefault(); drop.classList.add('dragover'); })); ['dragleave', 'drop'].forEach((eventName) => drop.addEventListener(eventName, (event) => { event.preventDefault(); drop.classList.remove('dragover'); })); drop.addEventListener('drop', (event) => addMediaFiles(event.dataTransfer.files)); $('downloadPatternButton').addEventListener('click', exportPattern); $('downloadMidiButton').addEventListener('click', () => { try { downloadBlob('beat-forge-loop.mid', buildMidi(), 'audio/midi'); setExportStatus(t('matrix.exported', { name: 'MIDI loop' }), 'success'); } catch (error) { setExportStatus(t('matrix.errors.midi'), 'error'); } }); $('downloadWavButton').addEventListener('click', exportWav); $('downloadAllButton').addEventListener('click', async () => { setExportStatus(t('matrix.exporting', { name: 'all session content' })); try { exportPattern(); downloadBlob('beat-forge-loop.mid', buildMidi(), 'audio/midi'); downloadBlob('beat-forge-preview.wav', await renderWav()); state.media.forEach((item) => downloadBlob(item.name, item.file)); if (state.generatedAudio?.publicUrl) { try { const response = await fetch(state.generatedAudio.publicUrl); if (!response.ok) throw new Error('Audio download failed'); const extension = state.generatedAudio.mimeType?.includes('mpeg') ? 'mp3' : 'wav'; downloadBlob(`music-matrix-creation.${extension}`, await response.blob()); } catch (error) { const link = document.createElement('a'); link.href = state.generatedAudio.publicUrl; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.click(); } } setExportStatus(t('matrix.exported', { name: 'all session content' }), 'success'); } catch (error) { setExportStatus(t('matrix.errors.zip'), 'error'); } }); }

async function savePattern() {
  const saved = { id: Date.now(), name: `${t('library.pattern')} ${String(state.saved.length + 1).padStart(2, '0')}`, kit: state.kit, tempo: getTempo(), key: state.music.key, scale: state.music.scale, pattern: clonePattern(state.pattern), melody: state.melody.map((note) => ({ ...note })) };
  state.saved = [saved, ...state.saved].slice(0, 6);
  try { await miniappsAI.storage.setItem('beatForgePatterns', JSON.stringify(state.saved)); renderLibrary(); showToast(t('messages.saved')); }
  catch (error) { showToast(t('errors.save')); }
}
async function loadSaved() {
  try {
    const raw = await miniappsAI.storage.getItem('beatForgePatterns');
    if (raw) state.saved = JSON.parse(raw);
    else {
      state.saved = [{ id: 1, name: t('library.starter'), kit: 'neon', tempo: 112, key: state.music.key, scale: state.music.scale, pattern: clonePattern(state.pattern), melody: state.melody.map((note) => ({ ...note })) }];
      await miniappsAI.storage.setItem('beatForgePatterns', JSON.stringify(state.saved));
    }
  } catch (error) { state.saved = []; showToast(t('errors.load')); }
  renderLibrary();
}
function renderLibrary() {
  const root = $('savedPatterns'); root.replaceChildren();
  if (!state.saved.length) { const empty = document.createElement('span'); empty.className = 'empty-library'; empty.textContent = t('library.empty'); root.appendChild(empty); return; }
  state.saved.forEach((item) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'saved-card';
    const name = document.createElement('span'); name.textContent = item.name;
    const meta = document.createElement('small'); meta.textContent = `${item.tempo} BPM`;
    button.append(name, meta); button.addEventListener('click', () => { state.pattern = clonePattern(item.pattern); state.kit = item.kit || 'neon'; state.music = { key: KEY_OFFSETS[item.key] !== undefined ? item.key : 'C', scale: SCALE_STEPS[item.scale] ? item.scale : 'minor' }; $('tempo').value = item.tempo || 112; $('kitSelect').value = state.kit; $('keySelect').value = state.music.key; $('scaleSelect').value = state.music.scale; renderSequencer(); melodyStudio?.setNotes(item.melody || []); showToast(t('messages.loaded')); });
    root.appendChild(button);
  });
}

function bindMixer() {
  ['kick', 'snare', 'hat', 'bass', 'master'].forEach((id) => {
    const input = $(`${id}Level`); const output = $(`${id}Value`);
    input.addEventListener('input', () => { state.levels[id] = Number(input.value); output.textContent = `${input.value}%`; if (id === 'master' && audio) audio.master.gain.value = Number(input.value) / 100; });
  });
  $('swing').addEventListener('input', (event) => { state.swing = Number(event.target.value); $('swingValue').textContent = `${state.swing}%`; });
  $('tempo').addEventListener('change', (event) => { event.target.value = getTempo(); });
  $('kitSelect').addEventListener('change', (event) => { state.kit = event.target.value; showToast(t('messages.kitChanged')); });
}

function drawWaveform() {
  const canvas = $('waveform'); const ctx = canvas.getContext('2d'); const width = canvas.width; const height = canvas.height;
  ctx.clearRect(0, 0, width, height); ctx.strokeStyle = '#282f28'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, height / 2); ctx.lineTo(width, height / 2); ctx.stroke();
  ctx.strokeStyle = '#c7f36b'; ctx.lineWidth = 2; ctx.beginPath();
  if (audio) { const data = new Uint8Array(audio.analyser.fftSize); audio.analyser.getByteTimeDomainData(data); for (let x = 0; x < width; x += 2) { const value = data[Math.floor(x / width * data.length)] / 128 - 1; const y = height / 2 + value * 28; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } }
  else { for (let x = 0; x < width; x += 2) { const y = height / 2 + Math.sin(x * .05) * 5 + Math.sin(x * .013) * 8; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } }
  ctx.stroke(); meterAnimation = window.requestAnimationFrame(drawWaveform);
}
function handleKeys(event) { if (event.target.matches('input,select')) return; if (event.code === 'Space') { event.preventDefault(); togglePlayback(); return; } const pad = PADS.find((item) => item.keyCode === event.key.toLowerCase()); if (pad) triggerPad(pad); }

function initMelodyEditor() {
  melodyStudio = initMelodyMatrix({
    getSettings: () => state.music,
    onChange: (notes) => { state.melody = notes; },
    onPlay: togglePlayback,
    onStop: stopPlayback,
    onExportMidi: () => {
      try {
        downloadBlob('beat-forge-melody.mid', buildMidi(), 'audio/midi');
        setExportStatus(t('matrix.exported', { name: 'MIDI loop' }), 'success');
      } catch (error) { setExportStatus(t('matrix.errors.midi'), 'error'); }
    },
  });
  if (melodyStudio) state.melody = melodyStudio.getNotes();
}

function initMatrixCreator() {
  initMatrixStudio({
    onSettingsChange: (music) => { state.music = music; },
    onPatternChange: (pattern) => { state.pattern = clonePattern(pattern); renderSequencer(); },
    onGeneratedAsset: (asset) => { state.generatedAudio = asset; },
    getTempo,
    showToast,
    runCoreAudit: async () => {
      const validPattern = TRACKS.every((track) => Array.isArray(state.pattern[track.id]) && state.pattern[track.id].every((step) => Number.isInteger(step) && step >= 0 && step < 16));
      const midi = buildMidi();
      const validMidi = midi instanceof Uint8Array && midi[0] === 0x4d && midi[1] === 0x54 && midi[2] === 0x68 && midi[3] === 0x64;
      const validMelodyMidi = state.melody.every((note) => midi.some((byte, index) => byte === 0x94 && midi[index + 1] === note.midi));
      const wav = await renderWav();
      const wavHeader = new TextDecoder().decode(await wav.slice(0, 4).arrayBuffer());
      const validWav = wav instanceof Blob && wav.type === 'audio/wav' && wav.size > 44 && wavHeader === 'RIFF';
      const validSettings = KEY_OFFSETS[state.music.key] !== undefined && Boolean(SCALE_STEPS[state.music.scale]);
      return [
        { name: t('matrix.creator.auditPattern'), passed: validPattern },
        { name: t('matrix.creator.auditMidi'), passed: validMidi },
        { name: t('matrix.creator.auditWav'), passed: validWav },
        { name: t('matrix.creator.auditSettings'), passed: validSettings },
        { name: t('melody.auditMidi'), passed: validMelodyMidi },
        ...(melodyStudio?.audit?.() || []),
        ...(adultStudio?.audit?.() || []),
        ...(pageNavigation?.audit?.() || []),
        ...(voiceStudio?.audit?.() || []),
      ];
    },
  });
}

async function init() {
  await initStandaloneI18n();
  document.title = t('app.name');
  pageNavigation = initPageNavigation({ t });
  voiceStudio = initVoiceStudio({ t });
  adultStudio = initAdultStudio({ t });
  renderTimeline(); renderSequencer(); renderPads(); bindMixer(); bindMatrixLab(); initMatrixCreator(); initMelodyEditor(); initDeploymentStudio(); loadSaved(); drawWaveform(); updatePadCount();
  $('playButton').addEventListener('click', togglePlayback); $('stopButton').addEventListener('click', stopPlayback); $('clearButton').addEventListener('click', () => { TRACKS.forEach((track) => { state.pattern[track.id] = []; }); renderSequencer(); showToast(t('messages.cleared')); });
  $('randomizeButton').addEventListener('click', randomizePattern); $('demoButton').addEventListener('click', loadDemo); $('saveButton').addEventListener('click', savePattern); document.addEventListener('keydown', handleKeys);
}

document.addEventListener('DOMContentLoaded', init);
