// Echo Blur v2.0 — Studio Controller
// Dual-Video Before/After Sync, Fullscreen, Adaptive Shutter Blur, Pro Presets CRUD,
// Hardware Telemetry, Export Config (H.264/H.265/AV1 + Bitrate + Resolution), History

const PRO_PRESETS = {
  competitive: {
    label: 'Competitive',
    amount: 75,
    shutterAngle: 135,
    frameCountMode: 'auto',
    interpolationEnabled: true,
    interpolation: '1200',
    interpolatedFps: 960,
    fps: 120,
    blurWeighting: 'gaussian_sym',
    blurGamma: 1.0,
    antiGhosting: 'high',
    adaptiveMotion: true,
    sceneDetection: true
  },
  cinematic: {
    label: 'Cinematic',
    amount: 100,
    shutterAngle: 180,
    frameCountMode: 'auto',
    interpolationEnabled: true,
    interpolation: '1200',
    interpolatedFps: 1200,
    fps: 60,
    blurWeighting: 'gaussian',
    blurGamma: 1.15,
    antiGhosting: 'medium',
    adaptiveMotion: false,
    sceneDetection: true
  },
  ultra_smooth: {
    label: 'Ultra Smooth',
    amount: 160,
    shutterAngle: 288,
    frameCountMode: 'auto',
    interpolationEnabled: true,
    interpolation: '1200',
    interpolatedFps: 1920,
    fps: 120,
    blurWeighting: 'equal',
    blurGamma: 1.0,
    antiGhosting: 'high',
    adaptiveMotion: false,
    sceneDetection: true
  },
  velocity: {
    label: 'Velocity',
    amount: 185,
    shutterAngle: 333,
    frameCountMode: 'auto',
    interpolationEnabled: true,
    interpolation: '2400',
    interpolatedFps: 2400,
    fps: 120,
    blurWeighting: 'ascending',
    blurGamma: 1.25,
    antiGhosting: 'medium',
    adaptiveMotion: true,
    sceneDetection: true
  }
};

const DEFAULT_SETTINGS = {
  preset: 'extremo',
  proPreset: 'ultra_smooth',
  amount: 160,
  shutterAngle: 288,
  frameCountMode: 'auto', // 'auto' | 'manual'
  manualBlurFrames: 13,
  interpolation: '1200',
  fps: 120,
  quality: 'Alta',
  resolution: 'original',
  rateControl: 'crf', // 'crf' | 'bitrate'
  bitrateMbps: 24,

  blurEnabled: true,
  linkFps: false,
  blurWeighting: 'equal',
  customWeights: null,
  blurGamma: 1.0,

  adaptiveMotion: false,
  antiGhosting: 'medium', // 'off' | 'low' | 'medium' | 'high'
  sceneDetection: true,
  sceneThreshold: 0.28,
  gpuPreview: true,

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

const state = {
  clips: [],
  activeClipId: null,
  stageTab: 'video', // 'video' | 'weightings' | 'history'
  inspectorTab: 'blur', // 'blur' | 'presets' | 'export'
  compareMode: 'blur', // 'original' | 'split' | 'blur'
  splitPct: 50,
  isDraggingSplit: false,
  isRendering: false,
  isPreviewGenerating: false,
  previewCache: new Map(),
  previewDebounceTimer: null,
  toastTimer: null,
  draggingWeightIdx: -1,
  hoverWeightIdx: -1,
  capabilities: null,
  userPresets: [],
  activeUserPresetId: null,
  history: [],
  clipProgressMap: new Map(), // clipId -> pct
  settings: { ...DEFAULT_SETTINGS }
};

// ─── DOM refs ─────────────────────────────────────────────────────────────────
const el = {
  landingView: document.getElementById('landingView'),
  editorView: document.getElementById('editorView'),
  landingPickBtn: document.getElementById('landingPickBtn'),
  landingEngineLabel: document.getElementById('landingEngineLabel'),
  topSettingsBtn: document.getElementById('topSettingsBtn'),
  titleClipMeta: document.getElementById('titleClipMeta'),
  titleDivider: document.getElementById('titleDivider'),
  titleClipName: document.getElementById('titleClipName'),
  titleClipRes: document.getElementById('titleClipRes'),
  titleClipFps: document.getElementById('titleClipFps'),
  stageTabBar: document.getElementById('stageTabBar'),
  stageTabSwitch: document.getElementById('stageTabSwitch'),

  telCpu: document.getElementById('telCpu'),
  telGpu: document.getElementById('telGpu'),
  telVram: document.getElementById('telVram'),

  videoStagePane: document.getElementById('videoStagePane'),
  weightingsStagePane: document.getElementById('weightingsStagePane'),
  historyStagePane: document.getElementById('historyStagePane'),

  winMinBtn: document.getElementById('winMinBtn'),
  winMaxBtn: document.getElementById('winMaxBtn'),
  winCloseBtn: document.getElementById('winCloseBtn'),

  playerFrame: document.getElementById('playerFrame'),
  videoOriginal: document.getElementById('videoOriginal'),
  videoProcessed: document.getElementById('videoProcessed'),
  splitOverlay: document.getElementById('splitOverlay'),
  splitLine: document.getElementById('splitLine'),
  splitHandle: document.getElementById('splitHandle'),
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
  modeSplitBtn: document.getElementById('modeSplitBtn'),
  modeBlurBtn: document.getElementById('modeBlurBtn'),
  fullscreenBtn: document.getElementById('fullscreenBtn'),

  // Weightings
  weightingsCanvas: document.getElementById('weightingsCanvas'),
  weightingsTooltip: document.getElementById('weightingsTooltip'),
  weightingsFrameLabel: document.getElementById('weightingsFrameLabel'),
  weightingsCurveStat: document.getElementById('weightingsCurveStat'),
  weightingsGammaStat: document.getElementById('weightingsGammaStat'),
  weightingsQuickPills: document.getElementById('weightingsQuickPills'),
  exportConfigBtn: document.getElementById('exportConfigBtn'),
  importConfigBtn: document.getElementById('importConfigBtn'),
  openConfigFolderBtn: document.getElementById('openConfigFolderBtn'),

  // History
  historyList: document.getElementById('historyList'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn'),

  // Queue
  queueCount: document.getElementById('queueCount'),
  queueStrip: document.getElementById('queueStrip'),
  clearQueueBtn: document.getElementById('clearQueueBtn'),

  // Inspector Tabs & Panes
  inspectorTabSwitch: document.getElementById('inspectorTabSwitch'),
  inspectorBlurPane: document.getElementById('inspectorBlurPane'),
  inspectorPresetsPane: document.getElementById('inspectorPresetsPane'),
  inspectorExportPane: document.getElementById('inspectorExportPane'),
  encoderChip: document.getElementById('encoderChip'),

  // Blur tab
  activePresetBadge: document.getElementById('activePresetBadge'),
  presetGrid: document.getElementById('presetGrid'),
  shutterSlider: document.getElementById('shutterSlider'),
  shutterAngleLabel: document.getElementById('shutterAngleLabel'),
  amountSliderWrap: document.getElementById('amountSliderWrap'),
  amountGhostLayer: document.getElementById('amountGhostLayer'),
  amountSlider: document.getElementById('amountSlider'),
  amountValueLabel: document.getElementById('amountValueLabel'),
  framesModeAutoBtn: document.getElementById('framesModeAutoBtn'),
  framesModeManualBtn: document.getElementById('framesModeManualBtn'),
  manualFramesWrap: document.getElementById('manualFramesWrap'),
  manualFramesSlider: document.getElementById('manualFramesSlider'),
  manualFramesVal: document.getElementById('manualFramesVal'),
  interpMethodHint: document.getElementById('interpMethodHint'),
  interpolationGroup: document.getElementById('interpolationGroup'),
  antiGhostGroup: document.getElementById('antiGhostGroup'),
  chkAdaptiveMotion: document.getElementById('chkAdaptiveMotion'),
  chkSceneDetection: document.getElementById('chkSceneDetection'),
  chkGpuPreview: document.getElementById('chkGpuPreview'),
  openSettingsBtn: document.getElementById('openSettingsBtn'),

  // Presets tab
  proPresetsList: document.getElementById('proPresetsList'),
  newPresetNameInput: document.getElementById('newPresetNameInput'),
  savePresetBtn: document.getElementById('savePresetBtn'),
  importPresetBtn: document.getElementById('importPresetBtn'),
  userPresetsList: document.getElementById('userPresetsList'),

  // Export tab
  exportResolution: document.getElementById('exportResolution'),
  fpsGroup: document.getElementById('fpsGroup'),
  exportCodec: document.getElementById('exportCodec'),
  codecHwBadge: document.getElementById('codecHwBadge'),
  rateCrfBtn: document.getElementById('rateCrfBtn'),
  rateBitrateBtn: document.getElementById('rateBitrateBtn'),
  exportQualityWrap: document.getElementById('exportQualityWrap'),
  exportBitrateWrap: document.getElementById('exportBitrateWrap'),
  qualityGroup: document.getElementById('qualityGroup'),
  exportBitrateSlider: document.getElementById('exportBitrateSlider'),
  bitrateValLabel: document.getElementById('bitrateValLabel'),
  exportOutputPath: document.getElementById('exportOutputPath'),
  exportBrowseBtn: document.getElementById('exportBrowseBtn'),
  resetOutputFolderBtn: document.getElementById('resetOutputFolderBtn'),

  // Render footer
  renderIdleState: document.getElementById('renderIdleState'),
  renderBtn: document.getElementById('renderBtn'),
  renderBtnText: document.getElementById('renderBtnText'),
  saveHintText: document.getElementById('saveHintText'),
  renderProgressState: document.getElementById('renderProgressState'),
  renderStatusLabel: document.getElementById('renderStatusLabel'),
  renderPctLabel: document.getElementById('renderPctLabel'),
  renderProgressFill: document.getElementById('renderProgressFill'),
  renderOverallLabel: document.getElementById('renderOverallLabel'),
  renderEtaLabel: document.getElementById('renderEtaLabel'),
  renderOverallFill: document.getElementById('renderOverallFill'),
  cancelRenderBtn: document.getElementById('cancelRenderBtn'),

  dropOverlay: document.getElementById('dropOverlay'),

  // Advanced Config Drawer
  settingsDrawerBackdrop: document.getElementById('settingsDrawerBackdrop'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),
  resetSettingsBtn: document.getElementById('resetSettingsBtn'),
  cfgWeightBarsGrid: document.getElementById('cfgWeightBarsGrid'),
  cfgWeightDesc: document.getElementById('cfgWeightDesc'),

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
  cfgSceneThr: document.getElementById('cfgSceneThr'),
  cfgSceneThrVal: document.getElementById('cfgSceneThrVal'),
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

// ─── Initialization ───────────────────────────────────────────────────────────
async function init() {
  loadPersistedSettings();
  bindWindowControls();
  bindStageTabs();
  bindInspectorTabs();
  bindDragAndDrop();
  bindDualVideoPlayer();
  bindSplitComparator();
  bindStudioControls();
  bindPresetsTab();
  bindExportTab();
  bindAdvancedDrawer();
  bindWeightingsSection();
  bindHistorySection();
  bindIpcListeners();

  syncUiFromSettings();
  updateRangeFill(el.volumeBar);
  updateRangeFill(el.seekBar);
  el.videoOriginal.volume = Number(el.volumeBar.value);
  el.videoOriginal.loop = true;
  el.videoProcessed.loop = true;
  el.videoProcessed.muted = true; // Audio always driven by videoOriginal to avoid double audio

  window.addEventListener('resize', () => {
    refreshAllAnimatedSegments();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  // Load real hardware capabilities, user presets & export history in parallel
  try {
    const [info, presets, history] = await Promise.all([
      window.echoBlur.getSystemInfo(),
      window.echoBlur.listPresets(),
      window.echoBlur.listHistory()
    ]);

    state.capabilities = info?.encoder || null;
    if (info?.encoder?.label) {
      el.encoderChip.textContent = info.encoder.label;
      el.landingEngineLabel.textContent = info.encoder.label;
    }
    if (info?.encoder?.codecs) {
      populateCodecOptions(info.encoder.codecs);
    }
    if (Array.isArray(info?.gpus) && info.gpus.length) {
      el.cfgRifeGpu.innerHTML = info.gpus.map((g, i) => `<option value="${i}">${g}</option>`).join('');
      el.cfgRifeGpu.value = state.settings.rifeGpu || '0';
    }

    state.userPresets = presets || [];
    renderUserPresets();
    state.history = history || [];
    renderHistory();
  } catch {
    el.encoderChip.textContent = 'CPU (x264)';
    el.landingEngineLabel.textContent = 'CPU (x264)';
  }
}

function populateCodecOptions(codecs) {
  const html = ['h264', 'hevc', 'av1']
    .map((key) => {
      const c = codecs[key];
      const label = c ? c.label : key.toUpperCase();
      return `<option value="${key}">${label}</option>`;
    })
    .join('');
  el.exportCodec.innerHTML = html;
  el.cfgEncodePreset.innerHTML = html;
  el.exportCodec.value = state.settings.encodePreset || 'h264';
  el.cfgEncodePreset.value = state.settings.encodePreset || 'h264';
  updateCodecBadge();
}

function updateCodecBadge() {
  const key = state.settings.encodePreset || 'h264';
  const cap = state.capabilities?.codecs?.[key];
  if (!cap) {
    el.codecHwBadge.textContent = 'Auto';
    return;
  }
  el.codecHwBadge.textContent = cap.hw && state.settings.gpuEncoding ? 'Acelerado GPU' : 'Software CPU';
}

function loadPersistedSettings() {
  try {
    const raw = localStorage.getItem('echo_blur_settings_v3');
    if (raw) Object.assign(state.settings, JSON.parse(raw));
  } catch {}
}

function persistSettings() {
  try {
    localStorage.setItem('echo_blur_settings_v3', JSON.stringify(state.settings));
    window.echoBlur.syncDefaultConfig(state.settings);
  } catch {}
}

// ─── Animated Sliding Segmented Indicator ─────────────────────────────────────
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

// ─── Window Controls ──────────────────────────────────────────────────────────
function bindWindowControls() {
  el.winMinBtn.addEventListener('click', () => window.echoBlur.minimize());
  el.winMaxBtn.addEventListener('click', () => window.echoBlur.toggleMaximize());
  el.winCloseBtn.addEventListener('click', () => window.echoBlur.close());
  el.landingPickBtn.addEventListener('click', handlePickClips);
  el.topSettingsBtn.addEventListener('click', openSettingsDrawer);
  el.openSettingsBtn.addEventListener('click', openSettingsDrawer);
}

// ─── Top Stage Tabs (Monitor | Curva de pesos | Historial) ────────────────────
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
      el.historyStagePane.classList.toggle('hidden', tab !== 'history');

      if (tab === 'weightings') {
        requestAnimationFrame(() => drawWeightingsGraph());
      } else if (tab === 'video') {
        requestAnimationFrame(() => updateSegmentedIndicator(el.compareSwitch));
      } else if (tab === 'history') {
        refreshHistoryFromDisk();
      }
    });
  });
}

