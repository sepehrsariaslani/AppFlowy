import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ReactNode, StrictMode } from 'react';
import { createEditor, Editor } from 'slate';

import type { WorkspaceDatabaseWithViews } from '@/application/services/services.type';
import { CustomEditor } from '@/application/slate-yjs/command';
import { BlockType, ViewLayout } from '@/application/types';
import { notify } from '@/components/_shared/notify';
import { DatabaseViewCreationAction } from '@/components/app/hooks/useDatabaseViewCreation';

import { SlashPanel } from '../SlashPanel';

let mockAction: DatabaseViewCreationAction;
let mockSearch = '';
let mockMeetingEnabled = false;
const mockRemoveContent = jest.fn();
const mockClosePanel = jest.fn();
const mockAddPage = jest.fn();
const mockCreateDatabaseView = jest.fn();
const mockCheckout = jest.fn();
const mockLoadCatalog = jest.fn();
const mockCreateLinkedView = jest.fn();
/** The block the editor's selection is in (`getBlockEntry`); none unless a test sets it. */
let mockBlockEntry: unknown;
let mockFoundBlock: unknown;
const mockCapturedBlockIds: string[] = [];
const mockPlaceBlock = jest.fn();
const mockInitializeMeetingSections = jest.fn();
const mockCheckCreation = jest.fn();
const mockCreationOptions = jest.fn();
const mockTranslate = (key: string) => key;
const mockIsPanelOpen = () => true;
const mockEditorDom = document.createElement('div');
const mockEditorSharedRoot = {};
const mockEditor = Object.assign(createEditor(), { flushLocalChanges: jest.fn(), sharedRoot: mockEditorSharedRoot });
const mockInitializeMindMapStore = jest.fn();
const mockFocus = jest.fn();
const mockBlur = jest.fn();
const mockOpenBlockBuilder = jest.fn();
const mockSaveWorkerBlock = jest.fn();
const mockWorkerDefinitions = jest.fn().mockResolvedValue([]);
let mockBlockBuilderAvailable = false;
let mockPageBuilderAvailable = false;
let mockMobile = false;
let mockActiveTrigger: '/' | undefined;
let mockSlashPopover: Record<string, unknown> | undefined;
const mockOpenPageBuilder = jest.fn();
const mockCreateSubpage = jest.fn();
const mockEditorContext = {
  workspaceId: 'workspace',
  viewId: 'document',
  addPage: mockAddPage,
  createDatabaseView: mockCreateDatabaseView,
};

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockTranslate }) }));
jest.mock('slate-react', () => ({
  ...jest.requireActual('slate-react'),
  useSlateStatic: () => mockEditor,
  ReactEditor: {
    toDOMNode: () => mockEditorDom,
    toDOMRange: () => ({ getBoundingClientRect: () => ({ bottom: 20, left: 10 }) }),
    focus: () => mockFocus(),
    blur: () => mockBlur(),
  },
}));
jest.mock('@/components/app/app.hooks', () => ({ useAIEnabled: () => false }));
jest.mock('@/components/app/hooks/useMeetingEnabled', () => ({ useMeetingEnabled: () => mockMeetingEnabled }));
jest.mock('@/components/editor/components/blocks/ai-meeting/ai-meeting.import', () => ({
  initializeMeetingSections: (...args: unknown[]) => mockInitializeMeetingSections(...args),
}));
jest.mock('@/components/chat', () => ({ useAIWriter: () => ({}) }));
jest.mock('@/components/_shared/notify', () => ({ notify: { error: jest.fn() } }));
jest.mock('@/components/_shared/popover', () => ({
  Popover: ({ open, children, ...props }: { open: boolean; children: ReactNode; [key: string]: unknown }) => {
    if (props['data-testid'] === 'slash-panel') mockSlashPopover = props;
    return open ? <div>{children}</div> : null;
  },
  calculateOptimalOrigins: () => ({ transformOrigin: { vertical: 'top', horizontal: 'left' } }),
}));
jest.mock('@/components/_shared/hooks/useMobileContext', () => ({ useMobileContext: () => mockMobile }));
jest.mock('@/components/editor/EditorContext', () => ({ useEditorContext: () => mockEditorContext }));
jest.mock('@/components/workers/CustomBlockBuilderContext', () => ({
  useCustomBlockBuilder: () => mockBlockBuilderAvailable ? {open:mockOpenBlockBuilder} : null,
}));
jest.mock('@/components/workers/CustomPageBuilderContext', () => ({
  useCustomPageBuilder: () => mockPageBuilderAvailable ? {open:mockOpenPageBuilder} : null,
}));
jest.mock('@/components/editor/subpage/create-subpage', () => ({
  createSubpage: (...args: unknown[]) => mockCreateSubpage(...args),
}));
jest.mock('@/components/workers/worker-block-data', () => ({
  saveWorkerBlock: (...args: unknown[]) => mockSaveWorkerBlock(...args),
}));
jest.mock('@/components/app/agents/api', () => ({
  agentApi: (...args: unknown[]) => mockWorkerDefinitions(...args),
}));
jest.mock('@/components/editor/components/block-popover/BlockPopoverContext', () => ({ usePopoverContext: () => ({}) }));
jest.mock('@/components/editor/components/panels/Panels.hooks', () => ({
  usePanelContext: () => ({
    isPanelOpen: mockIsPanelOpen,
    searchText: mockSearch,
    activeTrigger: mockActiveTrigger,
    removeContent: mockRemoveContent,
    closePanel: mockClosePanel,
  }),
}));
jest.mock('@/application/slate-yjs/utils/editor', () => ({
  getBlockEntry: () => mockBlockEntry, findSlateEntryByBlockId: () => mockFoundBlock,
}));
jest.mock('@/application/slate-yjs/mind-map-data', () => ({
  initializeMindMapStore: (...args: unknown[]) => mockInitializeMindMapStore(...args),
}));
jest.mock('@/components/editor/utils/block-creation-target', () => ({
  captureBlockCreationTarget: (_editor: unknown, blockId: string) => {
    mockCapturedBlockIds.push(blockId);
    return { assertCurrent: jest.fn(), replace: (replaceBlock: unknown) => mockPlaceBlock(blockId, replaceBlock) };
  },
  captureExistingDatabaseBlock: () => undefined,
}));
jest.mock('@/components/editor/components/toolbar/selection-toolbar/utils', () => ({
  getRangeRect: () => ({ top: 0, left: 0 }),
}));
// The real catalog projections over a mocked catalog request.
jest.mock('@/application/services/domains/view', () => {
  const catalog = jest.requireActual('@/application/services/js-services/workspace-database-catalog');

  return {
    getWorkspaceDatabaseCatalog: () => mockLoadCatalog(),
    getDatabaseContainerEntries: catalog.getDatabaseContainerEntries,
    databaseCatalogViewToView: catalog.databaseCatalogViewToView,
  };
});
jest.mock('@/application/database-yjs/linked-view-creation', () => ({
  createLinkedDatabaseViewForLayout: (...args: unknown[]) => mockCreateLinkedView(...args),
}));

