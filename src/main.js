const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const engine = require('./ffmpeg-engine');
const SystemMonitor = require('./system-monitor');

let mainWindow = null;
let activePreviewJob = null;
let activeRenderJob = null;
let renderBatchCancelled = false;
const sysMonitor = new SystemMonitor();

const VIDEO_EXTENSIONS = ['mp4', 'mkv', 'mov', 'avi', 'webm', 'm4v', 'flv', 'wmv'];

function getConfigDir() {
  const dir = path.join(app.getPath('userData'), 'configs');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getPresetsFile() {
  return path.join(app.getPath('userData'), 'presets.json');
}

function getHistoryFile() {
  return path.join(app.getPath('userData'), 'history.json');
}

function readJsonArray(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonArray(filePath, arr) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(arr, null, 2), 'utf-8');
  } catch {}
}

function createWindow() {
  const iconPath = path.join(__dirname, 'renderer', 'assets', 'app-icon.png');

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 820,
    minWidth: 1080,
    minHeight: 680,
    frame: false,
    backgroundColor: '#09090b',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized', false);
  });

  sysMonitor.start((metrics) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('system:telemetry', metrics);
    }
  });
}

app.whenReady().then(() => {
  getConfigDir();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  sysMonitor.stop();
  if (activePreviewJob) activePreviewJob.cancel();
  if (activeRenderJob) activeRenderJob.cancel();
  engine.cleanupTempCache();
  if (process.platform !== 'darwin') app.quit();
});

// ─── Window controls ──────────────────────────────────────────────────────────
ipcMain.on('window:minimize', () => mainWindow?.minimize());
ipcMain.on('window:toggle-maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('window:close', () => mainWindow?.close());

// ─── System / Hardware capabilities ───────────────────────────────────────────
ipcMain.handle('system:info', async () => {
  const [encoder, gpus] = await Promise.all([
    engine.detectHardwareEncoder(),
    engine.detectGpuDevices()
  ]);
  return {
    videosDir: app.getPath('videos'),
    configDir: getConfigDir(),
    encoder,
    gpus
  };
});

// ─── Native file dialogs ──────────────────────────────────────────────────────
ipcMain.handle('dialog:pick-clips', async () => {
  const videosPath = app.getPath('videos');
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Elegir clips de video',
    defaultPath: videosPath,
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Videos', extensions: VIDEO_EXTENSIONS },
      { name: 'Todos los archivos', extensions: ['*'] }
    ]
  });

  if (result.canceled || !result.filePaths.length) return [];
  return loadClipMetadataFast(result.filePaths);
});

