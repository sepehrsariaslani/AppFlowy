import { imeComposing } from '../ime-composing';
import { fetchSkill, parseSkill, serializeSkill, skillFileLimit, skillRawUrl } from '../skill-import';

it('accepts GitHub file and folder links and rejects other destinations', () => {
  const expected = 'https://raw.githubusercontent.com/team/repo/main/skills/report/SKILL.md';

  expect(skillRawUrl('https://github.com/team/repo/blob/main/skills/report/SKILL.md')).toBe(expected);
  expect(skillRawUrl('https://github.com/team/repo/tree/main/skills/report')).toBe(expected);
  expect(skillRawUrl(expected)).toBe(expected);
  for (const url of [
    'http://github.com/team/repo/blob/main/SKILL.md',
    'https://github.com.evil.test/team/repo/blob/main/SKILL.md',
    'https://user@github.com/team/repo/blob/main/SKILL.md',
    'https://github.com/team/repo/blob/main/other.md',
    'https://raw.githubusercontent.com/team/repo/main/a%2Fb/SKILL.md',
    'https://github.com/team/repo/blob/main/SKILL.md?raw=1',
    'https://127.0.0.1/team/repo/blob/main/SKILL.md',
  ]) expect(() => skillRawUrl(url)).toThrow('url');
});

it('reads YAML metadata and retains the instruction text without loading other files', () => {
  const text = '\uFEFF---\r\nname: "گزارش"\r\ndescription: >\r\n  When writing\r\n  a report\r\nallowed-tools: shell\r\n---\r\n# Steps\r\nRead the notes.';
  expect(parseSkill(text)).toEqual({ name: 'گزارش', description: 'When writing a report', instructions: '# Steps\nRead the notes.' });
  expect(parseSkill('Do the work.', 'Draft')).toEqual({ name: 'Draft', description: '', instructions: 'Do the work.' });
  expect(() => parseSkill('---\nname: [broken\n---\nSteps')).toThrow('format');
  expect(() => parseSkill('---\nname: one\nname: two\n---\nSteps')).toThrow('format');
  expect(() => parseSkill('---\nname: &x value\ndescription: *x\n---\nSteps')).toThrow('format');
  expect(() => parseSkill('x'.repeat(20001), 'Name')).toThrow('format');
  expect(() => parseSkill('x'.repeat(skillFileLimit + 1), 'Name')).toThrow('size');
});

it('fetches only the fixed public raw host without credentials or redirects', async () => {
  const previous = global.fetch;
  const bytes = new TextEncoder().encode('---\nname: Report\n---\nRead notes.');
  const read = jest.fn().mockResolvedValueOnce({ done: false, value: bytes }).mockResolvedValueOnce({ done: true });
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true, headers: { get: () => null }, body: { getReader: () => ({ read, releaseLock: jest.fn() }) },
  });

  global.fetch = fetchMock as unknown as typeof fetch;
  try {
    const signal = new AbortController().signal;
    expect(await fetchSkill('https://github.com/team/repo/blob/main/SKILL.md', signal))
      .toEqual({ name: 'Report', description: '', instructions: 'Read notes.' });
    expect(fetchMock).toHaveBeenCalledWith('https://raw.githubusercontent.com/team/repo/main/SKILL.md',
      { signal, credentials: 'omit', redirect: 'error', cache: 'no-store' });
  } finally { global.fetch = previous; }
});

it('round trips exported names, descriptions and instructions', () => {
  const skill = { name: 'گزارش: ماهانه', description: 'برای "گزارش"', instructions: '# گام‌ها\n۱. بخوان' };

  expect(parseSkill(serializeSkill(skill))).toEqual(skill);
});

it('recognizes composition confirmation from WebKit', () => {
  expect(imeComposing({ isComposing: false, keyCode: 229 })).toBe(true);
  expect(imeComposing({ isComposing: true, keyCode: 13 })).toBe(true);
  expect(imeComposing({ isComposing: false, keyCode: 13 })).toBe(false);
});