/** A standalone Grid database with an existing dashboard tab. */
const SOURCE_DATABASE: WorkspaceDatabaseWithViews = {
  database_id: 'database',
  views: [
    {
      view_id: 'source',
      name: 'Source database',
      layout: ViewLayout.Grid,
      is_container: false,
      embedded: false,
      icon: null,
      parent_view_id: 'space',
    },
    {
      view_id: 'source-dashboard',
      name: 'Team dashboard',
      layout: ViewLayout.Dashboard,
      is_container: false,
      embedded: false,
      icon: null,
      parent_view_id: 'source',
    },
  ],
};

jest.mock('@/components/app/hooks/useDashboardCreationGate', () => ({
  useDashboardCreationGate: () => ({ available: true }),
}));
jest.mock('@/components/app/hooks/useDatabaseViewCreation', () => ({
  useDatabaseViewCreation: (options: unknown) => {
    mockCreationOptions(options);
    const action = mockAction;

    return {
      getAction: (layout?: ViewLayout) => (layout === undefined ? { type: 'create' } : action),
      checkCreation: (layout?: ViewLayout, close?: () => void) => {
        mockCheckCreation(layout);
        if (layout === undefined || action.type === 'create') return true;
        if (action.type === 'upgrade') {
          close?.();
          mockCheckout();
        }

        return false;
      },
    };
  },
}));