ipcMain.handle('dialog:pick-output-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Elegir carpeta de destino',
    defaultPath: app.getPath('videos'),
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle('clips:inspect', async (_event, filePaths) => {
  const validPaths = (filePaths || []).filter((fp) => {
    if (!fp || !fs.existsSync(fp)) return false;
    const ext = path.extname(fp).replace('.', '').toLowerCase();
    return VIDEO_EXTENSIONS.includes(ext);
  });
  return loadClipMetadataFast(validPaths);
});

async function loadClipMetadataFast(filePaths) {
  const probed = await Promise.all(
    filePaths.map(async (fp) => {
      try {
        const meta = await engine.probeVideo(fp);
        return {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          path: fp,
          fileUrl: pathToFileURL(fp).href,
          name: path.basename(fp),
          dir: path.dirname(fp),
          width: meta.width,
          height: meta.height,
          fps: meta.fps,
          duration: meta.duration,
          size: meta.size,
          hasAudio: meta.hasAudio,
          thumbUrl: ''
        };
      } catch (err) {
        console.error('Error inspeccionando clip:', fp, err.message);
        return null;
      }
    })
  );

  const clips = probed.filter(Boolean);

  for (const clip of clips) {
    engine
      .generateThumbnail(clip.path, clip.duration)
      .then((thumbPath) => {
        mainWindow?.webContents.send('clip:thumb-ready', {
          clipId: clip.id,
          thumbUrl: pathToFileURL(thumbPath).href
        });
      })
      .catch(() => {});
  }

  return clips;
}

// ─── Custom Presets CRUD & Import/Export ──────────────────────────────────────
ipcMain.handle('presets:list', () => readJsonArray(getPresetsFile()));

ipcMain.handle('presets:save', (_event, preset) => {
  const list = readJsonArray(getPresetsFile());
  const existingIdx = list.findIndex((p) => p.id === preset.id);
  const record = {
    id: preset.id || `user_${Date.now()}`,
    name: String(preset.name || 'Mi preset').trim().slice(0, 36),
    description: String(preset.description || 'Preset personalizado').trim().slice(0, 80),
    settings: preset.settings || {},
    updatedAt: new Date().toISOString()
  };

  if (existingIdx >= 0) list[existingIdx] = record;
  else list.unshift(record);

  writeJsonArray(getPresetsFile(), list);
  return { ok: true, presets: list, saved: record };
});

ipcMain.handle('presets:delete', (_event, presetId) => {
  const list = readJsonArray(getPresetsFile()).filter((p) => p.id !== presetId);
  writeJsonArray(getPresetsFile(), list);
  return { ok: true, presets: list };
});

ipcMain.handle('presets:export', async (_event, presetObj) => {
  const configDir = getConfigDir();
  const safeName = String(presetObj.name || 'preset').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Exportar preset de Echo Blur',
    defaultPath: path.join(configDir, `${safeName}.json`),
    filters: [{ name: 'Preset Echo Blur (JSON)', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  try {
    fs.writeFileSync(result.filePath, JSON.stringify({ echoBlurPreset: true, ...presetObj }, null, 2), 'utf-8');
    return { ok: true, filePath: result.filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('presets:import', async () => {
  const configDir = getConfigDir();
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Importar preset',
    defaultPath: configDir,
    properties: ['openFile'],
    filters: [{ name: 'Preset / Config (JSON, CFG)', extensions: ['json', 'cfg'] }]
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  try {
    const fp = result.filePaths[0];
    const raw = fs.readFileSync(fp, 'utf-8');
    const baseName = path.parse(fp).name;
    let presetData;
    if (fp.toLowerCase().endsWith('.json') || raw.trim().startsWith('{')) {
      const json = JSON.parse(raw);
      presetData = json.settings
        ? { name: json.name || baseName, description: json.description || 'Importado', settings: json.settings }
        : { name: baseName, description: 'Configuración importada', settings: json };
    } else {
      presetData = { name: baseName, description: 'Importado desde .cfg', settings: parseBlurCfg(raw) };
    }

    const list = readJsonArray(getPresetsFile());
    const record = {
      id: `user_${Date.now()}`,
      name: String(presetData.name).slice(0, 36),
      description: String(presetData.description).slice(0, 80),
      settings: presetData.settings,
      updatedAt: new Date().toISOString()
    };
    list.unshift(record);
    writeJsonArray(getPresetsFile(), list);
    return { ok: true, presets: list, imported: record };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// ─── Export History Persistence ───────────────────────────────────────────────
ipcMain.handle('history:list', () => {
  const list = readJsonArray(getHistoryFile());
  return list.map((item) => ({
    ...item,
    exists: Boolean(item.outputPath && fs.existsSync(item.outputPath))
  }));
});

ipcMain.handle('history:clear', () => {
  writeJsonArray(getHistoryFile(), []);
  return { ok: true };
});

ipcMain.handle('history:remove', (_event, entryId) => {
  const list = readJsonArray(getHistoryFile()).filter((e) => e.id !== entryId);
  writeJsonArray(getHistoryFile(), list);
  return { ok: true, history: list };
});

function appendHistoryEntry(entry) {
  const list = readJsonArray(getHistoryFile());
  list.unshift(entry);
  if (list.length > 100) list.length = 100;
  writeJsonArray(getHistoryFile(), list);
  mainWindow?.webContents.send('history:updated', entry);
}

// ─── Config Export / Import / Open Folder ─────────────────────────────────────
ipcMain.handle('config:export', async (_event, settingsObj) => {
  const configDir = getConfigDir();
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Exportar configuración de Echo Blur',
    defaultPath: path.join(configDir, 'echo-blur-config.json'),
    filters: [
      { name: 'Configuración Echo Blur (JSON)', extensions: ['json'] },
      { name: 'Configuración Blur (CFG)', extensions: ['cfg'] }
    ]
  });

  if (result.canceled || !result.filePath) return { ok: false, canceled: true };

  try {
    if (result.filePath.toLowerCase().endsWith('.cfg')) {
      const lines = [
        '- blur',
        `blur: ${settingsObj.blurEnabled !== false}`,
        `blur amount: ${(Number(settingsObj.amount ?? 100) / 100).toFixed(2)}`,
        `blur output fps: ${settingsObj.fps}`,
        `blur weighting: ${settingsObj.blurWeighting || 'equal'}`,
        `blur gamma: ${Number(settingsObj.blurGamma ?? 1).toFixed(2)}`,
        '',
        '- interpolation',
        `interpolate: ${settingsObj.interpolationEnabled !== false}`,
        `interpolated fps: ${settingsObj.interpolatedFps || 1200}`,
        `interpolation method: ${settingsObj.interpolationMethod || 'svp'}`,
        `pre-interpolation: ${Boolean(settingsObj.preInterpolation)}`,
        '',
        '- rendering',
        `quality: ${settingsObj.qualityCrf ?? 16}`,
        `deduplicate: ${Boolean(settingsObj.deduplicate)}`,
        `deduplicate method: ${settingsObj.deduplicateMethod || 'svp'}`,
        `preview: ${settingsObj.previewEnabled !== false}`,
        `detailed filenames: ${Boolean(settingsObj.detailedFilenames)}`,
        `copy dates: ${Boolean(settingsObj.copyDates)}`,
        `gpu decoding: ${settingsObj.gpuDecoding !== false}`,
        `gpu interpolation: ${settingsObj.gpuInterpolation !== false}`,
        `gpu encoding: ${settingsObj.gpuEncoding !== false}`,
        '',
        '- timescale',
        `timescale: ${Boolean(settingsObj.timescaleEnabled)}`,
        `input timescale: ${Number(settingsObj.inputTimescale ?? 1).toFixed(2)}`,
        `output timescale: ${Number(settingsObj.outputTimescale ?? 1).toFixed(2)}`,
        `adjust timescaled audio pitch: ${Boolean(settingsObj.adjustAudioPitch)}`,
        '',
        '- advanced',
        `deduplicate range: ${settingsObj.deduplicateRange ?? 2}`,
        `deduplicate threshold: ${settingsObj.deduplicateThreshold ?? 0.001}`,
        `video container: ${settingsObj.container || 'mp4'}`,
        `custom ffmpeg filters: ${settingsObj.customFfmpegFilters || ''}`,
        `svp interpolation preset: ${settingsObj.svpPreset || 'weak'}`,
        `svp interpolation algorithm: ${settingsObj.svpAlgorithm || '13'}`,
        `interpolation block size: ${settingsObj.svpBlockSize || '8'}`,
        `interpolation mask area: ${settingsObj.svpMaskArea ?? 0}`,
        `rife model: ${settingsObj.rifeModel || 'rife-v4.26 ensembleFalse'}`,
        `blur weighting gaussian std dev: ${Number(settingsObj.gaussianStdDev ?? 1).toFixed(2)}`,
        `blur weighting gaussian mean: ${Number(settingsObj.gaussianMean ?? 2).toFixed(2)}`,
        `blur weighting gaussian bound: ${settingsObj.gaussianBound || '[0,2]'}`
      ];
      fs.writeFileSync(result.filePath, lines.join('\n'), 'utf-8');
    } else {
      fs.writeFileSync(result.filePath, JSON.stringify(settingsObj, null, 2), 'utf-8');
    }
    return { ok: true, filePath: result.filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('config:import', async () => {
  const configDir = getConfigDir();
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Importar configuración',
    defaultPath: configDir,
    properties: ['openFile'],
    filters: [{ name: 'Configuración (JSON / CFG)', extensions: ['json', 'cfg', 'txt'] }]
  });

  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };

  try {
    const fp = result.filePaths[0];
    const raw = fs.readFileSync(fp, 'utf-8');
    if (fp.toLowerCase().endsWith('.json') || raw.trim().startsWith('{')) {
      return { ok: true, settings: JSON.parse(raw), filePath: fp };
    }
    return { ok: true, settings: parseBlurCfg(raw), filePath: fp };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

function parseBlurCfg(text) {
  const out = {};
  const toBool = (v) => v.toLowerCase() === 'true' || v === '1';
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (!key) continue;

    if (key === 'blur') out.blurEnabled = toBool(val);
    else if (key === 'blur amount') {
      out.amount = Math.round(Number(val) * 100);
      out.shutterAngle = Math.round(Number(val) * 180);
    }
    else if (key === 'blur output fps' || key === 'output fps') out.fps = Number(val);
    else if (key === 'blur weighting') out.blurWeighting = val;
    else if (key === 'blur gamma') out.blurGamma = Number(val);
    else if (key === 'interpolate' || key === 'interpolation') out.interpolationEnabled = toBool(val);
    else if (key === 'interpolated fps') {
      out.interpolatedFps = Number(val);
      out.interpolation = String(val);
    }
    else if (key === 'interpolation method') out.interpolationMethod = val;
    else if (key === 'pre-interpolation') out.preInterpolation = toBool(val);
    else if (key === 'deduplicate') out.deduplicate = toBool(val);
    else if (key === 'deduplicate method') out.deduplicateMethod = val;
    else if (key === 'quality') out.qualityCrf = Number(val);
    else if (key === 'preview') out.previewEnabled = toBool(val);
    else if (key === 'detailed filenames') out.detailedFilenames = toBool(val);
    else if (key === 'copy dates') out.copyDates = toBool(val);
    else if (key === 'gpu decoding') out.gpuDecoding = toBool(val);
    else if (key === 'gpu interpolation') out.gpuInterpolation = toBool(val);
    else if (key === 'gpu encoding') out.gpuEncoding = toBool(val);
    else if (key === 'timescale') out.timescaleEnabled = toBool(val);
    else if (key === 'input timescale') out.inputTimescale = Number(val);
    else if (key === 'output timescale') out.outputTimescale = Number(val);
    else if (key === 'adjust timescaled audio pitch') out.adjustAudioPitch = toBool(val);
    else if (key === 'deduplicate range') out.deduplicateRange = Number(val);
    else if (key === 'deduplicate threshold') out.deduplicateThreshold = Number(val);
    else if (key === 'video container') out.container = val;
    else if (key === 'custom ffmpeg filters') out.customFfmpegFilters = val;
    else if (key === 'svp interpolation preset') out.svpPreset = val;
    else if (key === 'svp interpolation algorithm') out.svpAlgorithm = val;
    else if (key === 'interpolation block size') out.svpBlockSize = val;
    else if (key === 'interpolation mask area') out.svpMaskArea = Number(val);
    else if (key === 'rife model') out.rifeModel = val;
    else if (key === 'blur weighting gaussian std dev') out.gaussianStdDev = Number(val);
    else if (key === 'blur weighting gaussian mean') out.gaussianMean = Number(val);
    else if (key === 'blur weighting gaussian bound') out.gaussianBound = val;
  }
  return out;
}

ipcMain.on('config:open-folder', () => shell.openPath(getConfigDir()));

ipcMain.on('config:sync-default', (_event, settingsObj) => {
  try {
    fs.writeFileSync(path.join(getConfigDir(), 'default.json'), JSON.stringify(settingsObj, null, 2), 'utf-8');
  } catch {}
});

// ─── Preview generation (GPU accelerated) ─────────────────────────────────────
ipcMain.handle('blur:preview', async (_event, { clipPath, duration, startSec, options }) => {
  if (activePreviewJob) {
    activePreviewJob.cancel();
    activePreviewJob = null;
  }

  const job = await engine.renderPreview(clipPath, options, duration, startSec || 0, (percent) => {
    mainWindow?.webContents.send('blur:preview-progress', { percent });
  });
  activePreviewJob = job;

  try {
    const outPath = await job.promise;
    if (activePreviewJob === job) activePreviewJob = null;
    return { ok: true, previewUrl: pathToFileURL(outPath).href };
  } catch (err) {
    if (activePreviewJob === job) activePreviewJob = null;
    if (err.message === 'CANCELLED') return { ok: false, cancelled: true };
    return { ok: false, error: err.message };
  }
});

ipcMain.on('blur:cancel-preview', () => {
  if (activePreviewJob) {
    activePreviewJob.cancel();
    activePreviewJob = null;
  }
});

// ─── Batch Rendering with Individual + Overall Progress, Real ETA & History ───
ipcMain.handle('blur:render-batch', async (_event, { clips, options, presetName }) => {
  if (activePreviewJob) {
    activePreviewJob.cancel();
    activePreviewJob = null;
  }

  renderBatchCancelled = false;
  const results = [];
  const totalDuration = clips.reduce((acc, c) => acc + Math.max(1, Number(c.duration || 5)), 0);
  const batchStartMs = Date.now();
  let completedDuration = 0;

  for (let i = 0; i < clips.length; i++) {
    if (renderBatchCancelled) break;
    const clip = clips[i];
    const clipDur = Math.max(1, Number(clip.duration || 5));
    const clipStartMs = Date.now();

    const emitProgress = (clipPct) => {
      const effectiveDone = completedDuration + (clipPct / 100) * clipDur;
      const overallPercent = Math.max(0, Math.min(99, Math.round((effectiveDone / totalDuration) * 100)));
      const elapsedSec = (Date.now() - batchStartMs) / 1000;
      let etaSeconds = null;
      if (effectiveDone > 0.15 && elapsedSec > 1.2) {
        const rate = effectiveDone / elapsedSec; // video-sec per wall-sec
        const remaining = Math.max(0, totalDuration - effectiveDone);
        etaSeconds = Math.round(remaining / rate);
      }

      mainWindow?.webContents.send('blur:render-progress', {
        clipId: clip.id,
        clipIndex: i,
        totalClips: clips.length,
        percent: clipPct,
        overallPercent,
        etaSeconds,
        clipName: clip.name
      });
    };

    emitProgress(0);

    try {
      const job = await engine.renderFinalClip(
        clip.path,
        { ...options, sourceFps: clip.fps },
        clip.duration,
        (percent) => emitProgress(percent)
      );

      activeRenderJob = job;
      const res = await job.promise;
      activeRenderJob = null;
      completedDuration += clipDur;

      const renderSeconds = Number(((Date.now() - clipStartMs) / 1000).toFixed(1));
      let sizeBytes = 0;
      let outMeta = null;
      try {
        sizeBytes = fs.statSync(res.outputPath).size;
        outMeta = await engine.probeVideo(res.outputPath);
      } catch {}

      appendHistoryEntry({
        id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        clipName: clip.name,
        outputName: path.basename(res.outputPath),
        outputPath: res.outputPath,
        width: outMeta?.width || clip.width || 0,
        height: outMeta?.height || clip.height || 0,
        fps: Math.round(outMeta?.fps || options.fps || 60),
        codec: res.encoderUsed || options.encodePreset || 'h264',
        presetName: presetName || options.preset || 'Personalizado',
        sizeBytes,
        renderSeconds
      });

      results.push({
        clipId: clip.id,
        ok: true,
        outputPath: res.outputPath,
        encoderUsed: res.encoderUsed
      });

      mainWindow?.webContents.send('blur:clip-done', {
        clipId: clip.id,
        outputPath: res.outputPath
      });
    } catch (err) {
      activeRenderJob = null;
      if (err.message === 'CANCELLED' || renderBatchCancelled) {
        return { ok: false, cancelled: true, results };
      }
      results.push({
        clipId: clip.id,
        ok: false,
        error: err.message
      });
    }
  }

  return { ok: true, results };
});

ipcMain.on('blur:cancel-render', () => {
  renderBatchCancelled = true;
  if (activeRenderJob) {
    activeRenderJob.cancel();
    activeRenderJob = null;
  }
});

// ─── Shell helpers ────────────────────────────────────────────────────────────
ipcMain.on('shell:reveal-file', (_event, filePath) => {
  if (filePath && fs.existsSync(filePath)) shell.showItemInFolder(filePath);
});

ipcMain.on('shell:open-file', (_event, filePath) => {
  if (filePath && fs.existsSync(filePath)) shell.openPath(filePath);
});

ipcMain.on('shell:open-folder', (_event, folderPath) => {
  if (folderPath && fs.existsSync(folderPath)) shell.openPath(folderPath);
});
