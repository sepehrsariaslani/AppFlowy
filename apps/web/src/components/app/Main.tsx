import { memo } from 'react';
import { Outlet, useParams, useSearchParams } from 'react-router-dom';

import { AgentStudio } from '@/components/app/agents/AgentStudio';
import { WorkspaceCalendar } from '@/components/app/calendar/WorkspaceCalendar';
import { FileExplorerPage } from '@/components/app/file-explorer/FileExplorerPage';
import { LibraryPage } from '@/components/app/library/LibraryPage';
import { LibraryTableActions } from '@/components/app/library/LibraryTableActions';
import { MailWorkspace } from '@/components/app/mail/MailWorkspace';
import { MeetingsPage } from '@/components/app/meetings/MeetingsPage';
import WorkspaceChatPage from '@/components/app/workspace-chat/WorkspaceChatPage';
import { WorkerPreviewPage } from '@/components/workers/WorkerPreviewPage';

function Main() {
  const [search] = useSearchParams();
  const { viewId } = useParams();

  if (search.get('library') === '1' && search.get('nativeLibrary') === '1' && viewId) {
    return <main className='flex min-w-0 flex-1 flex-col'>
      <div className='px-6 pt-4'><LibraryTableActions native /></div>
      <Outlet />
    </main>;
  }

  return (
    <main className={'flex-1'}>
      {search.has('workerPreview') ? <WorkerPreviewPage /> : search.get('workspaceChat') === '1' ? <WorkspaceChatPage /> : search.get('agents') === 'mail' ? <MailWorkspace /> : search.get('agents') ? <AgentStudio /> : search.get('meetings') === '1' ? <MeetingsPage /> : search.get('calendar') === '1' ? <WorkspaceCalendar /> : search.get('library') === '1' ? <LibraryPage /> : search.get('files') === '1' ? <FileExplorerPage /> : <Outlet />}
    </main>
  );
}

export default memo(Main);