describe('slash database view admission', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearch = '';
    mockMeetingEnabled = false;
    mockEditor.selection = null;
    mockAction = { type: 'upgrade', requiresPro: true, reason: 'Requires Pro' };
    mockAddPage.mockResolvedValue({ view_id: 'created', database_id: 'database' });
    mockLoadCatalog.mockResolvedValue([SOURCE_DATABASE]);
  });

  it('does not request creation status for a search containing only ordinary blocks', () => {
    mockSearch = 'heading';
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    expect(mockCreationOptions).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
  });

  it('keeps checking for the rest of the slash session after a limited option was shown', () => {
    mockSearch = 'chart';
    const { rerender } = render(<SlashPanel setEmojiPosition={jest.fn()} />);

    expect(mockCreationOptions).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true }));
    mockSearch = 'heading';
    rerender(<SlashPanel setEmojiPosition={jest.fn()} />);
    expect(mockCreationOptions).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true }));
  });

  it('uses the latest admission decision on Enter without reattaching the keyboard listener', () => {
    mockSearch = 'chart';
    mockAction = { type: 'create' };
    const setEmojiPosition = jest.fn();
    const listener = jest.spyOn(mockEditorDom, 'addEventListener');
    const { rerender } = render(<SlashPanel setEmojiPosition={setEmojiPosition} />);
    const initialListeners = listener.mock.calls.filter(([event]) => event === 'keydown').length;

    mockAction = { type: 'upgrade', requiresPro: true };
    rerender(<SlashPanel setEmojiPosition={setEmojiPosition} />);
    expect(listener.mock.calls.filter(([event]) => event === 'keydown')).toHaveLength(initialListeners);
    fireEvent.keyDown(mockEditorDom, { key: 'Enter' });
    expect(mockCheckout).toHaveBeenCalledTimes(1);
    expect(mockRemoveContent).not.toHaveBeenCalled();
    expect(mockAddPage).not.toHaveBeenCalled();
    listener.mockRestore();
  });

  it.each(['timeline', 'linkedTimeline', 'dashboard', 'linkedDashboard', 'chart', 'linkedChart'])(
    '%s shows a crown and opens checkout without touching the editor',
    (key) => {
      mockSearch = key;
      render(<SlashPanel setEmojiPosition={jest.fn()} />);
      const item = screen.getByTestId(`slash-menu-${key}`);

      expect(within(item).getByLabelText('Pro')).toBeTruthy();
      fireEvent.click(item);
      expect(mockCheckout).toHaveBeenCalledTimes(1);
      expect(mockClosePanel).toHaveBeenCalledTimes(1);
      expect(mockCheckCreation).toHaveBeenCalledWith(
        key.toLowerCase().includes('chart')
          ? ViewLayout.Chart
          : key.toLowerCase().includes('dashboard')
          ? ViewLayout.Dashboard
          : ViewLayout.Timeline
      );
      expect(mockRemoveContent).not.toHaveBeenCalled();
      expect(mockEditor.flushLocalChanges).not.toHaveBeenCalled();
      expect(mockAddPage).not.toHaveBeenCalled();
      expect(mockLoadCatalog).not.toHaveBeenCalled();
      expect(mockCreateDatabaseView).not.toHaveBeenCalled();
    }
  );

  it.each(['disabled', 'upgrade'] as const)(
    'keyboard Enter follows the same %s check without deleting slash text',
    (type) => {
      mockSearch = 'chart';
      mockAction = { type, requiresPro: type === 'upgrade', reason: 'Unavailable' };
      render(<SlashPanel setEmojiPosition={jest.fn()} />);
      fireEvent.keyDown(mockEditorDom, { key: 'Enter' });
      expect(mockCheckCreation).toHaveBeenCalledWith(ViewLayout.Chart);
      expect(mockCheckout).toHaveBeenCalledTimes(type === 'upgrade' ? 1 : 0);
      expect(mockRemoveContent).not.toHaveBeenCalled();
      expect(mockEditor.flushLocalChanges).not.toHaveBeenCalled();
      expect(mockAddPage).not.toHaveBeenCalled();
    }
  );

  it('creates an allowed Chart once after removing the slash command', async () => {
    mockSearch = 'chart';
    mockAction = { type: 'create' };
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    const item = screen.getByTestId('slash-menu-chart');

    expect(within(item).queryByLabelText('Pro')).toBeNull();
    fireEvent.click(item);
    await waitFor(() =>
      expect(mockAddPage).toHaveBeenCalledWith('document', {
        layout: ViewLayout.Chart,
        name: 'document.plugins.database.newDatabase',
      })
    );
    expect(mockRemoveContent).toHaveBeenCalledTimes(1);
    expect(mockCheckout).not.toHaveBeenCalled();
  });

  it('rechecks linked Chart eligibility when a source is selected', async () => {
    mockSearch = 'linkedChart';
    mockAction = { type: 'create' };
    const { rerender } = render(<SlashPanel setEmojiPosition={jest.fn()} />);

    fireEvent.click(screen.getByTestId('slash-menu-linkedChart'));
    await screen.findByText('Source database');
    expect(mockRemoveContent).toHaveBeenCalledTimes(1);
    mockAction = { type: 'upgrade', requiresPro: true, reason: 'Requires Pro' };
    rerender(<SlashPanel setEmojiPosition={jest.fn()} />);
    fireEvent.click(screen.getByText('Source database'));
    expect(mockCheckout).toHaveBeenCalledTimes(1);
    expect(mockCreateDatabaseView).not.toHaveBeenCalled();
    expect(mockRemoveContent).toHaveBeenCalledTimes(1);
  });
});

