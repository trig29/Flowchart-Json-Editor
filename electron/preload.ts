/**
 * Electron preload script
 * Exposes safe APIs to the renderer process
 */

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  onFileCommand: (callback: (action: string) => void) => {
    const listener = (_: Electron.IpcRendererEvent, action: string) => callback(action);
    ipcRenderer.on('file-command', listener);
    return () => { ipcRenderer.removeListener('file-command', listener); };
  },
  exportScript: (doc: unknown, format: string) => ipcRenderer.invoke('export-script', doc, format),
  deliverEvent: (data: unknown) => ipcRenderer.invoke('deliver-event', data),
  saveFile: (data: string, suggestion: string, exclude: string[]) => ipcRenderer.invoke('save-file', data, suggestion, exclude),
  loadFile: () => ipcRenderer.invoke('load-file'),
  exportImage: (imageData: string, format: 'png' | 'svg', defaultFileName?: string) =>
    ipcRenderer.invoke('export-image', imageData, format, defaultFileName),
  openProjectFolder: () => ipcRenderer.invoke('open-project-folder'),
  createProjectFolder: () => ipcRenderer.invoke('create-project-folder'),
  listFiles: (folderPath: string) => ipcRenderer.invoke('list-files', folderPath),
  createFolder: (parentPath: string, folderName: string) =>
    ipcRenderer.invoke('create-folder', parentPath, folderName),
  loadFileFromPath: (filePath: string) => ipcRenderer.invoke('load-file-from-path', filePath),
  saveFileToPath: (filePath: string, data: string, expected?: string) =>
    ipcRenderer.invoke('save-file-to-path', filePath, data, expected),
  deleteFile: (filePath: string) => ipcRenderer.invoke('delete-file', filePath),
  moveToFolder: (sourcePath: string, destFolderPath: string) =>
    ipcRenderer.invoke('move-to-folder', sourcePath, destFolderPath),
  renamePath: (oldPath: string, newName: string) => ipcRenderer.invoke('rename-path', oldPath, newName),
  backupProject: (projectPath: string) => ipcRenderer.invoke('backup-project', projectPath),
});

