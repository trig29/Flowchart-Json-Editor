/**
 * Electron main process
 * Handles window creation and file operations
 */

import { app, BrowserWindow, dialog, ipcMain, Menu, screen } from 'electron';
import * as fs from 'fs/promises';
import { saveScript } from './scriptExport';
import type { ScriptDocument, ScriptFormat } from '../src/types/scriptExport';
import { backupProject } from './backup';
import * as path from 'path';
import { checkWindowsName, windowsSuggestion } from './windows';
import { plotPath, writePlot } from './storage';
import { deliver, type Delivery } from './delivery';

let mainWindow: BrowserWindow | null = null;
function updateMenu() {
  const mac = process.platform === 'darwin';
  if (!mac && process.platform !== 'win32') return;
  // On Windows the renderer owns keyboard commands, so IME composition and
  // modal dialogs can suppress them. Alt still exposes the native menu.
  const fileItem = (label: string, key: string, action: string) => ({
    label, accelerator: 'CmdOrCtrl+' + key, registerAccelerator: mac,
    enabled: !!mainWindow || action === 'new',
    click: () => {
      if (mainWindow) mainWindow.webContents.send('file-command', action);
      else if (action === 'new') createWindow();
    },
  });
  const template: Electron.MenuItemConstructorOptions[] = [];
  if (mac) template.push({ role: 'appMenu' });
  template.push({ label: mac ? '文件' : '文件(&F)', submenu: [
    fileItem('新建','N','new'), fileItem('打开…','O','open'),
    { type:'separator' },
    fileItem('保存','S','save'), fileItem('另存为…','Shift+S','as'),
    { type:'separator' },
    mac ? { role:'close', label:'关闭窗口' } : { role:'quit', label:'退出', accelerator:'Alt+F4' },
  ] });
  if (mac) {
    template.push({ role:'editMenu', label:'编辑' }, { role:'viewMenu', label:'显示' }, { role:'windowMenu', label:'窗口' });
  } else {
    template.push(
      { label:'显示(&V)', submenu:[
        {role:'zoomIn', label:'放大'}, {role:'zoomOut', label:'缩小'},
        {role:'resetZoom', label:'实际大小'}, {role:'togglefullscreen', label:'全屏'},
      ] },
      { label:'帮助(&H)', submenu:[
        {label:'帮助中心', accelerator:'F1', registerAccelerator:false, click:()=>mainWindow?.webContents.send('file-command','help')},
      ] },
    );
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function dialogPath(value: string) {
  return process.platform === 'win32' ? windowsSuggestion(value, app.getPath('documents')) : value;
}

function createWindow(): void {
  // Electron reports the available desktop in device-independent pixels.
  const work = screen.getPrimaryDisplay().workAreaSize;
  mainWindow = new BrowserWindow({
    autoHideMenuBar: process.platform === 'win32',
    width: Math.min(1400, work.width),
    height: Math.min(900, work.height),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  updateMenu();

  // Load the React app
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (!app.isPackaged && devServerUrl) {
    mainWindow.loadURL(devServerUrl);
    mainWindow.webContents.openDevTools();
  } else {
    // In `npm start` (not packaged), we still want to load the built renderer output.
    // Make sure to run `npm run build` once before `npm start`.
    mainWindow.loadFile(path.join(__dirname, '../dist-react/index.html'));
  }

  mainWindow.webContents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(mainWindow!, {
      type: 'warning', buttons: ['返回编辑', '仍然关闭'], defaultId: 0, cancelId: 0,
      message: '仍有未保存的修改。建议先保存，确认仍然关闭吗？',
    });
    if (choice === 1) event.preventDefault();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    updateMenu();
  });
}

if (process.platform === 'win32') app.setAppUserModelId('com.ploteditor.desktop');
app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('export-script', async (_, doc: ScriptDocument, format: ScriptFormat) => {
  if (format !== 'docx' && format !== 'txt') throw Error('剧本格式无效');
  const stem = Array.from(doc.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')).slice(0, 48).join('');
  const name = format === 'docx' ? 'Word 文档' : '纯文本';
  const result = await dialog.showSaveDialog(mainWindow!, {
    title: '导出文本剧本',
    filters: [{ name, extensions: [format] }],
    defaultPath: dialogPath(stem + '-' + (doc.scope === '当前阅读路径' ? '当前路径' : '全部分支') + '.' + format),
  });
  if (result.canceled || !result.filePath) return { success: false };
  return { success: true, path: await saveScript(result.filePath, doc, format) };
});

ipcMain.handle('deliver-event', async (_, data: Delivery) => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: data.source === undefined ? '选择游戏文件的上级目录' : '选择完整交付包的保存目录',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return {success:false};
  const path = await deliver(result.filePaths[0], data);
  return {success:true,path};
});

// IPC handlers for file operations
ipcMain.handle('save-file', async (_, data: string, suggestion: string, exclude: string[]) => {
  const result = await dialog.showSaveDialog(mainWindow!, {
    filters: [{ name: '可编辑流程图 · .plot.json', extensions: ['json'] }],
    defaultPath: dialogPath(suggestion),
  });
  if (result.canceled || !result.filePath) return { success: false };
  const file = plotPath(result.filePath);
  if (file !== result.filePath) {
    const exists = await fs.stat(file).then(() => true, () => false);
    if (exists && dialog.showMessageBoxSync(mainWindow!, {
      buttons: ['取消', '替换'], cancelId: 0, message: '替换已有副本？\n' + file,
    }) !== 1) return { success: false };
  }
  await writePlot(file, data, { exclude });
  return { success: true, path: file };
});

ipcMain.handle('load-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    filters: [{ name: '流程图或上次保存的副本', extensions: ['json', 'bak'] }],
    properties: ['openFile'],
  });

  if (!result.canceled && result.filePaths.length > 0) {
    const filePath = result.filePaths[0];
    const data = await fs.readFile(filePath, 'utf-8');
    return { success: true, data, path: filePath };
  }

  return { success: false };
});

