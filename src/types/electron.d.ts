import type { ScriptDocument, ScriptFormat } from './scriptExport';
/**
 * Type definitions for Electron API exposed via preload
 */

export interface FileItem {
  name: string;
  path: string;
  type: 'file' | 'folder';
}

export interface ElectronAPI {
  onFileCommand: (callback: (action: 'new' | 'open' | 'save' | 'as' | 'help') => void) => () => void;
  exportScript: (doc: ScriptDocument, format: ScriptFormat) => Promise<{success: boolean; path?: string}>;
  deliverEvent: (data: {map:string;event:string;json:string;script:string;source?:string}) => Promise<{ success: boolean; path?: string }>;
  saveFile: (data: string, suggestion: string, exclude: string[]) => Promise<{ success: boolean; path?: string }>;
  loadFile: () => Promise<{ success: boolean; data?: string; path?: string }>;
  exportImage: (
    imageData: string,
    format: 'png' | 'svg',
    defaultFileName?: string
  ) => Promise<{ success: boolean; path?: string }>;
  openProjectFolder: () => Promise<{ success: boolean; path?: string }>;
  createProjectFolder: () => Promise<{ success: boolean; path?: string }>;
  listFiles: (folderPath: string) => Promise<{ success: boolean; files?: FileItem[] }>;
  createFolder: (parentPath: string, folderName: string) => Promise<{ success: boolean; path?: string; error?: string }>;
  loadFileFromPath: (filePath: string) => Promise<{ success: boolean; data?: string; path?: string }>;
  saveFileToPath: (filePath: string, data: string, expected?: string) => Promise<{ success: boolean; path?: string; error?: string }>;
  deleteFile: (filePath: string) => Promise<{ success: boolean }>;
  moveToFolder: (
    sourcePath: string,
    destFolderPath: string
  ) => Promise<{ success: boolean; path?: string; error?: string }>;
  renamePath: (oldPath: string, newName: string) => Promise<{ success: boolean; path?: string; error?: string }>;
  backupProject: (projectPath: string) => Promise<{ success: boolean; path?: string; error?: string }>;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

