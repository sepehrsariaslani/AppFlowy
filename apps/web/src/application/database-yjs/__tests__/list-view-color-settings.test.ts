import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';

import { DatabaseContext, type DatabaseContextState } from '@/application/database-yjs/context';
import { DEFAULT_LIST_VIEW_SETTINGS, useListViewSettings, useUpdateListViewSettings } from '@/application/database-yjs/list-view-settings';
import type { View, ViewExtra } from '@/application/types';

jest.mock('@/application/session/token', () => ({
  captureTokenSession: () => ({ generation: 1, userId: 'color-fixture-user' }),
  isTokenSessionCurrent: () => true,
}));
jest.mock('@/application/session/event', () => ({
  EventType: { SESSION_INVALID: 'invalid', SESSION_EXPIRED: 'expired', SESSION_REFRESH: 'refresh' },
  on: () => () => undefined,
}));

function settingsFixture(viewId: string, extra: ViewExtra) {
  let stored = extra;
  const loadViewMeta = jest.fn(async () => ({
    view_id: viewId, workspace_id: 'color-fixture-workspace', name: 'Test list', is_locked: false, extra: stored,
  } as View));
  const updatePage = jest.fn(async (_id: string, payload: { extra?: ViewExtra }) => {
    if (!payload.extra) throw new Error('Missing fixture extra');
    stored = payload.extra;
  });
  const context = {
    activeViewId: viewId, databasePageId: viewId, databaseDoc: null, rowMap: null,
    workspaceId: 'color-fixture-workspace', readOnly: false, canWrite: true, loadViewMeta, updatePage,
  } as DatabaseContextState;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(DatabaseContext.Provider, { value: context }, children);

  return { wrapper, updatePage, readStored: () => stored };
}

const extra = (fieldId: string, uncheckedFor?: string): ViewExtra => ({
  appflowy_list_view_settings: {
    color_field_id: fieldId,
    ...(uncheckedFor ? { color_unchecked_for_field_id: uncheckedFor } : {}),
    row_density: 'comfortable',
  },
});

it('round-trips an unchecked List color setting and clears it when the color field changes', async () => {
  const { wrapper, readStored, updatePage } = settingsFixture('unchecked-round-trip', extra('done'));
  const { result } = renderHook(() => ({ settings: useListViewSettings(), update: useUpdateListViewSettings() }), { wrapper });

  await waitFor(() => expect(result.current.settings.colorFieldId).toBe('done'));
  expect(result.current.settings.colorUnchecked).toBeUndefined();

  await act(async () => {
    await result.current.update({ colorCheckboxMatch: { fieldId: 'done', match: 'unchecked' } });
  });
  expect(readStored()).toEqual(extra('done', 'done'));
  expect(result.current.settings.colorUnchecked).toBe(true);

  await act(async () => {
    await result.current.update({ colorFieldId: 'priority' });
  });
  expect(readStored()).toEqual(extra('priority'));
  expect(result.current.settings.colorFieldId).toBe('priority');
  expect(result.current.settings.colorUnchecked).toBeUndefined();

  await expect(result.current.update({ colorCheckboxMatch: { fieldId: 'done', match: 'unchecked' } }))
    .rejects.toThrow('List color field changed');
  expect(updatePage).toHaveBeenCalledTimes(2);
  expect(readStored()).toEqual(extra('priority'));
});

it('does not apply an unchecked marker tied to a different List color field', async () => {
  const { wrapper, updatePage } = settingsFixture('mismatched-marker', extra('priority', 'done'));
  const { result } = renderHook(() => useListViewSettings(), { wrapper });

  await waitFor(() => expect(result.current.colorFieldId).toBe('priority'));
  expect(result.current.colorUnchecked).toBeUndefined();
  expect(updatePage).not.toHaveBeenCalled();
});

it('uses local presentation settings only in read-only views without loading or saving metadata', async () => {
  const loadViewMeta = jest.fn();
  const updatePage = jest.fn();
  const listSettings = { ...DEFAULT_LIST_VIEW_SETTINGS, cardPreview: 'none' as const, settingsEditable: false };
  const context = {
    activeViewId: 'local-view', databasePageId: 'local-view', databaseDoc: null, rowMap: null,
    workspaceId: 'local', readOnly: true, canWrite: false, loadViewMeta, updatePage,
    readOnlyPresentation: { label: 'Library', listSettings },
  } as unknown as DatabaseContextState;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(DatabaseContext.Provider, { value: context }, children);
  const { result } = renderHook(() => ({ settings: useListViewSettings(), update: useUpdateListViewSettings() }), { wrapper });
  expect(result.current.settings).toBe(listSettings);
  await expect(result.current.update({ rowDensity: 'comfortable' })).rejects.toThrow();
  expect(loadViewMeta).not.toHaveBeenCalled();
  expect(updatePage).not.toHaveBeenCalled();
});