// Open project folder
ipcMain.handle('open-project-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    properties: ['openDirectory'],
  });

  if (!result.canceled && result.filePaths.length > 0) {
    return { success: true, path: result.filePaths[0] };
  }

  return { success: false };
});

// Create new project folder
ipcMain.handle('create-project-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    properties: ['openDirectory', 'createDirectory'],
  });

  if (!result.canceled && result.filePaths.length > 0) {
    return { success: true, path: result.filePaths[0] };
  }

  return { success: false };
});

// List files in folder
ipcMain.handle('list-files', async (_, folderPath: string) => {
  try {
    const entries = await fs.readdir(folderPath, { withFileTypes: true });
    const files: Array<{ name: string; path: string; type: 'file' | 'folder' }> = [];

    for (const entry of entries) {
      const fullPath = path.join(folderPath, entry.name);
      if (entry.isDirectory()) {
        files.push({ name: entry.name, path: fullPath, type: 'folder' });
      } else if (entry.name.toLowerCase().endsWith('.json')) {
        files.push({ name: entry.name, path: fullPath, type: 'file' });
      }
    }

    // Sort: folders first, then files
    files.sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === 'folder' ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });

    return { success: true, files };
  } catch (error) {
    console.error('Failed to list files:', error);
    return { success: false, files: [] };
  }
});

