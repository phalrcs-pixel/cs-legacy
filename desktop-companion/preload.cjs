const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("companion", {
  getState: () => ipcRenderer.invoke("companion:get-state"),
  saveCloud: (settings) => ipcRenderer.invoke("companion:save-cloud", settings),
  chooseLogFolder: () => ipcRenderer.invoke("companion:choose-log-folder"),
  clearLogFolder: () => ipcRenderer.invoke("companion:clear-log-folder"),
  setGameControl: (enabled) => ipcRenderer.invoke("companion:set-game-control", enabled),
  copyLaunchOptions: () => ipcRenderer.invoke("companion:copy-launch-options"),
  openAdmin: () => ipcRenderer.invoke("companion:open-admin"),
  getAutoStart: () => ipcRenderer.invoke("companion:get-auto-start"),
  setAutoStart: (enabled) => ipcRenderer.invoke("companion:set-auto-start", enabled),
  quit: () => ipcRenderer.invoke("companion:quit"),
  onState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on("companion:state", listener);
    return () => ipcRenderer.removeListener("companion:state", listener);
  },
});
