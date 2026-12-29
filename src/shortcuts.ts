const isMac = navigator.platform.startsWith('Mac');

export function shortcut(text: string) {
  return isMac ? text.replace(/Ctrl\+/g, '⌘').replace(/⌘Shift\+/g, '⇧⌘') : text;
}
