// Echo Blur — Renderer Controller (Animated UI + Fast Engine + Weightings Graph + Full Config)

const DEFAULT_SETTINGS = {
  // Quick studio panel
  preset: 'fuerte',
  amount: 160,
  interpolation: '1200',
  fps: 120,
  quality: 'Alta',

  // Full Blur config (screenshots 2 & 3)
  blurEnabled: true,
  linkFps: false,
  blurWeighting: 'equal',
  customWeights: null,
  blurGamma: 1.0,

  interpolationEnabled: true,
  interpolateByScaling: false,
  interpolatedFps: 960,
  interpolationMethod: 'svp',
  preInterpolation: false,

  deduplicate: false,
  deduplicateMethod: 'svp',

  encodePreset: 'h264',
  qualityCrf: 16,
  previewEnabled: true,
  detailedFilenames: false,
  copyDates: false,
  outputPath: '',
  suffix: '_blur',

  gpuDecoding: true,
  gpuInterpolation: true,
  gpuEncoding: true,
  rifeGpu: '0',

  timescaleEnabled: false,
  inputTimescale: 1.0,
  outputTimescale: 1.0,
  adjustAudioPitch: false,

  filtersEnabled: false,
  advancedEnabled: true,
  deduplicateRange: 2,
  deduplicateThreshold: 0.001,
  container: 'mp4',
  customFfmpegFilters: '',
  debug: false,
  svpPreset: 'weak',
  svpAlgorithm: '13',
  svpBlockSize: '8',
  svpMaskArea: 0,
  rifeModel: 'rife-v4.26 ensembleFalse',
  gaussianStdDev: 1.0,
  gaussianMean: 2.0,
  gaussianBound: '[0,2]'
};

const state = {
  clips: [],
  activeClipId: null,
  stageTab: 'video', // 'video' | 'weightings'
  compareMode: 'blur', // 'original' | 'blur'
  isRendering: false,
  isPreviewGenerating: false,
  previewCache: new Map(),
  previewDebounceTimer: null,
  toastTimer: null,
  lastOutputFile: null,
  draggingWeightIdx: -1,
  hoverWeightIdx: -1,
  settings: { ...DEFAULT_SETTINGS }
};

// ─── DOM refs ─────────────────────────────────────────────────────────────────
const el = {
  landingView: document.getElementById('landingView'),
  editorView: document.getElementById('editorView'),
  landingPickBtn: document.getElementById('landingPickBtn'),
  topSettingsBtn: document.getElementById('topSettingsBtn'),
  titleClipMeta: document.getElementById('titleClipMeta'),
  titleDivider: document.getElementById('titleDivider'),
  titleClipName: document.getElementById('titleClipName'),
  titleClipRes: document.getElementById('titleClipRes'),
  titleClipFps: document.getElementById('titleClipFps'),
  landingEngineLabel: document.getElementById('landingEngineLabel'),
  stageTabBar: document.getElementById('stageTabBar'),
  stageTabSwitch: document.getElementById('stageTabSwitch'),

  videoStagePane: document.getElementById('videoStagePane'),
  weightingsStagePane: document.getElementById('weightingsStagePane'),

  winMinBtn: document.getElementById('winMinBtn'),
  winMaxBtn: document.getElementById('winMaxBtn'),
  winCloseBtn: document.getElementById('winCloseBtn'),

  playerFrame: document.getElementById('playerFrame'),
  videoPlayer: document.getElementById('videoPlayer'),
  playerModeBadge: document.getElementById('playerModeBadge'),
  playerModeBadgeText: document.getElementById('playerModeBadgeText'),
  previewLoader: document.getElementById('previewLoader'),
  previewLoaderText: document.getElementById('previewLoaderText'),
  centerPlayBtn: document.getElementById('centerPlayBtn'),

  playPauseBtn: document.getElementById('playPauseBtn'),
  playIcon: document.getElementById('playIcon'),
  pauseIcon: document.getElementById('pauseIcon'),
  currentTimeLabel: document.getElementById('currentTimeLabel'),
  totalTimeLabel: document.getElementById('totalTimeLabel'),
  seekBar: document.getElementById('seekBar'),
  muteBtn: document.getElementById('muteBtn'),
  volOnIcon: document.getElementById('volOnIcon'),
  volOffIcon: document.getElementById('volOffIcon'),
  volumeBar: document.getElementById('volumeBar'),
  compareSwitch: document.getElementById('compareSwitch'),
  modeOriginalBtn: document.getElementById('modeOriginalBtn'),
  modeBlurBtn: document.getElementById('modeBlurBtn'),

  // Weightings view
  weightingsCanvas: document.getElementById('weightingsCanvas'),
  weightingsTooltip: document.getElementById('weightingsTooltip'),
  weightingsFrameLabel: document.getElementById('weightingsFrameLabel'),
  weightingsCurveStat: document.getElementById('weightingsCurveStat'),
  weightingsGammaStat: document.getElementById('weightingsGammaStat'),
  weightingsQuickPills: document.getElementById('weightingsQuickPills'),
  exportConfigBtn: document.getElementById('exportConfigBtn'),
  importConfigBtn: document.getElementById('importConfigBtn'),
  openConfigFolderBtn: document.getElementById('openConfigFolderBtn'),

  queueCount: document.getElementById('queueCount'),
  queueStrip: document.getElementById('queueStrip'),
  clearQueueBtn: document.getElementById('clearQueueBtn'),

  encoderChip: document.getElementById('encoderChip'),
  presetGrid: document.getElementById('presetGrid'),
  amountSliderWrap: document.getElementById('amountSliderWrap'),
  amountGhostLayer: document.getElementById('amountGhostLayer'),
  amountSlider: document.getElementById('amountSlider'),
  amountValueLabel: document.getElementById('amountValueLabel'),
  cfgWeightBarsGrid: document.getElementById('cfgWeightBarsGrid'),
  cfgWeightDesc: document.getElementById('cfgWeightDesc'),
  interpMethodHint: document.getElementById('interpMethodHint'),
  interpolationGroup: document.getElementById('interpolationGroup'),
  fpsGroup: document.getElementById('fpsGroup'),
  qualityGroup: document.getElementById('qualityGroup'),
  openSettingsBtn: document.getElementById('openSettingsBtn'),

  renderIdleState: document.getElementById('renderIdleState'),
  renderBtn: document.getElementById('renderBtn'),
  renderBtnText: document.getElementById('renderBtnText'),
  saveHintText: document.getElementById('saveHintText'),
  renderProgressState: document.getElementById('renderProgressState'),
  renderStatusLabel: document.getElementById('renderStatusLabel'),
  renderPctLabel: document.getElementById('renderPctLabel'),
  renderProgressFill: document.getElementById('renderProgressFill'),
  cancelRenderBtn: document.getElementById('cancelRenderBtn'),

  dropOverlay: document.getElementById('dropOverlay'),

  // Advanced Config Drawer
  settingsDrawerBackdrop: document.getElementById('settingsDrawerBackdrop'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),
  resetSettingsBtn: document.getElementById('resetSettingsBtn'),

  cfgBlurEnabled: document.getElementById('cfgBlurEnabled'),
  cfgBlurGroup: document.getElementById('cfgBlurGroup'),
  cfgBlurAmount: document.getElementById('cfgBlurAmount'),
  cfgBlurAmountVal: document.getElementById('cfgBlurAmountVal'),
  cfgLinkFpsBtn: document.getElementById('cfgLinkFpsBtn'),
  cfgOutputFps: document.getElementById('cfgOutputFps'),
  cfgOutputFpsVal: document.getElementById('cfgOutputFpsVal'),
  cfgBlurWeighting: document.getElementById('cfgBlurWeighting'),
  cfgBlurGamma: document.getElementById('cfgBlurGamma'),
  cfgBlurGammaVal: document.getElementById('cfgBlurGammaVal'),

  cfgInterpEnabled: document.getElementById('cfgInterpEnabled'),
  cfgInterpGroup: document.getElementById('cfgInterpGroup'),
  cfgInterpScaleFps: document.getElementById('cfgInterpScaleFps'),
  cfgInterpFps: document.getElementById('cfgInterpFps'),
  cfgInterpFpsVal: document.getElementById('cfgInterpFpsVal'),
  cfgInterpMethod: document.getElementById('cfgInterpMethod'),
  cfgPreInterp: document.getElementById('cfgPreInterp'),

  cfgDeduplicate: document.getElementById('cfgDeduplicate'),
  cfgDedupGroup: document.getElementById('cfgDedupGroup'),
  cfgDedupMethod: document.getElementById('cfgDedupMethod'),

  cfgEncodePreset: document.getElementById('cfgEncodePreset'),
  cfgQualityCrf: document.getElementById('cfgQualityCrf'),
  cfgQualityCrfVal: document.getElementById('cfgQualityCrfVal'),
  cfgPreviewEnabled: document.getElementById('cfgPreviewEnabled'),
  cfgDetailedFilenames: document.getElementById('cfgDetailedFilenames'),
  cfgCopyDates: document.getElementById('cfgCopyDates'),
  cfgOutputPath: document.getElementById('cfgOutputPath'),
  cfgBrowseOutputBtn: document.getElementById('cfgBrowseOutputBtn'),

  cfgGpuDecoding: document.getElementById('cfgGpuDecoding'),
  cfgGpuInterp: document.getElementById('cfgGpuInterp'),
  cfgGpuEncoding: document.getElementById('cfgGpuEncoding'),
  cfgRifeGpu: document.getElementById('cfgRifeGpu'),

  cfgTimescaleEnabled: document.getElementById('cfgTimescaleEnabled'),
  cfgTimescaleGroup: document.getElementById('cfgTimescaleGroup'),
  cfgInputTimescale: document.getElementById('cfgInputTimescale'),
  cfgInputTimescaleVal: document.getElementById('cfgInputTimescaleVal'),
  cfgOutputTimescale: document.getElementById('cfgOutputTimescale'),
  cfgOutputTimescaleVal: document.getElementById('cfgOutputTimescaleVal'),
  cfgAdjustAudioPitch: document.getElementById('cfgAdjustAudioPitch'),

  cfgFiltersEnabled: document.getElementById('cfgFiltersEnabled'),
  cfgAdvancedEnabled: document.getElementById('cfgAdvancedEnabled'),
  cfgAdvancedGroup: document.getElementById('cfgAdvancedGroup'),
  cfgDedupRange: document.getElementById('cfgDedupRange'),
  cfgDedupRangeVal: document.getElementById('cfgDedupRangeVal'),
  cfgDedupThreshold: document.getElementById('cfgDedupThreshold'),
  cfgContainer: document.getElementById('cfgContainer'),
  cfgCustomFilters: document.getElementById('cfgCustomFilters'),
  cfgDebug: document.getElementById('cfgDebug'),
  cfgSvpPreset: document.getElementById('cfgSvpPreset'),
  cfgSvpAlgo: document.getElementById('cfgSvpAlgo'),
  cfgSvpBlockSize: document.getElementById('cfgSvpBlockSize'),
  cfgSvpMaskArea: document.getElementById('cfgSvpMaskArea'),
  cfgSvpMaskAreaVal: document.getElementById('cfgSvpMaskAreaVal'),
  cfgRifeModel: document.getElementById('cfgRifeModel'),
  cfgGaussStd: document.getElementById('cfgGaussStd'),
  cfgGaussStdVal: document.getElementById('cfgGaussStdVal'),
  cfgGaussMean: document.getElementById('cfgGaussMean'),
  cfgGaussMeanVal: document.getElementById('cfgGaussMeanVal'),
  cfgGaussBound: document.getElementById('cfgGaussBound'),

  toastEl: document.getElementById('toastEl'),
  toastMsg: document.getElementById('toastMsg'),
  toastActionBtn: document.getElementById('toastActionBtn')
};

