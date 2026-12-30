import type { ViewState } from '../models/types';
import type { Selection } from './Card';

interface Reading {
  mode?: 'script' | 'flow';
  page?: string;
  views?: Record<string, ViewState>;
  selection?: Selection;
  start?: string;
  choices?: [string, string][];
  scroll?: number;
  caret?: { row: string; start: number; end: number };
}

export function readPosition(key: string): Reading {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}');
    if (data && typeof data === 'object' && (!data.choices || (Array.isArray(data.choices) &&
      data.choices.every((pair: unknown) => Array.isArray(pair) && pair.length === 2)))) return data;
  } catch { /* A missing reading position must never prevent opening a file. */ }
  return {};
}

export function rememberPosition(key: string, data: Reading) {
  try { localStorage.setItem(key, JSON.stringify(data)); } catch { /* Writing drafts has priority. */ }
}
