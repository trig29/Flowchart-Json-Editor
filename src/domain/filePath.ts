// Preserve the spelling returned by the picker for display and IO. Drive-letter
// and UNC paths can also arrive from the project tree with different separators.
export function fileKey(path: string) {
  return /^(?:[a-z]:[\\/]|\\\\)/i.test(path) ? path.split('\\').join('/').toLowerCase() : path;
}

export function inTree(file: string, root: string) {
  const key = fileKey(file);
  const parent = fileKey(root);
  return key === parent || key.startsWith(parent.endsWith('/') ? parent : parent + '/');
}

export function joinFile(folder: string, name: string) {
  if (!folder) return name;
  const separator = folder.includes('\\') ? '\\' : '/';
  return folder.replace(/[\\/]+$/, '') + separator + name;
}