// ─── Init ─────────────────────────────────────────────────────────────────────
async function init() {
  loadPersistedSettings();
  bindWindowControls();
  bindStageTabs();
  bindDragAndDrop();
  bindPlayerControls();
  bindStudioControls();
  bindAdvancedDrawer();
  bindWeightingsSection();
  bindIpcListeners();

  syncUiFromSettings();
  updateRangeFill(el.volumeBar);
  updateRangeFill(el.seekBar);
  el.videoPlayer.volume = Number(el.volumeBar.value);
  el.videoPlayer.loop = true;

  window.addEventListener('resize', () => {
    refreshAllAnimatedSegments();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  try {
    const info = await window.echoBlur.getSystemInfo();
    if (info?.encoder?.label) {
      el.encoderChip.textContent = info.encoder.label;
      if (el.landingEngineLabel) el.landingEngineLabel.textContent = info.encoder.label;
    }
    if (Array.isArray(info?.gpus) && info.gpus.length) {
      el.cfgRifeGpu.innerHTML = info.gpus
        .map((g, i) => `<option value="${i}">${g}</option>`)
        .join('');
      el.cfgRifeGpu.value = state.settings.rifeGpu || '0';
    }
  } catch {
    el.encoderChip.textContent = 'CPU (x264)';
    if (el.landingEngineLabel) el.landingEngineLabel.textContent = 'CPU (x264)';
  }
}

function loadPersistedSettings() {
  try {
    const raw = localStorage.getItem('echo_blur_settings_v2');
    if (raw) {
      Object.assign(state.settings, JSON.parse(raw));
    }
  } catch {}
}

function persistSettings() {
  try {
    localStorage.setItem('echo_blur_settings_v2', JSON.stringify(state.settings));
    window.echoBlur.syncDefaultConfig(state.settings);
  } catch {}
}

// ─── Animated Sliding Segmented Indicator Helper ──────────────────────────────
function updateSegmentedIndicator(container) {
  if (!container) return;
  const indicator = container.querySelector('.seg-indicator');
  const activeBtn = container.querySelector('.seg-btn.active');
  if (!indicator || !activeBtn) return;

  const left = activeBtn.offsetLeft;
  const width = activeBtn.offsetWidth;
  if (width <= 0) return;

  indicator.style.width = `${width}px`;
  indicator.style.transform = `translateX(${left}px)`;
}

function refreshAllAnimatedSegments() {
  document.querySelectorAll('.animated-seg').forEach(updateSegmentedIndicator);
}

// ─── Window controls ──────────────────────────────────────────────────────────
function bindWindowControls() {
  el.winMinBtn.addEventListener('click', () => window.echoBlur.minimize());
  el.winMaxBtn.addEventListener('click', () => window.echoBlur.toggleMaximize());
  el.winCloseBtn.addEventListener('click', () => window.echoBlur.close());

  el.landingPickBtn.addEventListener('click', handlePickClips);
  el.topSettingsBtn.addEventListener('click', openSettingsDrawer);
  el.openSettingsBtn.addEventListener('click', openSettingsDrawer);
}

// ─── Top Stage Tabs (Output video | Weightings) ───────────────────────────────
function bindStageTabs() {
  el.stageTabSwitch.querySelectorAll('.stage-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      if (state.stageTab === tab) return;
      state.stageTab = tab;

      el.stageTabSwitch.querySelectorAll('.stage-tab-btn').forEach((b) => {
        const active = b.dataset.tab === tab;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      updateSegmentedIndicator(el.stageTabSwitch);

      el.videoStagePane.classList.toggle('hidden', tab !== 'video');
      el.weightingsStagePane.classList.toggle('hidden', tab !== 'weightings');

      if (tab === 'weightings') {
        requestAnimationFrame(() => drawWeightingsGraph());
      } else {
        requestAnimationFrame(() => updateSegmentedIndicator(el.compareSwitch));
      }
    });
  });
}

// ─── IPC Listeners ────────────────────────────────────────────────────────────
function bindIpcListeners() {
  // Async thumbnail streaming so clips load INSTANTLY!
  window.echoBlur.onClipThumbReady(({ clipId, thumbUrl }) => {
    const clip = state.clips.find((c) => c.id === clipId);
    if (clip && thumbUrl) {
      clip.thumbUrl = thumbUrl;
      const img = el.queueStrip.querySelector(`[data-clip-id="${clipId}"] .clip-thumb-box`);
      if (img) {
        const fallback = img.querySelector('.clip-thumb-fallback');
        if (fallback) {
          const newImg = document.createElement('img');
          newImg.src = thumbUrl;
          newImg.alt = '';
          fallback.replaceWith(newImg);
        }
      }
    }
  });

  window.echoBlur.onPreviewProgress(({ percent }) => {
    if (!state.isPreviewGenerating) return;
    el.previewLoaderText.textContent = `Aplicando blur... ${percent}%`;
  });

  window.echoBlur.onRenderProgress(({ clipIndex, totalClips, percent, clipName }) => {
    const label = totalClips > 1
      ? `Clip ${clipIndex + 1}/${totalClips} · ${clipName}`
      : `Blureando ${clipName}`;
    el.renderStatusLabel.textContent = label;
    el.renderPctLabel.textContent = `${percent}%`;
    el.renderProgressFill.style.width = `${percent}%`;
  });

  window.echoBlur.onClipDone(({ clipId, outputPath }) => {
    const clip = state.clips.find((c) => c.id === clipId);
    if (clip) {
      clip.exportedPath = outputPath;
      renderQueue();
    }
  });
}

// ─── Clip Picking & Drag-and-Drop ─────────────────────────────────────────────
async function handlePickClips() {
  if (state.isRendering) return;
  const loaded = await window.echoBlur.pickClips();
  if (loaded && loaded.length) {
    addClips(loaded);
  }
}

function bindDragAndDrop() {
  let dragDepth = 0;

  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    el.dropOverlay.classList.remove('hidden');
  });

  window.addEventListener('dragover', (e) => e.preventDefault());

  window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) el.dropOverlay.classList.add('hidden');
  });

  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragDepth = 0;
    el.dropOverlay.classList.add('hidden');
    if (state.isRendering) return;

    const files = Array.from(e.dataTransfer?.files || []);
    const paths = files
      .map((f) => {
        try { return window.echoBlur.getPathForFile(f); }
        catch { return f.path || ''; }
      })
      .filter(Boolean);

    if (!paths.length) return;
    const loaded = await window.echoBlur.inspectClips(paths);
    if (loaded.length) {
      addClips(loaded);
    } else {
      showToast('No se encontraron videos válidos.', null, 3000);
    }
  });
}

