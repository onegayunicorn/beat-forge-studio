const MAX_CLIP_BYTES = 250 * 1024 * 1024;
const SUPPORTED_AUDIO = new Set(['mp3', 'm4a', 'wav', 'ogg', 'oga', 'aac']);
const SUPPORTED_VIDEO = new Set(['mp4', 'm4v', 'webm']);

export function initAdultStudio(options = {}) {
  const t = options.t || ((key) => key);
  const $ = (id) => document.getElementById(id);
  const clips = [];
  const audioPlayer = $('adultAudioPlayer');
  const videoPlayer = $('adultVideoPlayer');
  const players = [audioPlayer, videoPlayer];
  let activePlayer = null;
  let activeClipId = null;
  let queueIds = [];
  let queueIndex = -1;
  let queuePlaying = false;
  let unlocked = false;

  const getClip = (id) => clips.find((clip) => clip.id === id) || null;
  const activeClip = () => getClip(activeClipId);

  function setStatus(id, key, values = {}, tone = '') {
    const element = $(id);
    if (!element) return;
    element.textContent = t(key, values);
    element.className = `tool-status adult-status${tone ? ` ${tone}` : ''}`;
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const minutes = Math.floor(seconds / 60);
    const remainder = Math.floor(seconds % 60).toString().padStart(2, '0');
    return `${minutes}:${remainder}`;
  }

  function isAtLeast18(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const birth = new Date(year, month - 1, day);
    if (birth.getFullYear() !== year || birth.getMonth() !== month - 1 || birth.getDate() !== day) return false;
    const today = new Date();
    let age = today.getFullYear() - year;
    if (today.getMonth() < month - 1 || (today.getMonth() === month - 1 && today.getDate() < day)) age -= 1;
    return age >= 18 && birth <= today;
  }

  function refreshGateButton() {
    $('adultUnlockButton').disabled = !($('adultBirthDate').value && $('adultConfirm').checked);
  }

  function enterAdultArea() {
    const birthDate = $('adultBirthDate').value;
    if (!birthDate || !$('adultConfirm').checked) {
      setStatus('adultGateStatus', 'adult.gate.confirmRequired', {}, 'error');
      return;
    }
    if (!isAtLeast18(birthDate)) {
      $('adultConfirm').checked = false;
      refreshGateButton();
      setStatus('adultGateStatus', 'adult.gate.notAdult', {}, 'error');
      return;
    }
    unlocked = true;
    $('adultBirthDate').value = '';
    $('adultConfirm').checked = false;
    $('adultGate').hidden = true;
    $('adultTools').hidden = false;
    refreshGateButton();
    setStatus('adultAccessStatus', 'adult.gate.unlocked', {}, 'success');
  }

  function stopPlayback(reset = true) {
    queuePlaying = false;
    queueIds = [];
    queueIndex = -1;
    players.forEach((player) => {
      if (!player) return;
      player.pause();
      if (reset) {
        try { player.currentTime = 0; } catch (error) { /* Metadata may not be ready yet. */ }
      }
    });
    updateProgress();
  }

  function clearClipFiles() {
    stopPlayback(true);
    clips.forEach((clip) => URL.revokeObjectURL(clip.url));
    clips.splice(0, clips.length);
    activeClipId = null;
    activePlayer = null;
    players.forEach((player) => {
      if (!player) return;
      player.removeAttribute('src');
      player.load();
      player.hidden = true;
      player.muted = false;
    });
    $('clipVolume').value = '80';
    $('clipSpeed').value = '1';
    $('clipSeek').value = '0';
    $('clipTime').textContent = '0:00 / 0:00';
    renderClipList();
  }

  function lockAdultArea() {
    if (!unlocked) return;
    clearClipFiles();
    $('explicitTrackTitle').value = '';
    $('explicitLyrics').value = '';
    $('contentRating').value = 'explicit';
    $('lyricsCount').textContent = '0 / 5000';
    syncExplicitBadge();
    unlocked = false;
    $('adultTools').hidden = true;
    $('adultGate').hidden = false;
    $('adultBirthDate').value = '';
    $('adultConfirm').checked = false;
    refreshGateButton();
    setStatus('adultGateStatus', 'adult.gate.locked', {}, '');
  }

  function syncExplicitBadge() {
    const key = {
      explicit: 'adult.music.explicitBadge',
      clean: 'adult.music.cleanBadge',
      instrumental: 'adult.music.instrumentalBadge',
    }[$('contentRating').value] || 'adult.music.explicitBadge';
    $('explicitBadge').textContent = t(key);
    $('explicitBadge').classList.toggle('clean', $('contentRating').value !== 'explicit');
  }

  function renderClipList() {
    const list = $('clipQueue');
    list.replaceChildren();
    $('clipEmptyState').hidden = clips.length > 0;
    $('clipCount').textContent = t('adult.clips.count', { count: clips.length });
    $('clipPlayAllButton').disabled = clips.length === 0;
    $('clipClearAllButton').disabled = clips.length === 0;
    ['clipPlayButton', 'clipPauseButton', 'clipStopButton', 'clipPauseAllButton', 'clipStopAllButton', 'clipMuteButton', 'clipVolume', 'clipSpeed', 'clipSeek'].forEach((id) => {
      $(id).disabled = clips.length === 0;
    });
    clips.forEach((clip, index) => {
      const row = document.createElement('li');
      row.className = `clip-row${clip.id === activeClipId ? ' selected' : ''}`;
      const details = document.createElement('div');
      details.className = 'clip-details';
      const name = document.createElement('strong');
      name.textContent = clip.name;
      const meta = document.createElement('small');
      meta.textContent = `${clip.kind === 'video' ? t('adult.clips.videoType') : t('adult.clips.audioType')} · ${formatBytes(clip.size)}`;
      details.append(name, meta);
      const actions = document.createElement('div');
      actions.className = 'clip-row-actions';
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'outline-button clip-play-item';
      play.textContent = t('adult.clips.playItem');
      play.setAttribute('aria-label', t('adult.clips.playNamed', { name: clip.name }));
      play.addEventListener('click', async () => {
        queuePlaying = false;
        queueIds = [];
        queueIndex = -1;
        selectClip(clip);
        await playSelected();
      });
      const download = document.createElement('button');
      download.type = 'button';
      download.className = 'outline-button';
      download.textContent = t('adult.clips.download');
      download.setAttribute('aria-label', t('adult.clips.downloadNamed', { name: clip.name }));
      download.addEventListener('click', () => downloadClip(clip));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'outline-button remove-clip';
      remove.textContent = t('adult.clips.remove');
      remove.setAttribute('aria-label', t('adult.clips.removeNamed', { name: clip.name }));
      remove.addEventListener('click', () => removeClip(clip.id));
      actions.append(play, download, remove);
      row.append(details, actions);
      row.dataset.position = String(index + 1);
      list.appendChild(row);
    });
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  function setPlayerStatus(key, values = {}, tone = '') {
    setStatus('clipStatus', key, values, tone);
  }

  function updateProgress() {
    if (!activePlayer) {
      $('clipSeek').value = '0';
      $('clipTime').textContent = '0:00 / 0:00';
      return;
    }
    const duration = Number.isFinite(activePlayer.duration) ? activePlayer.duration : 0;
    const current = Number.isFinite(activePlayer.currentTime) ? activePlayer.currentTime : 0;
    $('clipSeek').value = duration > 0 ? String(Math.round(current / duration * 1000)) : '0';
    $('clipTime').textContent = `${formatTime(current)} / ${formatTime(duration)}`;
  }

  function selectClip(clip) {
    if (!clip || !unlocked) return;
    if (activePlayer) {
      activePlayer.pause();
      activePlayer.removeAttribute('src');
      activePlayer.load();
    }
    const nextPlayer = clip.kind === 'video' ? videoPlayer : audioPlayer;
    players.forEach((player) => { if (player) player.hidden = player !== nextPlayer; });
    activePlayer = nextPlayer;
    activeClipId = clip.id;
    nextPlayer.src = clip.url;
    nextPlayer.volume = Number($('clipVolume').value) / 100;
    nextPlayer.playbackRate = Number($('clipSpeed').value) || 1;
    nextPlayer.muted = false;
    nextPlayer.load();
    $('clipMuteButton').textContent = t('adult.clips.mute');
    renderClipList();
    updateProgress();
    setPlayerStatus('adult.clips.selected', { name: clip.name });
  }

  async function playSelected() {
    if (!unlocked) return;
    if (!activePlayer && clips.length) selectClip(clips[0]);
    if (!activePlayer || !activeClip()) {
      setPlayerStatus('adult.clips.empty', {}, 'error');
      return;
    }
    try {
      await activePlayer.play();
      setPlayerStatus('adult.clips.playing', { name: activeClip().name }, 'success');
    } catch (error) {
      setPlayerStatus('adult.clips.playError', {}, 'error');
    }
  }

  function pauseSelected() {
    if (!activePlayer) return;
    queuePlaying = false;
    activePlayer.pause();
    setPlayerStatus('adult.clips.paused', { name: activeClip()?.name || '' });
  }

  function stopSelected() {
    if (!activePlayer) return;
    stopPlayback(true);
    setPlayerStatus('adult.clips.stopped', { name: activeClip()?.name || '' });
  }

  async function playAll() {
    if (!clips.length) {
      setPlayerStatus('adult.clips.empty', {}, 'error');
      return;
    }
    queueIds = clips.map((clip) => clip.id);
    queueIndex = 0;
    queuePlaying = true;
    selectClip(clips[0]);
    await playSelected();
  }

  function pauseAll() {
    if (!activePlayer) return;
    queuePlaying = false;
    activePlayer.pause();
    setPlayerStatus('adult.clips.queuePaused');
  }

  function stopAll() {
    stopPlayback(true);
    setPlayerStatus('adult.clips.queueStopped');
  }

  function handleEnded() {
    if (!queuePlaying) {
      setPlayerStatus('adult.clips.ended', { name: activeClip()?.name || '' });
      updateProgress();
      return;
    }
    queueIndex += 1;
    if (queueIndex >= queueIds.length) {
      queuePlaying = false;
      setPlayerStatus('adult.clips.queueComplete', {}, 'success');
      updateProgress();
      return;
    }
    const nextClip = getClip(queueIds[queueIndex]);
    if (!nextClip) {
      handleEnded();
      return;
    }
    selectClip(nextClip);
    void playSelected();
  }

  function downloadClip(clip) {
    const link = document.createElement('a');
    link.href = clip.url;
    link.download = clip.name;
    link.rel = 'noopener';
    link.click();
  }

  function removeClip(id) {
    const index = clips.findIndex((clip) => clip.id === id);
    if (index < 0) return;
    const queuePosition = queueIds.indexOf(id);
    const wasActive = id === activeClipId;
    const [clip] = clips.splice(index, 1);
    URL.revokeObjectURL(clip.url);
    if (wasActive) {
      stopPlayback(true);
      activePlayer = null;
      activeClipId = null;
      players.forEach((player) => {
        player.removeAttribute('src');
        player.load();
        player.hidden = true;
      });
      if (clips.length) selectClip(clips[Math.min(index, clips.length - 1)]);
    } else if (queuePlaying && queuePosition >= 0 && queuePosition < queueIndex) {
      queueIndex -= 1;
    }
    queueIds = queueIds.filter((clipId) => clipId !== id);
    if (!queueIds.length) queuePlaying = false;
    renderClipList();
    updateProgress();
    setPlayerStatus(clips.length ? 'adult.clips.removed' : 'adult.clips.empty');
  }

  function fileKind(file) {
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    const type = file.type.toLowerCase();
    if (SUPPORTED_VIDEO.has(extension) || ['video/mp4', 'video/webm', 'video/x-m4v'].includes(type)) return 'video';
    if (SUPPORTED_AUDIO.has(extension) || ['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/aac'].includes(type)) return 'audio';
    return null;
  }

  function addFiles(fileList) {
    if (!unlocked) return;
    let added = 0;
    Array.from(fileList || []).forEach((file) => {
      const kind = fileKind(file);
      if (!kind) {
        setPlayerStatus('adult.clips.unsupported', {}, 'error');
        return;
      }
      if (file.size > MAX_CLIP_BYTES) {
        setPlayerStatus('adult.clips.tooLarge', {}, 'error');
        return;
      }
      try {
        clips.push({
          id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2)}`,
          name: file.name,
          size: file.size,
          kind,
          file,
          url: URL.createObjectURL(file),
        });
        added += 1;
      } catch (error) {
        setPlayerStatus('adult.clips.addError', {}, 'error');
      }
    });
    renderClipList();
    if (!activeClipId && clips.length) selectClip(clips[0]);
    if (added) setPlayerStatus('adult.clips.added', { count: added }, 'success');
  }

  function downloadExplicitDraft() {
    const title = $('explicitTrackTitle').value.trim() || t('adult.music.untitled');
    const lyrics = $('explicitLyrics').value.trim();
    if (!lyrics && $('contentRating').value !== 'instrumental') {
      setStatus('explicitStatus', 'adult.music.emptyDraft', {}, 'error');
      return;
    }
    const record = {
      title,
      contentLabel: $('contentRating').value,
      lyrics,
      createdAt: new Date().toISOString(),
      note: t('adult.music.exportNote'),
    };
    const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
    const safeTitle = title.normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || 'track-notes';
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeTitle}-notes.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('explicitStatus', 'adult.music.exported', {}, 'success');
  }

  $('adultBirthDate').max = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  })();
  $('clipMuteButton').textContent = t('adult.clips.mute');
  $('adultBirthDate').addEventListener('input', refreshGateButton);
  $('adultConfirm').addEventListener('change', refreshGateButton);
  $('adultUnlockButton').addEventListener('click', enterAdultArea);
  $('lockAdultButton').addEventListener('click', lockAdultArea);
  $('contentRating').addEventListener('change', syncExplicitBadge);
  $('explicitLyrics').addEventListener('input', () => {
    $('lyricsCount').textContent = `${$('explicitLyrics').value.length} / 5000`;
  });
  $('downloadExplicitDraftButton').addEventListener('click', downloadExplicitDraft);
  $('clearExplicitDraftButton').addEventListener('click', () => {
    $('explicitTrackTitle').value = '';
    $('explicitLyrics').value = '';
    $('contentRating').value = 'explicit';
    $('lyricsCount').textContent = '0 / 5000';
    syncExplicitBadge();
    setStatus('explicitStatus', 'adult.music.cleared');
  });
  $('adultMediaInput').addEventListener('change', (event) => {
    addFiles(event.target.files);
    event.target.value = '';
  });
  const dropZone = $('adultDropZone');
  ['dragenter', 'dragover'].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add('dragover');
  }));
  ['dragleave', 'drop'].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove('dragover');
  }));
  dropZone.addEventListener('drop', (event) => addFiles(event.dataTransfer?.files));
  $('clipPlayButton').addEventListener('click', () => { queuePlaying = false; void playSelected(); });
  $('clipPauseButton').addEventListener('click', pauseSelected);
  $('clipStopButton').addEventListener('click', stopSelected);
  $('clipPlayAllButton').addEventListener('click', () => { void playAll(); });
  $('clipPauseAllButton').addEventListener('click', pauseAll);
  $('clipStopAllButton').addEventListener('click', stopAll);
  $('clipClearAllButton').addEventListener('click', () => {
    clearClipFiles();
    setPlayerStatus('adult.clips.cleared');
  });
  $('clipVolume').addEventListener('input', (event) => {
    if (activePlayer) activePlayer.volume = Number(event.target.value) / 100;
  });
  $('clipSpeed').addEventListener('change', (event) => {
    if (activePlayer) activePlayer.playbackRate = Number(event.target.value) || 1;
  });
  $('clipMuteButton').addEventListener('click', () => {
    if (!activePlayer) return;
    activePlayer.muted = !activePlayer.muted;
    $('clipMuteButton').textContent = t(activePlayer.muted ? 'adult.clips.unmute' : 'adult.clips.mute');
  });
  $('clipSeek').addEventListener('input', (event) => {
    if (activePlayer && Number.isFinite(activePlayer.duration) && activePlayer.duration > 0) {
      activePlayer.currentTime = Number(event.target.value) / 1000 * activePlayer.duration;
    }
  });
  players.forEach((player) => {
    player.addEventListener('timeupdate', updateProgress);
    player.addEventListener('loadedmetadata', updateProgress);
    player.addEventListener('durationchange', updateProgress);
    player.addEventListener('play', () => {
      if (player === activePlayer && activeClip()) setPlayerStatus('adult.clips.playing', { name: activeClip().name }, 'success');
    });
    player.addEventListener('pause', () => {
      if (player === activePlayer && !player.ended && player.currentTime > 0 && !queuePlaying) {
        setPlayerStatus('adult.clips.paused', { name: activeClip()?.name || '' });
      }
    });
    player.addEventListener('ended', handleEnded);
    player.addEventListener('error', () => {
      if (player === activePlayer) setPlayerStatus('adult.clips.decodeError', {}, 'error');
    });
  });
  window.addEventListener('pagehide', clearClipFiles);
  syncExplicitBadge();
  renderClipList();
  setStatus('adultGateStatus', 'adult.gate.locked');
  setStatus('clipStatus', 'adult.clips.empty');

  return {
    audit() {
      const hasGate = Boolean($('adultGate') && $('adultBirthDate') && $('adultConfirm') && $('adultUnlockButton') && $('adultTools'))
        && $('adultGate').hidden === unlocked && $('adultTools').hidden === !unlocked;
      const hasMusic = Boolean($('contentRating') && $('explicitLyrics') && $('downloadExplicitDraftButton') && $('clearExplicitDraftButton'));
      const hasPlayback = Boolean(audioPlayer?.controls && videoPlayer?.controls && $('clipPlayButton') && $('clipPauseButton') && $('clipStopButton') && $('clipPlayAllButton') && $('clipPauseAllButton') && $('clipStopAllButton') && $('clipSeek'));
      return [
        { name: t('matrix.creator.auditAdultGate'), passed: hasGate && typeof isAtLeast18 === 'function' },
        { name: t('matrix.creator.auditExplicitModule'), passed: hasMusic },
        { name: t('matrix.creator.auditClipPlayers'), passed: hasPlayback },
      ];
    },
  };
}
