import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

import { BlockType } from '@/application/types';
import { DocumentHistoryModal } from '../DocumentHistoryModal';
import { makeSnapshot } from './documentSnapshotFixture';

let lastVersionListProps: Record<string, unknown> | null = null;
jest.mock('../DocumentHistoryVersionList', () => ({ VersionList: (props: Record<string, unknown>) => {
  lastVersionListProps = props;
  return null;
} }));
jest.mock('@/components/_shared/progress/ComponentLoading', () => () => null);
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

let workspace = 'workspace-1';
const getCollabHistory = jest.fn();
const previewCollabVersion = jest.fn();
const revertCollabVersion = jest.fn();
const loadView = jest.fn();
const bindViewSync = jest.fn();
jest.mock('@/components/app/app.hooks', () => ({
  useAppOperations: () => ({ loadView, bindViewSync }),
  useCollabHistory: () => ({ getCollabHistory, previewCollabVersion, revertCollabVersion }),
  useGetSubscriptions: () => jest.fn(),
  useCurrentWorkspaceId: () => workspace,
}));
jest.mock('@/components/app/hooks/useSubscriptionPlan', () => ({ useSubscriptionPlan: () => ({ isPro: false }) }));
jest.mock('@/components/main/app.hooks', () => ({ useCurrentUser: () => ({ uid: '1' }) }));

const version = (versionId: string, day: number) => ({
  versionId, parentId: null, name: versionId, createdAt: new Date(2026, 4, day), deletedAt: null, editors: [1],
});

describe('DocumentHistoryModal version preview', () => {
  beforeEach(() => {
    workspace = 'workspace-1';
    lastVersionListProps = null;
    jest.clearAllMocks();
    previewCollabVersion.mockReset();
    getCollabHistory.mockResolvedValue([version('new', 22), version('old', 21)]);
  });

  it('renders only the stored text and an explicit embedded database placeholder', async () => {
    previewCollabVersion.mockResolvedValue(makeSnapshot('متن تاریخی', BlockType.GridBlock));
    render(<DocumentHistoryModal open onOpenChange={jest.fn()} viewId='view-1' />);
    expect(await screen.findByText('متن تاریخی')).toBeTruthy();
    expect(screen.getByTestId('historical-external-block')).toBeTruthy();
    expect(loadView).not.toHaveBeenCalled();
    expect(bindViewSync).not.toHaveBeenCalled();
    expect(lastVersionListProps?.onRestoreClicked).toBeUndefined();
    expect(revertCollabVersion).not.toHaveBeenCalled();
  });

  it('compares a selected older version without live loaders', async () => {
    previewCollabVersion.mockImplementation((_view: string, id: string) => Promise.resolve(makeSnapshot(id === 'new' ? 'new text' : 'old text')));
    render(<DocumentHistoryModal open onOpenChange={jest.fn()} viewId='view-1' />);
    await screen.findByText('new text');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'old' } });
    expect(await screen.findByText('old text')).toBeTruthy();
    expect(screen.getByLabelText('versionHistory.snapshotRemoved')).toBeTruthy();
    expect(screen.getByLabelText('versionHistory.snapshotAdded')).toBeTruthy();
  });

  it('supports split comparison and hiding unchanged lines', async () => {
    previewCollabVersion.mockImplementation((_view: string, id: string) =>
      Promise.resolve(makeSnapshot(id === 'new' ? 'new text\\nsame line' : 'old text\\nsame line')));
    render(<DocumentHistoryModal open onOpenChange={jest.fn()} viewId='view-1' />);
    await screen.findByText('new text');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'old' } });
    fireEvent.click(await screen.findByRole('button', { name: 'versionHistory.snapshotSplit' }));
    expect(screen.getByTestId('snapshot-split-comparison')).toBeTruthy();
    expect(screen.getAllByText('same line')).toHaveLength(2);
    fireEvent.click(screen.getByRole('checkbox', { name: 'versionHistory.snapshotChangesOnly' }));
    expect(screen.queryByText('same line')).toBeNull();
    expect(screen.getByText('old text')).toBeTruthy();
    expect(screen.getByText('new text')).toBeTruthy();
    expect(revertCollabVersion).not.toHaveBeenCalled();
  });

  it('retries a failed history list and requests a fresh preview', async () => {
    getCollabHistory.mockRejectedValueOnce(new Error('temporary error'));
    previewCollabVersion.mockImplementation(() => Promise.resolve(makeSnapshot('fresh text')));
    render(<DocumentHistoryModal open onOpenChange={jest.fn()} viewId='view-1' />);
    fireEvent.click(await screen.findByRole('button', { name: 'versionHistory.retryHistory' }));
    expect(await screen.findByText('fresh text')).toBeTruthy();
    expect(getCollabHistory).toHaveBeenCalledTimes(2);
  });

  it('rechecks the history list after a preview error', async () => {
    previewCollabVersion.mockRejectedValueOnce(new Error('temporary error'));
    getCollabHistory.mockResolvedValueOnce([version('old', 21)]).mockResolvedValueOnce([]);
    render(<DocumentHistoryModal open onOpenChange={jest.fn()} viewId='view-1' />);
    fireEvent.click(await screen.findByRole('button', { name: 'versionHistory.retryHistory' }));
    expect(await screen.findByText('versionHistory.noVersions')).toBeTruthy();
    expect(getCollabHistory).toHaveBeenCalledTimes(2);
    expect(previewCollabVersion).toHaveBeenCalledTimes(1);
  });

  it('sorts unsorted history and never revives a comparison after a filter change', async () => {
    getCollabHistory.mockResolvedValue([version('old', 21), version('new', 22)]);
    previewCollabVersion.mockImplementation((_view: string, id: string) => Promise.resolve(makeSnapshot(id)));
    render(<DocumentHistoryModal open onOpenChange={jest.fn()} viewId='view-1' />);
    await screen.findByText('new');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'old' } });
    await screen.findByLabelText('versionHistory.snapshotRemoved');
    const filter = () => lastVersionListProps?.onOnlyShowMineChange as (value: boolean) => void;
    await act(async () => { filter()(true); });
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('');
    await act(async () => { filter()(false); });
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('');
  });

  it('discards a late preview after a workspace switch even with identical version IDs', async () => {
    let finishOld!: (doc: Y.Doc) => void;
    const old = makeSnapshot('old workspace');
    const destroy = jest.spyOn(old, 'destroy');
    previewCollabVersion.mockImplementationOnce(() => new Promise<Y.Doc>((resolve) => { finishOld = resolve; }));
    previewCollabVersion.mockResolvedValue(makeSnapshot('fresh workspace'));
    const close = jest.fn();
    const { rerender } = render(<DocumentHistoryModal open onOpenChange={close} viewId='view-1' />);
    await waitFor(() => expect(previewCollabVersion).toHaveBeenCalledTimes(1));
    workspace = 'workspace-2';
    rerender(<DocumentHistoryModal open onOpenChange={close} viewId='view-1' />);
    await screen.findByText('fresh workspace');
    await act(async () => { finishOld(old); });
    expect(destroy).toHaveBeenCalled();
    expect(screen.queryByText('old workspace')).toBeNull();
    expect(getCollabHistory).toHaveBeenCalledTimes(2);
  });
});
