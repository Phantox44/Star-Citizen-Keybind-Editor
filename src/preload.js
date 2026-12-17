const { contextBridge, ipcRenderer } = require('electron');

// Expose only the small set of file and profile operations the UI needs.
// The renderer never receives direct Node.js or filesystem access.
contextBridge.exposeInMainWorld('keybindApp', {
  loadGameData: () => ipcRenderer.invoke('game-data:load'),
  openConfig: () => ipcRenderer.invoke('config:open'),
  saveConfig: (payload) => ipcRenderer.invoke('config:save', payload),
  saveConfigAs: (payload) => ipcRenderer.invoke('config:save-as', payload),
  loadProfiles: () => ipcRenderer.invoke('profiles:load'),
  saveProfiles: (store) => ipcRenderer.invoke('profiles:save', store),
  exportProfile: (profile) => ipcRenderer.invoke('profiles:export', profile),
  importProfile: () => ipcRenderer.invoke('profiles:import'),
  detectGameInstall: (channel) => ipcRenderer.invoke('game:detect', channel),
  resolveGameInstall: (selection) => ipcRenderer.invoke('game:resolve', selection),
  chooseGameInstall: (channel) => ipcRenderer.invoke('game:choose', channel),
  saveToGameChannel: (payload) => ipcRenderer.invoke('game:save-channel', payload),
});
