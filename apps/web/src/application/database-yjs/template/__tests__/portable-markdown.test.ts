import { fromBase64 } from 'lib0/buffer';
import * as Y from 'yjs';

import { getBlock, getChildrenArray, getPageId, getText } from '@/application/slate-yjs/utils/yjs';
import { BlockType, YjsEditorKey, type YSharedRoot } from '@/application/types';
import { decodeTemplateDocumentSnapshot } from '../document';
import { exportPortableMarkdown, exportPortableSnapshot } from '../portable-markdown-export';
import { encodePortableMarkdown } from '../portable-markdown';

describe('Markdown body in portable row templates', () => {
  it('emits a Desktop-readable snapshot containing real formatted and nested blocks', () => {
    const md = '# Project\n\nمرحلهٔ **اول** با `کد`\n\n- Parent\n  - Child\n\n```js\nconst a = 1;\n```';
    const bytes = encodePortableMarkdown(md, '40000000-0000-4000-8000-000000000004');
    const result = decodeTemplateDocumentSnapshot(bytes);

    expect(result?.isDocumentEmpty).toBe(false);
    const doc = new Y.Doc();

    try {
      Y.applyUpdate(doc, fromBase64(result!.encodedState));
      const root = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;
      const page = getBlock(getPageId(root), root);
      const blocks = getChildrenArray(page.get(YjsEditorKey.block_children), root)
        .toArray().map((id) => getBlock(id, root));
      const types = blocks.map((block) => block.get(YjsEditorKey.block_type));

      expect(types).toEqual([BlockType.HeadingBlock, BlockType.Paragraph, BlockType.BulletedListBlock, BlockType.CodeBlock]);
      expect(getText(blocks[1].get(YjsEditorKey.block_external_id), root).toDelta()).toEqual([
        { insert: 'مرحلهٔ ' },
        { insert: 'اول', attributes: { bold: true } },
        { insert: ' با ' },
        { insert: 'کد', attributes: { code: true } },
      ]);
      const child = getChildrenArray(blocks[2].get(YjsEditorKey.block_children), root).get(0);

      expect(getBlock(child, root).get(YjsEditorKey.block_type)).toBe(BlockType.BulletedListBlock);
    } finally {
      doc.destroy();
    }
  });

  it.each([
    'Image: ![alt](https://example.invalid/asset.png)',
    '<section>do not drop this</section>',
    '[unsafe link](javascript:alert%281%29)',
    '> multi-line quote\n> text',
    '| a | b |\n| --- | --- |\n| c | d |',
    '~~`nested code loses the parent mark`~~',
  ])('rejects a body not handled faithfully by the converter', (input) => {
    expect(() => encodePortableMarkdown(input, '40000000-0000-4000-8000-000000000004')).toThrow('unsupported');
  });
});

