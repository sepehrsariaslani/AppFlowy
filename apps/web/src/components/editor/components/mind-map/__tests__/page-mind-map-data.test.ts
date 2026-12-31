import { Descendant } from 'slate';

import { BlockType, YjsEditorKey } from '@/application/types';

import { buildPageMindMap } from '../page-mind-map-data';

function textNode(text: string, id = text) {
  return {
    type: YjsEditorKey.text,
    textId: `text-${id}`,
    children: [{ text }],
  };
}

function block(type: BlockType, blockId: string, text = '', children: unknown[] = [], level?: number) {
  return {
    type,
    blockId,
    data: level === undefined ? {} : { level },
    children: [...(text ? [textNode(text, blockId)] : []), ...children],
  } as unknown as Descendant;
}

describe('buildPageMindMap', () => {
  it('uses the page title as root, nests heading levels, and keeps text beneath the active heading', () => {
    const blocks = [
      block(BlockType.Paragraph, 'intro', 'Opening paragraph'),
      block(BlockType.HeadingBlock, 'h1-plan', 'Plan', [], 1),
      block(BlockType.Paragraph, 'goal', 'Set a goal'),
      block(BlockType.HeadingBlock, 'h2-research', 'Research', [], 2),
      block(BlockType.BulletedListBlock, 'source', 'Find sources'),
      block(BlockType.HeadingBlock, 'h1-launch', 'Launch', [], 1),
    ];

    expect(buildPageMindMap('Roadmap', blocks)).toEqual({
      title: 'Roadmap',
      children: [
        { id: 'intro', blockId: 'intro', text: 'Opening paragraph', kind: 'text', children: [] },
        {
          id: 'h1-plan',
          blockId: 'h1-plan',
          text: 'Plan',
          kind: 'heading',
          level: 1,
          children: [
            { id: 'goal', blockId: 'goal', text: 'Set a goal', kind: 'text', children: [] },
            {
              id: 'h2-research',
              blockId: 'h2-research',
              text: 'Research',
              kind: 'heading',
              level: 2,
              children: [{ id: 'source', blockId: 'source', text: 'Find sources', kind: 'text', children: [] }],
            },
          ],
        },
        { id: 'h1-launch', blockId: 'h1-launch', text: 'Launch', kind: 'heading', level: 1, children: [] },
      ],
    });
  });

  it('places nested table and column text under the current heading without repeating container text', () => {
    const blocks = [
      block(BlockType.HeadingBlock, 'h1', 'Details', [], 1),
      block(BlockType.ColumnsBlock, 'columns', '', [
        block(BlockType.ColumnBlock, 'column', '', [
          block(BlockType.Paragraph, 'column-copy', 'Column copy'),
          block(BlockType.SimpleTableBlock, 'table', '', [
            block(BlockType.SimpleTableRowBlock, 'row', '', [
              block(BlockType.SimpleTableCellBlock, 'cell', 'Table value'),
            ]),
          ]),
        ]),
      ]),
    ];
    const before = JSON.stringify(blocks);

    expect(buildPageMindMap('Page', blocks).children[0].children.map((node) => node.text)).toEqual([
      'Column copy',
      'Table value',
    ]);
    expect(JSON.stringify(blocks)).toBe(before);
  });

  it('treats outline-style toggle headings as branches and ignores invalid levels', () => {
    const result = buildPageMindMap('Page', [
      block(BlockType.ToggleListBlock, 'toggle-heading', 'Toggle section', [], 1),
      block(BlockType.HeadingBlock, 'invalid-heading', 'Invalid', [], 7),
    ]);

    expect(result.children[0]).toMatchObject({ kind: 'heading', level: 1, text: 'Toggle section' });
    expect(result.children[0].children[0]).toMatchObject({ kind: 'text', text: 'Invalid' });
  });
});