function addClips(newClips) {
  const existingPaths = new Set(state.clips.map((c) => c.path));
  const unique = newClips.filter((c) => !existingPaths.has(c.path));
  if (!unique.length) {
    showToast('Esos clips ya están en la cola.', null, 2400);
    return;
  }

  state.clips.push(...unique);

  const wasEmpty = !state.activeClipId;
  switchToEditor();
  renderQueue();
  updateRenderButtonLabel();

  if (wasEmpty) {
    selectClip(unique[0].id);
  }
}

function switchToEditor() {
  el.landingView.classList.add('hidden');
  el.editorView.classList.remove('hidden');
  el.topSettingsBtn.classList.remove('hidden');
  el.titleClipMeta.classList.remove('hidden');
  el.titleDivider?.classList.remove('hidden');
  el.stageTabBar.classList.remove('hidden');
  requestAnimationFrame(refreshAllAnimatedSegments);
}

function switchToLanding() {
  window.echoBlur.cancelPreview();
  el.videoPlayer.pause();
  el.videoPlayer.removeAttribute('src');
  el.videoPlayer.load();
  state.clips = [];
  state.activeClipId = null;
  state.previewCache.clear();

  el.editorView.classList.add('hidden');
  el.landingView.classList.remove('hidden');
  el.topSettingsBtn.classList.add('hidden');
  el.titleClipMeta.classList.add('hidden');
  el.titleDivider?.classList.add('hidden');
  el.stageTabBar.classList.add('hidden');
}

function getActiveClip() {
  return state.clips.find((c) => c.id === state.activeClipId) || null;
}

function selectClip(clipId) {
  const clip = state.clips.find((c) => c.id === clipId);
  if (!clip) return;
  state.activeClipId = clipId;

  el.titleClipName.textContent = clip.name;
  el.titleClipRes.textContent = `${clip.width}×${clip.height}`;
  el.titleClipFps.textContent = `${Math.round(clip.fps)} FPS`;
  el.totalTimeLabel.textContent = formatTime(clip.duration);

  renderQueue();
  loadVideoForCurrentMode(true);
}

function removeClip(clipId, event) {
  event?.stopPropagation();
  if (state.isRendering) return;

  const idx = state.clips.findIndex((c) => c.id === clipId);
  if (idx === -1) return;
  state.clips.splice(idx, 1);

  if (!state.clips.length) {
    switchToLanding();
    return;
  }

  if (state.activeClipId === clipId) {
    const nextClip = state.clips[Math.min(idx, state.clips.length - 1)];
    selectClip(nextClip.id);
  } else {
    renderQueue();
  }
  updateRenderButtonLabel();
}

function renderQueue() {
  el.queueCount.textContent = String(state.clips.length);
  el.queueStrip.innerHTML = '';

  for (const clip of state.clips) {
    const card = document.createElement('div');
    card.className = `clip-card ${clip.id === state.activeClipId ? 'active' : ''}`;
    card.dataset.clipId = clip.id;
    card.addEventListener('click', () => selectClip(clip.id));

    const thumbHtml = clip.thumbUrl
      ? `<img src="${clip.thumbUrl}" alt="" />`
      : `<div class="clip-thumb-fallback">▶</div>`;

    const doneBadge = clip.exportedPath
      ? `<div class="clip-done-badge" title="Blur guardado — clic para abrir carpeta">✓</div>`
      : '';

    card.innerHTML = `
      <div class="clip-thumb-box">
        ${thumbHtml}
        <span class="clip-dur-badge">${formatTime(clip.duration)}</span>
        ${doneBadge}
        <button class="clip-remove-btn" title="Quitar clip">×</button>
      </div>
      <span class="clip-name" title="${clip.name}">${clip.name}</span>
    `;

    card.querySelector('.clip-remove-btn').addEventListener('click', (e) => removeClip(clip.id, e));
    const doneEl = card.querySelector('.clip-done-badge');
    if (doneEl) {
      doneEl.addEventListener('click', (e) => {
        e.stopPropagation();
        window.echoBlur.revealFile(clip.exportedPath);
      });
    }

    el.queueStrip.appendChild(card);
  }

  const addCard = document.createElement('button');
  addCard.className = 'add-clip-card';
  addCard.title = 'Agregar más clips desde Videos';
  addCard.innerHTML = `
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <line x1="12" y1="5" x2="12" y2="19"></line>
      <line x1="5" y1="12" x2="19" y2="12"></line>
    </svg>
    <span>Agregar</span>
  `;
  addCard.addEventListener('click', handlePickClips);
  el.queueStrip.appendChild(addCard);
}

// ─── Video Playback & Fast Live Preview ───────────────────────────────────────
function bindPlayerControls() {
  el.clearQueueBtn.addEventListener('click', () => {
    if (!state.isRendering) switchToLanding();
  });

  const togglePlay = () => {
    if (!el.videoPlayer.src) return;
    if (el.videoPlayer.paused) el.videoPlayer.play().catch(() => {});
    else el.videoPlayer.pause();
  };

  el.playPauseBtn.addEventListener('click', togglePlay);
  el.videoPlayer.addEventListener('click', togglePlay);
  el.centerPlayBtn.addEventListener('click', togglePlay);

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      handlePickClips();
      return;
    }
    if (e.key === 'Escape' && !el.settingsDrawerBackdrop.classList.contains('hidden')) {
      closeSettingsDrawer();
      return;
    }
    if (
      e.code === 'Space' &&
      !el.editorView.classList.contains('hidden') &&
      el.settingsDrawerBackdrop.classList.contains('hidden') &&
      state.stageTab === 'video'
    ) {
      if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        togglePlay();
      }
    }
  });

  el.videoPlayer.addEventListener('play', () => {
    el.playIcon.classList.add('hidden');
    el.pauseIcon.classList.remove('hidden');
    el.centerPlayBtn.classList.add('hidden');
  });

  el.videoPlayer.addEventListener('pause', () => {
    el.playIcon.classList.remove('hidden');
    el.pauseIcon.classList.add('hidden');
    el.centerPlayBtn.classList.remove('hidden');
  });

  el.videoPlayer.addEventListener('timeupdate', () => {
    const dur = el.videoPlayer.duration || 0;
    const cur = el.videoPlayer.currentTime || 0;
    el.currentTimeLabel.textContent = formatTime(cur);
    if (dur > 0) {
      el.seekBar.value = String(Math.round((cur / dur) * 1000));
      updateRangeFill(el.seekBar);
    }
  });

  el.seekBar.addEventListener('input', () => {
    const dur = el.videoPlayer.duration || 0;
    if (dur > 0) {
      el.videoPlayer.currentTime = (Number(el.seekBar.value) / 1000) * dur;
    }
    updateRangeFill(el.seekBar);
  });

  el.volumeBar.addEventListener('input', () => {
    const v = Number(el.volumeBar.value);
    el.videoPlayer.volume = v;
    el.videoPlayer.muted = v === 0;
    updateVolumeIcons();
    updateRangeFill(el.volumeBar);
  });

  el.muteBtn.addEventListener('click', () => {
    el.videoPlayer.muted = !el.videoPlayer.muted;
    updateVolumeIcons();
  });

  el.modeOriginalBtn.addEventListener('click', () => setCompareMode('original'));
  el.modeBlurBtn.addEventListener('click', () => setCompareMode('blur'));
}

function updateVolumeIcons() {
  const muted = el.videoPlayer.muted || el.videoPlayer.volume === 0;
  el.volOnIcon.classList.toggle('hidden', muted);
  el.volOffIcon.classList.toggle('hidden', !muted);
}

function setCompareMode(mode) {
  if (state.compareMode === mode) return;
  state.compareMode = mode;
  el.modeOriginalBtn.classList.toggle('active', mode === 'original');
  el.modeBlurBtn.classList.toggle('active', mode === 'blur');
  updateSegmentedIndicator(el.compareSwitch);

  el.playerFrame.classList.toggle('mode-blur', mode === 'blur');
  el.playerModeBadge.classList.toggle('is-original', mode === 'original');
  el.playerModeBadgeText.textContent = mode === 'blur' ? 'Con blur' : 'Original';

  loadVideoForCurrentMode(false);
}

function getPreviewCacheKey(clip) {
  const s = state.settings;
  return JSON.stringify({
    path: clip.path,
    blurEnabled: s.blurEnabled,
    amount: s.amount,
    interpolationEnabled: s.interpolationEnabled,
    interpolation: s.interpolation,
    blurWeighting: s.blurWeighting,
    customWeights: s.blurWeighting === 'custom' ? s.customWeights : null,
    blurGamma: s.blurGamma,
    gaussianStdDev: s.gaussianStdDev,
    gaussianMean: s.gaussianMean,
    gaussianBound: s.gaussianBound
  });
}

