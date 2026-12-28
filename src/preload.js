const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('echoBlur', {
  // Window controls
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  close: () => ipcRenderer.send('window:close'),
  onMaximizedChange: (cb) => {
    const handler = (_e, isMax) => cb(isMax);
    ipcRenderer.on('window:maximized', handler);
    return () => ipcRenderer.removeListener('window:maximized', handler);
  },

  // System capabilities & live CPU / GPU / VRAM telemetry
  getSystemInfo: () => ipcRenderer.invoke('system:info'),
  onTelemetry: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('system:telemetry', handler);
    return () => ipcRenderer.removeListener('system:telemetry', handler);
  },

  // Native dialogs & clip inspection
  pickClips: () => ipcRenderer.invoke('dialog:pick-clips'),
  pickOutputFolder: () => ipcRenderer.invoke('dialog:pick-output-folder'),
  inspectClips: (filePaths) => ipcRenderer.invoke('clips:inspect', filePaths),
  getPathForFile: (file) => webUtils.getPathForFile(file),

  onClipThumbReady: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('clip:thumb-ready', handler);
    return () => ipcRenderer.removeListener('clip:thumb-ready', handler);
  },

  // Custom Presets CRUD & Import/Export
  listPresets: () => ipcRenderer.invoke('presets:list'),
  savePreset: (preset) => ipcRenderer.invoke('presets:save', preset),
  deletePreset: (id) => ipcRenderer.invoke('presets:delete', id),
  exportPreset: (preset) => ipcRenderer.invoke('presets:export', preset),
  importPreset: () => ipcRenderer.invoke('presets:import'),

  // Export History
  listHistory: () => ipcRenderer.invoke('history:list'),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  removeHistoryItem: (id) => ipcRenderer.invoke('history:remove', id),
  onHistoryUpdated: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('history:updated', handler);
    return () => ipcRenderer.removeListener('history:updated', handler);
  },

  // Config export / import / folder
  exportConfig: (settings) => ipcRenderer.invoke('config:export', settings),
  importConfig: () => ipcRenderer.invoke('config:import'),
  openConfigFolder: () => ipcRenderer.send('config:open-folder'),
  syncDefaultConfig: (settings) => ipcRenderer.send('config:sync-default', settings),

  // Blur preview & rendering
  renderPreview: (payload) => ipcRenderer.invoke('blur:preview', payload),
  cancelPreview: () => ipcRenderer.send('blur:cancel-preview'),
  renderBatch: (payload) => ipcRenderer.invoke('blur:render-batch', payload),
  cancelRender: () => ipcRenderer.send('blur:cancel-render'),

  onPreviewProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('blur:preview-progress', handler);
    return () => ipcRenderer.removeListener('blur:preview-progress', handler);
  },
  onRenderProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('blur:render-progress', handler);
    return () => ipcRenderer.removeListener('blur:render-progress', handler);
  },
  onClipDone: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('blur:clip-done', handler);
    return () => ipcRenderer.removeListener('blur:clip-done', handler);
  },

  // File explorer & media playback helpers
  revealFile: (filePath) => ipcRenderer.send('shell:reveal-file', filePath),
  openFile: (filePath) => ipcRenderer.send('shell:open-file', filePath),
  openFolder: (folderPath) => ipcRenderer.send('shell:open-folder', folderPath)
});
