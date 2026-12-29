import { shortcut } from '../shortcuts';
/**
 * Toolbar component with actions for creating nodes, saving, loading, etc.
 */

import React from 'react';

interface ToolbarProps {
  onUndo: () => void;
  canUndo: boolean;
  onRedo: () => void;
  canRedo: boolean;
  onSave: () => void;
  onLoad: () => void;
  onNew: () => void;
  onSaveAs: () => void;
  onImport: () => void;
  onExportSource: () => void;
  onRecover: () => void;
  draftCount: number;
  dirty: boolean;
  title: string;
  onExportPNG: () => void;
  onExportSVG: () => void;
  currentFilePath?: string | null;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  onUndo,
  canUndo,
  onRedo,
  canRedo,
  onSave,
  onLoad, onNew, onSaveAs, onImport, onExportSource, onRecover, draftCount, dirty, title,
  onExportPNG,
  onExportSVG,
  currentFilePath,
}) => {
  const fileLabel = currentFilePath ? currentFilePath.split(/[/\\]/).pop() : title;

  return (
    <div className="topBar">
      <button
        onClick={onUndo}
        className="vsBtn vsBtnIcon"
        disabled={!canUndo}
        title={shortcut('撤回（Ctrl+Z）')}
        style={{ opacity: canUndo ? 1 : 0.5, cursor: canUndo ? 'pointer' : 'not-allowed' }}
      >
        ↶
      </button>

      <button
        onClick={onRedo}
        className="vsBtn vsBtnIcon"
        disabled={!canRedo}
        title={shortcut('前进（Ctrl+Shift+Z）')}
        style={{ opacity: canRedo ? 1 : 0.5, cursor: canRedo ? 'pointer' : 'not-allowed' }}
      >
        ↷
      </button>

      <div className="toolbarSep" />

      <button className="vsBtn" onClick={onNew}>新建</button>
      <button
        onClick={onSave}
        className="vsBtn"
        title={currentFilePath ? `保存到: ${currentFilePath.split(/[/\\]/).pop()}` : '保存文件'}
      >
        保存
      </button>

      <button
        onClick={onLoad}
        className="vsBtn"
        title="从文件选择对话框加载流程图"
      >
        打开
      </button>

      <button className="vsBtn" onClick={onSaveAs}>另存为</button>
      <button className="vsBtn" onClick={onImport} title="从源文件创建独立的可编辑副本">导入副本</button>
      <button className="vsBtn vsBtnPrimary" onClick={onExportSource}>导出可编辑流程图</button>
      <button className="vsBtn" onClick={onRecover}>恢复草稿{draftCount ? ' · ' + draftCount : ''}</button>
      <div className="toolbarSep" />
      <button
        onClick={onExportPNG}
        className="vsBtn"
      >
        导出 PNG
      </button>

      <button
        onClick={onExportSVG}
        className="vsBtn"
      >
        导出 SVG
      </button>

      <div className="toolbarSpacer" />
      <div className="pathPill" title={currentFilePath || ''}>
        {dirty && "● "}{fileLabel}
      </div>
    </div>
  );
};