describe('linking an existing dashboard from the slash menu', () => {
  const pageServices = {
    loadView: jest.fn(),
    loadViewMeta: jest.fn().mockResolvedValue(null),
    updatePage: jest.fn(),
    deletePage: jest.fn().mockResolvedValue(undefined),
    bindViewSync: jest.fn(),
    scheduleDeferredCleanup: jest.fn(),
  };
  const created = {
    response: { view_id: 'linked-dashboard', database_id: 'database' },
    databaseUpdatePending: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockSearch = 'linkedDashboard';
    mockAction = { type: 'create' };
    mockEditor.selection = null;
    // The paragraph `/` was typed in.
    mockBlockEntry = [{ blockId: 'slash-block' }, [0]];
    mockCapturedBlockIds.length = 0;
    mockPlaceBlock.mockReset();
    mockLoadCatalog.mockResolvedValue([SOURCE_DATABASE]);
    mockCreateLinkedView.mockResolvedValue(created);
    Object.assign(mockEditorContext, pageServices);
  });

  afterEach(() => {
    mockBlockEntry = undefined;
    Object.keys(pageServices).forEach((key) => delete (mockEditorContext as Record<string, unknown>)[key]);
  });

  async function openPicker() {
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    fireEvent.click(screen.getByTestId('slash-menu-linkedDashboard'));
    await screen.findByText('Source database');
  }

  it('lists the dashboards of a database beneath it without a click', async () => {
    await openPicker();
    const [database, dashboard] = screen.getAllByTestId('linked-database-option');

    expect(database.getAttribute('data-view-id')).toBe('source');
    expect(dashboard.getAttribute('data-view-id')).toBe('source-dashboard');
    expect(within(dashboard).getByText('Team dashboard')).toBeTruthy();
  });

  it('copies the widgets of a picked dashboard, with copies of the views they own', async () => {
    await openPicker();
    fireEvent.click(screen.getByText('Team dashboard'));

    await waitFor(() => expect(mockCreateLinkedView).toHaveBeenCalledTimes(1));
    expect(mockCreateLinkedView).toHaveBeenCalledWith(
      ViewLayout.Dashboard,
      expect.objectContaining({
        requestViewId: 'document',
        sourceViewId: 'source-dashboard',
        duplicate: true,
        payload: {
          parent_view_id: 'document',
          database_id: 'database',
          name: 'dashboard.referencedDashboardPrefix Source database',
          embedded: true,
        },
        loadView: pageServices.loadView,
        loadViewMeta: pageServices.loadViewMeta,
        updatePage: pageServices.updatePage,
        deletePage: pageServices.deletePage,
      })
    );
    // The block goes where `/` was typed, captured before the copy started.
    await waitFor(() => expect(mockPlaceBlock).toHaveBeenCalledTimes(1));
    expect(mockCapturedBlockIds).toEqual(['slash-block']);
    expect(mockPlaceBlock).toHaveBeenCalledWith('slash-block', expect.any(Function));
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('ignores another pick while a dashboard is still being copied', async () => {
    let finish: (value: typeof created) => void = () => undefined;

    mockCreateLinkedView.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    await openPicker();
    fireEvent.click(screen.getByText('Team dashboard'));
    await waitFor(() => expect(mockCreateLinkedView).toHaveBeenCalledTimes(1));
    // The picker stays open during the copy, so the row can be picked again.
    fireEvent.click(screen.getByText('Team dashboard'));
    fireEvent.click(screen.getByText('Source database'));
    finish(created);

    await waitFor(() => expect(mockPlaceBlock).toHaveBeenCalledTimes(1));
    expect(mockCreateLinkedView).toHaveBeenCalledTimes(1);
  });

  it('removes the new dashboard when the block it was meant for is gone', async () => {
    mockPlaceBlock.mockImplementation(() => {
      throw new Error('Database creation target is no longer editable');
    });
    await openPicker();
    fireEvent.click(screen.getByText('Team dashboard'));

    await waitFor(() => expect(pageServices.deletePage).toHaveBeenCalledWith('linked-dashboard'));
    expect(notify.error).toHaveBeenCalledWith('Database creation target is no longer editable');
  });

  it('starts an empty dashboard when the database itself is picked', async () => {
    await openPicker();
    fireEvent.click(screen.getByText('Source database'));

    await waitFor(() => expect(mockCreateLinkedView).toHaveBeenCalledTimes(1));
    expect(mockCreateLinkedView).toHaveBeenCalledWith(
      ViewLayout.Dashboard,
      expect.objectContaining({ sourceViewId: 'source', duplicate: false })
    );
  });

  it('refuses a dashboard copy without the page services it needs', async () => {
    delete (mockEditorContext as Record<string, unknown>).updatePage;
    await openPicker();
    fireEvent.click(screen.getByText('Team dashboard'));

    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('document.slashMenu.linkedDatabase.actionUnavailable'));
    expect(mockCreateLinkedView).not.toHaveBeenCalled();
  });
});