function setVideoSourcePreservingTime(url, resetTime = false) {
  const wasPlaying = !el.videoPlayer.paused;
  const prevTime = resetTime ? 0 : (el.videoPlayer.currentTime || 0);

  if (el.videoPlayer.src === url) return;
  el.videoPlayer.src = url;
  el.videoPlayer.addEventListener(
    'loadedmetadata',
    () => {
      const targetTime = Math.min(prevTime, Math.max(0, (el.videoPlayer.duration || 1) - 0.1));
      el.videoPlayer.currentTime = targetTime;
      if (wasPlaying || resetTime) {
        el.videoPlayer.play().catch(() => {});
      }
    },
    { once: true }
  );
}

function loadVideoForCurrentMode(resetTime = false) {
  const clip = getActiveClip();
  if (!clip) return;

  el.playerFrame.classList.toggle('mode-blur', state.compareMode === 'blur');
  el.playerModeBadge.classList.toggle('is-original', state.compareMode === 'original');
  el.playerModeBadgeText.textContent = state.compareMode === 'blur' ? 'Con blur' : 'Original';

  if (
    state.compareMode === 'original' ||
    !state.settings.blurEnabled ||
    state.settings.amount === 0 ||
    !state.settings.previewEnabled
  ) {
    window.echoBlur.cancelPreview();
    setPreviewLoaderVisible(false);
    setVideoSourcePreservingTime(clip.fileUrl, resetTime);
    return;
  }

  const key = getPreviewCacheKey(clip);
  if (state.previewCache.has(key)) {
    setPreviewLoaderVisible(false);
    setVideoSourcePreservingTime(state.previewCache.get(key), resetTime);
    return;
  }

  // Play original immediately with ZERO waiting while ultra-fast preview renders (~0.8s)
  if (resetTime || !el.videoPlayer.src) {
    setVideoSourcePreservingTime(clip.fileUrl, true);
  }
  schedulePreviewGeneration();
}

function schedulePreviewGeneration() {
  clearTimeout(state.previewDebounceTimer);
  if (state.compareMode !== 'blur' || state.isRendering || !state.settings.previewEnabled) return;

  const clip = getActiveClip();
  if (!clip || !state.settings.blurEnabled || state.settings.amount === 0) return;

  const key = getPreviewCacheKey(clip);
  if (state.previewCache.has(key)) {
    setPreviewLoaderVisible(false);
    setVideoSourcePreservingTime(state.previewCache.get(key), false);
    return;
  }

  setPreviewLoaderVisible(true, 'Aplicando blur...');
  state.previewDebounceTimer = setTimeout(async () => {
    const active = getActiveClip();
    if (!active || active.id !== clip.id || state.compareMode !== 'blur') return;

    state.isPreviewGenerating = true;
    const result = await window.echoBlur.renderPreview({
      clipPath: clip.path,
      duration: clip.duration,
      startSec: 0,
      options: { ...state.settings, sourceFps: clip.fps }
    });
    state.isPreviewGenerating = false;

    if (result?.ok && result.previewUrl) {
      state.previewCache.set(key, result.previewUrl);
      if (getActiveClip()?.id === clip.id && state.compareMode === 'blur' && getPreviewCacheKey(clip) === key) {
        setPreviewLoaderVisible(false);
        setVideoSourcePreservingTime(result.previewUrl, false);
      }
    } else if (!result?.cancelled) {
      setPreviewLoaderVisible(false);
    }
  }, 240);
}

function setPreviewLoaderVisible(visible, text = 'Aplicando blur...') {
  el.previewLoader.classList.toggle('hidden', !visible);
  if (visible) el.previewLoaderText.textContent = text;
}

// ─── Slider Motion-Blur Ghost Trail Engine (matches ejemplo blur.mp4!) ───────
const WEIGHT_DESCRIPTIONS = {
  equal: 'Uniforme: todos los cuadros pesan igual',
  gaussian_sym: 'Gaussiana simétrica: pesa más el centro',
  vegas: 'Vegas: transición estilo Sony Vegas',
  pyramid: 'Pirámide: sube y baja de forma lineal',
  gaussian: 'Gaussiana: campana ajustable',
  ascending: 'Ascendente: pesan más los cuadros nuevos',
  descending: 'Descendente: pesan más los cuadros viejos',
  gaussian_reverse: 'Gaussiana inversa: pesan más los extremos',
  custom: 'Personalizada: editada manualmente en el gráfico'
};

const WEIGHT_NAMES = {
  equal: 'Uniforme',
  gaussian_sym: 'Gaussiana sim.',
  vegas: 'Vegas',
  pyramid: 'Pirámide',
  gaussian: 'Gaussiana',
  ascending: 'Ascendente',
  descending: 'Descendente',
  gaussian_reverse: 'Inversa',
  custom: 'Personalizada'
};

const sliderGhost = {
  dots: [],
  history: [], // recent normalized 0..1 positions
  rafId: null,
  glideRaf: null,
  lastVal: 160
};

function initSliderGhostTrail() {
  if (!el.amountGhostLayer) return;
  el.amountGhostLayer.innerHTML = '';
  sliderGhost.dots = [];
  const count = 7;
  for (let i = 0; i < count; i++) {
    const dot = document.createElement('span');
    dot.className = 'slider-ghost-dot';
    el.amountGhostLayer.appendChild(dot);
    sliderGhost.dots.push(dot);
  }
  const initNorm = Number(el.amountSlider.value) / 200;
  sliderGhost.history = Array(count + 2).fill(initNorm);
  sliderGhost.lastVal = Number(el.amountSlider.value);
}

function wakeSliderGhostLoop() {
  if (sliderGhost.rafId) return;
  const tick = () => {
    const curNorm = Number(el.amountSlider.value) / 200;
    const h = sliderGhost.history;

    // Shift trail history toward current thumb position with smooth inertia
    h[0] = curNorm;
    let maxSpread = 0;
    for (let i = 1; i < h.length; i++) {
      h[i] += (h[i - 1] - h[i]) * 0.42;
      maxSpread = Math.max(maxSpread, Math.abs(h[i] - curNorm));
    }

    const trackW = el.amountSlider.clientWidth || 280;
    const thumbR = 8; // half of 16px thumb
    const usableW = Math.max(10, trackW - thumbR * 2);

    for (let i = 0; i < sliderGhost.dots.length; i++) {
      const dot = sliderGhost.dots[i];
      const posNorm = h[i + 1];
      const dist = Math.abs(posNorm - curNorm);
      const px = thumbR + posNorm * usableW;
      const falloff = 1 - i / sliderGhost.dots.length;
      const op = dist > 0.002 ? Math.min(0.68, dist * 14 * falloff) : 0;
      const scale = 0.78 + 0.22 * falloff;

      dot.style.transform = `translate(${px.toFixed(1)}px, -50%) translateX(-50%) scale(${scale.toFixed(2)})`;
      dot.style.opacity = op.toFixed(3);
    }

    if (maxSpread > 0.0015) {
      sliderGhost.rafId = requestAnimationFrame(tick);
    } else {
      for (const dot of sliderGhost.dots) dot.style.opacity = '0';
      sliderGhost.rafId = null;
    }
  };
  sliderGhost.rafId = requestAnimationFrame(tick);
}

function animateAmountSliderTo(targetVal) {
  if (sliderGhost.glideRaf) cancelAnimationFrame(sliderGhost.glideRaf);
  const startVal = Number(el.amountSlider.value);
  const diff = targetVal - startVal;
  if (Math.abs(diff) < 1) {
    el.amountSlider.value = String(targetVal);
    el.amountValueLabel.textContent = `${targetVal} %`;
    updateRangeFill(el.amountSlider);
    return;
  }

  const duration = 290;
  const startTime = performance.now();
  wakeSliderGhostLoop();

  const step = (now) => {
    const t = Math.min(1, (now - startTime) / duration);
    // Ease out cubic
    const eased = 1 - Math.pow(1 - t, 3);
    const cur = startVal + diff * eased;

    el.amountSlider.value = String(cur);
    el.amountValueLabel.textContent = `${Math.round(cur)} %`;
    updateRangeFill(el.amountSlider);
    wakeSliderGhostLoop();

    if (t < 1) {
      sliderGhost.glideRaf = requestAnimationFrame(step);
    } else {
      sliderGhost.glideRaf = null;
      el.amountSlider.value = String(targetVal);
      el.amountValueLabel.textContent = `${targetVal} %`;
      updateRangeFill(el.amountSlider);
    }
  };
  sliderGhost.glideRaf = requestAnimationFrame(step);
}

function triggerPresetWhoosh(btn) {
  btn.classList.remove('whoosh');
  void btn.offsetWidth;
  btn.classList.add('whoosh');
  clearTimeout(btn._whooshTimer);
  btn._whooshTimer = setTimeout(() => btn.classList.remove('whoosh'), 520);
}

