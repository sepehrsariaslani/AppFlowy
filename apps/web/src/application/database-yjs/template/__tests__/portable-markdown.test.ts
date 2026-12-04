import { fromBase64 } from 'lib0/buffer';
import * as Y from 'yjs';

import { getBlock, getChildrenArray, getPageId, getText } from '@/application/slate-yjs/utils/yjs';
import { BlockType, YjsEditorKey, type YSharedRoot } from '@/application/types';
import { decodeTemplateDocumentSnapshot } from '../document';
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
