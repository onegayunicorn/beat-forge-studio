const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const MUSIC_MODEL_ID = '4a0f215a-db56-421d-918d-b32d50abf566';

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  majorPentatonic: [0, 2, 4, 7, 9],
  minorPentatonic: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};

const TEMPLATES = {
  fourOnFloor: {
    label: 'matrix.creator.templates.fourOnFloor',
    pattern: { kick: [0, 4, 8, 12], snare: [4, 12], hat: [2, 6, 10, 14], bass: [0, 3, 4, 7, 8, 11, 12, 15] },
  },
  boomBap: {
    label: 'matrix.creator.templates.boomBap',
    pattern: { kick: [0, 7, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], bass: [0, 3, 6, 8, 11, 14] },
  },
  trap: {
    label: 'matrix.creator.templates.trap',
    pattern: { kick: [0, 6, 10, 14], snare: [4, 12], hat: [0, 1, 2, 4, 6, 7, 8, 10, 12, 14, 15], bass: [0, 3, 7, 10, 14] },
  },
  breakbeat: {
    label: 'matrix.creator.templates.breakbeat',
    pattern: { kick: [0, 3, 7, 10, 14], snare: [4, 11], hat: [2, 4, 6, 10, 12, 14], bass: [0, 3, 6, 9, 12, 15] },
  },
  reggaeton: {
    label: 'matrix.creator.templates.reggaeton',
    pattern: { kick: [0, 3, 6, 8, 11, 14], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], bass: [0, 3, 6, 8, 11, 14] },
  },
  halfTime: {
    label: 'matrix.creator.templates.halfTime',
    pattern: { kick: [0, 10], snare: [8], hat: [0, 2, 4, 6, 8, 10, 12, 14], bass: [0, 5, 8, 13] },
  },
};

const copyPattern = (pattern) => Object.fromEntries(
  Object.entries(pattern).map(([track, steps]) => [track, [...steps]]),
);

function parseYouTubeId(input) {
  const value = String(input || '').trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(value)) return value;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    let id = '';
    if (host === 'youtu.be') id = url.pathname.split('/').filter(Boolean)[0] || '';
    else if (['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
      id = url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/)?.[1] || '';
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : '';
  } catch (error) {
    return '';
  }
}

function chooseTemplate(prompt, selected) {
  const value = String(prompt || '').toLowerCase();
  const rules = [
    ['trap', 'trap'], ['drill', 'trap'], ['house', 'fourOnFloor'], ['four on the floor', 'fourOnFloor'],
    ['breakbeat', 'breakbeat'], ['break beat', 'breakbeat'], ['reggaeton', 'reggaeton'],
    ['dembow', 'reggaeton'], ['half-time', 'halfTime'], ['halftime', 'halfTime'],
    ['boom bap', 'boomBap'], ['boombap', 'boomBap'], ['hip hop', 'boomBap'], ['hip-hop', 'boomBap'],
  ];
  return rules.find(([needle]) => value.includes(needle))?.[1] || (TEMPLATES[selected] ? selected : 'boomBap');
}

