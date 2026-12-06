import { getBaseSpeakerId } from './ai-meeting.utils';

type SpeakerInfoMap = Record<string, Record<string, unknown>>;
const trimString = (value: unknown): string => typeof value === 'string' ? value.trim() : '';

export function resolveSpeakerInfo(
  speakerId?: string,
  infoMap?: SpeakerInfoMap | null,
  unknownLabel = 'Unknown speaker',
  fallbackLabel: (id: string) => string = (id) => `Speaker ${id}`
) {
  const id = trimString(speakerId);
  const baseId = id ? getBaseSpeakerId(id) : '';
  const fallback = baseId ? fallbackLabel(baseId) : unknownLabel;
  const info = id ? infoMap?.[id] ?? infoMap?.[baseId] : undefined;
  const name = trimString(info?.name);
  const hasName = Boolean(name && name !== fallback && name !== unknownLabel &&
    name.toLocaleLowerCase() !== `speaker ${baseId.toLocaleLowerCase()}` &&
    name !== `بلندگو ${baseId}`);

  return hasName ? {
    name,
    hasName,
    email: trimString(info?.email),
    avatarUrl: trimString(info?.avatar_url),
  } : {
    name: fallback,
    hasName,
    email: '',
    avatarUrl: '',
  };
}

export function getAvatarLabel(
  speakerName: string,
  speakerId: string | undefined,
  unknownLabel: string,
): string {
  if (speakerName && speakerName !== unknownLabel) return speakerName.trim().charAt(0).toUpperCase();
  return speakerId ? getBaseSpeakerId(speakerId).charAt(0).toUpperCase() : '?';
}