// ─── Quick Right Studio Controls ──────────────────────────────────────────────
function bindStudioControls() {
  initSliderGhostTrail();

  el.presetGrid.querySelectorAll('.preset-card').forEach((btn) => {
    // One-shot smooth left-to-right whoosh on hover (just like ejemplo blur.mp4!)
    btn.addEventListener('mouseenter', () => {
      triggerPresetWhoosh(btn);
    });

    btn.addEventListener('click', () => {
      if (state.isRendering) return;
      triggerPresetWhoosh(btn);

      const newAmount = Number(btn.dataset.amount);
      state.settings.preset = btn.dataset.preset;
      state.settings.amount = newAmount;
      state.settings.blurEnabled = true;

      highlightPresetCards();
      bumpValuePill();
      animateAmountSliderTo(newAmount);

      el.cfgBlurAmount.value = (newAmount / 100).toFixed(2);
      el.cfgBlurAmountVal.textContent = (newAmount / 100).toFixed(2);
      updateRangeFill(el.cfgBlurAmount);

      persistSettings();
      schedulePreviewGeneration();
      if (state.stageTab === 'weightings') drawWeightingsGraph();
    });
  });

  el.amountSlider.addEventListener('input', () => {
    if (sliderGhost.glideRaf) {
      cancelAnimationFrame(sliderGhost.glideRaf);
      sliderGhost.glideRaf = null;
    }
    const val = Math.round(Number(el.amountSlider.value));
    state.settings.amount = val;
    state.settings.preset = matchPresetForAmount(val);
    el.amountValueLabel.textContent = `${val} %`;
    el.cfgBlurAmount.value = (val / 100).toFixed(2);
    el.cfgBlurAmountVal.textContent = (val / 100).toFixed(2);
    updateRangeFill(el.amountSlider);
    updateRangeFill(el.cfgBlurAmount);
    wakeSliderGhostLoop();
    highlightPresetCards();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.amountSlider.addEventListener('change', () => {
    persistSettings();
    if (state.settings.amount === 0) loadVideoForCurrentMode(false);
    else schedulePreviewGeneration();
  });

  bindSegmentedGroup(el.interpolationGroup, (val) => {
    state.settings.interpolation = val;
    if (val === 'No') {
      state.settings.interpolationEnabled = false;
    } else {
      state.settings.interpolationEnabled = true;
      state.settings.interpolatedFps = Number(val);
    }
    syncUiFromSettings();
    persistSettings();
    schedulePreviewGeneration();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  bindSegmentedGroup(el.fpsGroup, (val) => {
    state.settings.fps = Number(val);
    syncUiFromSettings();
    persistSettings();
  });

  bindSegmentedGroup(el.qualityGroup, (val) => {
    state.settings.quality = val;
    state.settings.qualityCrf = val === 'Máxima' ? 14 : val === 'Alta' ? 18 : 23;
    syncUiFromSettings();
    persistSettings();
  });

  el.renderBtn.addEventListener('click', startBatchRender);
  el.cancelRenderBtn.addEventListener('click', () => window.echoBlur.cancelRender());
}

function bumpValuePill() {
  el.amountValueLabel.classList.remove('bump');
  void el.amountValueLabel.offsetWidth;
  el.amountValueLabel.classList.add('bump');
  setTimeout(() => el.amountValueLabel.classList.remove('bump'), 200);
}

function bindSegmentedGroup(container, onSelect) {
  container.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.isRendering) return;
      container.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      updateSegmentedIndicator(container);
      onSelect(btn.dataset.value);
    });
  });
}

function matchPresetForAmount(amount) {
  if (amount === 50) return 'suave';
  if (amount === 100) return 'medio';
  if (amount === 150) return 'fuerte';
  if (amount === 200) return 'extremo';
  return 'custom';
}

function highlightPresetCards() {
  el.presetGrid.querySelectorAll('.preset-card').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === state.settings.preset);
  });
}