// Create folder
ipcMain.handle('create-folder', async (_, parentPath: string, folderName: string) => {
  try {
    if (process.platform === 'win32') checkWindowsName(folderName);
    const newFolderPath = path.join(parentPath, folderName);
    await fs.mkdir(newFolderPath, { recursive: true });
    return { success: true, path: newFolderPath };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Load file from path
ipcMain.handle('load-file-from-path', async (_, filePath: string) => {
  try {
    const data = await fs.readFile(filePath, 'utf-8');
    return { success: true, data, path: filePath };
  } catch (error) {
    console.error('Failed to load file:', error);
    return { success: false };
  }
});

// Save file to path
ipcMain.handle('save-file-to-path', async (_, filePath: string, data: string, expected?: string) => {
  try {
    await writePlot(filePath, data, { createOnly: expected === undefined, expected });
    return { success: true, path: filePath };
  } catch (error) {
    return { success: false, error: String(error) };
  }
});

// Delete file or folder
ipcMain.handle('delete-file', async (_, filePath: string) => {
  try {
    const stats = await fs.stat(filePath);
    if (stats.isDirectory()) {
      await fs.rmdir(filePath, { recursive: true });
    } else {
      await fs.unlink(filePath);
    }
    return { success: true };
  } catch (error) {
    console.error('Failed to delete file:', error);
    return { success: false };
  }
});

// Move a file or folder into another folder (keep basename)
ipcMain.handle('move-to-folder', async (_, sourcePath: string, destFolderPath: string) => {
  try {
    const sourceStats = await fs.stat(sourcePath);
    const destStats = await fs.stat(destFolderPath);
    if (!destStats.isDirectory()) {
      return { success: false, error: 'Destination is not a folder' };
    }

    const baseName = path.basename(sourcePath);
    const destPath = path.join(destFolderPath, baseName);

    // Prevent moving folder into itself or its subfolder
    if (sourceStats.isDirectory()) {
      const rel = path.relative(sourcePath, destFolderPath);
      if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) {
        return { success: false, error: 'Cannot move a folder into itself' };
      }
    }

    // Prevent overwrite
    try {
      await fs.stat(destPath);
      return { success: false, error: 'Destination already exists' };
    } catch {
      // ok
    }

    await fs.rename(sourcePath, destPath);
    return { success: true, path: destPath };
  } catch (error) {
    console.error('Failed to move path:', error);
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Rename a file or folder (within same parent directory)
ipcMain.handle('rename-path', async (_, oldPath: string, newName: string) => {
  try {
    const trimmed = (newName || '').trim();
    if (!trimmed) return { success: false, error: 'Name is empty' };

    // Basic traversal prevention: name cannot contain separators
    if (trimmed.includes('/') || trimmed.includes('\\')) {
      return { success: false, error: 'Invalid name' };
    }

    if (process.platform === 'win32') checkWindowsName(trimmed);
    const dir = path.dirname(oldPath);
    const isJson = oldPath.toLowerCase().endsWith('.json');
    const normalizedName = /\.plot\.json$/i.test(oldPath) ? plotPath(trimmed) : isJson && !trimmed.toLowerCase().endsWith('.json') ? `${trimmed}.json` : trimmed;
    if (process.platform === 'win32') checkWindowsName(normalizedName);
    const newPath = path.join(dir, normalizedName);

    if (newPath === oldPath) return { success: true, path: newPath };

    // Prevent overwrite
    try {
      await fs.stat(newPath);
      return { success: false, error: 'Destination already exists' };
    } catch {
      // ok
    }

    await fs.rename(oldPath, newPath);
    return { success: true, path: newPath };
  } catch (error) {
    console.error('Failed to rename path:', error);
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('export-image', async (_, imageData: string, format: 'png' | 'svg', defaultFileName?: string) => {
  const result = await dialog.showSaveDialog(mainWindow!, {
    filters: [
      { name: format === 'png' ? 'PNG Images' : 'SVG Images', extensions: [format] },
    ],
    defaultPath: dialogPath(defaultFileName || `flowchart.${format}`),
  });

  if (!result.canceled && result.filePath) {
    if (format === 'png') {
      // PNG: imageData is base64 data URL
      const base64Data = imageData.replace(/^data:image\/png;base64,/, '');
      await fs.writeFile(result.filePath, base64Data, 'base64');
    } else {
      // SVG: imageData is SVG string
      await fs.writeFile(result.filePath, imageData, 'utf-8');
    }
    return { success: true, path: result.filePath };
  }

  return { success: false };
});

ipcMain.handle('backup-project', async (_, projectPath: string) => {
  try {
    return { success: true, path: await backupProject(projectPath) };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
});