describe('portable Markdown export', () => {
  const documentId = '40000000-0000-4000-8000-000000000004';

  it('preserves a Persian heading, plain text and literal Markdown across snapshot export and reimport', () => {
    const original = '## عنوان پروژه\n\nوضعیت: از \\*اول\\* شروع کن';
    const snapshot = decodeTemplateDocumentSnapshot(encodePortableMarkdown(original, documentId))!;
    const markdown = exportPortableSnapshot(snapshot.encodedState);

    expect(markdown).toBe('## عنوان پروژه\n\nوضعیت\\: از \\*اول\\* شروع کن');
    const importedAgain = decodeTemplateDocumentSnapshot(encodePortableMarkdown(markdown, documentId))!;

    expect(exportPortableSnapshot(importedAgain.encodedState)).toBe(markdown);
  });

  it('keeps supported inline marks and literal backticks through the real importer', () => {
    const original = '## **عنوان**\n\n**پررنگ** سپس *مورب* و ~~خط‌خورده~~ و `کد` و `` `نشان` ``';
    const snapshot = decodeTemplateDocumentSnapshot(encodePortableMarkdown(original, documentId))!;
    const markdown = exportPortableSnapshot(snapshot.encodedState);
    const reimported = decodeTemplateDocumentSnapshot(encodePortableMarkdown(markdown, documentId))!;

    expect(markdown).toBe(original);
    expect(exportPortableSnapshot(reimported.encodedState)).toBe(original);
  });

  it.each<[string, string[]]>([
    ['- برنامه\n  - **مرحله اول**\n  - مرحله دوم\n- انتشار', ['- برنامه', '  - **مرحله اول**', '- انتشار']],
    ['8. هشتم\n9. نهم\n10. دهم\n    - همراه', ['8. هشتم', '10. دهم', '    - همراه']],
    ['- [x] انجام‌شده\n  - [ ] پیگیری\n- [ ] باز', ['- [x] انجام‌شده', '  - [ ] پیگیری', '- [ ] باز']],
  ])('reimports lists with identical hierarchy, order and check state: %s', (source, expected) => {
    const snapshot = decodeTemplateDocumentSnapshot(encodePortableMarkdown(source, documentId))!;
    const markdown = exportPortableSnapshot(snapshot.encodedState);
    const reimported = decodeTemplateDocumentSnapshot(encodePortableMarkdown(markdown, documentId))!;

    expect(markdown.split('\n')).toEqual(expect.arrayContaining(expected));
    expect(exportPortableSnapshot(reimported.encodedState)).toBe(markdown);
  });

  it.each(['***combined marks***', '- Parent\n\n  Extra paragraph', '[**mixed link formatting**](https://example.invalid)'])(
    'refuses non-representable content instead of returning a lossy file',
    (markdown) => {
      const snapshot = decodeTemplateDocumentSnapshot(encodePortableMarkdown(markdown, documentId))!;

      expect(() => exportPortableSnapshot(snapshot.encodedState)).toThrow('unsupported');
    }
  );

  it('preserves a divider and multiline code including its language and literal fences', () => {
    const source = 'قبل\n\n---\n\n```typescript\nconst message = "سلام";\n\t// keep spacing\n~~~~\n```\n\nبعد';
    const snapshot = decodeTemplateDocumentSnapshot(encodePortableMarkdown(source, documentId))!;
    const markdown = exportPortableSnapshot(snapshot.encodedState);

    expect(markdown).toContain('\n\n---\n\n~~~~~typescript\nconst message = "سلام";\n\t// keep spacing\n~~~~\n~~~~~\n\n');
    const imported = decodeTemplateDocumentSnapshot(encodePortableMarkdown(markdown, documentId))!;

    expect(exportPortableSnapshot(imported.encodedState)).toBe(markdown);
  });

  it('refuses to flatten styling stored inside a code block', () => {
    const data = encodePortableMarkdown('```js\nconst value = 1;\n```', documentId);
    const snapshot = decodeTemplateDocumentSnapshot(data)!;
    const doc = new Y.Doc();

    try {
      Y.applyUpdate(doc, fromBase64(snapshot.encodedState));
      const root = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;
      const page = getBlock(getPageId(root), root);
      const code = getBlock(getChildrenArray(page.get(YjsEditorKey.block_children), root).get(0), root);

      getText(code.get(YjsEditorKey.block_external_id), root).format(0, 5, { bold: true });
      expect(() => exportPortableMarkdown(doc)).toThrow('unsupported');
    } finally {
      doc.destroy();
    }
  });

  it('preserves the Persian link label and the exact URL through export and reimport', () => {
    const href = 'https://example.invalid/a(b)?q=1&copy;#chapter';
    const markdown = 'مرجع: [راهنما](<' + href.replace(/&/g, '&amp;') + '>)';
    const snapshot = decodeTemplateDocumentSnapshot(encodePortableMarkdown(markdown, documentId))!;
    const exported = exportPortableSnapshot(snapshot.encodedState);
    const reimported = decodeTemplateDocumentSnapshot(encodePortableMarkdown(exported, documentId))!;
    const doc = new Y.Doc();

    try {
      Y.applyUpdate(doc, fromBase64(reimported.encodedState));
      const root = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;
      const page = getBlock(getPageId(root), root);
      const block = getBlock(getChildrenArray(page.get(YjsEditorKey.block_children), root).get(0), root);

      expect(getText(block.get(YjsEditorKey.block_external_id), root).toDelta()).toEqual([
        { insert: 'مرجع: ' }, { insert: 'راهنما', attributes: { href } },
      ]);
      expect(exported).toContain(href.replace(/&/g, '&amp;'));
    } finally {
      doc.destroy();
    }
  });

  it.each([
    'https://example.invalid/file?access_token=test',
    'https://example.invalid/file?X-Amz-Signature=test',
    'https://example.invalid/file#access_token=test',
  ])('does not emit a URL with credential or signing parameters: %s', (href) => {
    const snapshot = decodeTemplateDocumentSnapshot(encodePortableMarkdown('[private resource](<' + href + '>)', documentId))!;

    expect(() => exportPortableSnapshot(snapshot.encodedState)).toThrow('unsupported');
  });

  it('refuses a partial document', () => {
    const doc = new Y.Doc();

    try {
      expect(() => exportPortableMarkdown(doc)).toThrow('unsupported');
    } finally {
      doc.destroy();
    }
  });
});
