const CHAT_MODEL_ID = '1eea8efe-f9bb-4029-b959-346d889e12cc';
const DEFAULT_VOICE = 'cartesia:3d1c4b74-e76c-434a-a644-1a13472c5f76';
const MAX_MESSAGES = 12;
const MAX_PROMPT_LENGTH = 1200;

export function initVoiceStudio({ t = (key) => key } = {}) {
  const ids = [
    'voiceOrb', 'voiceStatus', 'voiceTranscript', 'voiceEmpty', 'voiceForm', 'voicePrompt',
    'voiceSendButton', 'voiceTalkButton', 'voiceStopButton', 'voiceSpeakReplies', 'voiceSpeaker',
    'voiceClearButton', 'voiceExportButton', 'voiceCameraButton', 'voiceCameraStopButton',
    'voiceCaptureButton', 'voiceCameraPreview', 'voiceSnapshotWrap', 'voiceSnapshot',
    'voiceRemoveSnapshot',
  ];
  const ui = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)]));
  if (ids.some((id) => !ui[id])) return null;

  const state = { messages: [], recognition: null, dictationError: false, stream: null, snapshot: null, snapshotUrl: '', busy: false };

  function setStatus(key, tone = '') {
    ui.voiceStatus.textContent = t(key);
    ui.voiceStatus.className = `voice-status${tone ? ` ${tone}` : ''}`;
  }

  function setMood(mood) {
    ui.voiceOrb.dataset.state = mood;
  }

  function renderTranscript() {
    ui.voiceTranscript.replaceChildren();
    ui.voiceEmpty.hidden = state.messages.length > 0;
    state.messages.forEach((message) => {
      const item = document.createElement('article');
      item.className = `voice-message voice-message-${message.role}`;
      const speaker = document.createElement('span');
      speaker.className = 'voice-speaker';
      speaker.textContent = t(message.role === 'user' ? 'voice.you' : 'voice.assistant');
      const body = document.createElement('p');
      body.textContent = message.content;
      item.append(speaker, body);
      ui.voiceTranscript.appendChild(item);
    });
    ui.voiceTranscript.scrollTop = ui.voiceTranscript.scrollHeight;
  }

  function appendMessage(role, content) {
    state.messages.push({ role, content });
    if (state.messages.length > MAX_MESSAGES) state.messages = state.messages.slice(-MAX_MESSAGES);
    renderTranscript();
  }

  function setBusy(busy) {
    state.busy = busy;
    ui.voiceSendButton.disabled = busy;
    ui.voicePrompt.disabled = busy;
    ui.voiceSendButton.classList.toggle('is-loading', busy);
    if (busy) setMood('thinking');
    else if (!state.recognition) setMood('ready');
  }

  function clearSnapshot() {
    if (state.snapshotUrl) URL.revokeObjectURL(state.snapshotUrl);
    state.snapshotUrl = '';
    state.snapshot = null;
    ui.voiceSnapshot.removeAttribute('src');
    ui.voiceSnapshotWrap.hidden = true;
  }

  async function sendMessage() {
    const text = ui.voicePrompt.value.trim().slice(0, MAX_PROMPT_LENGTH);
    if (!text || state.busy) {
      if (!text && !state.busy) setStatus('voice.needPrompt', 'error');
      return;
    }
    if (!window.miniappsAI?.callModel) {
      setStatus('voice.aiUnavailable', 'error');
      return;
    }

    const pendingImage = state.snapshot;
    appendMessage('user', text);
    ui.voicePrompt.value = '';
    setBusy(true);
    setStatus('voice.thinking');

    let userContent = text;
    if (pendingImage) {
      try {
        if (!window.miniappsAI.uploadFile) throw new Error('Upload unavailable');
        const uploaded = await window.miniappsAI.uploadFile(pendingImage, { persistence: 'temporary' });
        userContent = [
          { type: 'file_id', fileId: uploaded.fileId },
          { type: 'text', text },
        ];
        clearSnapshot();
      } catch (error) {
        state.messages.pop();
        renderTranscript();
        ui.voicePrompt.value = text;
        setBusy(false);
        setStatus('voice.imageUploadFailed', 'error');
        return;
      }
    }

    const earlier = state.messages.slice(0, -1).slice(-8).map(({ role, content }) => ({ role, content }));
    const messages = [
      { role: 'system', content: 'You are Beat Forge Voice, a concise and encouraging music-making assistant. Help with beats, melody, harmony, arrangement, sound design, and practical studio questions. Keep spoken replies brief and actionable.' },
      ...earlier,
      { role: 'user', content: userContent },
    ];

    try {
      const result = await window.miniappsAI.callModel({ modelId: CHAT_MODEL_ID, messages, timeoutMs: 30000 });
      const reply = window.miniappsAI.extractText(result).trim();
      if (!reply) throw new Error('Empty response');
      appendMessage('assistant', reply);
      if (ui.voiceSpeakReplies.checked) {
        try {
          setMood('speaking');
          await window.miniappsAI.tts.speak({ text: reply, voiceId: ui.voiceSpeaker.value || DEFAULT_VOICE, timeoutMs: 30000 });
        } catch (error) {
          setStatus('voice.speechFailed', 'error');
          return;
        }
      }
      setStatus('voice.ready');
    } catch (error) {
      setStatus('voice.replyFailed', 'error');
    } finally {
      setBusy(false);
      if (!state.recognition) setMood('ready');
    }
  }

  function startDictation() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setStatus('voice.dictationUnavailable', 'error');
      return;
    }
    if (state.recognition) {
      state.recognition.stop();
      return;
    }
    try {
      const recognition = new SpeechRecognition();
      state.dictationError = false;
      recognition.lang = navigator.language || 'en-US';
      recognition.interimResults = true;
      recognition.continuous = false;
      state.recognition = recognition;
      ui.voiceTalkButton.setAttribute('aria-pressed', 'true');
      setMood('listening');
      setStatus('voice.listening');
      recognition.onresult = (event) => {
        let transcript = '';
        for (let index = event.resultIndex; index < event.results.length; index += 1) transcript += event.results[index][0].transcript;
        ui.voicePrompt.value = transcript.slice(0, MAX_PROMPT_LENGTH);
      };
      recognition.onerror = (event) => {
        state.dictationError = true;
        setStatus(event.error === 'not-allowed' ? 'voice.micDenied' : 'voice.dictationFailed', 'error');
      };
      recognition.onend = () => {
        const hadError = state.dictationError;
        state.dictationError = false;
        state.recognition = null;
        ui.voiceTalkButton.setAttribute('aria-pressed', 'false');
        setMood('ready');
        if (!state.busy && !hadError) setStatus('voice.ready');
      };
      recognition.start();
    } catch (error) {
      state.recognition = null;
      ui.voiceTalkButton.setAttribute('aria-pressed', 'false');
      setMood('ready');
      setStatus('voice.dictationFailed', 'error');
    }
  }

  async function toggleCamera() {
    if (state.stream) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('voice.cameraUnavailable', 'error');
      return;
    }
    try {
      state.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      ui.voiceCameraPreview.srcObject = state.stream;
      ui.voiceCameraPreview.hidden = false;
      await ui.voiceCameraPreview.play();
      ui.voiceCameraButton.hidden = true;
      ui.voiceCameraStopButton.hidden = false;
      ui.voiceCaptureButton.hidden = false;
      setStatus('voice.cameraReady');
    } catch (error) {
      state.stream?.getTracks().forEach((track) => track.stop());
      state.stream = null;
      ui.voiceCameraPreview.srcObject = null;
      ui.voiceCameraPreview.hidden = true;
      ui.voiceCameraButton.hidden = false;
      ui.voiceCameraStopButton.hidden = true;
      ui.voiceCaptureButton.hidden = true;
      setStatus('voice.cameraDenied', 'error');
    }
  }

  function stopCamera() {
    state.stream?.getTracks().forEach((track) => track.stop());
    state.stream = null;
    ui.voiceCameraPreview.pause();
    ui.voiceCameraPreview.srcObject = null;
    ui.voiceCameraPreview.hidden = true;
    ui.voiceCameraButton.hidden = false;
    ui.voiceCameraStopButton.hidden = true;
    ui.voiceCaptureButton.hidden = true;
  }

  async function captureFrame() {
    const video = ui.voiceCameraPreview;
    if (!state.stream || !video.videoWidth || !video.videoHeight) {
      setStatus('voice.cameraNotReady', 'error');
      return;
    }
    try {
      const scale = Math.min(1, 1280 / video.videoWidth);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve, reject) => canvas.toBlob((file) => file ? resolve(file) : reject(new Error('Snapshot failed')), 'image/jpeg', 0.82));
      clearSnapshot();
      state.snapshot = new File([blob], 'beat-forge-frame.jpg', { type: 'image/jpeg' });
      state.snapshotUrl = URL.createObjectURL(state.snapshot);
      ui.voiceSnapshot.src = state.snapshotUrl;
      ui.voiceSnapshotWrap.hidden = false;
      setStatus('voice.snapshotReady');
    } catch (error) {
      setStatus('voice.snapshotFailed', 'error');
    }
  }

  async function stopVoice() {
    if (state.recognition) state.recognition.stop();
    try {
      if (window.miniappsAI?.tts?.stop) await window.miniappsAI.tts.stop();
    } catch (error) {
      setStatus('voice.speechFailed', 'error');
      return;
    }
    setMood('ready');
    setStatus('voice.ready');
  }

  function exportTranscript() {
    if (!state.messages.length) {
      setStatus('voice.emptyExport', 'error');
      return;
    }
    const lines = state.messages.map((message) => `${t(message.role === 'user' ? 'voice.you' : 'voice.assistant')}: ${message.content}`);
    const blob = new Blob([lines.join('\n\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'beat-forge-voice-transcript.txt';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('voice.exported');
  }

  ui.voiceForm.addEventListener('submit', (event) => { event.preventDefault(); sendMessage(); });
  ui.voiceTalkButton.addEventListener('click', startDictation);
  ui.voiceStopButton.addEventListener('click', stopVoice);
  ui.voiceCameraButton.addEventListener('click', toggleCamera);
  ui.voiceCameraStopButton.addEventListener('click', stopCamera);
  ui.voiceCaptureButton.addEventListener('click', captureFrame);
  ui.voiceRemoveSnapshot.addEventListener('click', () => { clearSnapshot(); setStatus('voice.ready'); });
  ui.voiceClearButton.addEventListener('click', () => { state.messages = []; renderTranscript(); setStatus('voice.ready'); });
  ui.voiceExportButton.addEventListener('click', exportTranscript);
  ui.voicePrompt.addEventListener('input', () => { ui.voicePrompt.value = ui.voicePrompt.value.slice(0, MAX_PROMPT_LENGTH); });
  window.addEventListener('pagehide', () => { stopVoice(); stopCamera(); clearSnapshot(); }, { once: true });

  setStatus('voice.ready');
  setMood('ready');
  renderTranscript();

  return {
    stop: stopVoice,
    audit() {
      const controlsReady = ids.every((id) => Boolean(document.getElementById(id)))
        && ui.voicePrompt.maxLength === MAX_PROMPT_LENGTH
        && ui.voiceTranscript.getAttribute('role') === 'log';
      return [
        { name: t('voice.auditControls'), passed: controlsReady },
        { name: t('voice.auditPrivacy'), passed: state.messages.length <= MAX_MESSAGES && (!state.snapshot || state.snapshot.type === 'image/jpeg') },
      ];
    },
  };
}
