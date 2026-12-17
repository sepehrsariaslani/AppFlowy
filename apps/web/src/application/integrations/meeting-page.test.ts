import { BlockType, SpacePermission, ViewLayout } from '@/application/types';

import { createCalendarMeetingPage, newNotetakerPage } from './meeting-page';

describe('native Notetaker page builder', () => {
  it('creates an editable AppFlowy AI meeting block with notes, transcript, and local model metadata', () => {
    const page = newNotetakerPage('New meeting', new Date('2026-12-16T08:00:00.000Z'));
    const pageData = page.page_data as { children: Array<{ type: BlockType; data: Record<string, unknown>; children: Array<{ type: BlockType }> }> };
    const meeting = pageData.children[0];

    expect(page.layout).toBe(ViewLayout.Document);
    expect(meeting.type).toBe(BlockType.AIMeetingBlock);
    expect(meeting.data).toMatchObject({
      title: 'New meeting',
      date: '2026-12-16T08:00:00.000Z',
      created_at: '2026-12-16T08:00:00.000Z',
      recording_state: 'idle',
      transcription_type: 'localModel',
      meeting_source: 'appflowy_web',
      show_notes_directly: true,
    });
    expect(meeting.children.map((child) => child.type)).toEqual([
      BlockType.AIMeetingSummaryBlock,
      BlockType.AIMeetingNotesBlock,
      BlockType.AIMeetingTranscriptionBlock,
    ]);
  });

  it('creates a new Meetings space as private when no meeting space exists', async () => {
    const createSpaceWithInitialPage = jest.fn(async () => ({ page: { view_id: 'private-note' }, space: { view_id: 'private-space' } }));
    const page = newNotetakerPage('New meeting');

    await expect(createCalendarMeetingPage({ createSpaceWithInitialPage }, undefined, page, 'Meetings')).resolves.toEqual({ view_id: 'private-note' });
    expect(createSpaceWithInitialPage).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Meetings',
      space_permission: SpacePermission.Private,
      initial_page: page,
    }));
  });
});