// ─── Right Inspector Sub-Tabs (Blur | Presets | Exportar) ─────────────────────
function bindInspectorTabs() {
  el.inspectorTabSwitch.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const itab = btn.dataset.itab;
      if (state.inspectorTab === itab) return;
      state.inspectorTab = itab;

      el.inspectorTabSwitch.querySelectorAll('.seg-btn').forEach((b) => {
        const active = b.dataset.itab === itab;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      updateSegmentedIndicator(el.inspectorTabSwitch);

      el.inspectorBlurPane.classList.toggle('hidden', itab !== 'blur');
      el.inspectorPresetsPane.classList.toggle('hidden', itab !== 'presets');
      el.inspectorExportPane.classList.toggle('hidden', itab !== 'export');

      requestAnimationFrame(refreshAllAnimatedSegments);
    });
  });
}

// ─── IPC Listeners (Hardware Telemetry, Thumbs, Progress + ETA, History) ──────
function bindIpcListeners() {
  window.echoBlur.onTelemetry(({ cpuPct, gpuPct, vramUsedMb, vramTotalMb }) => {
    el.telCpu.textContent = `${cpuPct}%`;
    el.telGpu.textContent = `${gpuPct}%`;
    if (vramTotalMb > 0) {
      el.telVram.textContent = `${(vramUsedMb / 1024).toFixed(1)}/${(vramTotalMb / 1024).toFixed(0)} GB`;
    } else if (vramUsedMb > 0) {
      el.telVram.textContent = `${vramUsedMb} MB`;
    } else {
      el.telVram.textContent = 'N/D';
    }
  });

  window.echoBlur.onClipThumbReady(({ clipId, thumbUrl }) => {
    const clip = state.clips.find((c) => c.id === clipId);
    if (clip && thumbUrl) {
      clip.thumbUrl = thumbUrl;
      const box = el.queueStrip.querySelector(`[data-clip-id="${clipId}"] .clip-thumb-box`);
      const fallback = box?.querySelector('.clip-thumb-fallback');
      if (fallback) {
        const img = document.createElement('img');
        img.src = thumbUrl;
        img.alt = '';
        fallback.replaceWith(img);
      }
    }
  });

  window.echoBlur.onPreviewProgress(({ percent }) => {
    if (!state.isPreviewGenerating) return;
    el.previewLoaderText.textContent = `Aplicando blur... ${percent}%`;
  });

  window.echoBlur.onRenderProgress(({ clipId, clipIndex, totalClips, percent, overallPercent, etaSeconds, clipName }) => {
    state.clipProgressMap.set(clipId, percent);
    updateQueueClipProgressDom(clipId, percent);

    const label = totalClips > 1
      ? `Clip ${clipIndex + 1}/${totalClips} · ${clipName}`
      : clipName;
    el.renderStatusLabel.textContent = label;
    el.renderPctLabel.textContent = `${percent}%`;
    el.renderProgressFill.style.width = `${percent}%`;

    el.renderOverallLabel.textContent = `Lote general · ${overallPercent}%`;
    el.renderOverallFill.style.width = `${overallPercent}%`;
    el.renderEtaLabel.textContent = etaSeconds != null
      ? `~${formatTime(etaSeconds)} restantes`
      : 'Calculando tiempo...';
  });

  window.echoBlur.onClipDone(({ clipId, outputPath }) => {
    state.clipProgressMap.delete(clipId);
    const clip = state.clips.find((c) => c.id === clipId);
    if (clip) {
      clip.exportedPath = outputPath;
      renderQueue();
    }
  });

  window.echoBlur.onHistoryUpdated(() => {
    refreshHistoryFromDisk();
  });
}