// ─── Advanced Config Slide-over Drawer (2nd & 3rd screenshots) ────────────────
function bindAdvancedDrawer() {
  el.closeSettingsBtn.addEventListener('click', closeSettingsDrawer);
  el.saveSettingsBtn.addEventListener('click', () => {
    persistSettings();
    closeSettingsDrawer();
    schedulePreviewGeneration();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.settingsDrawerBackdrop.addEventListener('click', (e) => {
    if (e.target === el.settingsDrawerBackdrop) closeSettingsDrawer();
  });

  el.resetSettingsBtn.addEventListener('click', () => {
    const savedGpu = state.settings.rifeGpu;
    state.settings = { ...DEFAULT_SETTINGS, rifeGpu: savedGpu };
    syncUiFromSettings();
    persistSettings();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
    showToast('Configuración restablecida.', null, 2200);
  });

  // Blur section
  el.cfgBlurEnabled.addEventListener('change', () => {
    state.settings.blurEnabled = el.cfgBlurEnabled.checked;
    el.cfgBlurGroup.classList.toggle('disabled', !state.settings.blurEnabled);
    persistSettings();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.cfgBlurAmount.addEventListener('input', () => {
    const dec = Number(el.cfgBlurAmount.value);
    state.settings.amount = Math.round(dec * 100);
    state.settings.preset = matchPresetForAmount(state.settings.amount);
    el.cfgBlurAmountVal.textContent = dec.toFixed(2);
    el.amountSlider.value = String(state.settings.amount);
    el.amountValueLabel.textContent = `${state.settings.amount} %`;
    updateRangeFill(el.cfgBlurAmount);
    updateRangeFill(el.amountSlider);
    highlightPresetCards();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.cfgLinkFpsBtn.addEventListener('click', () => {
    state.settings.linkFps = !state.settings.linkFps;
    el.cfgLinkFpsBtn.classList.toggle('active', state.settings.linkFps);
    persistSettings();
  });

  el.cfgOutputFps.addEventListener('input', () => {
    const v = Number(el.cfgOutputFps.value);
    state.settings.fps = v;
    el.cfgOutputFpsVal.textContent = `${v} fps`;
    updateRangeFill(el.cfgOutputFps);
    syncFpsSegment();
  });

  el.cfgBlurWeighting.addEventListener('change', () => {
    state.settings.blurWeighting = el.cfgBlurWeighting.value;
    persistSettings();
    updateWeightingsQuickPills();
    updateWeightBarButtons();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.cfgWeightBarsGrid?.querySelectorAll('.weight-bar-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const w = btn.dataset.w;
      state.settings.blurWeighting = w;
      state.settings.customWeights = null;
      el.cfgBlurWeighting.value = w;
      updateWeightBarButtons();
      updateWeightingsQuickPills();
      persistSettings();
      if (state.stageTab === 'weightings') drawWeightingsGraph();
      schedulePreviewGeneration();
    });
    btn.addEventListener('mouseenter', () => {
      if (el.cfgWeightDesc) el.cfgWeightDesc.textContent = WEIGHT_DESCRIPTIONS[btn.dataset.w] || '';
    });
    btn.addEventListener('mouseleave', () => {
      updateWeightBarButtons();
    });
  });

  el.cfgBlurGamma.addEventListener('input', () => {
    const v = Number(el.cfgBlurGamma.value);
    state.settings.blurGamma = v;
    el.cfgBlurGammaVal.textContent = v.toFixed(2);
    updateRangeFill(el.cfgBlurGamma);
  });

  // Interpolation section
  el.cfgInterpEnabled.addEventListener('change', () => {
    state.settings.interpolationEnabled = el.cfgInterpEnabled.checked;
    state.settings.interpolation = el.cfgInterpEnabled.checked
      ? nearestInterpPill(state.settings.interpolatedFps)
      : 'No';
    el.cfgInterpGroup.classList.toggle('disabled', !state.settings.interpolationEnabled);
    syncInterpSegment();
    persistSettings();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.cfgInterpScaleFps.addEventListener('change', () => {
    state.settings.interpolateByScaling = el.cfgInterpScaleFps.checked;
    persistSettings();
  });

  el.cfgInterpFps.addEventListener('input', () => {
    const v = Number(el.cfgInterpFps.value);
    state.settings.interpolatedFps = v;
    state.settings.interpolation = nearestInterpPill(v);
    el.cfgInterpFpsVal.textContent = `${v} fps`;
    updateRangeFill(el.cfgInterpFps);
    syncInterpSegment();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.cfgInterpMethod.addEventListener('change', () => {
    state.settings.interpolationMethod = el.cfgInterpMethod.value;
    updateInterpHint();
    persistSettings();
  });

  el.cfgPreInterp.addEventListener('change', () => {
    state.settings.preInterpolation = el.cfgPreInterp.checked;
    persistSettings();
  });

  // Deduplicate
  el.cfgDeduplicate.addEventListener('change', () => {
    state.settings.deduplicate = el.cfgDeduplicate.checked;
    el.cfgDedupGroup.classList.toggle('disabled', !state.settings.deduplicate);
    persistSettings();
  });
  el.cfgDedupMethod.addEventListener('change', () => {
    state.settings.deduplicateMethod = el.cfgDedupMethod.value;
    persistSettings();
  });

  // Encoding & output
  el.cfgEncodePreset.addEventListener('change', () => {
    state.settings.encodePreset = el.cfgEncodePreset.value;
    persistSettings();
  });

  el.cfgQualityCrf.addEventListener('input', () => {
    const v = Number(el.cfgQualityCrf.value);
    state.settings.qualityCrf = v;
    state.settings.quality = v <= 15 ? 'Máxima' : v <= 20 ? 'Alta' : 'Normal';
    el.cfgQualityCrfVal.textContent = String(v);
    updateRangeFill(el.cfgQualityCrf);
    setActiveSegment(el.qualityGroup, state.settings.quality);
  });

  el.cfgPreviewEnabled.addEventListener('change', () => {
    state.settings.previewEnabled = el.cfgPreviewEnabled.checked;
    persistSettings();
  });
  el.cfgDetailedFilenames.addEventListener('change', () => {
    state.settings.detailedFilenames = el.cfgDetailedFilenames.checked;
    persistSettings();
  });
  el.cfgCopyDates.addEventListener('change', () => {
    state.settings.copyDates = el.cfgCopyDates.checked;
    persistSettings();
  });
  el.cfgOutputPath.addEventListener('input', () => {
    state.settings.outputPath = el.cfgOutputPath.value.trim();
    updateSaveHint();
  });
  el.cfgBrowseOutputBtn.addEventListener('click', async () => {
    const dir = await window.echoBlur.pickOutputFolder();
    if (dir) {
      state.settings.outputPath = dir;
      el.cfgOutputPath.value = dir;
      updateSaveHint();
      persistSettings();
    }
  });

  // GPU
  el.cfgGpuDecoding.addEventListener('change', () => {
    state.settings.gpuDecoding = el.cfgGpuDecoding.checked;
    persistSettings();
  });
  el.cfgGpuInterp.addEventListener('change', () => {
    state.settings.gpuInterpolation = el.cfgGpuInterp.checked;
    persistSettings();
  });
  el.cfgGpuEncoding.addEventListener('change', () => {
    state.settings.gpuEncoding = el.cfgGpuEncoding.checked;
    persistSettings();
  });
  el.cfgRifeGpu.addEventListener('change', () => {
    state.settings.rifeGpu = el.cfgRifeGpu.value;
    persistSettings();
  });

  // Timescale
  el.cfgTimescaleEnabled.addEventListener('change', () => {
    state.settings.timescaleEnabled = el.cfgTimescaleEnabled.checked;
    el.cfgTimescaleGroup.classList.toggle('disabled', !state.settings.timescaleEnabled);
    persistSettings();
  });
  el.cfgInputTimescale.addEventListener('input', () => {
    const v = Number(el.cfgInputTimescale.value);
    state.settings.inputTimescale = v;
    el.cfgInputTimescaleVal.textContent = v.toFixed(2);
    updateRangeFill(el.cfgInputTimescale);
  });
  el.cfgOutputTimescale.addEventListener('input', () => {
    const v = Number(el.cfgOutputTimescale.value);
    state.settings.outputTimescale = v;
    el.cfgOutputTimescaleVal.textContent = v.toFixed(2);
    updateRangeFill(el.cfgOutputTimescale);
  });
  el.cfgAdjustAudioPitch.addEventListener('change', () => {
    state.settings.adjustAudioPitch = el.cfgAdjustAudioPitch.checked;
    persistSettings();
  });

  // Filters & Advanced
  el.cfgFiltersEnabled.addEventListener('change', () => {
    state.settings.filtersEnabled = el.cfgFiltersEnabled.checked;
    persistSettings();
  });
  el.cfgAdvancedEnabled.addEventListener('change', () => {
    state.settings.advancedEnabled = el.cfgAdvancedEnabled.checked;
    el.cfgAdvancedGroup.classList.toggle('hidden', !state.settings.advancedEnabled);
    persistSettings();
  });
  el.cfgDedupRange.addEventListener('input', () => {
    const v = Number(el.cfgDedupRange.value);
    state.settings.deduplicateRange = v;
    el.cfgDedupRangeVal.textContent = String(v);
    updateRangeFill(el.cfgDedupRange);
  });
  el.cfgDedupThreshold.addEventListener('input', () => {
    state.settings.deduplicateThreshold = Number(el.cfgDedupThreshold.value) || 0.001;
  });
  el.cfgContainer.addEventListener('input', () => {
    state.settings.container = el.cfgContainer.value.trim() || 'mp4';
  });
  el.cfgCustomFilters.addEventListener('input', () => {
    state.settings.customFfmpegFilters = el.cfgCustomFilters.value;
  });
  el.cfgDebug.addEventListener('change', () => {
    state.settings.debug = el.cfgDebug.checked;
  });
  el.cfgSvpPreset.addEventListener('change', () => {
    state.settings.svpPreset = el.cfgSvpPreset.value;
  });
  el.cfgSvpAlgo.addEventListener('change', () => {
    state.settings.svpAlgorithm = el.cfgSvpAlgo.value;
  });
  el.cfgSvpBlockSize.addEventListener('change', () => {
    state.settings.svpBlockSize = el.cfgSvpBlockSize.value;
  });
  el.cfgSvpMaskArea.addEventListener('input', () => {
    const v = Number(el.cfgSvpMaskArea.value);
    state.settings.svpMaskArea = v;
    el.cfgSvpMaskAreaVal.textContent = String(v);
    updateRangeFill(el.cfgSvpMaskArea);
  });
  el.cfgRifeModel.addEventListener('input', () => {
    state.settings.rifeModel = el.cfgRifeModel.value;
  });

  // Gaussian curve params -> live update Weightings graph!
  el.cfgGaussStd.addEventListener('input', () => {
    const v = Number(el.cfgGaussStd.value);
    state.settings.gaussianStdDev = v;
    el.cfgGaussStdVal.textContent = v.toFixed(2);
    updateRangeFill(el.cfgGaussStd);
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });
  el.cfgGaussMean.addEventListener('input', () => {
    const v = Number(el.cfgGaussMean.value);
    state.settings.gaussianMean = v;
    el.cfgGaussMeanVal.textContent = v.toFixed(2);
    updateRangeFill(el.cfgGaussMean);
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });
  el.cfgGaussBound.addEventListener('input', () => {
    state.settings.gaussianBound = el.cfgGaussBound.value.trim() || '[0,2]';
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });
}

function openSettingsDrawer() {
  syncUiFromSettings();
  el.settingsDrawerBackdrop.classList.remove('hidden');
}

function closeSettingsDrawer() {
  el.settingsDrawerBackdrop.classList.add('hidden');
}

function nearestInterpPill(fpsVal) {
  if (!state.settings.interpolationEnabled) return 'No';
  if (fpsVal >= 1800) return '2400';
  if (fpsVal >= 900) return '1200';
  return '600';
}

function syncInterpSegment() {
  const val = state.settings.interpolationEnabled ? nearestInterpPill(state.settings.interpolatedFps) : 'No';
  setActiveSegment(el.interpolationGroup, val);
}

function syncFpsSegment() {
  const fps = state.settings.fps;
  const closest = [30, 60, 120, 240].reduce((a, b) => (Math.abs(b - fps) < Math.abs(a - fps) ? b : a));
  setActiveSegment(el.fpsGroup, String(closest));
}

function updateInterpHint() {
  const m = state.settings.interpolationMethod;
  el.interpMethodHint.textContent = m === 'mci' ? 'Flujo CPU' : m === 'rife' ? 'RIFE GPU' : 'SVP GPU';
}

function syncUiFromSettings() {
  const s = state.settings;
  highlightPresetCards();
  el.amountSlider.value = String(s.amount);
  el.amountValueLabel.textContent = `${s.amount} %`;
  updateRangeFill(el.amountSlider);

  syncInterpSegment();
  syncFpsSegment();
  setActiveSegment(el.qualityGroup, String(s.quality));
  updateInterpHint();
  updateSaveHint();
  updateWeightingsQuickPills();
  updateWeightBarButtons();

  // Drawer fields
  el.cfgBlurEnabled.checked = s.blurEnabled !== false;
  el.cfgBlurGroup.classList.toggle('disabled', !el.cfgBlurEnabled.checked);
  el.cfgBlurAmount.value = (s.amount / 100).toFixed(2);
  el.cfgBlurAmountVal.textContent = (s.amount / 100).toFixed(2);
  el.cfgLinkFpsBtn.classList.toggle('active', Boolean(s.linkFps));
  el.cfgOutputFps.value = String(s.fps);
  el.cfgOutputFpsVal.textContent = `${s.fps} fps`;
  el.cfgBlurWeighting.value = s.blurWeighting || 'equal';
  el.cfgBlurGamma.value = Number(s.blurGamma ?? 1).toFixed(2);
  el.cfgBlurGammaVal.textContent = Number(s.blurGamma ?? 1).toFixed(2);

  el.cfgInterpEnabled.checked = s.interpolationEnabled !== false;
  el.cfgInterpGroup.classList.toggle('disabled', !el.cfgInterpEnabled.checked);
  el.cfgInterpScaleFps.checked = Boolean(s.interpolateByScaling);
  el.cfgInterpFps.value = String(s.interpolatedFps || 960);
  el.cfgInterpFpsVal.textContent = `${s.interpolatedFps || 960} fps`;
  el.cfgInterpMethod.value = s.interpolationMethod || 'svp';
  el.cfgPreInterp.checked = Boolean(s.preInterpolation);

  el.cfgDeduplicate.checked = Boolean(s.deduplicate);
  el.cfgDedupGroup.classList.toggle('disabled', !el.cfgDeduplicate.checked);
  el.cfgDedupMethod.value = s.deduplicateMethod || 'svp';

  el.cfgEncodePreset.value = s.encodePreset || 'h264';
  el.cfgQualityCrf.value = String(s.qualityCrf ?? 16);
  el.cfgQualityCrfVal.textContent = String(s.qualityCrf ?? 16);
  el.cfgPreviewEnabled.checked = s.previewEnabled !== false;
  el.cfgDetailedFilenames.checked = Boolean(s.detailedFilenames);
  el.cfgCopyDates.checked = Boolean(s.copyDates);
  el.cfgOutputPath.value = s.outputPath || '';

  el.cfgGpuDecoding.checked = s.gpuDecoding !== false;
  el.cfgGpuInterp.checked = s.gpuInterpolation !== false;
  el.cfgGpuEncoding.checked = s.gpuEncoding !== false;

  el.cfgTimescaleEnabled.checked = Boolean(s.timescaleEnabled);
  el.cfgTimescaleGroup.classList.toggle('disabled', !el.cfgTimescaleEnabled.checked);
  el.cfgInputTimescale.value = Number(s.inputTimescale ?? 1).toFixed(2);
  el.cfgInputTimescaleVal.textContent = Number(s.inputTimescale ?? 1).toFixed(2);
  el.cfgOutputTimescale.value = Number(s.outputTimescale ?? 1).toFixed(2);
  el.cfgOutputTimescaleVal.textContent = Number(s.outputTimescale ?? 1).toFixed(2);
  el.cfgAdjustAudioPitch.checked = Boolean(s.adjustAudioPitch);

  el.cfgFiltersEnabled.checked = Boolean(s.filtersEnabled);
  el.cfgAdvancedEnabled.checked = s.advancedEnabled !== false;
  el.cfgAdvancedGroup.classList.toggle('hidden', !el.cfgAdvancedEnabled.checked);
  el.cfgDedupRange.value = String(s.deduplicateRange ?? 2);
  el.cfgDedupRangeVal.textContent = String(s.deduplicateRange ?? 2);
  el.cfgDedupThreshold.value = String(s.deduplicateThreshold ?? 0.001);
  el.cfgContainer.value = s.container || 'mp4';
  el.cfgCustomFilters.value = s.customFfmpegFilters || '';
  el.cfgDebug.checked = Boolean(s.debug);
  el.cfgSvpPreset.value = s.svpPreset || 'weak';
  el.cfgSvpAlgo.value = String(s.svpAlgorithm || '13');
  el.cfgSvpBlockSize.value = String(s.svpBlockSize || '8');
  el.cfgSvpMaskArea.value = String(s.svpMaskArea ?? 0);
  el.cfgSvpMaskAreaVal.textContent = String(s.svpMaskArea ?? 0);
  el.cfgRifeModel.value = s.rifeModel || 'rife-v4.26 ensembleFalse';
  el.cfgGaussStd.value = Number(s.gaussianStdDev ?? 1).toFixed(2);
  el.cfgGaussStdVal.textContent = Number(s.gaussianStdDev ?? 1).toFixed(2);
  el.cfgGaussMean.value = Number(s.gaussianMean ?? 2).toFixed(2);
  el.cfgGaussMeanVal.textContent = Number(s.gaussianMean ?? 2).toFixed(2);
  el.cfgGaussBound.value = s.gaussianBound || '[0,2]';

  document.querySelectorAll('.cfg-range').forEach(updateRangeFill);
}

function setActiveSegment(container, value) {
  container.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.value === value);
  });
  updateSegmentedIndicator(container);
}

function updateSaveHint() {
  if (state.settings.outputPath && state.settings.outputPath.trim()) {
    el.saveHintText.textContent = `Destino: ${state.settings.outputPath}`;
  } else {
    el.saveHintText.textContent = 'Se guarda junto al original';
  }
}

function updateRenderButtonLabel() {
  const n = state.clips.length;
  el.renderBtnText.textContent = n > 1 ? `Blurear (${n} clips)` : 'Blurear';
}

// ─── WEIGHTINGS SECTION & INTERACTIVE GRAPH (4th screenshot) ──────────────────
function computeUiFrameCount() {
  const s = state.settings;
  if (!s.blurEnabled || s.amount <= 0) return 1;
  const intensity = s.amount / 100;
  if (!s.interpolationEnabled || s.interpolation === 'No') {
    return Math.max(2, Math.min(12, Math.round(2 + intensity * 4.5)));
  }
  const interpNum = Number(s.interpolatedFps || s.interpolation) || 600;
  if (interpNum >= 1800) return Math.max(4, Math.min(16, Math.round(4 + intensity * 6)));
  if (interpNum >= 900) return Math.max(3, Math.min(14, Math.round(3 + intensity * 5)));
  return Math.max(3, Math.min(12, Math.round(2 + intensity * 4.5)));
}

function parseBound(str) {
  const m = String(str || '[0,2]').match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return [0, 2];
  const a = Number(m[1]), b = Number(m[2]);
  return Number.isFinite(a) && Number.isFinite(b) && a !== b ? [a, b] : [0, 2];
}

function getCurrentWeights(n) {
  const s = state.settings;
  const mode = s.blurWeighting || 'equal';

  if (mode === 'custom' && Array.isArray(s.customWeights) && s.customWeights.length === n) {
    return s.customWeights.slice();
  }

  const out = [];
  const stdDev = Math.max(0.1, Number(s.gaussianStdDev ?? 1));
  const mean = Number(s.gaussianMean ?? 2);
  const [bMin, bMax] = parseBound(s.gaussianBound);

  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    let w = 1;
    if (mode === 'equal') w = 0.72;
    else if (mode === 'vegas') {
      const edge = Math.min(t, 1 - t) * 4;
      w = Math.min(1, 0.35 + 0.65 * Math.min(1, edge));
    }
    else if (mode === 'ascending') w = 0.15 + 0.85 * Math.pow(t, 1.4);
    else if (mode === 'descending') w = 0.15 + 0.85 * Math.pow(1 - t, 1.4);
    else if (mode === 'pyramid') w = Math.max(0.12, 1 - Math.abs(t - 0.5) * 1.7);
    else if (mode === 'gaussian_sym') w = Math.exp(-0.5 * Math.pow(((t - 0.5) * 4) / stdDev, 2));
    else if (mode === 'gaussian_reverse') {
      const bell = Math.exp(-0.5 * Math.pow(((t - 0.5) * 4) / Math.max(0.5, stdDev), 2));
      w = 0.15 + 0.85 * (1 - bell);
    }
    else {
      const x = bMin + t * (bMax - bMin);
      w = Math.exp(-0.5 * Math.pow((x - mean) / stdDev, 2));
    }
    out.push(Math.max(0.04, Math.min(1, w)));
  }

  if (mode !== 'equal') {
    const maxW = Math.max(...out, 0.001);
    for (let i = 0; i < out.length; i++) out[i] = out[i] / maxW;
  }
  return out;
}

function updateWeightingsQuickPills() {
  el.weightingsQuickPills.querySelectorAll('.w-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.w === state.settings.blurWeighting);
  });
}

function updateWeightBarButtons() {
  const cur = state.settings.blurWeighting || 'equal';
  el.cfgWeightBarsGrid?.querySelectorAll('.weight-bar-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.w === cur);
  });
  if (el.cfgWeightDesc) {
    el.cfgWeightDesc.textContent = WEIGHT_DESCRIPTIONS[cur] || '';
  }
}

function bindWeightingsSection() {
  el.weightingsQuickPills.querySelectorAll('.w-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.blurWeighting = btn.dataset.w;
      state.settings.customWeights = null;
      el.cfgBlurWeighting.value = btn.dataset.w;
      updateWeightingsQuickPills();
      updateWeightBarButtons();
      persistSettings();
      drawWeightingsGraph();
      schedulePreviewGeneration();
    });
  });

  // Export / Import / Open config folder (4th screenshot)
  el.exportConfigBtn.addEventListener('click', async () => {
    const res = await window.echoBlur.exportConfig(state.settings);
    if (res?.ok) {
      showToast('Configuración exportada con éxito.', () => window.echoBlur.revealFile(res.filePath), 5000);
    } else if (!res?.canceled) {
      showToast(`Error al exportar: ${res?.error || ''}`, null, 3500);
    }
  });

  el.importConfigBtn.addEventListener('click', async () => {
    const res = await window.echoBlur.importConfig();
    if (res?.ok && res.settings) {
      Object.assign(state.settings, res.settings);
      syncUiFromSettings();
      persistSettings();
      drawWeightingsGraph();
      schedulePreviewGeneration();
      showToast('Configuración importada.', null, 3000);
    } else if (!res?.canceled) {
      showToast(`No se pudo importar: ${res?.error || 'archivo inválido'}`, null, 3500);
    }
  });

  el.openConfigFolderBtn.addEventListener('click', () => {
    window.echoBlur.openConfigFolder();
  });

  // Interactive Canvas Dragging & Double-click reset
  const canvas = el.weightingsCanvas;

  const getGraphGeometry = () => {
    const rect = canvas.getBoundingClientRect();
    const padLeft = 48;
    const padRight = 24;
    const padTop = 22;
    const padBot = 30;
    const plotW = Math.max(60, rect.width - padLeft - padRight);
    const plotH = Math.max(60, rect.height - padTop - padBot);
    return { rect, padLeft, padRight, padTop, padBot, plotW, plotH };
  };

  const findPointAt = (clientX, clientY) => {
    const { rect, padLeft, padTop, plotW, plotH } = getGraphGeometry();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const n = computeUiFrameCount();
    const weights = getCurrentWeights(n);

    let bestIdx = -1;
    let bestDist = 20;
    for (let i = 0; i < n; i++) {
      const px = n === 1 ? padLeft + plotW / 2 : padLeft + (i / (n - 1)) * plotW;
      const py = padTop + (1 - weights[i]) * plotH;
      const d = Math.hypot(mx - px, my - py);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return { bestIdx, my, padTop, plotH, n, weights };
  };

  canvas.addEventListener('dblclick', () => {
    if (state.settings.blurWeighting === 'custom') {
      state.settings.blurWeighting = 'equal';
      state.settings.customWeights = null;
      el.cfgBlurWeighting.value = 'equal';
      updateWeightingsQuickPills();
      updateWeightBarButtons();
      persistSettings();
      drawWeightingsGraph();
      schedulePreviewGeneration();
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    const { bestIdx, n, weights } = findPointAt(e.clientX, e.clientY);
    if (bestIdx !== -1) {
      state.draggingWeightIdx = bestIdx;
      state.settings.blurWeighting = 'custom';
      state.settings.customWeights = weights.slice();
      el.cfgBlurWeighting.value = 'custom';
      updateWeightingsQuickPills();
      updateWeightBarButtons();
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (state.stageTab !== 'weightings') return;

    if (state.draggingWeightIdx !== -1) {
      const { rect, padTop, plotH } = getGraphGeometry();
      const my = e.clientY - rect.top;
      const norm = Math.max(0.04, Math.min(1, 1 - (my - padTop) / plotH));
      if (state.settings.customWeights) {
        state.settings.customWeights[state.draggingWeightIdx] = Number(norm.toFixed(3));
        const total = state.settings.customWeights.reduce((a, b) => a + b, 0) || 1;
        const share = ((norm / total) * 100).toFixed(1);
        el.weightingsTooltip.textContent = `Cuadro ${state.draggingWeightIdx + 1} · ${norm.toFixed(2)} (${share}%)`;
        el.weightingsTooltip.classList.remove('hidden');
        drawWeightingsGraph();
      }
      return;
    }

    const { bestIdx, weights } = findPointAt(e.clientX, e.clientY);
    if (bestIdx !== state.hoverWeightIdx) {
      state.hoverWeightIdx = bestIdx;
      canvas.style.cursor = bestIdx !== -1 ? 'ns-resize' : 'default';
      if (bestIdx !== -1) {
        const total = weights.reduce((a, b) => a + b, 0) || 1;
        const share = ((weights[bestIdx] / total) * 100).toFixed(1);
        el.weightingsTooltip.textContent = `Cuadro ${bestIdx + 1} · ${weights[bestIdx].toFixed(2)} (${share}%)`;
        el.weightingsTooltip.classList.remove('hidden');
      } else {
        el.weightingsTooltip.classList.add('hidden');
      }
      drawWeightingsGraph();
    }
  });

  window.addEventListener('mouseup', () => {
    if (state.draggingWeightIdx !== -1) {
      state.draggingWeightIdx = -1;
      persistSettings();
      schedulePreviewGeneration();
    }
  });
}

function drawWeightingsGraph() {
  const canvas = el.weightingsCanvas;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const n = computeUiFrameCount();
  const weights = getCurrentWeights(n);
  el.weightingsFrameLabel.textContent = `${n} ${n === 1 ? 'cuadro mezclado' : 'cuadros mezclados'}`;
  if (el.weightingsCurveStat) {
    el.weightingsCurveStat.textContent = `Perfil: ${WEIGHT_NAMES[state.settings.blurWeighting] || 'Uniforme'}`;
  }
  if (el.weightingsGammaStat) {
    el.weightingsGammaStat.textContent = `Gamma: ${Number(state.settings.blurGamma ?? 1).toFixed(2)}`;
  }

  const padLeft = 48;
  const padRight = 24;
  const padTop = 22;
  const padBot = 30;
  const plotW = Math.max(60, rect.width - padLeft - padRight);
  const plotH = Math.max(60, rect.height - padTop - padBot);
  const baseY = padTop + plotH;

  ctx.clearRect(0, 0, rect.width, rect.height);

  // Horizontal precision grid + Y-axis labels (0.00 to 1.00)
  ctx.font = '10px "Segoe UI Variable Text", Inter, system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let g = 0; g <= 4; g++) {
    const val = 1 - g * 0.25;
    const gy = Math.round(padTop + (g / 4) * plotH) + 0.5;
    ctx.strokeStyle = g === 4 ? '#2a2a34' : '#18181f';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, gy);
    ctx.lineTo(padLeft + plotW, gy);
    ctx.stroke();

    ctx.fillStyle = '#6e6e7a';
    ctx.fillText(val.toFixed(2), padLeft - 8, gy);
  }

  // Compute node positions
  const pts = weights.map((w, i) => ({
    x: n === 1 ? padLeft + plotW / 2 : padLeft + (i / (n - 1)) * plotW,
    y: padTop + (1 - w) * plotH,
    w
  }));

  // Restrained crimson fill under curve (no harsh glow)
  if (pts.length > 1) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, baseY);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.lineTo(pts[pts.length - 1].x, baseY);
    ctx.closePath();
    ctx.fillStyle = 'rgba(217, 35, 56, 0.09)';
    ctx.fill();
  }

  // Crisp vertical stem lines + X-axis frame ticks
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const isHot = i === state.hoverWeightIdx || i === state.draggingWeightIdx;
    ctx.strokeStyle = isHot ? '#d92338' : '#262630';
    ctx.lineWidth = isHot ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(p.x) + 0.5, p.y);
    ctx.lineTo(Math.round(p.x) + 0.5, baseY);
    ctx.stroke();

    // Show frame index ticks cleanly without crowding
    if (n <= 12 || i === 0 || i === n - 1 || i % 2 === 0) {
      ctx.fillStyle = isHot ? '#ececef' : '#6e6e7a';
      ctx.fillText(String(i + 1), p.x, baseY + 8);
    }
  }

  // Precision connecting curve line
  if (pts.length > 1) {
    ctx.strokeStyle = '#d92338';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }

  // Crisp engineered control handles
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const isHot = i === state.hoverWeightIdx || i === state.draggingWeightIdx;
    ctx.beginPath();
    ctx.arc(p.x, p.y, isHot ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = isHot ? '#ffffff' : '#0d0d10';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = isHot ? '#d92338' : '#ececef';
    ctx.stroke();
  }
}