describe('inline equation slash lifecycle in Strict Mode', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearch = 'inline';
    mockAction = { type: 'create' };
    mockEditor.children = [{ type: 'paragraph', children: [{ text: 'Before' }] }];
    mockEditor.select({ path: [0, 0], offset: 6 });
  });

  it('cancels without changing text and restores the tracked selection once', () => {
    const originalSelection = mockEditor.selection;

    render(<StrictMode><SlashPanel setEmojiPosition={jest.fn()} /></StrictMode>);
    fireEvent.click(screen.getByTestId('slash-menu-inlineMath'));
    expect(Editor.rangeRefs(mockEditor).size).toBe(1);
    expect(mockBlur).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByRole('textbox', { name: 'document.plugins.mathEquation.inline' }), { target: { value: 'x^2' } });
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'document.plugins.mathEquation.inline' }), { key: 'Escape' });
    expect(screen.queryByTestId('inline-equation-editor')).toBeNull();
    expect(Editor.rangeRefs(mockEditor).size).toBe(0);
    expect(mockEditor.selection).toEqual(originalSelection);
    expect(mockEditor.string([0])).toBe('Before');
    expect(mockFocus).toHaveBeenCalledTimes(1);
  });

  it('releases the tracked selection if the slash panel unmounts while editing', () => {
    const { unmount } = render(<StrictMode><SlashPanel setEmojiPosition={jest.fn()} /></StrictMode>);

    fireEvent.click(screen.getByTestId('slash-menu-inlineMath'));
    expect(Editor.rangeRefs(mockEditor).size).toBe(1);
    unmount();
    expect(Editor.rangeRefs(mockEditor).size).toBe(0);
    expect(mockFocus).not.toHaveBeenCalled();
  });
});

