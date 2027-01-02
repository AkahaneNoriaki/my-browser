'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('browser', {
  snapshot: () => ipcRenderer.invoke('snapshot'),
  action: (name, ...args) => ipcRenderer.invoke('action', name, ...args),
  saveWidget: (id, data) => ipcRenderer.invoke('save-widget', id, data),
  memo: (name, id, value) => ipcRenderer.invoke('memo', name, id, value),
  weather: (name, value) => ipcRenderer.invoke('weather', name, value),
  layout: (layout) => ipcRenderer.send('layout', layout),
  onPickWindow: (callback) => ipcRenderer.on('pick-window', (_event, windows) => callback(windows)),
  onTileInfo: (callback) => ipcRenderer.on('tile-info', (_event, id, info) => callback(id, info)),
});