function updateQueueClipProgressDom(clipId, pct) {
  const card = el.queueStrip.querySelector(`[data-clip-id="${clipId}"]`);
  if (!card) return;
  const bar = card.querySelector('.clip-prog-bar');
  const badge = card.querySelector('.clip-prog-pct');
  const wrap = card.querySelector('.clip-prog-overlay');
  if (wrap) wrap.classList.remove('hidden');
  if (bar) bar.style.width = `${pct}%`;
  if (badge) {
    badge.classList.remove('hidden');
    badge.textContent = `${pct}%`;
  }
}

// ─── Clip Picking & Drag-and-Drop ─────────────────────────────────────────────
async function handlePickClips() {
  if (state.isRendering) return;
  const loaded = await window.echoBlur.pickClips();
  if (loaded && loaded.length) addClips(loaded);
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
    if (loaded.length) addClips(loaded);
    else showToast('No se encontraron archivos de video válidos.', null, 3000);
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
  if (wasEmpty) selectClip(unique[0].id);
}

function switchToEditor() {
  el.landingView.classList.add('hidden');
  el.editorView.classList.remove('hidden');
  el.topSettingsBtn.classList.remove('hidden');
  el.titleClipMeta.classList.remove('hidden');
  el.titleDivider.classList.remove('hidden');
  el.stageTabBar.classList.remove('hidden');
  requestAnimationFrame(refreshAllAnimatedSegments);
}

function switchToLanding() {
  window.echoBlur.cancelPreview();
  stopBothVideos();
  state.clips = [];
  state.activeClipId = null;
  state.previewCache.clear();
  state.clipProgressMap.clear();

  el.editorView.classList.add('hidden');
  el.landingView.classList.remove('hidden');
  el.topSettingsBtn.classList.add('hidden');
  el.titleClipMeta.classList.add('hidden');
  el.titleDivider.classList.add('hidden');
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
  loadDualVideoSources(true);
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
    selectClip(state.clips[Math.min(idx, state.clips.length - 1)].id);
  } else {
    renderQueue();
  }
  updateRenderButtonLabel();
}

function renderQueue() {
  el.queueCount.textContent = String(state.clips.length);
  el.queueStrip.innerHTML = '';

  for (const clip of state.clips) {
    const pct = state.clipProgressMap.get(clip.id);
    const hasPct = typeof pct === 'number';
    const card = document.createElement('div');
    card.className = `clip-card ${clip.id === state.activeClipId ? 'active' : ''}`;
    card.dataset.clipId = clip.id;
    card.addEventListener('click', () => selectClip(clip.id));

    const thumbHtml = clip.thumbUrl
      ? `<img src="${clip.thumbUrl}" alt="" />`
      : `<div class="clip-thumb-fallback">▶</div>`;

    const doneBadge = clip.exportedPath
      ? `<div class="clip-done-badge" title="Exportado — clic para abrir carpeta">✓</div>`
      : '';

    card.innerHTML = `
      <div class="clip-thumb-box">
        ${thumbHtml}
        <span class="clip-prog-pct ${hasPct ? '' : 'hidden'}">${hasPct ? pct + '%' : ''}</span>
        <span class="clip-dur-badge">${formatTime(clip.duration)}</span>
        ${doneBadge}
        <button class="clip-remove-btn" title="Quitar clip">×</button>
        <div class="clip-prog-overlay ${hasPct ? '' : 'hidden'}">
          <div class="clip-prog-bar" style="width:${hasPct ? pct : 0}%"></div>
        </div>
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
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <line x1="12" y1="5" x2="12" y2="19"></line>
      <line x1="5" y1="12" x2="19" y2="12"></line>
    </svg>
    <span>Agregar</span>
  `;
  addCard.addEventListener('click', handlePickClips);
  el.queueStrip.appendChild(addCard);
}

// ─── Synchronized Dual-Video Player + Fullscreen + Split Comparator ───────────
function stopBothVideos() {
  for (const v of [el.videoOriginal, el.videoProcessed]) {
    v.pause();
    v.removeAttribute('src');
    v.load();
  }
}

function playBothVideos() {
  el.videoOriginal.play().catch(() => {});
  if (el.videoProcessed.src && state.compareMode !== 'original') {
    syncProcessedToOriginal(true);
    el.videoProcessed.play().catch(() => {});
  }
}

function pauseBothVideos() {
  el.videoOriginal.pause();
  el.videoProcessed.pause();
}

function syncProcessedToOriginal(force = false) {
  if (!el.videoProcessed.src || !Number.isFinite(el.videoProcessed.duration)) return;
  const origTime = el.videoOriginal.currentTime || 0;
  const procDur = el.videoProcessed.duration || 1;
  // Preview slice is up to 6s from start; clamp cleanly so sync stays frame-accurate
  const target = origTime <= procDur ? origTime : origTime % procDur;
  if (force || Math.abs((el.videoProcessed.currentTime || 0) - target) > 0.045) {
    try { el.videoProcessed.currentTime = target; } catch {}
  }
}

function bindDualVideoPlayer() {
  el.clearQueueBtn.addEventListener('click', () => {
    if (!state.isRendering) switchToLanding();
  });

  const togglePlay = () => {
    if (!el.videoOriginal.src) return;
    if (el.videoOriginal.paused) playBothVideos();
    else pauseBothVideos();
  };

  el.playPauseBtn.addEventListener('click', togglePlay);
  el.videoOriginal.addEventListener('click', togglePlay);
  el.videoProcessed.addEventListener('click', togglePlay);
  el.centerPlayBtn.addEventListener('click', togglePlay);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      el.videoStagePane.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };
  el.fullscreenBtn.addEventListener('click', toggleFullscreen);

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
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;

    if (e.key.toLowerCase() === 'f' && !el.editorView.classList.contains('hidden') && state.stageTab === 'video') {
      e.preventDefault();
      toggleFullscreen();
      return;
    }

    if (
      e.code === 'Space' &&
      !el.editorView.classList.contains('hidden') &&
      el.settingsDrawerBackdrop.classList.contains('hidden') &&
      state.stageTab === 'video'
    ) {
      e.preventDefault();
      togglePlay();
    }
  });

  el.videoOriginal.addEventListener('play', () => {
    el.playIcon.classList.add('hidden');
    el.pauseIcon.classList.remove('hidden');
    el.centerPlayBtn.classList.add('hidden');
    if (el.videoProcessed.src && state.compareMode !== 'original') {
      syncProcessedToOriginal(true);
      el.videoProcessed.play().catch(() => {});
    }
  });

  el.videoOriginal.addEventListener('pause', () => {
    el.playIcon.classList.remove('hidden');
    el.pauseIcon.classList.add('hidden');
    el.centerPlayBtn.classList.remove('hidden');
    el.videoProcessed.pause();
  });

  el.videoOriginal.addEventListener('timeupdate', () => {
    const dur = el.videoOriginal.duration || 0;
    const cur = el.videoOriginal.currentTime || 0;
    el.currentTimeLabel.textContent = formatTime(cur);
    if (dur > 0) {
      el.seekBar.value = String(Math.round((cur / dur) * 1000));
      updateRangeFill(el.seekBar);
    }
    if (state.compareMode !== 'original' && el.videoProcessed.src) {
      syncProcessedToOriginal(false);
    }
  });

  el.seekBar.addEventListener('input', () => {
    const dur = el.videoOriginal.duration || 0;
    if (dur > 0) {
      el.videoOriginal.currentTime = (Number(el.seekBar.value) / 1000) * dur;
      syncProcessedToOriginal(true);
    }
    updateRangeFill(el.seekBar);
  });

  el.volumeBar.addEventListener('input', () => {
    const v = Number(el.volumeBar.value);
    el.videoOriginal.volume = v;
    el.videoOriginal.muted = v === 0;
    updateVolumeIcons();
    updateRangeFill(el.volumeBar);
  });

  el.muteBtn.addEventListener('click', () => {
    el.videoOriginal.muted = !el.videoOriginal.muted;
    updateVolumeIcons();
  });

  el.modeOriginalBtn.addEventListener('click', () => setCompareMode('original'));
  el.modeSplitBtn.addEventListener('click', () => setCompareMode('split'));
  el.modeBlurBtn.addEventListener('click', () => setCompareMode('blur'));
}

