import { win32 } from 'node:path';

// The device name is reserved even when it is followed by an extension.
const device = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i;
const invalid = /[<>:"/\\|?*\u0000-\u001f]/;

export function checkWindowsName(name: string) {
  if (!name || invalid.test(name) || /[. ]$/.test(name))
    throw Error('Windows 文件名含有无效字符，或以空格、句点结尾');
  if (device.test(name)) throw Error('Windows 保留名称，请更换文件名');
}

// Only sanitize the suggested filename. Never silently redirect a user-selected path.
export function windowsSuggestion(suggestion: string, fallbackDir: string) {
  const { dir, base } = win32.parse(suggestion);
  const suffix = base.match(/(?:\.plot)?\.json$|\.(?:svg|png|docx|txt)$/i)?.[0] || '';
  const title = suffix ? base.slice(0, -suffix.length) : base;
  let stem = Array.from(title).map(c => invalid.test(c) ? '_' : c).join('')
    .slice(0, 160).replace(/[\uD800-\uDBFF]$/, '').replace(/[. ]+$/, '') || '未命名';
  if (device.test(stem)) stem = '_' + stem;
  return win32.join(dir || fallbackDir, stem + suffix);
}
