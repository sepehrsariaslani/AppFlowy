import test from 'node:test';
import assert from 'node:assert/strict';
import { listSkills, getSkill, checkSkillCapabilities, selectSkills, listSkillTemplates, getSkillTemplate } from './skill-catalog.js';
import { extendedDefinitions, executeExtended } from './workspace-tools.js';
import { MANAGEMENT_TOOLS } from './tool-profiles.js';

test('catalog is discoverable, versioned and rejects unknown skills', () => {
  assert.equal(listSkills().length, 26);
  assert.equal(listSkills('سئو')[0].id, 'seo-management');
  assert.match(getSkill('workspace-architect').revision, /^[a-f0-9]{64}$/);
  assert.throws(() => getSkill('../secret'), (error) => error.code === 'RESOURCE_NOT_FOUND');
  for (const name of ['list_skills', 'search_skills', 'get_skill', 'get_skill_requirements', 'validate_skill',
    'list_skill_templates', 'get_skill_template', 'check_skill_capabilities']) {
    assert.ok(extendedDefinitions.some((entry) => entry.name === name));
    assert.ok(MANAGEMENT_TOOLS.includes(name));
  }
});

test('selection honors available tools and never grants missing capabilities', () => {
  const required = getSkill('subtable-designer').required_tools;
  assert.equal(checkSkillCapabilities('subtable-designer', required.slice(0, -1)).available, false);
  assert.deepEqual(selectSkills('طراحی زیرجدول', []), []);
  assert.equal(selectSkills('طراحی زیرجدول', required)[0].id, 'subtable-designer');
  assert.ok(selectSkills('طراحی زیرجدول دیتابیس پروژه سئو', extendedDefinitions.map((spec) => spec.name)).length <= 3);
  const all = extendedDefinitions.map((spec) => spec.name);
  assert.ok(selectSkills('انتخاب آیکون و تغییر رنگ صفحه', all).some((skill) => skill.id === 'workspace-icons'));
  assert.ok(selectSkills('ساخت زیرجدول مرتبط پروژه تسک', all).some((skill) => skill.id === 'subtable-designer'));
  assert.ok(selectSkills('برنامه‌ها و خطاها را در هم‌بافت ثبت و پیگیری کن', MANAGEMENT_TOOLS).some((skill) => skill.id === 'workspace-brain'));
});


test('templates identify their real skill guidance and reject unknown IDs', () => {
  assert.deepEqual(listSkillTemplates().map((entry) => entry.id), ['project-management', 'seo-management', 'business-management']);
  assert.equal(getSkillTemplate('project-management').id, 'project-management');
  assert.throws(() => getSkillTemplate('other'), (error) => error.code === 'RESOURCE_NOT_FOUND');
});

test('MCP skill discovery respects the active tool profile when checking capabilities', async () => {
  const workspaceId = '12345678-1234-4234-8234-123456789abc';
  const context = { workspaceId, token: 'test', userId: 'owner',
    cloud: async (path) => {
      assert.equal(path, '/api/workspace?include_role=true');
      return [{ workspace_id: workspaceId, role: 'Owner' }];
    }, toolNames: ['list_skills', 'check_skill_capabilities', 'list_subtables'] };
  const skills = await executeExtended('list_skills', {}, context);
  assert.equal(skills.skills.length, 26);
  const status = await executeExtended('check_skill_capabilities', { skill_id: 'subtable-designer' }, context);
  assert.equal(status.available, false);
  assert.deepEqual(status.missing_tools, ['get_database_schema', 'get_relation_schema', 'get_subtable_field', 'create_subtable_field', 'set_subtable_relation', 'list_subtable_rows']);
});


test('capability checks account for the token scope without asserting object access', async () => {
  const workspaceId = '12345678-1234-4234-8234-123456789abc';
  const context = { workspaceId, token: 'test', userId: 'owner', scope: 'read',
    cloud: async () => [{ workspace_id: workspaceId, role: 'Owner' }] };
  const result = await executeExtended('check_skill_capabilities', { skill_id: 'subtable-designer' }, context);
  assert.equal(result.available, false);
  assert.ok(result.missing_tools.includes('create_subtable_field'));
  assert.equal(result.object_permissions_checked, false);
});