describe('slash Notetaker availability', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearch = '';
    mockMeetingEnabled = true;
    mockEditor.selection = null;
    mockInitializeMeetingSections.mockReset();
  });

  afterEach(() => {
    mockBlockEntry = undefined;
    jest.restoreAllMocks();
  });

  it('offers Notetaker when local transcription is enabled without workspace AI', () => {
    render(<SlashPanel setEmojiPosition={jest.fn()} />);

    const notetaker = screen.getByTestId('slash-menu-aiTranscript');

    expect(notetaker.getAttribute('aria-disabled')).not.toBe('true');
    expect(screen.queryByTestId('slash-menu-askAIAnything')).toBeNull();
  });

  it('inserts the same notes-first Notetaker data used by the Meetings page', () => {
    mockBlockEntry = [{ blockId: 'slash-block', type: BlockType.Paragraph, children: [{ text: '/' }] }, [0]];
    const readText = jest.spyOn(CustomEditor, 'getBlockTextContent').mockReturnValue('');
    const turnToBlock = jest.spyOn(CustomEditor, 'turnToBlock').mockReturnValue('meeting-block');

    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    fireEvent.click(screen.getByTestId('slash-menu-aiTranscript'));

    expect(readText).toHaveBeenCalled();
    expect(turnToBlock).toHaveBeenCalledWith(
      mockEditor,
      'slash-block',
      BlockType.AIMeetingBlock,
      expect.objectContaining({
        title: 'meetings.defaultTitle',
        recording_state: 'idle',
        transcription_type: 'localModel',
        meeting_source: 'appflowy_web',
        show_notes_directly: true,
        date: expect.any(String),
      })
    );
    expect(mockInitializeMeetingSections).toHaveBeenCalledWith(mockEditor, 'meeting-block');
  });
});

it('opens the custom block side panel immediately after inserting a block', () => {
  mockSearch='custom block';
  mockBlockBuilderAvailable=true;
  mockBlockEntry=[{blockId:'slash-block',type:BlockType.Paragraph,children:[{text:'/'}]},[0]];
  mockFoundBlock=[{blockId:'new-block'},[0]];
  Object.assign(mockEditor,{start:jest.fn(() => ({path:[0,0],offset:0})),select:jest.fn()});
  jest.spyOn(CustomEditor,'getBlockTextContent').mockReturnValue('');
  const insert=jest.spyOn(CustomEditor,'turnToBlock').mockReturnValue('new-block');

  try {
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    fireEvent.click(screen.getByTestId('slash-menu-hambaftWorkerBlock'));
    expect(insert).toHaveBeenCalledWith(mockEditor,'slash-block',BlockType.HtmlEmbedBlock,{hambaftWorkerBlock:{version:1}});
    expect(mockOpenBlockBuilder).toHaveBeenCalledWith(expect.objectContaining({workspaceId:'workspace',pageId:'document',blockId:'new-block'}));
    mockOpenBlockBuilder.mock.calls[0][0].onCreated('instance','Block');
    expect(mockSaveWorkerBlock).toHaveBeenCalledWith(mockEditor,'new-block',undefined,'instance');
  } finally {
    mockBlockBuilderAvailable=false; mockBlockEntry=undefined; mockFoundBlock=undefined; mockSearch=''; jest.restoreAllMocks();
  }
});