function updateVolumeIcons() {
  const muted = el.videoOriginal.muted || el.videoOriginal.volume === 0;
  el.volOnIcon.classList.toggle('hidden', muted);
  el.volOffIcon.classList.toggle('hidden', !muted);
}

function bindSplitComparator() {
  const updateSplitFromClientX = (clientX) => {
    const rect = el.playerFrame.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100));
    state.splitPct = pct;
    applyCompareVisuals();
  };

  el.splitLine.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    state.isDraggingSplit = true;
    el.splitOverlay.classList.add('dragging');
  });

  window.addEventListener('mousemove', (e) => {
    if (!state.isDraggingSplit) return;
    updateSplitFromClientX(e.clientX);
  });

  window.addEventListener('mouseup', () => {
    if (!state.isDraggingSplit) return;
    state.isDraggingSplit = false;
    el.splitOverlay.classList.remove('dragging');
  });

  // Keyboard support for split slider accessibility
  el.splitHandle.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      state.splitPct = Math.max(2, state.splitPct - 2);
      applyCompareVisuals();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      state.splitPct = Math.min(98, state.splitPct + 2);
      applyCompareVisuals();
    }
  });
}

function setCompareMode(mode) {
  if (state.compareMode === mode) return;
  state.compareMode = mode;

  el.modeOriginalBtn.classList.toggle('active', mode === 'original');
  el.modeSplitBtn.classList.toggle('active', mode === 'split');
  el.modeBlurBtn.classList.toggle('active', mode === 'blur');
  updateSegmentedIndicator(el.compareSwitch);

  applyCompareVisuals();
  loadDualVideoSources(false);
}

function applyCompareVisuals() {
  const mode = state.compareMode;
  const hasProc = Boolean(el.videoProcessed.src);

  if (mode === 'original') {
    el.videoProcessed.style.opacity = '0';
    el.videoProcessed.style.pointerEvents = 'none';
    el.splitOverlay.classList.add('hidden');
    el.playerModeBadge.classList.remove('hidden');
    el.playerModeBadge.classList.add('is-original');
    el.playerModeBadgeText.textContent = 'Original';
  } else if (mode === 'split') {
    el.videoProcessed.style.opacity = hasProc ? '1' : '0';
    el.videoProcessed.style.clipPath = `inset(0 0 0 ${state.splitPct.toFixed(2)}%)`;
    el.videoProcessed.style.pointerEvents = 'none';
    el.splitLine.style.left = `${state.splitPct.toFixed(2)}%`;
    el.splitHandle.setAttribute('aria-valuenow', String(Math.round(state.splitPct)));
    el.splitOverlay.classList.remove('hidden');
    el.playerModeBadge.classList.add('hidden');
  } else {
    el.videoProcessed.style.opacity = hasProc ? '1' : '0';
    el.videoProcessed.style.clipPath = 'inset(0 0 0 0)';
    el.videoProcessed.style.pointerEvents = 'auto';
    el.splitOverlay.classList.add('hidden');
    el.playerModeBadge.classList.remove('hidden');
    el.playerModeBadge.classList.remove('is-original');
    el.playerModeBadgeText.textContent = 'Con blur';
  }
}

function getPreviewCacheKey(clip) {
  const s = state.settings;
  return JSON.stringify({
    path: clip.path,
    blurEnabled: s.blurEnabled,
    shutterAngle: s.shutterAngle,
    frameCountMode: s.frameCountMode,
    manualBlurFrames: s.manualBlurFrames,
    interpolationEnabled: s.interpolationEnabled,
    interpolation: s.interpolation,
    interpolationMethod: s.interpolationMethod,
    blurWeighting: s.blurWeighting,
    customWeights: s.blurWeighting === 'custom' ? s.customWeights : null,
    blurGamma: s.blurGamma,
    adaptiveMotion: s.adaptiveMotion,
    antiGhosting: s.antiGhosting,
    sceneDetection: s.sceneDetection,
    sceneThreshold: s.sceneThreshold,
    gaussianStdDev: s.gaussianStdDev,
    gaussianMean: s.gaussianMean,
    gaussianBound: s.gaussianBound
  });
}

function setProcessedPreviewUrl(url) {
  const shouldPlay = !el.videoOriginal.paused;
  if (el.videoProcessed.src === url) {
    applyCompareVisuals();
    return;
  }
  el.videoProcessed.src = url;
  el.videoProcessed.addEventListener(
    'loadedmetadata',
    () => {
      syncProcessedToOriginal(true);
      applyCompareVisuals();
      if (shouldPlay && state.compareMode !== 'original') {
        el.videoProcessed.play().catch(() => {});
      }
    },
    { once: true }
  );
}

function loadDualVideoSources(resetTime = false) {
  const clip = getActiveClip();
  if (!clip) return;

  if (el.videoOriginal.src !== clip.fileUrl) {
    el.videoOriginal.src = clip.fileUrl;
    el.videoOriginal.addEventListener(
      'loadedmetadata',
      () => {
        if (resetTime) el.videoOriginal.currentTime = 0;
        el.videoOriginal.play().catch(() => {});
      },
      { once: true }
    );
  }

  if (
    state.compareMode === 'original' ||
    !state.settings.blurEnabled ||
    state.settings.shutterAngle === 0 ||
    !state.settings.previewEnabled
  ) {
    window.echoBlur.cancelPreview();
    setPreviewLoaderVisible(false);
    applyCompareVisuals();
    return;
  }

  const key = getPreviewCacheKey(clip);
  if (state.previewCache.has(key)) {
    setPreviewLoaderVisible(false);
    setProcessedPreviewUrl(state.previewCache.get(key));
    return;
  }

  // Clear stale processed video if clip changed
  if (resetTime) {
    el.videoProcessed.pause();
    el.videoProcessed.removeAttribute('src');
    el.videoProcessed.load();
    applyCompareVisuals();
  }
  schedulePreviewGeneration();
}

function schedulePreviewGeneration() {
  clearTimeout(state.previewDebounceTimer);
  if (state.compareMode === 'original' || state.isRendering || !state.settings.previewEnabled) return;

  const clip = getActiveClip();
  if (!clip || !state.settings.blurEnabled || state.settings.shutterAngle === 0) return;

  const key = getPreviewCacheKey(clip);
  if (state.previewCache.has(key)) {
    setPreviewLoaderVisible(false);
    setProcessedPreviewUrl(state.previewCache.get(key));
    return;
  }

  setPreviewLoaderVisible(true, 'Aplicando blur...');
  state.previewDebounceTimer = setTimeout(async () => {
    const active = getActiveClip();
    if (!active || active.id !== clip.id || state.compareMode === 'original') return;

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
      if (getActiveClip()?.id === clip.id && state.compareMode !== 'original' && getPreviewCacheKey(clip) === key) {
        setPreviewLoaderVisible(false);
        setProcessedPreviewUrl(result.previewUrl);
      }
    } else if (!result?.cancelled) {
      setPreviewLoaderVisible(false);
    }
  }, 280);
}

function setPreviewLoaderVisible(visible, text = 'Aplicando blur...') {
  el.previewLoader.classList.toggle('hidden', !visible);
  if (visible) el.previewLoaderText.textContent = text;
}

// ─── Slider Motion-Blur Ghost Trail Engine ────────────────────────────────────
const sliderGhost = { dots: [], history: [], rafId: null, glideRaf: null };

function initSliderGhostTrail() {
  if (!el.amountGhostLayer) return;
  el.amountGhostLayer.innerHTML = '';
  sliderGhost.dots = [];
  for (let i = 0; i < 7; i++) {
    const dot = document.createElement('span');
    dot.className = 'slider-ghost-dot';
    el.amountGhostLayer.appendChild(dot);
    sliderGhost.dots.push(dot);
  }
  const initNorm = Number(el.amountSlider.value) / 200;
  sliderGhost.history = Array(9).fill(initNorm);
}

