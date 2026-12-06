const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const PITCH_LOW = 48;
const PITCH_HIGH = 71;
const STEPS = 16;
const INTERVALS = [-2, -1, 0, 1, 2, 3, 5];
const TRANSITIONS = [
  [.05, .15, .10, .25, .20, .15, .10],
  [.10, .10, .20, .25, .20, .10, .05],
  [.05, .15, .25, .25, .15, .10, .05],
  [.05, .10, .20, .10, .25, .20, .10],
  [.05, .10, .15, .20, .20, .20, .10],
  [.10, .10, .15, .15, .20, .15, .15],
  [.15, .15, .15, .20, .15, .10, .10],
];
const SCALE_MAP = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10],
  majorPentatonic: [0, 2, 4, 7, 9], minorPentatonic: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};
const KEY_MAP = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const BLACK_KEYS = new Set([1, 3, 6, 8, 10]);
const SVG_NS = 'http://www.w3.org/2000/svg';

function svgElement(name, attributes = {}) {
  const element = document.createElementNS(SVG_NS, name);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
  return element;
}

function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
function midiName(midi) { return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`; }

export function initMelodyMatrix(options = {}) {
  const $ = (id) => document.getElementById(id);
  const melodyRoot = $('melodyPianoRoll');
  if (!melodyRoot) return null;
  let notes = [
    { step: 0, midi: 60 }, { step: 2, midi: 63 }, { step: 4, midi: 67 },
    { step: 6, midi: 65 }, { step: 8, midi: 62 }, { step: 12, midi: 60 },
  ];
  let activeTab = 'piano';
  let playhead = -1;
  let playing = false;
  const weights = { pitch: .30, rhythm: .25, contour: .20, harmony: .25 };
  const constraints = { range: true, leap: true, cadence: true, scale: true, motif: false };

  function settings() {
    const selected = options.getSettings?.() || {};
    const key = KEY_MAP[selected.key] !== undefined ? selected.key : ($('keySelect')?.value || 'C');
    const scale = SCALE_MAP[selected.scale] ? selected.scale : ($('scaleSelect')?.value || 'minor');
    return { key, root: KEY_MAP[key] ?? 0, scale, steps: SCALE_MAP[scale] || SCALE_MAP.minor };
  }

  function noteAt(step) { return notes.find((note) => note.step === step); }
  function scalePitchClass(midi, info = settings()) { return ((midi - 60 - info.root) % 12 + 12) % 12; }
  function chordTones(step, info = settings()) {
    const majorLike = ['major', 'majorPentatonic', 'mixolydian'].includes(info.scale);
    const degreeCycle = majorLike ? [0, 4, 5, 3] : [0, 5, 2, 6];
    const degree = degreeCycle[Math.floor(step / 4) % degreeCycle.length] % info.steps.length;
    return [0, 2, 4].map((offset) => (info.steps[(degree + offset) % info.steps.length] + info.root) % 12);
  }

  function updateReadout() {
    const info = settings();
    $('melodyKeyReadout').textContent = info.key;
    $('melodyScaleReadout').textContent = t(`matrix.creator.scales.${info.scale}`);
    $('melodyNoteCount').textContent = t('melody.noteCount', { count: notes.length });
  }

  function renderRoll() {
    melodyRoot.replaceChildren();
    for (let midi = PITCH_HIGH; midi >= PITCH_LOW; midi -= 1) {
      const label = document.createElement('span');
      label.className = `melody-pitch-label${BLACK_KEYS.has(midi % 12) ? ' black' : ''}${midi % 12 === settings().root ? ' root' : ''}`;
      label.textContent = midiName(midi);
      melodyRoot.appendChild(label);
      for (let step = 0; step < STEPS; step += 1) {
        const button = document.createElement('button');
        const active = notes.some((note) => note.step === step && note.midi === midi);
        button.type = 'button';
        button.className = `melody-cell${step % 4 === 0 ? ' bar-start' : step % 2 === 0 ? ' beat' : ''}${active ? ' active' : ''}${step === playhead ? ' playhead' : ''}`;
        button.dataset.step = String(step);
        button.dataset.midi = String(midi);
        button.setAttribute('role', 'gridcell');
        button.setAttribute('aria-pressed', String(active));
        button.setAttribute('aria-label', t('melody.cellLabel', { note: midiName(midi), step: step + 1 }));
        button.addEventListener('click', () => toggleNote(step, midi));
        melodyRoot.appendChild(button);
      }
    }
  }

  function renderRhythm() {
    const root = $('melodyRhythmStrip');
    root.replaceChildren();
    for (let step = 0; step < STEPS; step += 1) {
      const button = document.createElement('button');
      const active = Boolean(noteAt(step));
      button.type = 'button';
      button.className = `melody-rhythm-cell${step % 4 === 0 ? ' bar-start' : ''}${active ? ' on' : ''}${step === playhead ? ' playhead' : ''}`;
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', t('melody.rhythmStep', { step: step + 1, active: active ? t('melody.on') : t('melody.off') }));
      button.addEventListener('click', () => toggleRhythmStep(step));
      root.appendChild(button);
    }
    const onsets = notes.map((note) => note.step).sort((a, b) => a - b);
    const weak = onsets.filter((step) => step % 4 !== 0).length;
    const ioi = onsets.length > 1 ? onsets.slice(1).reduce((sum, step, index) => sum + step - onsets[index], 0) / (onsets.length - 1) : 0;
    $('melodyDensity').textContent = `${Math.round(onsets.length / STEPS * 100)}%`;
    $('melodySyncopation').textContent = (onsets.length ? weak / onsets.length : 0).toFixed(2);
    $('melodyIoi').textContent = ioi.toFixed(1);
  }

  function renderContour() {
    const svg = $('melodyContourSvg');
    svg.replaceChildren();
    for (let i = 0; i <= 8; i += 1) svg.appendChild(svgElement('line', { x1: 0, x2: 800, y1: i * 35, y2: i * 35, class: 'melody-chart-grid' }));
    for (let i = 0; i <= STEPS; i += 1) svg.appendChild(svgElement('line', { x1: i * 50, x2: i * 50, y1: 0, y2: 280, class: i % 4 === 0 ? 'melody-chart-bar' : 'melody-chart-grid' }));
    if (!notes.length) {
      const empty = svgElement('text', { x: 400, y: 145, 'text-anchor': 'middle', class: 'melody-chart-empty' });
      empty.textContent = t('melody.emptyContour');
      svg.appendChild(empty);
      updateContourStats([], []);
      return;
    }
    const ordered = [...notes].sort((a, b) => a.step - b.step);
    const low = Math.min(...ordered.map((note) => note.midi));
    const high = Math.max(...ordered.map((note) => note.midi));
    const span = Math.max(1, high - low);
    const points = ordered.map((note) => ({ x: 25 + note.step * 50, y: 250 - ((note.midi - low) / span) * 210 }));
    const path = svgElement('polyline', { points: points.map((point) => `${point.x},${point.y}`).join(' '), class: 'melody-contour-line' });
    svg.appendChild(path);
    points.forEach((point) => svg.appendChild(svgElement('circle', { cx: point.x, cy: point.y, r: 5, class: 'melody-contour-point' })));
    const intervals = ordered.slice(1).map((note, index) => note.midi - ordered[index].midi);
    updateContourStats(ordered, intervals);
  }

  function updateContourStats(ordered, intervals) {
    const turns = intervals.slice(1).filter((value, index) => Math.sign(value) && Math.sign(intervals[index]) && Math.sign(value) !== Math.sign(intervals[index])).length;
    const average = intervals.length ? intervals.reduce((sum, value) => sum + Math.abs(value), 0) / intervals.length : 0;
    const range = ordered.length ? Math.max(...ordered.map((note) => note.midi)) - Math.min(...ordered.map((note) => note.midi)) : 0;
    const peakIndex = ordered.length > 1 ? ordered.indexOf(ordered.reduce((best, note) => note.midi > best.midi ? note : best, ordered[0])) : 0;
    const peakProgress = ordered.length > 1 ? peakIndex / (ordered.length - 1) : .5;
    $('melodyDirectionChanges').textContent = String(turns);
    $('melodyAverageInterval').textContent = `${average.toFixed(1)} st`;
    $('melodyMaxLeap').textContent = `${Math.max(0, ...intervals.map(Math.abs))} st`;
    $('melodyPitchRange').textContent = `${range} st`;
    $('melodyArchScore').textContent = (ordered.length > 2 ? 1 - Math.abs(peakProgress - .5) * 2 : 0).toFixed(2);
  }

  function renderIntervals() {
    const root = $('melodyIntervalMatrix');
    root.replaceChildren();
    const blank = document.createElement('span');
    blank.className = 'melody-interval-label';
    root.appendChild(blank);
    INTERVALS.forEach((interval) => {
      const label = document.createElement('span');
      label.className = 'melody-interval-label';
      label.textContent = interval > 0 ? `+${interval}` : String(interval);
      root.appendChild(label);
    });
    TRANSITIONS.forEach((row, rowIndex) => {
      const label = document.createElement('span');
      label.className = 'melody-interval-label row-label';
      label.textContent = INTERVALS[rowIndex] > 0 ? `+${INTERVALS[rowIndex]}` : String(INTERVALS[rowIndex]);
      root.appendChild(label);
      row.forEach((probability, columnIndex) => {
        const cell = document.createElement('span');
        cell.className = 'melody-heat-cell';
        cell.style.setProperty('--heat', `${Math.round((.16 + probability * 1.2) * 100)}%`);
        cell.textContent = probability.toFixed(2);
        cell.title = t('melody.transitionTitle', { from: INTERVALS[rowIndex], to: INTERVALS[columnIndex], probability: probability.toFixed(2) });
        root.appendChild(cell);
      });
    });
    const ordered = [...notes].sort((a, b) => a.step - b.step);
    const intervals = ordered.slice(1).map((note, index) => note.midi - ordered[index].midi);
    $('melodyIntervalSequence').textContent = intervals.length ? intervals.map((value) => value > 0 ? `+${value}` : String(value)).join(' → ') : '—';
  }

  function updateAnalysis() {
    const info = settings();
    const insideScale = notes.filter((note) => info.steps.includes(scalePitchClass(note.midi, info))).length;
    const chordFit = notes.filter((note) => chordTones(note.step, info).includes((note.midi - 60 + 120) % 12)).length;
    const scalePercent = notes.length ? Math.round(insideScale / notes.length * 100) : 0;
    const chordPercent = notes.length ? Math.round(chordFit / notes.length * 100) : 0;
    $('melodyScaleFit').textContent = notes.length ? `${insideScale}/${notes.length}` : '—';
    $('melodyScalePercent').textContent = `${scalePercent}%`;
    $('melodyScaleBar').style.width = `${scalePercent}%`;
    $('melodyChordFit').textContent = notes.length ? `${chordFit}/${notes.length}` : '—';
    $('melodyChordPercent').textContent = `${chordPercent}%`;
    $('melodyChordBar').style.width = `${chordPercent}%`;
    const ordered = [...notes].sort((a, b) => a.step - b.step);
    const intervals = ordered.slice(1).map((note, index) => note.midi - ordered[index].midi);
    const avg = intervals.length ? intervals.reduce((sum, value) => sum + Math.abs(value), 0) / intervals.length : 0;
    const coherence = notes.length > 1 ? Math.round(clamp((1 - avg / 12) * 100, 0, 100)) : 0;
    $('melodyCoherence').textContent = notes.length ? String(coherence) : '—';
    $('melodyCoherencePercent').textContent = `${coherence}%`;
    $('melodyCoherenceBar').style.width = `${coherence}%`;
  }

  function render() {
    updateReadout();
    renderRoll();
    renderRhythm();
    renderContour();
    renderIntervals();
    updateAnalysis();
  }

  function notifyChange() { options.onChange?.(notes.map((note) => ({ ...note }))); }
  function commit(nextNotes) {
    const used = new Set();
    notes = nextNotes.filter((note) => Number.isInteger(note.step) && note.step >= 0 && note.step < STEPS
      && Number.isInteger(note.midi) && note.midi >= PITCH_LOW && note.midi <= PITCH_HIGH)
      .sort((a, b) => a.step - b.step)
      .filter((note) => { if (used.has(note.step)) return false; used.add(note.step); return true; });
    render();
    notifyChange();
  }

  function nearestScalePitch(midi) {
    const info = settings();
    let best = clamp(Math.round(midi), PITCH_LOW, PITCH_HIGH);
    let distance = Infinity;
    for (let candidate = PITCH_LOW; candidate <= PITCH_HIGH; candidate += 1) {
      if (!info.steps.includes(scalePitchClass(candidate, info))) continue;
      const currentDistance = Math.abs(candidate - midi);
      if (currentDistance < distance) { best = candidate; distance = currentDistance; }
    }
    return best;
  }

  function toggleNote(step, midi) {
    const existing = noteAt(step);
    if (existing?.midi === midi) commit(notes.filter((note) => note.step !== step));
    else commit([...notes.filter((note) => note.step !== step), { step, midi }]);
  }

  function toggleRhythmStep(step) {
    if (noteAt(step)) commit(notes.filter((note) => note.step !== step));
    else {
      const previous = [...notes].filter((note) => note.step < step).sort((a, b) => b.step - a.step)[0];
      commit([...notes, { step, midi: nearestScalePitch(previous?.midi ?? (60 + settings().root)) }]);
    }
  }

  function chooseWeighted(candidates) {
    const total = candidates.reduce((sum, item) => sum + item.score, 0);
    if (!total) return candidates[0];
    let cursor = Math.random() * total;
    for (const candidate of candidates) { cursor -= candidate.score; if (cursor <= 0) return candidate; }
    return candidates[candidates.length - 1];
  }

  function generate(mode = 'matrix') {
    const info = settings();
    const mask = Array(STEPS).fill(false);
    if (mode === 'arch') { for (let step = 0; step < STEPS; step += 2) mask[step] = true; }
    else if (mode === 'walk') { for (let step = 0; step < STEPS; step += 1) mask[step] = Math.random() < .72 || step % 4 === 0; }
    else { for (let step = 0; step < STEPS; step += 1) mask[step] = step % 4 === 0 || Math.random() < .34; }
    mask[0] = true;
    if (constraints.motif) {
      for (let step = 8; step < STEPS; step += 1) mask[step] = mask[step - 8];
      if (constraints.cadence) { mask[7] = true; mask[15] = true; }
    } else if (constraints.cadence) mask[15] = true;
    const generated = [];
    let current = nearestScalePitch(60 + info.root);
    let lastInterval = 0;
    for (let step = 0; step < STEPS; step += 1) {
      if (!mask[step]) continue;
      if (constraints.motif && step >= 8) {
        const source = generated.find((note) => note.step === step - 8);
        if (source) { generated.push({ step, midi: source.midi }); current = source.midi; continue; }
      }
      const progress = step / (STEPS - 1);
      const target = mode === 'walk' ? .5 + (Math.random() - .5) * .45 : 1 - Math.abs(progress - .52) * 1.85;
      const fromIndex = Math.max(0, INTERVALS.indexOf(lastInterval));
      const candidates = INTERVALS.map((interval, index) => {
        const midi = current + interval;
        if (midi < PITCH_LOW || midi > PITCH_HIGH) return { midi, interval, score: 0 };
        const onScale = info.steps.includes(scalePitchClass(midi, info));
        const chordHit = chordTones(step, info).includes((midi - 60 + 120) % 12);
        const height = (midi - PITCH_LOW) / (PITCH_HIGH - PITCH_LOW);
        const contourFit = Math.max(.08, 1 - Math.abs(height - target));
        let score = Math.pow(TRANSITIONS[fromIndex][index] + .01, weights.pitch)
          * Math.pow(step % 4 === 0 ? 1.15 : .95, weights.rhythm)
          * Math.pow(contourFit, weights.contour)
          * Math.pow(chordHit ? 1.8 : .68, weights.harmony);
        if (constraints.scale && !onScale) score *= .14;
        if (constraints.range && (midi < 54 || midi > 69)) score *= .42;
        if (constraints.leap && Math.abs(interval) > 3) score *= .42;
        if (constraints.cadence && step === 15) score *= [0, 7].includes(scalePitchClass(midi, info)) ? 2.4 : .12;
        return { midi, interval, score };
      }).filter((candidate) => candidate.score > 0);
      const selected = chooseWeighted(candidates);
      if (!selected) continue;
      generated.push({ step, midi: selected.midi });
      current = selected.midi;
      lastInterval = selected.interval;
    }
    commit(generated);
    $('melodyStatus').textContent = t('melody.generated', { count: generated.length, mode: t(`melody.mode.${mode}`) });
  }

  function setTab(tab) {
    activeTab = tab;
    document.querySelectorAll('[data-melody-tab]').forEach((button) => {
      const selected = button.dataset.melodyTab === tab;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    document.querySelectorAll('[data-melody-panel]').forEach((panel) => { panel.hidden = panel.dataset.melodyPanel !== tab; });
    const activePanel = document.querySelector(`[data-melody-panel="${tab}"]`);
    const activeButton = document.querySelector(`[data-melody-tab="${tab}"]`);
    if (activePanel && activeButton) activePanel.setAttribute('aria-labelledby', activeButton.id);
  }

  function setPlayhead(step) {
    playhead = step;
    document.querySelectorAll('.melody-cell,.melody-rhythm-cell').forEach((cell) => cell.classList.toggle('playhead', Number(cell.dataset.step) === step));
  }

  function setPlaying(value) {
    playing = Boolean(value);
    const button = $('melodyPlayButton');
    $('melodyPlayLabel').textContent = t(playing ? 'melody.pauseGroove' : 'melody.playGroove');
    button.setAttribute('aria-pressed', String(playing));
  }

  function setNotes(value) {
    const safe = Array.isArray(value) ? value : [];
    commit(safe.map((note) => ({ step: Number(note?.step), midi: Number(note?.midi) })));
  }

  function audit() {
    const cells = melodyRoot.querySelectorAll('.melody-cell');
    const validNotes = notes.every((note) => Number.isInteger(note.step) && note.step >= 0 && note.step < STEPS && Number.isInteger(note.midi) && note.midi >= PITCH_LOW && note.midi <= PITCH_HIGH);
    const validTransitions = TRANSITIONS.length === INTERVALS.length && TRANSITIONS.every((row) => row.length === INTERVALS.length && Math.abs(row.reduce((sum, value) => sum + value, 0) - 1) < .001);
    return [
      { name: t('melody.auditGrid'), passed: cells.length === STEPS * (PITCH_HIGH - PITCH_LOW + 1) },
      { name: t('melody.auditNotes'), passed: validNotes && new Set(notes.map((note) => note.step)).size === notes.length },
      { name: t('melody.auditScales'), passed: Object.values(SCALE_MAP).every((scale) => scale[0] === 0 && scale.every((note) => Number.isInteger(note) && note >= 0 && note < 12)) },
      { name: t('melody.auditTransitions'), passed: validTransitions },
    ];
  }

  const tabButtons = Array.from(document.querySelectorAll('[data-melody-tab]'));
  tabButtons.forEach((button) => {
    const tab = button.dataset.melodyTab;
    button.id = `melodyTab${tab[0].toUpperCase()}${tab.slice(1)}`;
    button.addEventListener('click', () => setTab(tab));
    button.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = tabButtons.indexOf(button);
      const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? tabButtons.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabButtons.length) % tabButtons.length;
      tabButtons[nextIndex].focus();
      setTab(tabButtons[nextIndex].dataset.melodyTab);
    });
  });
  $('melodyGenerateButton').addEventListener('click', () => generate('matrix'));
  $('melodyArchButton').addEventListener('click', () => generate('arch'));
  $('melodyWalkButton').addEventListener('click', () => generate('walk'));
  $('melodyClearButton').addEventListener('click', () => { commit([]); $('melodyStatus').textContent = t('melody.cleared'); });
  $('melodyPlayButton').addEventListener('click', () => options.onPlay?.());
  $('melodyStopButton').addEventListener('click', () => options.onStop?.());
  $('melodyMidiButton').addEventListener('click', () => options.onExportMidi?.());
  ['keySelect', 'scaleSelect'].forEach((id) => $(id)?.addEventListener('change', render));
  Object.keys(weights).forEach((name) => {
    const slider = $(`melodyWeight${name[0].toUpperCase()}${name.slice(1)}`);
    const output = $(`melodyWeight${name[0].toUpperCase()}${name.slice(1)}Value`);
    slider.addEventListener('input', () => { weights[name] = Number(slider.value); output.textContent = Number(slider.value).toFixed(2); });
  });
  document.querySelectorAll('[data-melody-constraint]').forEach((button) => button.addEventListener('click', () => {
    const key = button.dataset.melodyConstraint;
    constraints[key] = !constraints[key];
    button.classList.toggle('on', constraints[key]);
    button.setAttribute('aria-pressed', String(constraints[key]));
  }));

  $('melodyStatus').textContent = t('melody.ready');
  setPlaying(false);
  setTab(activeTab);
  render();
  return { getNotes: () => notes.map((note) => ({ ...note })), setNotes, setPlayhead, setPlaying, audit, generate };
}