it('inserts the native relation graph from the slash menu', () => {
  mockSearch = 'graph';
  mockBlockEntry = [{ blockId: 'slash-block', type: BlockType.Paragraph, children: [{ text: '/' }] }, [0]];
  mockFoundBlock = [{ blockId: 'graph-block' }, [0]];
  Object.assign(mockEditor, { start: jest.fn(() => ({ path: [0, 0], offset: 0 })), select: jest.fn() });
  jest.spyOn(CustomEditor, 'getBlockTextContent').mockReturnValue('');
  const insert = jest.spyOn(CustomEditor, 'turnToBlock').mockReturnValue('graph-block');

  try {
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    fireEvent.click(screen.getByTestId('slash-menu-hambaftGraphBlock'));

    expect(insert).toHaveBeenCalledWith(mockEditor, 'slash-block', BlockType.HtmlEmbedBlock, {
      hambaftGraphBlock: {
        version: 1,
        revision: 0,
        depth: 1,
        nodeTypes: ['database', 'record'],
        edgeTypes: ['contains', 'relation', 'backlink', 'dependency'],
      },
    });
  } finally {
    mockBlockEntry = undefined;
    mockFoundBlock = undefined;
    mockSearch = '';
    jest.restoreAllMocks();
  }
});

it('inserts a separate editable mind map block and initializes its Yjs data', () => {
  mockSearch = 'mind map';
  mockBlockEntry = [{ blockId: 'slash-block', type: BlockType.Paragraph, children: [{ text: '/' }] }, [0]];
  mockFoundBlock = [{ blockId: 'mind-map-block' }, [0]];
  Object.assign(mockEditor, { start: jest.fn(() => ({ path: [0, 0], offset: 0 })), select: jest.fn() });
  jest.spyOn(CustomEditor, 'getBlockTextContent').mockReturnValue('');
  const insert = jest.spyOn(CustomEditor, 'turnToBlock').mockReturnValue('mind-map-block');

  try {
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    fireEvent.click(screen.getByTestId('slash-menu-hambaftMindMapBlock'));

    expect(insert).toHaveBeenCalledWith(mockEditor, 'slash-block', BlockType.HtmlEmbedBlock, {
      hambaftMindMapBlock: { version: 1 },
    });
    expect(mockInitializeMindMapStore).toHaveBeenCalledWith(mockEditorSharedRoot, 'mind-map-block');
  } finally {
    mockBlockEntry = undefined;
    mockFoundBlock = undefined;
    mockSearch = '';
    mockInitializeMindMapStore.mockClear();
    jest.restoreAllMocks();
  }
});

it('keeps the insertion menu within the visible phone viewport above the keyboard', () => {
  const previous = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  const viewport = { offsetTop: 10, offsetLeft: 0, width: 360, height: 300,
    addEventListener: jest.fn(), removeEventListener: jest.fn() };

  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  mockMobile = true;
  mockSearch = 'heading';
  try {
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    expect(mockSlashPopover?.anchorPosition).toEqual({ top: 18, left: 8 });
    expect(mockSlashPopover?.transformOrigin).toEqual({ vertical: 'top', horizontal: 'left' });
    expect(mockSlashPopover?.PaperProps).toEqual({ style: { maxHeight: 284, maxWidth: 344 } });
    expect(screen.getByTestId('slash-menu-heading1').className).toContain('min-h-11');
    expect(screen.queryByTestId('slash-menu-file')).toBeNull();
  } finally {
    mockMobile = false;
    mockSearch = '';
    if (previous) Object.defineProperty(window, 'visualViewport', previous);
    else Reflect.deleteProperty(window, 'visualViewport');
  }
});

it('filters the mobile insertion menu without changing editor text and restores focus on cancel', () => {
  mockMobile = true;
  mockSearch = '';
  mockClosePanel.mockClear();
  mockRemoveContent.mockClear();
  mockFocus.mockClear();
  try {
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    const search = screen.getByRole('textbox', { name: 'mobileNavigation.searchBlocks' });

    fireEvent.change(search, { target: { value: 'heading' } });
    expect(screen.getByTestId('slash-menu-heading1')).toBeTruthy();
    expect(screen.queryByTestId('slash-menu-file')).toBeNull();
    expect(mockRemoveContent).not.toHaveBeenCalled();
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(mockClosePanel).toHaveBeenCalled();
    expect(mockFocus).toHaveBeenCalled();
    expect(mockRemoveContent).not.toHaveBeenCalled();
  } finally {
    mockMobile = false;
  }
});

