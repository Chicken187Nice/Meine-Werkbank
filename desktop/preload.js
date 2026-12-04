// Das Einzige, was die Website vom Programm sieht: „Fenster nach vorn holen“ (Klick auf eine Benachrichtigung)
// und „aktualisieren“ (lädt immer nur von der eigenen Werkbank)
const { contextBridge, ipcRenderer } = require('electron');
let onState = null;
ipcRenderer.on('wb-update-state', (_e, s) => onState?.(s));
contextBridge.exposeInMainWorld('werkbankDesktop', { show: () => ipcRenderer.send('wb-show'), mini: (on, kind) => ipcRenderer.send('wb-mini', !!on, String(kind)), update: cb => { onState = typeof cb === 'function' ? cb : null; return ipcRenderer.invoke('wb-update'); } });