export function initMatrixStudio(options = {}) {
  const $ = (id) => document.getElementById(id);
  if (!$('keySelect')) return;
  let currentAsset = null;
  let voices = [];

  function updateSettings() {
    options.onSettingsChange?.({ key: $('keySelect').value || 'C', scale: $('scaleSelect').value || 'minor' });
  }

  function showMessage(id, key, values) {
    const element = $(id);
    if (element) element.textContent = t(key, values);
  }

  function applyTemplate(templateId, promptMode = false) {
    const selected = TEMPLATES[templateId] ? templateId : 'boomBap';
    $('beatTemplate').value = selected;
    const pattern = copyPattern(TEMPLATES[selected].pattern);
    options.onPatternChange?.(pattern);
    showMessage('patternStatus', promptMode ? 'matrix.creator.patternCreated' : 'matrix.creator.templateApplied', {
      template: t(TEMPLATES[selected].label),
    });
    options.showToast?.(t(promptMode ? 'matrix.creator.patternCreated' : 'matrix.creator.templateApplied', {
      template: t(TEMPLATES[selected].label),
    }));
  }

  $('keySelect').addEventListener('change', updateSettings);
  $('scaleSelect').addEventListener('change', updateSettings);
  $('applyTemplateButton').addEventListener('click', () => applyTemplate($('beatTemplate').value));
  $('localCreateButton').addEventListener('click', () => {
    const selected = chooseTemplate($('patternPrompt').value, $('beatTemplate').value);
    applyTemplate(selected, true);
  });
  updateSettings();

  $('youtubeLoadForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const id = parseYouTubeId($('youtubeUrl').value);
    if (!id) {
      showMessage('youtubeStatus', 'matrix.creator.youtubeInvalid');
      return;
    }
    const frame = $('youtubeFrame');
    frame.src = `https://www.youtube-nocookie.com/embed/${id}`;
    $('youtubePlayerShell').hidden = false;
    showMessage('youtubeStatus', 'matrix.creator.youtubeLoaded');
  });

  $('youtubeSearchForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const query = $('youtubeSearchQuery').value.trim();
    if (!query) {
      showMessage('youtubeStatus', 'matrix.creator.youtubeSearchEmpty');
      return;
    }
    const link = $('youtubeSearchFallback');
    link.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    link.hidden = false;
    link.click();
    showMessage('youtubeStatus', 'matrix.creator.youtubeSearchReady');
  });

  async function loadVoices() {
    const select = $('voiceSelect');
    const refresh = $('refreshVoicesButton');
    refresh.disabled = true;
    showMessage('voiceStatus', 'matrix.creator.voicesLoading');
    try {
      if (!window.miniappsAI?.tts?.listVoices) throw new Error('Voice service unavailable');
      const result = await window.miniappsAI.tts.listVoices({ page: 1, itemsPerPage: 40, timeoutMs: 20000 });
      voices = Array.isArray(result.voices) ? result.voices : [];
      select.replaceChildren();
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = t('matrix.creator.chooseVoice');
      select.appendChild(placeholder);
      voices.forEach((voice) => {
        if (!voice?.id || !voice?.name) return;
        const option = document.createElement('option');
        option.value = voice.id;
        option.textContent = `${voice.name}${voice.language ? ` · ${voice.language}` : ''}`;
        select.appendChild(option);
      });
      if (select.options.length > 1) select.selectedIndex = 1;
      showMessage('voiceStatus', voices.length ? 'matrix.creator.voicesReady' : 'matrix.creator.voicesEmpty', { count: voices.length });
    } catch (error) {
      voices = [];
      showMessage('voiceStatus', 'matrix.creator.voiceError');
    } finally {
      refresh.disabled = false;
    }
  }

  $('refreshVoicesButton').addEventListener('click', loadVoices);
  $('speakButton').addEventListener('click', async () => {
    const text = $('voiceText').value.trim();
    if (!text) {
      showMessage('voiceStatus', 'matrix.creator.voiceTextEmpty');
      return;
    }
    if (text.length > 1200) {
      showMessage('voiceStatus', 'matrix.creator.voiceTextLong');
      return;
    }
    if (!voices.length || !$('voiceSelect').value) {
      showMessage('voiceStatus', 'matrix.creator.chooseVoiceFirst');
      return;
    }
    $('speakButton').disabled = true;
    showMessage('voiceStatus', 'matrix.creator.speaking');
    try {
      await window.miniappsAI.tts.speak({ text, voiceId: $('voiceSelect').value, timeoutMs: 30000 });
      showMessage('voiceStatus', 'matrix.creator.voiceStarted');
    } catch (error) {
      showMessage('voiceStatus', 'matrix.creator.voiceError');
    } finally {
      $('speakButton').disabled = false;
    }
  });

  $('stopVoiceButton').addEventListener('click', async () => {
    try {
      if (!window.miniappsAI?.tts?.stop) throw new Error('Voice service unavailable');
      await window.miniappsAI.tts.stop();
      showMessage('voiceStatus', 'matrix.creator.voiceStopped');
    } catch (error) {
      showMessage('voiceStatus', 'matrix.creator.voiceError');
    }
  });

  function updateCost() {
    const duration = Number($('aiDuration').value) || 10;
    const credits = Math.round((2 * duration) / 5);
    showMessage('aiCost', 'matrix.creator.creditEstimate', { credits, duration });
  }

  $('aiDuration').addEventListener('change', updateCost);
  updateCost();

  $('generateAiButton').addEventListener('click', async () => {
    const prompt = $('aiPrompt').value.trim();
    if (!prompt) {
      showMessage('aiStatus', 'matrix.creator.promptRequired');
      return;
    }
    if (!window.miniappsAI?.callStructured || !window.miniappsAI?.extractMediaAssets) {
      showMessage('aiStatus', 'matrix.creator.aiUnavailable');
      return;
    }
    const button = $('generateAiButton');
    const duration = Number($('aiDuration').value) || 10;
    const settings = { key: $('keySelect').value, scale: $('scaleSelect').value };
    const template = TEMPLATES[$('beatTemplate').value] || TEMPLATES.boomBap;
    const tempo = options.getTempo?.() || 112;
    const tags = `${prompt}, ${t(template.label)}, ${settings.key} ${t(`matrix.creator.scales.${settings.scale}`)}, ${tempo} BPM, ${t('matrix.creator.instrumentalTag')}`;
    const lyrics = $('aiLyrics').value.trim() || '[instrumental]';
    button.disabled = true;
    $('aiAudioPlayer').hidden = true;
    $('aiDownloadButton').hidden = true;
    showMessage('aiStatus', 'matrix.creator.generating');
    try {
      const result = await window.miniappsAI.callStructured({
        modelId: MUSIC_MODEL_ID,
        input: { tags, lyrics, duration, number_of_steps: 27 },
        timeoutMs: 120000,
        outputMediaPersistence: 'temporary',
      });
      const assets = window.miniappsAI.extractMediaAssets(result, { kind: 'audio' });
      const asset = assets.find((item) => item?.publicUrl);
      if (!asset) throw new Error('No audio returned');
      currentAsset = asset;
      $('aiAudioPlayer').src = asset.publicUrl;
      $('aiAudioPlayer').hidden = false;
      $('aiAudioPlayer').load();
      $('aiDownloadButton').hidden = false;
      options.onGeneratedAsset?.(asset);
      showMessage('aiStatus', 'matrix.creator.generated');
    } catch (error) {
      currentAsset = null;
      options.onGeneratedAsset?.(null);
      showMessage('aiStatus', 'matrix.creator.aiError');
    } finally {
      button.disabled = false;
    }
  });

  async function downloadGeneratedAudio(asset) {
    if (!asset?.publicUrl) {
      showMessage('aiStatus', 'matrix.creator.noGeneratedAudio');
      return;
    }
    const extension = asset.mimeType?.includes('mpeg') ? 'mp3' : 'wav';
    try {
      const response = await fetch(asset.publicUrl);
      if (!response.ok) throw new Error('Audio download failed');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `music-matrix-creation.${extension}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (error) {
      const link = document.createElement('a');
      link.href = asset.publicUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.click();
      showMessage('aiStatus', 'matrix.creator.downloadFallback');
    }
  }

  $('aiDownloadButton').addEventListener('click', () => downloadGeneratedAudio(currentAsset));

  async function runAudit() {
    const results = [];
    const add = (name, passed) => results.push({ name: t(name), passed: Boolean(passed) });
    add('matrix.creator.auditTemplates', Object.keys(TEMPLATES).length >= 6 && Object.values(TEMPLATES).every(({ pattern }) =>
      ['kick', 'snare', 'hat', 'bass'].every((track) => Array.isArray(pattern[track]) && pattern[track].every((step) => Number.isInteger(step) && step >= 0 && step < 16)),
    ));
    add('matrix.creator.auditScales', Object.values(SCALES).every((notes) => notes[0] === 0 && notes.every((note) => Number.isInteger(note) && note >= 0 && note < 12)));
    add('matrix.creator.auditYoutube', parseYouTubeId('https://youtu.be/dQw4w9WgXcQ') === 'dQw4w9WgXcQ' && !parseYouTubeId('https://youtube.com.evil.test/embed/dQw4w9WgXcQ'));
    add('matrix.creator.auditAiSdk', Boolean(window.miniappsAI?.callStructured && window.miniappsAI?.extractMediaAssets));
    add('matrix.creator.auditTtsSdk', Boolean(window.miniappsAI?.tts?.speak && window.miniappsAI?.tts?.listVoices && window.miniappsAI?.tts?.stop));
    const tokenField = $('githubToken');
    const disconnectButton = $('githubDisconnectButton');
    const publisherBusy = $('publisherPanel')?.getAttribute('aria-busy') === 'true';
    const authorized = Boolean(disconnectButton && !disconnectButton.hidden);
    add('matrix.creator.auditPublisherGate', tokenField?.type === 'password' && tokenField?.autocomplete === 'off'
      && Boolean($('githubConnectButton'))
      && $('githubPushButton')?.disabled === (!authorized || publisherBusy)
      && $('githubPagesButton')?.disabled === (!authorized || publisherBusy));
    const profileLinks = Array.from(document.querySelectorAll('.github-brand-row a[href]'));
    add('matrix.creator.auditGithubBrand', profileLinks.length >= 2 && profileLinks.every((link) => {
      const url = new URL(link.href);
      return url.origin === 'https://github.com' && url.pathname === '/onegayunicorn'
        && link.target === '_blank' && link.rel.includes('noopener') && link.rel.includes('noreferrer');
    }));
    let manifestValid = false;
    try {
      const response = await fetch(new URL('./manifest.webmanifest', import.meta.url), { cache: 'no-store' });
      const manifest = await response.json();
      manifestValid = response.ok && manifest.name === 'Beat Forge Studio'
        && manifest.display === 'standalone' && manifest.icons?.some((icon) => icon.src === './app-icon.svg');
    } catch (error) {
      manifestValid = false;
    }
    add('matrix.creator.auditPwaManifest', manifestValid && Boolean($('pwaInstallButton')));
    let workerValid = false;
    try {
      const response = await fetch(new URL('./service-worker.js', import.meta.url), { cache: 'no-store' });
      const source = await response.text();
      workerValid = response.ok && source.includes("self.addEventListener('fetch'") && source.includes('caches.open(CACHE_NAME)');
    } catch (error) {
      workerValid = false;
    }
    add('matrix.creator.auditPwaWorker', workerValid);
    try {
      const core = await options.runCoreAudit?.();
      (Array.isArray(core) ? core : []).forEach((item) => results.push({ name: item.name, passed: item.passed }));
    } catch (error) {
      add('matrix.creator.auditCoreFailure', false);
    }
    const root = $('studioAuditResults');
    root.replaceChildren();
    let passed = 0;
    results.forEach((result) => {
      if (result.passed) passed += 1;
      const row = document.createElement('li');
      const label = document.createElement('span');
      const status = document.createElement('strong');
      label.textContent = result.name;
      status.textContent = result.passed ? t('matrix.creator.auditPass') : t('matrix.creator.auditFail');
      status.className = result.passed ? 'audit-pass' : 'audit-fail';
      row.append(label, status);
      root.appendChild(row);
    });
    showMessage('studioAuditStatus', passed === results.length ? 'matrix.creator.auditSummaryPass' : 'matrix.creator.auditSummaryFail', {
      passed,
      total: results.length,
    });
    console.log('Music Matrix Studio audit', `${passed}/${results.length}`, results.map(({ name, passed: ok }) => ({ name, passed: ok })));
  }

  $('runStudioAuditButton').addEventListener('click', runAudit);
  loadVoices();
  window.setTimeout(runAudit, 250);
}