// ─── Full Batch Rendering ─────────────────────────────────────────────────────
async function startBatchRender() {
  if (state.isRendering || !state.clips.length) return;

  state.isRendering = true;
  clearTimeout(state.previewDebounceTimer);
  setPreviewLoaderVisible(false);

  el.renderIdleState.classList.add('hidden');
  el.renderProgressState.classList.remove('hidden');
  el.renderProgressFill.style.width = '0%';
  el.renderPctLabel.textContent = '0%';
  el.renderStatusLabel.textContent = 'Preparando render GPU...';

  const res = await window.echoBlur.renderBatch({
    clips: state.clips.map((c) => ({
      id: c.id,
      path: c.path,
      name: c.name,
      fps: c.fps,
      duration: c.duration
    })),
    options: { ...state.settings }
  });

  state.isRendering = false;
  el.renderProgressState.classList.add('hidden');
  el.renderIdleState.classList.remove('hidden');

  if (res?.cancelled) {
    showToast('Render cancelado.', null, 2800);
    return;
  }

  const succeeded = (res?.results || []).filter((r) => r.ok);
  const failed = (res?.results || []).filter((r) => !r.ok);

  if (succeeded.length) {
    const lastOut = succeeded[succeeded.length - 1].outputPath;
    state.lastOutputFile = lastOut;
    const msg = succeeded.length === 1
      ? '¡Clip blureado con éxito!'
      : `¡${succeeded.length} clips blureados con éxito!`;
    showToast(msg, () => window.echoBlur.revealFile(lastOut), 7000);
  } else if (failed.length) {
    showToast(`Error al procesar: ${failed[0].error || 'revisá el archivo'}`, null, 5000);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function updateRangeFill(input) {
  if (!input) return;
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const val = Number(input.value || 0);
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--pct', `${pct}%`);
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function showToast(message, actionFn = null, durationMs = 3500) {
  clearTimeout(state.toastTimer);
  el.toastMsg.textContent = message;

  if (actionFn) {
    el.toastActionBtn.classList.remove('hidden');
    el.toastActionBtn.onclick = () => {
      actionFn();
      el.toastEl.classList.add('hidden');
    };
  } else {
    el.toastActionBtn.classList.add('hidden');
    el.toastActionBtn.onclick = null;
  }

  el.toastEl.classList.remove('hidden');
  state.toastTimer = setTimeout(() => {
    el.toastEl.classList.add('hidden');
  }, durationMs);
}

init();