it('keeps the existing typed slash search on mobile', () => {
  mockMobile = true;
  mockActiveTrigger = '/';
  mockSearch = 'heading';
  try {
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    expect(screen.queryByRole('textbox', { name: 'mobileNavigation.searchBlocks' })).toBeNull();
    expect(screen.getByTestId('slash-menu-heading1')).toBeTruthy();
    expect(screen.queryByTestId('slash-menu-file')).toBeNull();
  } finally {
    mockMobile = false;
    mockActiveTrigger = undefined;
    mockSearch = '';
  }
});

it('does not execute a mobile menu choice after write access is revoked', () => {
  mockMobile = true;
  Object.assign(mockEditorContext, { readOnly: true });
  mockClosePanel.mockClear();
  mockRemoveContent.mockClear();
  try {
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    fireEvent.click(screen.getByTestId('slash-menu-heading1'));
    expect(mockClosePanel).toHaveBeenCalled();
    expect(mockRemoveContent).not.toHaveBeenCalled();
  } finally {
    mockMobile = false;
    Object.assign(mockEditorContext, { readOnly: false });
  }
});

it('finds a published block by its slash command and opens its configuration before insertion', async () => {
  mockSaveWorkerBlock.mockClear();
  mockOpenBlockBuilder.mockClear();
  mockWorkerDefinitions.mockResolvedValue([{id:'worker-id',kind:'customBlock',
    manifest:{block:{name:'Customer list',slashCommand:'customers',icon:'👥',description:'CRM contacts'}}}]);
  mockSearch='customers'; mockBlockBuilderAvailable=true;
  mockBlockEntry=[{blockId:'slash-block',type:BlockType.Paragraph,children:[{text:'/'}]},[0]];
  mockFoundBlock=[{blockId:'new-block'},[0]];
  Object.assign(mockEditor,{start:jest.fn(() => ({path:[0,0],offset:0})),select:jest.fn()});
  jest.spyOn(CustomEditor,'getBlockTextContent').mockReturnValue('');
  const insert=jest.spyOn(CustomEditor,'turnToBlock').mockReturnValue('new-block');
  try {
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    const option=await screen.findByTestId('slash-menu-hambaftBlock:worker-id');
    expect(option.textContent).toContain('Customer list');
    fireEvent.click(option);
    expect(insert).toHaveBeenCalledWith(mockEditor,'slash-block',BlockType.HtmlEmbedBlock,{hambaftWorkerBlock:{version:1}});
    expect(mockOpenBlockBuilder).toHaveBeenCalledWith(expect.objectContaining({definitionId:'worker-id',blockId:'new-block'}));
    expect(mockSaveWorkerBlock).not.toHaveBeenCalled();
  } finally {
    mockBlockBuilderAvailable=false; mockBlockEntry=undefined; mockFoundBlock=undefined; mockSearch='';
    mockWorkerDefinitions.mockReset().mockResolvedValue([]); jest.restoreAllMocks();
  }
});

it('creates a child and opens its custom page chat from the insert menu', async () => {
  const navigate = jest.fn().mockResolvedValue(undefined);
  mockSearch = 'custom page';
  mockPageBuilderAvailable = true;
  Object.assign(mockEditorContext, { navigateToView:navigate });
  try {
    render(<SlashPanel setEmojiPosition={jest.fn()} />);
    fireEvent.click(screen.getByTestId('slash-menu-hambaftCustomPage'));
    expect(mockCreateSubpage).toHaveBeenCalledWith(mockEditor, mockEditorContext, expect.objectContaining({
      name:'menuAppHeader.defaultNewPageName', onCreated:expect.any(Function),
    }));
    await mockCreateSubpage.mock.calls[0][2].onCreated('child');
    expect(navigate).toHaveBeenCalledWith('child');
    expect(mockOpenPageBuilder).toHaveBeenCalledWith({workspaceId:'workspace',pageId:'child'});
  } finally {
    mockPageBuilderAvailable = false; mockSearch = '';
    delete (mockEditorContext as Record<string, unknown>).navigateToView;
    jest.clearAllMocks();
  }
});
