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

  // System & dialogs
  getSystemInfo: () => ipcRenderer.invoke('system:info'),
  pickClips: () => ipcRenderer.invoke('dialog:pick-clips'),
  pickOutputFolder: () => ipcRenderer.invoke('dialog:pick-output-folder'),
  inspectClips: (filePaths) => ipcRenderer.invoke('clips:inspect', filePaths),
  getPathForFile: (file) => webUtils.getPathForFile(file),

  // Async clip thumbnail arrival
  onClipThumbReady: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('clip:thumb-ready', handler);
    return () => ipcRenderer.removeListener('clip:thumb-ready', handler);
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

  // File explorer helpers
  revealFile: (filePath) => ipcRenderer.send('shell:reveal-file', filePath),
  openFolder: (folderPath) => ipcRenderer.send('shell:open-folder', folderPath)
});
