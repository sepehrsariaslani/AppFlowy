import { act, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import * as Y from 'yjs';

import { DatabaseContext, type DatabaseContextState } from '@/application/database-yjs/context';
import { YjsDatabaseKey, YjsEditorKey, type YDoc } from '@/application/types';

import { ResizeHandle } from '../ResizeHandle';
import { useColumnResize } from '../useColumnResize';

import type { RenderColumn } from '../useRenderFields';

test.each([['rtl', -30], ['ltr', 30]] as const)('persists outward drag in a %s grid', (direction, movement) => {
  const doc = new Y.Doc() as YDoc;
  const database = new Y.Map();
  const views = new Y.Map();
  const view = new Y.Map();
  const fields = new Y.Map();
  const settings = new Y.Map();
  const setting = new Y.Map();

  doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database, database);
  database.set(YjsDatabaseKey.views, views);
  database.set(YjsDatabaseKey.fields, fields);
  views.set('view', view);
  view.set(YjsDatabaseKey.field_settings, settings);
  fields.set('title', new Y.Map());
  settings.set('title', setting);
  setting.set(YjsDatabaseKey.width, '100');

  function Grid() {
    const ref = useRef<HTMLDivElement>(null);
    const { handleResizeStart } = useColumnResize([{ fieldId: 'title', width: 100 }] as RenderColumn[], ref);

    return <div ref={ref} style={{ direction }}><div data-column-id='title'><ResizeHandle fieldId='title' onResizeStart={handleResizeStart} /></div></div>;
  }

  const context = { databaseDoc: doc, activeViewId: 'view', readOnly: false } as DatabaseContextState;
  const { container, unmount } = render(<DatabaseContext.Provider value={context}><Grid /></DatabaseContext.Provider>);

  fireEvent.mouseDown(container.querySelector('.column-resize-handle')!, { button: 0 });
  const event = new MouseEvent('mousemove', { bubbles: true });

  Object.defineProperty(event, 'movementX', { value: movement });
  act(() => { document.dispatchEvent(event); });
  fireEvent.mouseUp(document);
  expect(setting.get(YjsDatabaseKey.width)).toBe('130');
  unmount();
  void doc.destroy();
});
