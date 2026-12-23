const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  exportPdfFromPreview: () => ipcRenderer.invoke('dialog:savePdfFromPreview'),
  closePreview: () => ipcRenderer.invoke('preview:close'),
});
