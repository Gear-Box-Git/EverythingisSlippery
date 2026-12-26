/** The game as a Windows app: its own server, and a window that shows it. */
import { join } from 'node:path';
import { BrowserWindow, Menu, app, dialog, ipcMain, powerSaveBlocker } from 'electron';
import { homeAddress } from './network';
import { startServer } from './server';

let win: BrowserWindow | null = null;

async function open(): Promise<void> {
  const server = await startServer(join(import.meta.dirname, 'game'));
  app.on('will-quit', () => server.stop());
  const home = await homeAddress();
  ipcMain.on('address', (e) => (e.returnValue = home && `http://${home}:${server.port}`));
  ipcMain.on('quit', () => app.quit());

  // Windows doesn't count a gamepad as someone being there, and would turn the screen off.
  powerSaveBlocker.start('prevent-display-sleep');
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    title: 'Everything Is Slippery',
    width: 1280,
    height: 720,
    minWidth: 800,
    minHeight: 500,
    show: false,
    backgroundColor: '#3b1d2b',
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      // The others in a room would wait for a window that is behind another one.
      backgroundThrottling: false,
      // It would fetch a dictionary from the internet.
      spellcheck: false,
    },
  });
  const origin = `http://localhost:${server.port}`;
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => {
    if (new URL(e.url).origin !== origin) e.preventDefault();
  });
  win.webContents.on('before-input-event', (e, key) => {
    if (key.type !== 'keyDown' || key.key !== 'F11' || !win) return;
    win.setFullScreen(!win.isFullScreen());
    e.preventDefault();
  });
  win.once('ready-to-show', () => {
    win?.maximize();
    win?.show();
  });
  win.on('closed', () => (win = null));
  await win.loadURL(origin);
}

// The game never needs the internet, so Chromium shouldn't look for its own updates there.
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');

// Two copies would fight over the port, so a second start shows the first one.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app
    .whenReady()
    .then(open)
    .catch((e: unknown) => {
      dialog.showErrorBox('Everything Is Slippery couldn’t start', e instanceof Error ? e.message : String(e));
      app.quit();
    });
}
