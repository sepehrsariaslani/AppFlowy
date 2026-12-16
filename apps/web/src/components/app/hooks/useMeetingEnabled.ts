import { useServerInfoState } from './useServerInfo';
import { readLocalMeetingASRConfig, readMeetingTranscriptionProvider } from '@/application/integrations/local-meeting-asr';

/** Meetings can use a configured local ASR engine or the workspace AI service. */
export function useMeetingEnabled(): boolean {
  const { info } = useServerInfoState();

  const localProviderReady = readMeetingTranscriptionProvider() === 'local' && Boolean(readLocalMeetingASRConfig());

  return localProviderReady || (info?.enable_meeting === true && info.ai_enabled !== false);
}