function wakeSliderGhostLoop() {
  if (sliderGhost.rafId) return;
  const tick = () => {
    const curNorm = Number(el.amountSlider.value) / 200;
    const h = sliderGhost.history;
    h[0] = curNorm;
    let maxSpread = 0;
    for (let i = 1; i < h.length; i++) {
      h[i] += (h[i - 1] - h[i]) * 0.42;
      maxSpread = Math.max(maxSpread, Math.abs(h[i] - curNorm));
    }
    const trackW = el.amountSlider.clientWidth || 260;
    const thumbR = 7;
    const usableW = Math.max(10, trackW - thumbR * 2);

    for (let i = 0; i < sliderGhost.dots.length; i++) {
      const dot = sliderGhost.dots[i];
      const posNorm = h[i + 1];
      const dist = Math.abs(posNorm - curNorm);
      const px = thumbR + posNorm * usableW;
      const falloff = 1 - i / sliderGhost.dots.length;
      const op = dist > 0.002 ? Math.min(0.62, dist * 13 * falloff) : 0;
      const scale = 0.78 + 0.22 * falloff;
      dot.style.transform = `translate(${px.toFixed(1)}px, -50%) translateX(-50%) scale(${scale.toFixed(2)})`;
      dot.style.opacity = op.toFixed(3);
    }

    if (maxSpread > 0.0015) sliderGhost.rafId = requestAnimationFrame(tick);
    else {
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
  const duration = 260;
  const startTime = performance.now();
  wakeSliderGhostLoop();

  const step = (now) => {
    const t = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const cur = startVal + diff * eased;
    el.amountSlider.value = String(cur);
    el.amountValueLabel.textContent = `${Math.round(cur)} %`;
    updateRangeFill(el.amountSlider);
    wakeSliderGhostLoop();
    if (t < 1) sliderGhost.glideRaf = requestAnimationFrame(step);
    else {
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
  btn._whooshTimer = setTimeout(() => btn.classList.remove('whoosh'), 460);
}

function markAsCustomPreset() {
  state.settings.proPreset = 'custom';
  state.activeUserPresetId = null;
  updateProPresetHighlights();
}

// ─── Blur Studio Tab Controls ─────────────────────────────────────────────────
function bindStudioControls() {
  initSliderGhostTrail();

  el.presetGrid.querySelectorAll('.preset-card').forEach((btn) => {
    btn.addEventListener('mouseenter', () => triggerPresetWhoosh(btn));
    btn.addEventListener('click', () => {
      if (state.isRendering) return;
      triggerPresetWhoosh(btn);
      const newAmount = Number(btn.dataset.amount);
      state.settings.preset = btn.dataset.preset;
      state.settings.amount = newAmount;
      state.settings.shutterAngle = Math.round(newAmount * 1.8);
      state.settings.blurEnabled = true;
      markAsCustomPreset();

      highlightPresetCards();
      animateAmountSliderTo(newAmount);
      el.shutterSlider.value = String(state.settings.shutterAngle);
      el.shutterAngleLabel.textContent = `${state.settings.shutterAngle}°`;
      updateRangeFill(el.shutterSlider);
      el.cfgBlurAmount.value = (newAmount / 100).toFixed(2);
      el.cfgBlurAmountVal.textContent = (newAmount / 100).toFixed(2);
      updateRangeFill(el.cfgBlurAmount);

      persistSettings();
      schedulePreviewGeneration();
      if (state.stageTab === 'weightings') drawWeightingsGraph();
    });
  });

  // Shutter Angle slider (0..360° synced with Intensity 0..200%)
  el.shutterSlider.addEventListener('input', () => {
    const deg = Number(el.shutterSlider.value);
    const pct = Math.round(deg / 1.8);
    state.settings.shutterAngle = deg;
    state.settings.amount = pct;
    state.settings.preset = matchPresetForAmount(pct);
    markAsCustomPreset();

    el.shutterAngleLabel.textContent = `${deg}°`;
    el.amountSlider.value = String(pct);
    el.amountValueLabel.textContent = `${pct} %`;
    el.cfgBlurAmount.value = (pct / 100).toFixed(2);
    el.cfgBlurAmountVal.textContent = (pct / 100).toFixed(2);
    updateRangeFill(el.shutterSlider);
    updateRangeFill(el.amountSlider);
    updateRangeFill(el.cfgBlurAmount);
    highlightPresetCards();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.shutterSlider.addEventListener('change', () => {
    persistSettings();
    schedulePreviewGeneration();
  });

  // Intensity slider
  el.amountSlider.addEventListener('input', () => {
    if (sliderGhost.glideRaf) { cancelAnimationFrame(sliderGhost.glideRaf); sliderGhost.glideRaf = null; }
    const val = Math.round(Number(el.amountSlider.value));
    const deg = Math.round(val * 1.8);
    state.settings.amount = val;
    state.settings.shutterAngle = deg;
    state.settings.preset = matchPresetForAmount(val);
    markAsCustomPreset();

    el.amountValueLabel.textContent = `${val} %`;
    el.shutterSlider.value = String(deg);
    el.shutterAngleLabel.textContent = `${deg}°`;
    el.cfgBlurAmount.value = (val / 100).toFixed(2);
    el.cfgBlurAmountVal.textContent = (val / 100).toFixed(2);
    updateRangeFill(el.amountSlider);
    updateRangeFill(el.shutterSlider);
    updateRangeFill(el.cfgBlurAmount);
    wakeSliderGhostLoop();
    highlightPresetCards();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.amountSlider.addEventListener('change', () => {
    persistSettings();
    if (state.settings.amount === 0) loadDualVideoSources(false);
    else schedulePreviewGeneration();
  });

  // Frame count mode (Auto / Manual)
  const setFrameMode = (mode) => {
    state.settings.frameCountMode = mode;
    el.framesModeAutoBtn.classList.toggle('active', mode === 'auto');
    el.framesModeManualBtn.classList.toggle('active', mode === 'manual');
    el.manualFramesWrap.classList.toggle('hidden', mode !== 'manual');
    markAsCustomPreset();
    persistSettings();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
    schedulePreviewGeneration();
  };
  el.framesModeAutoBtn.addEventListener('click', () => setFrameMode('auto'));
  el.framesModeManualBtn.addEventListener('click', () => setFrameMode('manual'));

  el.manualFramesSlider.addEventListener('input', () => {
    const f = Number(el.manualFramesSlider.value);
    state.settings.manualBlurFrames = f;
    el.manualFramesVal.textContent = `${f} cuadros`;
    updateRangeFill(el.manualFramesSlider);
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });
  el.manualFramesSlider.addEventListener('change', () => {
    markAsCustomPreset();
    persistSettings();
    schedulePreviewGeneration();
  });

  // Interpolation & Anti-ghosting segmented controls
  bindSegmentedGroup(el.interpolationGroup, (val) => {
    state.settings.interpolation = val;
    if (val === 'No') {
      state.settings.interpolationEnabled = false;
    } else {
      state.settings.interpolationEnabled = true;
      state.settings.interpolatedFps = Number(val);
    }
    markAsCustomPreset();
    syncUiFromSettings();
    persistSettings();
    schedulePreviewGeneration();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  bindSegmentedGroup(el.antiGhostGroup, (val) => {
    state.settings.antiGhosting = val;
    markAsCustomPreset();
    persistSettings();
    schedulePreviewGeneration();
  });

  // Smart checkboxes
  el.chkAdaptiveMotion.addEventListener('change', () => {
    state.settings.adaptiveMotion = el.chkAdaptiveMotion.checked;
    markAsCustomPreset();
    persistSettings();
    schedulePreviewGeneration();
  });
  el.chkSceneDetection.addEventListener('change', () => {
    state.settings.sceneDetection = el.chkSceneDetection.checked;
    markAsCustomPreset();
    persistSettings();
    schedulePreviewGeneration();
  });
  el.chkGpuPreview.addEventListener('change', () => {
    state.settings.gpuPreview = el.chkGpuPreview.checked;
    persistSettings();
  });

  el.renderBtn.addEventListener('click', startBatchRender);
  el.cancelRenderBtn.addEventListener('click', () => window.echoBlur.cancelRender());
}

// ─── Presets Tab (Pro Presets + User CRUD + Import/Export) ────────────────────
function bindPresetsTab() {
  el.proPresetsList.querySelectorAll('.pro-preset-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.proPreset;
      state.activeUserPresetId = null;
      if (key === 'custom') {
        state.settings.proPreset = 'custom';
        updateProPresetHighlights();
        persistSettings();
        return;
      }
      const preset = PRO_PRESETS[key];
      if (!preset) return;
      Object.assign(state.settings, {
        proPreset: key,
        amount: preset.amount,
        shutterAngle: preset.shutterAngle,
        preset: matchPresetForAmount(preset.amount),
        frameCountMode: preset.frameCountMode,
        interpolationEnabled: preset.interpolationEnabled,
        interpolation: preset.interpolation,
        interpolatedFps: preset.interpolatedFps,
        fps: preset.fps,
        blurWeighting: preset.blurWeighting,
        blurGamma: preset.blurGamma,
        antiGhosting: preset.antiGhosting,
        adaptiveMotion: preset.adaptiveMotion,
        sceneDetection: preset.sceneDetection,
        blurEnabled: true
      });
      syncUiFromSettings();
      persistSettings();
      schedulePreviewGeneration();
      if (state.stageTab === 'weightings') drawWeightingsGraph();
      showToast(`Preset aplicado: ${preset.label}`, null, 2200);
    });
  });

  el.savePresetBtn.addEventListener('click', async () => {
    const name = el.newPresetNameInput.value.trim();
    if (!name) {
      el.newPresetNameInput.focus();
      showToast('Escribí un nombre para guardar el preset.', null, 2200);
      return;
    }
    const existing = state.userPresets.find((p) => p.name.toLowerCase() === name.toLowerCase());
    const res = await window.echoBlur.savePreset({
      id: existing?.id,
      name,
      description: `${state.settings.shutterAngle}° · ${state.settings.fps} FPS · ${WEIGHT_NAMES[state.settings.blurWeighting] || 'Uniforme'}`,
      settings: { ...state.settings }
    });
    if (res?.ok) {
      state.userPresets = res.presets;
      state.activeUserPresetId = res.saved.id;
      el.newPresetNameInput.value = '';
      renderUserPresets();
      updateProPresetHighlights();
      showToast(existing ? `Preset "${name}" actualizado.` : `Preset "${name}" guardado.`, null, 2400);
    }
  });

  el.importPresetBtn.addEventListener('click', async () => {
    const res = await window.echoBlur.importPreset();
    if (res?.ok) {
      state.userPresets = res.presets;
      renderUserPresets();
      applyUserPreset(res.imported);
      showToast(`Preset "${res.imported.name}" importado.`, null, 2600);
    } else if (!res?.canceled) {
      showToast(`No se pudo importar: ${res?.error || 'archivo inválido'}`, null, 3200);
    }
  });
}

function applyUserPreset(preset) {
  if (!preset?.settings) return;
  Object.assign(state.settings, preset.settings);
  state.settings.proPreset = 'custom';
  state.activeUserPresetId = preset.id;
  syncUiFromSettings();
  persistSettings();
  renderUserPresets();
  schedulePreviewGeneration();
  if (state.stageTab === 'weightings') drawWeightingsGraph();
}

function renderUserPresets() {
  if (!state.userPresets.length) {
    el.userPresetsList.innerHTML = `<div class="user-preset-empty">Aún no guardaste presets propios.</div>`;
    return;
  }
  el.userPresetsList.innerHTML = '';
  for (const p of state.userPresets) {
    const row = document.createElement('div');
    row.className = `user-preset-row ${p.id === state.activeUserPresetId ? 'active' : ''}`;
    row.innerHTML = `
      <button type="button" class="user-preset-btn" title="${p.description || ''}">${p.name}</button>
      <div class="user-preset-actions">
        <button type="button" class="icon-btn btn-upd" title="Actualizar con ajustes actuales">
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline></svg>
        </button>
        <button type="button" class="icon-btn btn-exp" title="Exportar preset">
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
        </button>
        <button type="button" class="icon-btn btn-del" title="Eliminar preset">
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>
      </div>
    `;
    row.querySelector('.user-preset-btn').addEventListener('click', () => {
      applyUserPreset(p);
      showToast(`Preset "${p.name}" aplicado.`, null, 2000);
    });
    row.querySelector('.btn-upd').addEventListener('click', async () => {
      const res = await window.echoBlur.savePreset({
        id: p.id,
        name: p.name,
        description: `${state.settings.shutterAngle}° · ${state.settings.fps} FPS`,
        settings: { ...state.settings }
      });
      if (res?.ok) {
        state.userPresets = res.presets;
        renderUserPresets();
        showToast(`Preset "${p.name}" actualizado.`, null, 2000);
      }
    });
    row.querySelector('.btn-exp').addEventListener('click', async () => {
      const res = await window.echoBlur.exportPreset(p);
      if (res?.ok) showToast('Preset exportado.', () => window.echoBlur.revealFile(res.filePath), 4000);
    });
    row.querySelector('.btn-del').addEventListener('click', async () => {
      const res = await window.echoBlur.deletePreset(p.id);
      if (res?.ok) {
        state.userPresets = res.presets;
        if (state.activeUserPresetId === p.id) state.activeUserPresetId = null;
        renderUserPresets();
      }
    });
    el.userPresetsList.appendChild(row);
  }
}

function updateProPresetHighlights() {
  const cur = state.settings.proPreset || 'custom';
  el.proPresetsList.querySelectorAll('.pro-preset-item').forEach((btn) => {
    btn.classList.toggle('active', !state.activeUserPresetId && btn.dataset.proPreset === cur);
  });
  const activeUser = state.userPresets.find((p) => p.id === state.activeUserPresetId);
  el.activePresetBadge.textContent = activeUser
    ? activeUser.name
    : (PRO_PRESETS[cur]?.label || 'Personalizado');
}

// ─── Export Tab Controls ──────────────────────────────────────────────────────
function bindExportTab() {
  el.exportResolution.addEventListener('change', () => {
    state.settings.resolution = el.exportResolution.value;
    persistSettings();
  });

  bindSegmentedGroup(el.fpsGroup, (val) => {
    state.settings.fps = Number(val);
    syncUiFromSettings();
    persistSettings();
  });

  el.exportCodec.addEventListener('change', () => {
    state.settings.encodePreset = el.exportCodec.value;
    el.cfgEncodePreset.value = state.settings.encodePreset;
    updateCodecBadge();
    persistSettings();
  });

  const setRateControl = (mode) => {
    state.settings.rateControl = mode;
    el.rateCrfBtn.classList.toggle('active', mode === 'crf');
    el.rateBitrateBtn.classList.toggle('active', mode === 'bitrate');
    el.exportQualityWrap.classList.toggle('hidden', mode !== 'crf');
    el.exportBitrateWrap.classList.toggle('hidden', mode !== 'bitrate');
    persistSettings();
    requestAnimationFrame(() => updateSegmentedIndicator(el.qualityGroup));
  };
  el.rateCrfBtn.addEventListener('click', () => setRateControl('crf'));
  el.rateBitrateBtn.addEventListener('click', () => setRateControl('bitrate'));

  bindSegmentedGroup(el.qualityGroup, (val) => {
    state.settings.quality = val;
    state.settings.qualityCrf = val === 'Máxima' ? 14 : val === 'Alta' ? 18 : 23;
    syncUiFromSettings();
    persistSettings();
  });

  el.exportBitrateSlider.addEventListener('input', () => {
    const mbps = Number(el.exportBitrateSlider.value);
    state.settings.bitrateMbps = mbps;
    el.bitrateValLabel.textContent = `${mbps} Mbps`;
    updateRangeFill(el.exportBitrateSlider);
  });
  el.exportBitrateSlider.addEventListener('change', persistSettings);

  document.querySelectorAll('.mini-chip[data-mbps]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mbps = Number(btn.dataset.mbps);
      state.settings.bitrateMbps = mbps;
      el.exportBitrateSlider.value = String(mbps);
      el.bitrateValLabel.textContent = `${mbps} Mbps`;
      updateRangeFill(el.exportBitrateSlider);
      persistSettings();
    });
  });

  el.exportBrowseBtn.addEventListener('click', async () => {
    const dir = await window.echoBlur.pickOutputFolder();
    if (dir) {
      state.settings.outputPath = dir;
      el.exportOutputPath.value = dir;
      el.cfgOutputPath.value = dir;
      updateSaveHint();
      persistSettings();
    }
  });

  el.resetOutputFolderBtn.addEventListener('click', () => {
    state.settings.outputPath = '';
    el.exportOutputPath.value = '';
    el.cfgOutputPath.value = '';
    updateSaveHint();
    persistSettings();
  });
}

// ─── Export History Tab ───────────────────────────────────────────────────────
function bindHistorySection() {
  el.clearHistoryBtn.addEventListener('click', async () => {
    await window.echoBlur.clearHistory();
    state.history = [];
    renderHistory();
    showToast('Historial vaciado.', null, 2000);
  });
}

async function refreshHistoryFromDisk() {
  try {
    state.history = await window.echoBlur.listHistory();
    renderHistory();
  } catch {}
}

function renderHistory() {
  if (!state.history.length) {
    el.historyList.innerHTML = `<div class="history-empty"><span>Todavía no hay exportaciones registradas.</span></div>`;
    return;
  }

  el.historyList.innerHTML = '';
  for (const item of state.history) {
    const row = document.createElement('div');
    row.className = 'history-row';
    const sizeMb = item.sizeBytes ? `${(item.sizeBytes / 1048576).toFixed(1)} MB` : '—';
    const resStr = item.width && item.height ? `${item.width}×${item.height}` : '';
    const dateStr = item.timestamp ? new Date(item.timestamp).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';

    row.innerHTML = `
      <div class="history-info">
        <span class="history-name" title="${item.outputPath || ''}">${item.outputName || item.clipName}</span>
        <div class="history-meta">
          <span>${resStr}</span>
          <span>${item.fps || 60} FPS</span>
          <span>${item.codec || 'h264'}</span>
          <span>${sizeMb}</span>
          <span>${item.renderSeconds || 0}s</span>
          <span>${item.presetName || 'Personalizado'}</span>
          <span>${dateStr}</span>
        </div>
      </div>
      <div class="history-actions">
        <button type="button" class="btn-secondary-sm btn-play-out" ${item.exists === false ? 'disabled' : ''}>Abrir</button>
        <button type="button" class="btn-secondary-sm btn-rev-out" ${item.exists === false ? 'disabled' : ''}>Carpeta</button>
        <button type="button" class="icon-btn btn-rm-out" title="Quitar del historial">×</button>
      </div>
    `;

    row.querySelector('.btn-play-out').addEventListener('click', () => window.echoBlur.openFile(item.outputPath));
    row.querySelector('.btn-rev-out').addEventListener('click', () => window.echoBlur.revealFile(item.outputPath));
    row.querySelector('.btn-rm-out').addEventListener('click', async () => {
      const res = await window.echoBlur.removeHistoryItem(item.id);
      if (res?.ok) {
        state.history = res.history;
        renderHistory();
      }
    });
    el.historyList.appendChild(row);
  }
}

// ─── Advanced Config Drawer ───────────────────────────────────────────────────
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
    state.activeUserPresetId = null;
    syncUiFromSettings();
    persistSettings();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
    showToast('Configuración restablecida.', null, 2200);
  });

  el.cfgBlurEnabled.addEventListener('change', () => {
    state.settings.blurEnabled = el.cfgBlurEnabled.checked;
    el.cfgBlurGroup.classList.toggle('disabled', !state.settings.blurEnabled);
    persistSettings();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.cfgBlurAmount.addEventListener('input', () => {
    const dec = Number(el.cfgBlurAmount.value);
    const pct = Math.round(dec * 100);
    state.settings.amount = pct;
    state.settings.shutterAngle = Math.round(pct * 1.8);
    state.settings.preset = matchPresetForAmount(pct);
    el.cfgBlurAmountVal.textContent = dec.toFixed(2);
    el.amountSlider.value = String(pct);
    el.amountValueLabel.textContent = `${pct} %`;
    el.shutterSlider.value = String(state.settings.shutterAngle);
    el.shutterAngleLabel.textContent = `${state.settings.shutterAngle}°`;
    updateRangeFill(el.cfgBlurAmount);
    updateRangeFill(el.amountSlider);
    updateRangeFill(el.shutterSlider);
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
    btn.addEventListener('mouseleave', () => updateWeightBarButtons());
  });

  el.cfgBlurGamma.addEventListener('input', () => {
    const v = Number(el.cfgBlurGamma.value);
    state.settings.blurGamma = v;
    el.cfgBlurGammaVal.textContent = v.toFixed(2);
    updateRangeFill(el.cfgBlurGamma);
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.cfgInterpEnabled.addEventListener('change', () => {
    state.settings.interpolationEnabled = el.cfgInterpEnabled.checked;
    state.settings.interpolation = el.cfgInterpEnabled.checked ? nearestInterpPill(state.settings.interpolatedFps) : 'No';
    el.cfgInterpGroup.classList.toggle('disabled', !state.settings.interpolationEnabled);
    syncInterpSegment();
    persistSettings();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });

  el.cfgInterpScaleFps.addEventListener('change', () => { state.settings.interpolateByScaling = el.cfgInterpScaleFps.checked; persistSettings(); });
  el.cfgInterpFps.addEventListener('input', () => {
    const v = Number(el.cfgInterpFps.value);
    state.settings.interpolatedFps = v;
    state.settings.interpolation = nearestInterpPill(v);
    el.cfgInterpFpsVal.textContent = `${v} fps`;
    updateRangeFill(el.cfgInterpFps);
    syncInterpSegment();
    if (state.stageTab === 'weightings') drawWeightingsGraph();
  });
  el.cfgInterpMethod.addEventListener('change', () => { state.settings.interpolationMethod = el.cfgInterpMethod.value; updateInterpHint(); persistSettings(); });
  el.cfgPreInterp.addEventListener('change', () => { state.settings.preInterpolation = el.cfgPreInterp.checked; persistSettings(); });

  el.cfgDeduplicate.addEventListener('change', () => {
    state.settings.deduplicate = el.cfgDeduplicate.checked;
    el.cfgDedupGroup.classList.toggle('disabled', !state.settings.deduplicate);
    persistSettings();
  });
  el.cfgDedupMethod.addEventListener('change', () => { state.settings.deduplicateMethod = el.cfgDedupMethod.value; persistSettings(); });

  el.cfgEncodePreset.addEventListener('change', () => {
    state.settings.encodePreset = el.cfgEncodePreset.value;
    el.exportCodec.value = state.settings.encodePreset;
    updateCodecBadge();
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
  el.cfgPreviewEnabled.addEventListener('change', () => { state.settings.previewEnabled = el.cfgPreviewEnabled.checked; persistSettings(); });
  el.cfgDetailedFilenames.addEventListener('change', () => { state.settings.detailedFilenames = el.cfgDetailedFilenames.checked; persistSettings(); });
  el.cfgCopyDates.addEventListener('change', () => { state.settings.copyDates = el.cfgCopyDates.checked; persistSettings(); });
  el.cfgOutputPath.addEventListener('input', () => {
    state.settings.outputPath = el.cfgOutputPath.value.trim();
    el.exportOutputPath.value = state.settings.outputPath;
    updateSaveHint();
  });
  el.cfgBrowseOutputBtn.addEventListener('click', async () => {
    const dir = await window.echoBlur.pickOutputFolder();
    if (dir) {
      state.settings.outputPath = dir;
      el.cfgOutputPath.value = dir;
      el.exportOutputPath.value = dir;
      updateSaveHint();
      persistSettings();
    }
  });

  el.cfgGpuDecoding.addEventListener('change', () => { state.settings.gpuDecoding = el.cfgGpuDecoding.checked; persistSettings(); });
  el.cfgGpuInterp.addEventListener('change', () => { state.settings.gpuInterpolation = el.cfgGpuInterp.checked; persistSettings(); });
  el.cfgGpuEncoding.addEventListener('change', () => {
    state.settings.gpuEncoding = el.cfgGpuEncoding.checked;
    updateCodecBadge();
    persistSettings();
  });
  el.cfgRifeGpu.addEventListener('change', () => { state.settings.rifeGpu = el.cfgRifeGpu.value; persistSettings(); });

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
  el.cfgAdjustAudioPitch.addEventListener('change', () => { state.settings.adjustAudioPitch = el.cfgAdjustAudioPitch.checked; persistSettings(); });

  el.cfgFiltersEnabled.addEventListener('change', () => { state.settings.filtersEnabled = el.cfgFiltersEnabled.checked; persistSettings(); });
  el.cfgAdvancedEnabled.addEventListener('change', () => {
    state.settings.advancedEnabled = el.cfgAdvancedEnabled.checked;
    el.cfgAdvancedGroup.classList.toggle('hidden', !state.settings.advancedEnabled);
    persistSettings();
  });
  el.cfgSceneThr.addEventListener('input', () => {
    const v = Number(el.cfgSceneThr.value);
    state.settings.sceneThreshold = v;
    el.cfgSceneThrVal.textContent = v.toFixed(2);
    updateRangeFill(el.cfgSceneThr);
  });
  el.cfgDedupRange.addEventListener('input', () => {
    const v = Number(el.cfgDedupRange.value);
    state.settings.deduplicateRange = v;
    el.cfgDedupRangeVal.textContent = String(v);
    updateRangeFill(el.cfgDedupRange);
  });
  el.cfgDedupThreshold.addEventListener('input', () => { state.settings.deduplicateThreshold = Number(el.cfgDedupThreshold.value) || 0.001; });
  el.cfgContainer.addEventListener('input', () => { state.settings.container = el.cfgContainer.value.trim() || 'mp4'; });
  el.cfgCustomFilters.addEventListener('input', () => { state.settings.customFfmpegFilters = el.cfgCustomFilters.value; });
  el.cfgDebug.addEventListener('change', () => { state.settings.debug = el.cfgDebug.checked; });
  el.cfgSvpPreset.addEventListener('change', () => { state.settings.svpPreset = el.cfgSvpPreset.value; });
  el.cfgSvpAlgo.addEventListener('change', () => { state.settings.svpAlgorithm = el.cfgSvpAlgo.value; });
  el.cfgSvpBlockSize.addEventListener('change', () => { state.settings.svpBlockSize = el.cfgSvpBlockSize.value; });
  el.cfgSvpMaskArea.addEventListener('input', () => {
    const v = Number(el.cfgSvpMaskArea.value);
    state.settings.svpMaskArea = v;
    el.cfgSvpMaskAreaVal.textContent = String(v);
    updateRangeFill(el.cfgSvpMaskArea);
  });
  el.cfgRifeModel.addEventListener('input', () => { state.settings.rifeModel = el.cfgRifeModel.value; });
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

// ─── Sync All UI Elements From State ──────────────────────────────────────────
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

function setActiveSegment(container, value) {
  container.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.value === value);
  });
  updateSegmentedIndicator(container);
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

function syncUiFromSettings() {
  const s = state.settings;
  highlightPresetCards();
  updateProPresetHighlights();

  el.shutterSlider.value = String(s.shutterAngle ?? Math.round(s.amount * 1.8));
  el.shutterAngleLabel.textContent = `${s.shutterAngle ?? Math.round(s.amount * 1.8)}°`;
  updateRangeFill(el.shutterSlider);

  el.amountSlider.value = String(s.amount);
  el.amountValueLabel.textContent = `${s.amount} %`;
  updateRangeFill(el.amountSlider);

  const isManual = s.frameCountMode === 'manual';
  el.framesModeAutoBtn.classList.toggle('active', !isManual);
  el.framesModeManualBtn.classList.toggle('active', isManual);
  el.manualFramesWrap.classList.toggle('hidden', !isManual);
  el.manualFramesSlider.value = String(s.manualBlurFrames || 13);
  el.manualFramesVal.textContent = `${s.manualBlurFrames || 13} cuadros`;
  updateRangeFill(el.manualFramesSlider);

  syncInterpSegment();
  setActiveSegment(el.antiGhostGroup, s.antiGhosting || 'medium');
  el.chkAdaptiveMotion.checked = Boolean(s.adaptiveMotion);
  el.chkSceneDetection.checked = s.sceneDetection !== false;
  el.chkGpuPreview.checked = s.gpuPreview !== false;

  // Export tab
  el.exportResolution.value = s.resolution || 'original';
  syncFpsSegment();
  el.exportCodec.value = s.encodePreset || 'h264';
  updateCodecBadge();

  const isBitrate = s.rateControl === 'bitrate';
  el.rateCrfBtn.classList.toggle('active', !isBitrate);
  el.rateBitrateBtn.classList.toggle('active', isBitrate);
  el.exportQualityWrap.classList.toggle('hidden', isBitrate);
  el.exportBitrateWrap.classList.toggle('hidden', !isBitrate);
  setActiveSegment(el.qualityGroup, String(s.quality));
  el.exportBitrateSlider.value = String(s.bitrateMbps || 24);
  el.bitrateValLabel.textContent = `${s.bitrateMbps || 24} Mbps`;
  updateRangeFill(el.exportBitrateSlider);
  el.exportOutputPath.value = s.outputPath || '';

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
  el.cfgSceneThr.value = Number(s.sceneThreshold ?? 0.28).toFixed(2);
  el.cfgSceneThrVal.textContent = Number(s.sceneThreshold ?? 0.28).toFixed(2);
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

// ─── Weightings Curve Editor ──────────────────────────────────────────────────
function computeUiFrameCount() {
  const s = state.settings;
  if (!s.blurEnabled || s.shutterAngle <= 0) return 1;
  if (s.frameCountMode === 'manual') return Math.max(3, Math.min(31, Number(s.manualBlurFrames || 13)));
  const intensity = (s.shutterAngle || 180) / 180;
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
    } else {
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
  if (el.cfgWeightDesc) el.cfgWeightDesc.textContent = WEIGHT_DESCRIPTIONS[cur] || '';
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

  el.exportConfigBtn.addEventListener('click', async () => {
    const res = await window.echoBlur.exportConfig(state.settings);
    if (res?.ok) showToast('Configuración exportada.', () => window.echoBlur.revealFile(res.filePath), 5000);
    else if (!res?.canceled) showToast(`Error al exportar: ${res?.error || ''}`, null, 3500);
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

  el.openConfigFolderBtn.addEventListener('click', () => window.echoBlur.openConfigFolder());

  const canvas = el.weightingsCanvas;
  const getGraphGeometry = () => {
    const rect = canvas.getBoundingClientRect();
    const padLeft = 48, padRight = 24, padTop = 22, padBot = 30;
    return {
      rect, padLeft, padRight, padTop, padBot,
      plotW: Math.max(60, rect.width - padLeft - padRight),
      plotH: Math.max(60, rect.height - padTop - padBot)
    };
  };

  const findPointAt = (clientX, clientY) => {
    const { rect, padLeft, padTop, plotW, plotH } = getGraphGeometry();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const n = computeUiFrameCount();
    const weights = getCurrentWeights(n);
    let bestIdx = -1, bestDist = 20;
    for (let i = 0; i < n; i++) {
      const px = n === 1 ? padLeft + plotW / 2 : padLeft + (i / (n - 1)) * plotW;
      const py = padTop + (1 - weights[i]) * plotH;
      const d = Math.hypot(mx - px, my - py);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    return { bestIdx, n, weights };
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
    const { bestIdx, weights } = findPointAt(e.clientX, e.clientY);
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
        el.weightingsTooltip.textContent = `Cuadro ${state.draggingWeightIdx + 1} · ${norm.toFixed(2)} (${((norm / total) * 100).toFixed(1)}%)`;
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
        el.weightingsTooltip.textContent = `Cuadro ${bestIdx + 1} · ${weights[bestIdx].toFixed(2)} (${((weights[bestIdx] / total) * 100).toFixed(1)}%)`;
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
  el.weightingsCurveStat.textContent = `Perfil: ${WEIGHT_NAMES[state.settings.blurWeighting] || 'Uniforme'}`;
  el.weightingsGammaStat.textContent = `Gamma: ${Number(state.settings.blurGamma ?? 1).toFixed(2)}`;

  const padLeft = 48, padRight = 24, padTop = 22, padBot = 30;
  const plotW = Math.max(60, rect.width - padLeft - padRight);
  const plotH = Math.max(60, rect.height - padTop - padBot);
  const baseY = padTop + plotH;

  ctx.clearRect(0, 0, rect.width, rect.height);
  ctx.font = '10.5px "Segoe UI Variable Text", Inter, system-ui, sans-serif';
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
    ctx.fillStyle = '#8b8b98';
    ctx.fillText(val.toFixed(2), padLeft - 8, gy);
  }

  const pts = weights.map((w, i) => ({
    x: n === 1 ? padLeft + plotW / 2 : padLeft + (i / (n - 1)) * plotW,
    y: padTop + (1 - w) * plotH,
    w
  }));

  if (pts.length > 1) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, baseY);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.lineTo(pts[pts.length - 1].x, baseY);
    ctx.closePath();
    ctx.fillStyle = 'rgba(207, 31, 52, 0.09)';
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const isHot = i === state.hoverWeightIdx || i === state.draggingWeightIdx;
    ctx.strokeStyle = isHot ? '#cf1f34' : '#262630';
    ctx.lineWidth = isHot ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(p.x) + 0.5, p.y);
    ctx.lineTo(Math.round(p.x) + 0.5, baseY);
    ctx.stroke();
    if (n <= 14 || i === 0 || i === n - 1 || i % 2 === 0) {
      ctx.fillStyle = isHot ? '#ececef' : '#8b8b98';
      ctx.fillText(String(i + 1), p.x, baseY + 8);
    }
  }

  if (pts.length > 1) {
    ctx.strokeStyle = '#cf1f34';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const isHot = i === state.hoverWeightIdx || i === state.draggingWeightIdx;
    ctx.beginPath();
    ctx.arc(p.x, p.y, isHot ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = isHot ? '#ffffff' : '#0d0d10';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = isHot ? '#cf1f34' : '#ececef';
    ctx.stroke();
  }
}

// ─── Full Batch Rendering ─────────────────────────────────────────────────────
async function startBatchRender() {
  if (state.isRendering || !state.clips.length) return;

  state.isRendering = true;
  state.clipProgressMap.clear();
  clearTimeout(state.previewDebounceTimer);
  setPreviewLoaderVisible(false);

  el.renderIdleState.classList.add('hidden');
  el.renderProgressState.classList.remove('hidden');
  el.renderProgressFill.style.width = '0%';
  el.renderOverallFill.style.width = '0%';
  el.renderPctLabel.textContent = '0%';
  el.renderOverallLabel.textContent = 'Lote general · 0%';
  el.renderEtaLabel.textContent = 'Calculando tiempo...';
  el.renderStatusLabel.textContent = 'Iniciando motor GPU...';

  const activePresetName = el.activePresetBadge.textContent || 'Personalizado';
  const res = await window.echoBlur.renderBatch({
    clips: state.clips.map((c) => ({
      id: c.id, path: c.path, name: c.name, width: c.width, height: c.height, fps: c.fps, duration: c.duration
    })),
    options: { ...state.settings },
    presetName: activePresetName
  });

  state.isRendering = false;
  state.clipProgressMap.clear();
  el.renderProgressState.classList.add('hidden');
  el.renderIdleState.classList.remove('hidden');
  renderQueue();

  if (res?.cancelled) {
    showToast('Renderizado cancelado.', null, 2800);
    return;
  }

  const succeeded = (res?.results || []).filter((r) => r.ok);
  const failed = (res?.results || []).filter((r) => !r.ok);

  if (succeeded.length) {
    const lastOut = succeeded[succeeded.length - 1].outputPath;
    const msg = succeeded.length === 1
      ? 'Clip blureado con éxito.'
      : `${succeeded.length} clips blureados con éxito.`;
    showToast(msg, () => window.echoBlur.revealFile(lastOut), 7000);
  } else if (failed.length) {
    showToast(`Error al procesar: ${failed[0].error || 'revisá el clip'}`, null, 5000);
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
    el.toastActionBtn.onclick = () => { actionFn(); el.toastEl.classList.add('hidden'); };
  } else {
    el.toastActionBtn.classList.add('hidden');
    el.toastActionBtn.onclick = null;
  }
  el.toastEl.classList.remove('hidden');
  state.toastTimer = setTimeout(() => el.toastEl.classList.add('hidden'), durationMs);
}

init();
