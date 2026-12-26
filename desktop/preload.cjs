const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('slipperyDesktop', {
  quit: () => ipcRenderer.send('quit'),
  /** Where someone without the app can join from a browser on the same network, or null. */
  address: ipcRenderer.sendSync('address'),
});
