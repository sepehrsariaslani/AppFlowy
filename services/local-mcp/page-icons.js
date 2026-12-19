import { readFileSync } from 'node:fs';
import { ToolError } from './tool-query.js';

// The IDs come from the same catalog used by the web icon picker.
const icons = JSON.parse(readFileSync(new URL('./page-icons.json', import.meta.url), 'utf8'));
const ids = new Set(icons.map(([id]) => id));
export const pageIconColors = ['#A34AFD', '#FB006D', '#00C8FF', '#FFBA00', '#F254BC', '#2AC985',
  '#AAD93D', '#535CE4', '#808080', '#D2515F', '#409BF8', '#FF8933'];
const aliases = {
  'computer_devices/database': 'پایگاه داده دیتابیس بانک اطلاعات database',
  'interface_essential/new-folder': 'پوشه فایل folder',
  'work_education/task-list': 'تسک وظیفه کار چک لیست task checklist',
  'work_education/strategy-tasks': 'پروژه برنامه راهبرد project planning',
  'money_shopping/briefcase-dollar': 'کسب و کار مالی پروژه business finance',
};
const normalize = (s) => String(s).normalize('NFKC').replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLowerCase();
export function listPageIcons({ query = '', group_name, offset = 0, limit = 50 } = {}) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const matches = icons.filter(([id, keywords]) => (!group_name || id.split('/')[0] === group_name) &&
    terms.every((term) => normalize([id.replaceAll('-', ' '), ...keywords, aliases[id] ?? ''].join(' ')).includes(term)));
  const results = matches.slice(offset, offset + limit).map(([id]) => {
    const [group_name, name] = id.split('/');
    return { id, group_name, name };
  });
  return { icons: results, total: matches.length, next_offset: offset + results.length < matches.length ? offset + results.length : null,
    colors: pageIconColors };
}

function iconColor(color) {
  if (color === '') return '';
  if (typeof color !== 'string' || !/^#[a-f0-9]{6}$/i.test(color)) {
    throw new ToolError('VALIDATION_ERROR', 'رنگ آیکون باید به شکل #RRGGBB باشد.');
  }
  return color.toUpperCase();
}

export function encodePageIcon(icon) {
  const { type, value } = icon;
  if (type !== 'icon') {
    if (icon.color !== undefined) throw new ToolError('VALIDATION_ERROR', 'رنگ فقط برای آیکون‌های کتابخانه قابل تنظیم است.');
    if (type === 'url' && !/^https:\/\/[^\s]+$/i.test(value)) throw new ToolError('VALIDATION_ERROR', 'نشانی آیکون باید HTTPS باشد.');
    return { ty: { emoji: 0, url: 1 }[type], value };
  }
  let id = value, color = icon.color;
  if (value.startsWith('{')) {
    let parsed;
    try { parsed = JSON.parse(value); } catch { throw new ToolError('VALIDATION_ERROR', 'ساختار آیکون معتبر نیست.'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new ToolError('VALIDATION_ERROR', 'ساختار آیکون معتبر نیست.');
    id = parsed.groupName + '/' + parsed.iconName;
    color ??= parsed.color;
    if (typeof color === 'string' && /^0xFF[a-f0-9]{6}$/i.test(color)) color = '#' + color.slice(4);
  }
  if (!ids.has(id)) throw new ToolError('VALIDATION_ERROR', 'شناسه آیکون در فهرست وب وجود ندارد.');
  const [groupName, iconName] = id.split('/');
  return { ty: 2, value: JSON.stringify({ color: iconColor(color ?? ''), groupName, iconName }) };
}

export function recolorPageIcon(current, color) {
  if (current?.ty !== 2) throw new ToolError('VALIDATION_ERROR', 'ابتدا یک آیکون از کتابخانه برای صفحه انتخاب کنید.');
  let value;
  try { value = JSON.parse(current.value); } catch { throw new ToolError('VALIDATION_ERROR', 'ساختار آیکون فعلی معتبر نیست.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ToolError('VALIDATION_ERROR', 'ساختار آیکون فعلی معتبر نیست.');
  return encodePageIcon({ type: 'icon', value: value.groupName + '/' + value.iconName, color });
}
