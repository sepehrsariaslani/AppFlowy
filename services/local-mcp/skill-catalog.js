import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ToolError } from './tool-query.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'skills');
const entries = JSON.parse(readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const idPattern = /^[a-z][a-z0-9-]{0,63}$/;
const seen = new Set();
const requiredSections = ['## کاربرد', '## ابزارهای موردنیاز', '## مراحل', '## طراحی و وابستگی', '## نمونه', '## پذیرش و اعتبارسنجی', '## خطا'];
const catalog = entries.map((entry) => {
  if (!idPattern.test(entry.id) || seen.has(entry.id) || typeof entry.name !== 'string' ||
      typeof entry.description !== 'string' || !Number.isSafeInteger(entry.version) || entry.version < 1 ||
      !Array.isArray(entry.required_tools) || !entry.required_tools.every((name) => /^[a-z0-9_]+$/.test(name))) {
    throw new Error('Invalid built-in skill manifest');
  }
  seen.add(entry.id);
  const instructions = readFileSync(path.join(root, entry.id, 'SKILL.md'), 'utf8');
  if (instructions.length > 20000 || !requiredSections.every((section) => instructions.includes(section))) {
    throw new Error('Invalid built-in skill content: ' + entry.id);
  }
  return Object.freeze({ ...entry, instructions,
    revision: createHash('sha256').update(JSON.stringify(entry)).update(instructions).digest('hex') });
});
const normalize = (text) => text.normalize('NFKC').replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLocaleLowerCase('fa');
const summary = ({ instructions, ...entry }) => entry;
export function listSkills(query = '') {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return catalog.filter((entry) => terms.every((term) => normalize(entry.id + ' ' + entry.name + ' ' + entry.description).includes(term))).map(summary);
}
export function getSkill(id) {
  const entry = catalog.find((item) => item.id === id);
  if (!entry) throw new ToolError('RESOURCE_NOT_FOUND', 'مهارت پیدا نشد.');
  return entry;
}
export function checkSkillCapabilities(id, available) {
  const skill = getSkill(id), names = new Set(available);
  const missing = skill.required_tools.filter((name) => !names.has(name));
  return { skill_id: id, required_tools: skill.required_tools, missing_tools: missing, available: missing.length === 0 };
}

export function selectSkills(prompt, available) {
  const terms = new Set((normalize(prompt).match(/[\p{L}\p{N}]+/gu) ?? []).filter((term) => term.length >= 4));
  return catalog.map((skill) => {
    const words = new Set((normalize(skill.name + ' ' + skill.description).match(/[\p{L}\p{N}]+/gu) ?? []));
    return { skill, score: [...terms].filter((term) => words.has(term)).length };
  }).filter(({ skill, score }) => score && checkSkillCapabilities(skill.id, available).available)
    .sort((a, b) => b.score - a.score || a.skill.id.localeCompare(b.skill.id))
    .slice(0, 3).map(({ skill }) => skill);
}

// MCP prompts expose the same reviewed instructions to clients that support
// prompt discovery. Only advertise skills whose operations exist in the profile.
export function listSkillPrompts(available) {
  const names = new Set(available);
  return catalog.filter((skill) => skill.required_tools.every((name) => names.has(name))).map((skill) => ({
    name: skill.id, title: skill.name, description: skill.description,
    arguments: [{ name: 'request', description: 'درخواست و مقصد موردنظر در فضای کاری', required: false }],
  }));
}

export function getSkillPrompt(name, args, available) {
  const prompt = listSkillPrompts(available).find((item) => item.name === name);
  if (!prompt || args !== undefined && (!args || typeof args !== 'object' || Array.isArray(args) ||
      Object.keys(args).some((key) => key !== 'request') ||
      args.request !== undefined && (typeof args.request !== 'string' || args.request.length > 4000))) {
    throw new ToolError('VALIDATION_ERROR', 'نام مهارت یا ورودی آن معتبر نیست.');
  }
  const skill = getSkill(name);
  return { description: prompt.description, messages: [{ role: 'user', content: { type: 'text',
    text: skill.instructions + (args?.request ? '\n\n## درخواست کاربر\n' + args.request : '') } }] };
}

const templateIds = ['project-management', 'seo-management', 'business-management'];
export function listSkillTemplates() {
  return templateIds.map((id) => {
    const skill = getSkill(id);
    return { id, name: skill.name, description: skill.description, version: skill.version };
  });
}
export function getSkillTemplate(id) {
  if (!templateIds.includes(id)) throw new ToolError('RESOURCE_NOT_FOUND', 'قالب مهارت پیدا نشد.');
  return getSkill(id);
}
