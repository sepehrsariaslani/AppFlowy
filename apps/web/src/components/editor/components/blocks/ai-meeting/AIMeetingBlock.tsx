import CircularProgress from '@mui/material/CircularProgress';
import TextareaAutosize from '@mui/material/TextareaAutosize';
import { type MouseEventHandler, type ReactNode, forwardRef, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Element, Node } from 'slate';
import { useReadOnly, useSlateStatic } from 'slate-react';

import { readLocalMeetingASRConfig, readMeetingTranscriptionProvider } from '@/application/integrations/local-meeting-asr';
import { notify } from '@/components/_shared/notify';
import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { BlockType } from '@/application/types';
import { ReactComponent as CopyIcon } from '@/assets/icons/copy.svg';
import { ReactComponent as TranscriptIcon } from '@/assets/icons/ai_meeting_transcript_tab.svg';
import { ReactComponent as NotesIcon } from '@/assets/icons/ai_notes.svg';
import { ReactComponent as SummaryIcon } from '@/assets/icons/ai_summary_tab.svg';
import { AIMeetingNode, EditorElementProps } from '@/components/editor/editor.type';
import { useMeetingEnabled } from '@/components/app/hooks/useMeetingEnabled';
import { useEditorContext } from '@/components/editor/EditorContext';
import { Button } from '@/components/ui/button';
import { useAppLocale } from '@/i18n/useAppLocale';
import { cn } from '@/lib/utils';

import { addMeetingActionTasks, getCurrentMeetingActionSelection } from './ai-meeting.actions';
import { initializeMeetingSections } from './ai-meeting.import';
import { getMeetingActionPreviewWithSources, getMeetingDecisionPreviewWithSources, getMeetingReviewCounts } from './ai-meeting.references';
import {
  buildCopyText,
  buildTranscriptCopyText,
  stripTranscriptReferences,
  COPY_META,
  type CopyMeta,
  type TabKey,
  getFlutterTabKeys,
  hasChildBlocks,
  parseSpeakerInfoMap,
} from './ai-meeting.utils';
import {
  AIMeetingErrorBanner,
  AIMeetingImportActions,
  AIMeetingImportProgress,
  AIMeetingTranscriptLanguage,
  AIMeetingUpgradeBanner,
} from './AIMeetingImport';
import { AIMeetingLanguageBanner } from './AIMeetingLanguageBanner';
import { AIMeetingMoreMenu } from './AIMeetingMoreMenu';
import { resolveSpeakerInfo } from './ai-meeting.speaker-display';
import { AIMeetingRecording } from './AIMeetingRecording';
import { AIMeetingSummaryErrorBanner } from './AIMeetingSummaryErrorBanner';
import { MeetingTranscriptSearch } from './MeetingTranscriptSearch';
import { buildMeetingTranscriptVtt } from './meeting-transcript-vtt';
import { RegenerateMenu } from './RegenerateMenu';
import { useAIMeetingClipboard } from './useAIMeetingClipboard';
import { useAIMeetingImport } from './useAIMeetingImport';
import { SUMMARY_LANGUAGE_OPTIONS, useAIMeetingRegenerate } from './useAIMeetingRegenerate';
import './ai-meeting.scss';

const DEFAULT_TITLE = 'Meeting';
type ReviewSourceTrail = { kind: 'action' | 'decision'; key: 'notes' | 'transcript'; index: number; snapshot: string };

const TAB_DEFS = [
  {
    key: 'summary',
    type: BlockType.AIMeetingSummaryBlock,
    labelKey: 'document.aiMeeting.tab.summary',
    Icon: SummaryIcon,
  },
  {
    key: 'notes',
    type: BlockType.AIMeetingNotesBlock,
    labelKey: 'document.aiMeeting.tab.notes',
    Icon: NotesIcon,
  },
  {
    key: 'transcript',
    type: BlockType.AIMeetingTranscriptionBlock,
    labelKey: 'document.aiMeeting.tab.transcript',
    Icon: TranscriptIcon,
  },
] as const;

const hasNodeContent = (node?: Node) => {
  if (!node) return false;

  const text = CustomEditor.getBlockTextContent(node).trim();

  return text.length > 0;
};

/** The stored tab index may be a number or a numeric string. */
const parseTabIndex = (raw: unknown) => {
  const index = typeof raw === 'string' && raw.trim() ? Number(raw) : raw;

  return typeof index === 'number' && !Number.isNaN(index) ? index : 0;
};

function ReviewCopyButton({ busy, disabled, className, children, onClick, label }: {
  label?: string;
  busy: boolean;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
  onClick: MouseEventHandler<HTMLButtonElement>;
}) {
  // Button computes its own aria state; the Slot child owns these attributes
  // so waiting for clipboard permission doesn't drop keyboard focus.
  return (
    <Button asChild variant='outline' size='sm' className={cn(className, busy && 'cursor-not-allowed opacity-70')}>
      <button type='button' disabled={disabled} aria-label={label} aria-disabled={Boolean(disabled || busy)} aria-busy={busy}
        onClick={(event) => {
          if (busy) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }

          onClick(event);
        }}>
        {children}
      </button>
    </Button>
  );
}

export const AIMeetingBlock = memo(
  forwardRef<HTMLDivElement, EditorElementProps<AIMeetingNode>>(
    ({ node, children, className, ...attributes }, ref) => {
      const { t } = useTranslation();
      const locale = useAppLocale();
      const editor = useSlateStatic() as YjsEditor;
      const slateReadOnly = useReadOnly();
      const meetingEnabled = useMeetingEnabled();
      const localASRReady = Boolean(readLocalMeetingASRConfig());
      const [transcriptionProvider, setTranscriptionProvider] = useState(readMeetingTranscriptionProvider);
      const [meetingSettingsOpen, setMeetingSettingsOpen] = useState(false);
      const readOnly = slateReadOnly || editor.isElementReadOnly(node as unknown as Element);
      const data = node.data ?? {};
      const { workspaceId, viewId } = useEditorContext();
      const containerRef = useRef<HTMLDivElement | null>(null);
      const contentRef = useRef<HTMLDivElement | null>(null);
      const transcriptJumpReturn = useRef<{ target: HTMLElement; source: HTMLButtonElement } | null>(null);
      const pendingReviewFocus = useRef<{ key: 'notes' | 'transcript'; blockId?: string } | null>(null);
      const setRefs = useCallback(
        (element: HTMLDivElement | null) => {
          containerRef.current = element;
          if (!ref) return;
          if (typeof ref === 'function') {
            ref(element);
          } else {
            ref.current = element;
          }
        },
        [ref]
      );

      // --- Title ---
      const storedTitle = typeof data.title === 'string' ? data.title.trim() : '';
      const hasStoredTitle = storedTitle.length > 0;
      const defaultTitle = t('document.aiMeeting.titleDefault', { defaultValue: DEFAULT_TITLE });
      const displayTitle = storedTitle || defaultTitle;
      const [title, setTitle] = useState(displayTitle);

      useEffect(() => {
        setTitle(displayTitle);
      }, [displayTitle]);

      const commitTitle = useCallback(() => {
        const trimmed = title.trim();

        if (!trimmed) {
          setTitle(displayTitle);
          return;
        }

        if (!hasStoredTitle && trimmed === defaultTitle) {
          setTitle(defaultTitle);
          return;
        }

        if (!readOnly && editor && trimmed !== storedTitle) {
          CustomEditor.setBlockData(editor, node.blockId, { title: trimmed });
        }

        setTitle(trimmed);
      }, [defaultTitle, displayTitle, editor, hasStoredTitle, node.blockId, readOnly, storedTitle, title]);

      // --- Section nodes ---
      const sectionNodes = useMemo(() => {
        const childrenList = (node.children ?? []) as Array<Node & { type?: BlockType }>;
        const summaryNode = childrenList.find((child) => child.type === BlockType.AIMeetingSummaryBlock);
        const notesNode = childrenList.find((child) => child.type === BlockType.AIMeetingNotesBlock);
        const transcriptNode = childrenList.find((child) => child.type === BlockType.AIMeetingTranscriptionBlock);

        return { summaryNode, notesNode, transcriptNode };
      }, [node.children]);
      const hasSummary = useMemo(() => hasNodeContent(sectionNodes.summaryNode), [sectionNodes.summaryNode]);
      const hasTranscript = useMemo(() => hasNodeContent(sectionNodes.transcriptNode), [sectionNodes.transcriptNode]);
      const hasNotes = useMemo(() => hasNodeContent(sectionNodes.notesNode), [sectionNodes.notesNode]);
      const hasSource = hasTranscript || hasNotes;
      // Flutter shows Summary once its section has any child block; summary text always has one.
      const summaryHasBlocks = hasSummary || hasChildBlocks(sectionNodes.summaryNode);
      const needsSections = !sectionNodes.summaryNode || !sectionNodes.notesNode || !sectionNodes.transcriptNode;

      useEffect(() => {
        if (!readOnly && needsSections) {
          initializeMeetingSections(editor, node.blockId);
        }
      }, [editor, needsSections, node.blockId, readOnly]);

      // --- Speaker info ---
      const speakerInfoMap = useMemo(() => parseSpeakerInfoMap(data.speaker_info_map), [data.speaker_info_map]);
      const unknownSpeakerLabel = t('document.aiMeeting.speakerUnknown');
      const getFallbackSpeakerLabel = useCallback(
        (id: string) => t('document.aiMeeting.speakerFallback', { id }),
        [t]
      );
      const resolveSpeakerName = useCallback(
        (speakerId?: string) => resolveSpeakerInfo(speakerId, speakerInfoMap, unknownSpeakerLabel, getFallbackSpeakerLabel).name,
        [getFallbackSpeakerLabel, speakerInfoMap, unknownSpeakerLabel]
      );

      // --- Regenerate hook ---
      const regenerate = useAIMeetingRegenerate({
        node,
        meetingEnabled,
      });

      const importer = useAIMeetingImport({
        blockId: node.blockId,
        data,
        transcriptBlockId: (sectionNodes.transcriptNode as { blockId?: string } | undefined)?.blockId,
        // Flutter's Transcript position once the imported transcript exists.
        transcriptTabIndex: getFlutterTabKeys({ summary: summaryHasBlocks, transcript: true }).indexOf('transcript'),
        hasTranscript,
        readOnly,
        enabled: regenerate.isAIEnabled && meetingEnabled,
        onFinished: () => {
          void regenerate.handleTranscriptReady();
        },
      });
      const showNotesDirectly = data.show_notes_directly === true;
      const showWelcome =
        !showNotesDirectly &&
        !importer.busy &&
        !regenerate.isRegeneratingSummary &&
        !data.transcript_id &&
        !hasSummary &&
        !hasSource;

      // --- Tabs ---
      const availableTabs = useMemo(() => {
        return TAB_DEFS.filter((tab) => {
          if (tab.key === 'summary') {
            return Boolean(sectionNodes.summaryNode) &&
              (showNotesDirectly || hasSummary || regenerate.isRegeneratingSummary || (hasSource && !importer.busy && !readOnly));
          }

          if (tab.key === 'transcript') {
            return Boolean(sectionNodes.transcriptNode) &&
              (showNotesDirectly || hasTranscript || importer.busy || Boolean(data.transcript_id));
          }

          return Boolean(sectionNodes.notesNode);
        });
      }, [sectionNodes, importer.busy, data.transcript_id, regenerate.isRegeneratingSummary, hasSummary, hasTranscript, hasSource, readOnly, showNotesDirectly]);

      // Meeting pages and slash-inserted Notetakers open directly in the same notes-first tabbed editor.
      const showTabs = showNotesDirectly || (!showWelcome && availableTabs.length > 1);
      const fallbackTab = availableTabs[0] ?? TAB_DEFS[1];
      // `selected_tab_index` is a position in Flutter's tabs. As in Flutter, work running or pending
      // here counts toward the tab it fills: summary generation or its error keeps Summary, and an
      // import or transcript job keeps Transcript.
      const flutterSummaryTab = summaryHasBlocks || regenerate.isRegeneratingSummary || Boolean(regenerate.summaryError);
      const flutterTranscriptTab = hasTranscript || hasSummary || importer.busy || Boolean(data.transcript_id);
      const flutterTabs = useMemo(
        () => getFlutterTabKeys({ summary: flutterSummaryTab, transcript: flutterTranscriptTab }),
        [flutterSummaryTab, flutterTranscriptTab]
      );
      const storedIndex = parseTabIndex(data.selected_tab_index);
      // Like Flutter, an index outside its tabs selects the first tab.
      const storedTab = flutterTabs[storedIndex] ?? flutterTabs[0];
      const storedTabIndex = availableTabs.findIndex((tab) => tab.key === storedTab);
      const notesIndex = availableTabs.findIndex((tab) => tab.key === 'notes');
      const selectedIndex = readOnly
        ? (showNotesDirectly && notesIndex >= 0 ? notesIndex : 0)
        : storedTabIndex < 0 ? 0 : storedTabIndex;
      // Start on the resolved tab: syncing only in the effect would paint the first tab for a frame.
      const [activeIndex, setActiveIndex] = useState(selectedIndex);

      useEffect(() => {
        setActiveIndex(selectedIndex);
      }, [availableTabs.length, selectedIndex]);

      const activeTab = availableTabs[activeIndex] ?? fallbackTab;
      const activeTabKey: TabKey = activeTab?.key ?? 'notes';

      const handleLocalTabSwitch = useCallback(
        (tabKey?: string) => {
          if (!tabKey) return;

          const index = availableTabs.findIndex((tab) => tab.key === tabKey);

          if (index < 0) return;

          setActiveIndex(index);
        },
        [availableTabs]
      );

      const reviewCounts = useMemo(() => {
        if (activeTabKey !== 'summary' || !hasSummary || importer.busy || regenerate.isRegeneratingSummary ||
            !sectionNodes.summaryNode) return null;
        return getMeetingReviewCounts(sectionNodes.summaryNode, sectionNodes.notesNode, sectionNodes.transcriptNode);
      }, [activeTabKey, hasSummary, importer.busy, regenerate.isRegeneratingSummary, sectionNodes]);

      const actionPreview = useMemo(() => {
        if (!reviewCounts || !sectionNodes.summaryNode) return null;
        return getMeetingActionPreviewWithSources(sectionNodes.summaryNode, sectionNodes.notesNode, sectionNodes.transcriptNode);
      }, [reviewCounts, sectionNodes]);

      // Slate can re-create the summary node when changing the parent tab.
      // Compare the saved summary content, not the identity of that projection.
      const summarySnapshot = useMemo(() => sectionNodes.summaryNode
        ? JSON.stringify([node.blockId, sectionNodes.summaryNode])
        : null, [node.blockId, sectionNodes.summaryNode]);

      const decisionPreview = useMemo(() => {
        if (!reviewCounts || !sectionNodes.summaryNode) return null;
        return getMeetingDecisionPreviewWithSources(sectionNodes.summaryNode, sectionNodes.notesNode, sectionNodes.transcriptNode);
      }, [reviewCounts, sectionNodes]);

      const [actionSelection, setActionSelection] = useState<{
        snapshot: string;
        indices: ReadonlySet<number>;
      }>();
      useEffect(() => {
        setActionSelection((previous) => previous?.snapshot === summarySnapshot ? previous : undefined);
      }, [summarySnapshot]);
      const selectedActions = actionSelection && actionSelection.snapshot === summarySnapshot
        ? actionSelection.indices
        : undefined;
      const selectedItems = useMemo(
        () => actionPreview?.sourceItems.filter((_, index) => selectedActions?.has(index)) ?? [],
        [actionPreview, selectedActions]
      );
      const selectShownActionButton = useRef<HTMLButtonElement>(null);
      const actionTitle = useRef<HTMLElement>(null);
      const actionDetails = useRef<HTMLDetailsElement>(null);
      const decisionTitle = useRef<HTMLElement>(null);
      const decisionDetails = useRef<HTMLDetailsElement>(null);
      const [reviewSourceTrail, setReviewSourceTrail] = useState<ReviewSourceTrail | null>(null);
      const pendingReviewReturn = useRef<ReviewSourceTrail | null>(null);
      const notesBlockId = sectionNodes.notesNode && Element.isElement(sectionNodes.notesNode)
        ? sectionNodes.notesNode.blockId
        : undefined;

      const summaryBlockId = sectionNodes.summaryNode && Element.isElement(sectionNodes.summaryNode)
        ? sectionNodes.summaryNode.blockId
        : undefined;

      const handleAddSelectedTasks = useCallback((trigger: HTMLButtonElement) => {
        if (readOnly || !notesBlockId || !summaryBlockId || !actionPreview || !selectedActions?.size) return;

        try {
          const currentItems = getCurrentMeetingActionSelection(editor, node.blockId, summaryBlockId,
            actionPreview.sourceItems, selectedActions);
          if (!currentItems) {
            notify.error(t('document.aiMeeting.actionPreview.tasksFailed'));
            return;
          }
          const createdCount = addMeetingActionTasks(editor, node.blockId, notesBlockId, currentItems);

          if (!createdCount) return;

          if (document.activeElement === trigger) (selectShownActionButton.current ?? actionTitle.current)?.focus();
          setActionSelection(undefined);
          notify.success(t('document.aiMeeting.actionPreview.tasksCreated', { count: createdCount }));
        } catch {
          notify.error(t('document.aiMeeting.actionPreview.tasksFailed'));
        }
      }, [actionPreview, editor, node.blockId, notesBlockId, readOnly, selectedActions, summaryBlockId, t]);

      useEffect(() => {
        setReviewSourceTrail((previous) => previous?.snapshot === summarySnapshot ? previous : null);
      }, [summarySnapshot]);

      const canReturnToReview = Boolean(reviewSourceTrail &&
        reviewSourceTrail.key === activeTabKey && reviewSourceTrail.snapshot === summarySnapshot &&
        availableTabs.some((tab) => tab.key === 'summary') && !importer.busy && !regenerate.isRegeneratingSummary);

      useLayoutEffect(() => {
        const pending = pendingReviewReturn.current;
        if (!pending || activeTabKey !== 'summary') return;
        pendingReviewReturn.current = null;
        const isDecision = pending.kind === 'decision';
        const details = isDecision ? decisionDetails.current : actionDetails.current;

        if (!details || pending.snapshot !== summarySnapshot) return;
        details.open = true;
        const selector = isDecision
          ? `[data-meeting-decision-index="${pending.index}"] [data-meeting-decision-source="${pending.key}"]`
          : `[data-meeting-action-index="${pending.index}"] input[type="checkbox"]`;
        const target = details.querySelector<HTMLElement>(selector);

        (target ?? (isDecision ? decisionTitle.current : actionTitle.current))?.focus();
      }, [activeTabKey, summarySnapshot]);
      const setShownActionSelection = (indices: readonly number[]) => {
        if (summarySnapshot) setActionSelection({ snapshot: summarySnapshot, indices: new Set(indices) });
      };

      const openReviewSource = (key: 'notes' | 'transcript', blockId?: string) => {
        if (!availableTabs.some((tab) => tab.key === key)) return;
        pendingReviewFocus.current = { key, blockId };
        // Do not persist tab position for a source review.
        handleLocalTabSwitch(key);
      };

      useLayoutEffect(() => {
        const pending = pendingReviewFocus.current;

        if (!pending || pending.key !== activeTabKey) return;
        pendingReviewFocus.current = null;
        const meeting = containerRef.current;

        meeting?.querySelector<HTMLButtonElement>(`[data-ai-meeting-tab="${activeTabKey}"]`)
          ?.focus({ preventScroll: true });
        if (!meeting || !pending.blockId) return;
        const matches = Array.from(contentRef.current?.querySelectorAll<HTMLElement>('[data-block-id]') ?? [])
          .filter((element) => element.dataset.blockId === pending.blockId &&
            element.closest('[data-ai-meeting-active]') === meeting);

        if (matches.length === 1) matches[0].scrollIntoView?.({ block: 'center', behavior: 'auto' });
      }, [activeTabKey]);

      // Listen for tab switch custom events (used by InlineReference in readonly mode)
      useEffect(() => {
        const handler = (event: Event) => {
          const element = containerRef.current;

          if (!element) return;

          const target = event.target as HTMLElement | null;

          if (!target) return;
          if (!(target === element || element.contains(target) || target.contains(element))) return;

          const detail = (event as CustomEvent<{ tabKey?: string }>).detail;

          handleLocalTabSwitch(detail?.tabKey);
        };

        document.addEventListener('ai-meeting-switch-tab', handler as EventListener);

        return () => {
          document.removeEventListener('ai-meeting-switch-tab', handler as EventListener);
        };
      }, [handleLocalTabSwitch]);

      const handleTabChange = useCallback(
        (index: number) => {
          setReviewSourceTrail(null);
          setActiveIndex(index);
          const tabKey = availableTabs[index]?.key;
          // Flutter has no tab for generating a first summary, so that choice is not stored.
          const flutterIndex = tabKey ? flutterTabs.indexOf(tabKey) : -1;

          if (!readOnly && editor && flutterIndex >= 0 && flutterIndex !== storedIndex) {
            CustomEditor.setBlockData(editor, node.blockId, { selected_tab_index: flutterIndex });
          }
        },
        [availableTabs, editor, flutterTabs, node.blockId, readOnly, storedIndex]
      );

      // --- Copy item ---
      const activeCopyItem = useMemo<CopyMeta>(() => {
        const nodeByTab: Record<TabKey, Node | undefined> = {
          summary: sectionNodes.summaryNode,
          notes: sectionNodes.notesNode,
          transcript: sectionNodes.transcriptNode,
        };
        const sectionNode = nodeByTab[activeTabKey];
        const meta = COPY_META[activeTabKey];

        return {
          tabKey: activeTabKey,
          node: sectionNode,
          labelKey: meta.labelKey,
          successKey: meta.successKey,
          dataBlockType: meta.dataBlockType,
          hasContent: Boolean(buildCopyText(sectionNode)),
        };
      }, [activeTabKey, sectionNodes.notesNode, sectionNodes.summaryNode, sectionNodes.transcriptNode]);

      const subtitleContent = useMemo(() => activeTabKey === 'transcript'
        ? buildMeetingTranscriptVtt(sectionNodes.transcriptNode, resolveSpeakerName) : undefined,
      [activeTabKey, resolveSpeakerName, sectionNodes.transcriptNode]);
      const downloadMeetingFile = (content: string, name: string, type: string) => {
        if (activeTabKey !== 'transcript') return;
        let url: string | undefined;
        let anchor: HTMLAnchorElement | undefined;
        try {
          url = URL.createObjectURL(new Blob([content], { type }));
          anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = name;
          anchor.hidden = true;
          document.body.appendChild(anchor);
          anchor.click();
        } catch {
          notify.error(t('document.aiMeeting.downloadTranscript.failed'));
        } finally {
          anchor?.remove();
          if (url) {
            const downloadUrl = url;
            window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
          }
        }
      };

      const downloadTranscript = () => {
        const transcript = sectionNodes.transcriptNode;
        if (!transcript) return;
        const text = (buildTranscriptCopyText(transcript, resolveSpeakerName) ||
          stripTranscriptReferences(buildCopyText(transcript))).trim();
        if (text) downloadMeetingFile(text + '\n', 'meeting-transcript.txt', 'text/plain;charset=utf-8');
      };

      // --- Clipboard hook ---
      const { handleCopy, handleCopyActions, copyingReview } = useAIMeetingClipboard({
        contentRef,
        activeCopyItem,
        resolveSpeakerName,
      });

      // Close regenerate menu when switching away from summary tab
      const { handleRegenerateMenuClose } = regenerate;

      useEffect(() => {
        if (activeTabKey !== 'summary') {
          handleRegenerateMenuClose();
        }
      }, [activeTabKey, handleRegenerateMenuClose]);

      const showSummaryRegenerate = activeTabKey === 'summary' && activeCopyItem.hasContent && !regenerate.draftMarkdown;
      const canRequestDraft = Boolean(sectionNodes.summaryNode) && !regenerate.draftMarkdown && hasSource &&
        !readOnly && meetingEnabled && regenerate.isAIEnabled && !importer.busy && !regenerate.isRegeneratingSummary;
      const previewDraftControl = canRequestDraft ? (
        <Button type='button' size='sm' variant='outline'
          onClick={() => { void regenerate.handleRegenerateSummary({ previewOnly: true }); }}
        >
          {t('document.aiMeeting.draft.preview')}
        </Button>
      ) : null;
      const summaryControl = !readOnly && regenerate.isAIEnabled && !importer.busy && !regenerate.isRegeneratingSummary && (hasSource || hasSummary) ? (
        <RegenerateMenu
          action={hasSummary ? 'regenerate' : 'generate'}
          disabledReason={meetingEnabled ? undefined : t('document.aiMeeting.notesUnavailable')}
          isRegenerating={regenerate.isRegeneratingSummary}
          menuOpen={regenerate.regenerateMenuOpen}
          onMenuOpenChange={regenerate.setRegenerateMenuOpen}
          onRegenerate={() => {
            void regenerate.handleRegenerateSummary();
          }}
          onOptionSelect={regenerate.handleSummaryOptionSelect}
          selectedTemplate={regenerate.selectedSummaryTemplate}
          selectedDetail={regenerate.selectedSummaryDetail}
          selectedLanguage={regenerate.selectedSummaryLanguage}
          templateSections={regenerate.templateSections}
          detailOptions={regenerate.detailOptions}
          languageOptions={SUMMARY_LANGUAGE_OPTIONS}
          getOptionLabel={regenerate.getRegenerateOptionLabel}
        />
      ) : null;

      return (
        <div
          {...attributes}
          ref={setRefs}
          data-ai-meeting-active={activeTabKey}
          aria-busy={importer.busy || regenerate.isRegeneratingSummary}
          className={cn(
            'ai-meeting-block my-2 flex flex-col overflow-hidden rounded-xl border border-border-primary bg-[var(--block-bg-color-20)]',
            Boolean(importer.error && data.transcript_id && !hasTranscript) && 'min-h-[300px]',
            className
          )}
        >
          <div className="px-4 py-3" contentEditable={false}>
            <div className="flex flex-wrap items-center gap-2">
              <TextareaAutosize
                minRows={1}
                className="min-w-[120px] flex-1 resize-none overflow-hidden bg-transparent text-2xl font-semibold leading-9 text-text-primary outline-none placeholder:text-text-tertiary"
                placeholder={t('document.aiMeeting.import.title')}
                value={!hasStoredTitle && title === defaultTitle ? '' : title}
                onChange={(event) => setTitle(event.target.value)}
                onBlur={commitTitle}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitTitle();
                    event.currentTarget.blur();
                  }
                }}
                disabled={readOnly}
                aria-label={t('document.aiMeeting.titleDefault', { defaultValue: DEFAULT_TITLE })}
              />
              {importer.busy && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 rounded-lg font-medium"
                  onClick={() => {
                    void importer.cancel();
                  }}
                >
                  {t('button.cancel')}
                </Button>
              )}
              {!readOnly && regenerate.isRegeneratingSummary && (
                <Button
                  type="button"
                  size="lg"
                  className="h-10 rounded-full"
                  onClick={regenerate.handleCancelSummary}
                >
                  <CircularProgress size={16} thickness={5.5} sx={{ color: 'currentColor' }} aria-hidden="true" />
                  {t('button.cancel')}
                </Button>
              )}
              {!hasSummary && !regenerate.draftMarkdown && summaryControl}
              {!hasSummary && previewDraftControl}
            </div>
            {!readOnly && workspaceId && viewId && (
              <AIMeetingRecording
                key={`${workspaceId}:${viewId}:${node.blockId}`}
                workspaceId={workspaceId}
                viewId={viewId}
                blockId={node.blockId}
                transcriptBlockId={(sectionNodes.transcriptNode as { blockId?: string } | undefined)?.blockId}
                pendingDuration={data.pending_billing_duration}
                settingsOpen={meetingSettingsOpen}
                onSettingsOpenChange={setMeetingSettingsOpen}
                onProviderChange={setTranscriptionProvider}
                onFinished={() => {
                  void regenerate.handleTranscriptReady();
                }}
              />
            )}
          </div>

          <div className="flex-1 rounded-2xl bg-bg-body">
            {showTabs && (
              <div className="ai-meeting-tabs px-4 pb-2 pt-4" contentEditable={false}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {availableTabs.map((tab, index) => {
                      const isActive = index === activeIndex;
                      const Icon = tab.Icon;

                      return (
                        <button
                          key={tab.key}
                          type="button"
                          data-ai-meeting-tab={tab.key}
                          aria-pressed={isActive}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => handleTabChange(index)}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                            isActive
                              ? 'bg-fill-content-visible text-text-primary'
                              : 'text-text-secondary hover:bg-fill-list-hover'
                          )}
                        >
                          <Icon className="h-5 w-5 text-current" />
                          <span>{t(tab.labelKey)}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    {canReturnToReview && (
                      <Button type='button' size='sm' variant='outline' onClick={() => {
                        pendingReviewReturn.current = reviewSourceTrail;
                        setReviewSourceTrail(null);
                        handleLocalTabSwitch('summary');
                      }}>
                        {t(reviewSourceTrail?.kind === 'decision'
                          ? 'document.aiMeeting.decisionPreview.backFromSource'
                          : 'document.aiMeeting.actionPreview.backFromSource')}
                      </Button>
                    )}
                    {activeTabKey === 'transcript' && !readOnly && (
                      <AIMeetingTranscriptLanguage
                        value={importer.language}
                        disabled={
                          importer.busy ||
                          data.recording_state === 'recording' ||
                          !importer.available ||
                          data.transcription_type === 'audioFile' ||
                          data.transcription_type === 'urlSource'
                        }
                        onChange={importer.setLanguage}
                      />
                    )}
                    {hasSummary && activeTabKey === 'summary' && previewDraftControl}
                    {showSummaryRegenerate && summaryControl}
                    <AIMeetingMoreMenu activeCopyItem={activeCopyItem} onCopy={handleCopy}
                      onDownloadTranscript={activeTabKey === 'transcript' && hasTranscript ? downloadTranscript : undefined}
                      onDownloadSubtitles={subtitleContent ? () => downloadMeetingFile(
                        subtitleContent, 'meeting-transcript.vtt', 'text/vtt;charset=utf-8'
                      ) : undefined} />
                  </div>
                </div>
              </div>
            )}

            {workspaceId && !data.youtube_caption_source && (showWelcome || activeTabKey === 'transcript') && (
              <AIMeetingLanguageBanner key={workspaceId} workspaceId={workspaceId} />
            )}
            {showWelcome && !readOnly && !regenerate.isAIEnabled && !localASRReady && transcriptionProvider === 'workspace' && (
              <AIMeetingErrorBanner
                message={t('document.aiMeeting.import.aiDisabled')}
                actionLabel={t('meetings.settings.open')}
                onAction={() => setMeetingSettingsOpen(true)}
              />
            )}
            {!importer.errorDismissed && (importer.error || importer.quotaExceeded) && importer.errorCode !== 'fileTooLarge' && (
              <AIMeetingErrorBanner
                message={importer.message}
                onRetry={
                  importer.canRetry && !readOnly && meetingEnabled
                    ? () => {
                        void importer.retry();
                      }
                    : undefined
                }
                onDismiss={data.transcript_id ? undefined : importer.dismissError}
              />
            )}
            {regenerate.summaryError && (
              <AIMeetingSummaryErrorBanner
                message={regenerate.summaryError}
                errorCode={regenerate.summaryErrorCode}
                workspaceId={workspaceId}
                readOnly={readOnly || !meetingEnabled}
                onRetry={() => { void regenerate.handleRegenerateSummary(); }}
                onDismiss={regenerate.dismissSummaryError}
                dismissLabel={t('document.aiMeeting.regenerate.dismissError', { defaultValue: 'Dismiss summary error' })}
              />
            )}
            <AIMeetingImportActions
              state={importer}
              showWelcome={showWelcome}
              disabledReason={readOnly || meetingEnabled ? undefined : t('document.aiMeeting.transcriptionUnavailable')}
            />
            {importer.busy ? (
              <AIMeetingImportProgress stage={importer.stage} progress={importer.progress} />
            ) : regenerate.isRegeneratingSummary && activeTabKey === 'summary' ? (
              <AIMeetingImportProgress stage={regenerate.isPreprocessingSpeakers ? 'analyzing' : 'summarizing'} />
            ) : null}
            {(activeTabKey === 'summary' || regenerate.isFirstDraft) && regenerate.draftMarkdown && (
              <section contentEditable={false} className='mx-4 mb-3 rounded-lg border border-border-primary p-3'
                aria-label={t('document.aiMeeting.draft.preview')} data-testid='meeting-summary-draft'
              >
                <p className='text-sm font-medium text-text-primary'>{t(regenerate.isFirstDraft ? 'document.aiMeeting.draft.firstExplanation' : 'document.aiMeeting.draft.explanation')}</p>
                <pre dir='auto' className='my-3 max-h-64 overflow-auto whitespace-pre-wrap break-words font-sans text-sm text-text-primary'>
                  {regenerate.draftMarkdown.replace(/\{ref:[^}]+\}/g, '')}
                </pre>
                <div className='flex flex-wrap gap-2'>
                  <Button type='button' size='sm' onClick={regenerate.applyDraft}>
                    {t(regenerate.isFirstDraft ? 'document.aiMeeting.draft.save' : 'document.aiMeeting.draft.apply')}
                  </Button>
                  <Button type='button' variant='outline' size='sm' onClick={regenerate.dismissDraft}>
                    {t('document.aiMeeting.draft.discard')}
                  </Button>
                </div>
              </section>
            )}
            {activeTabKey === 'transcript' && hasTranscript && !importer.busy && sectionNodes.transcriptNode && (
              <MeetingTranscriptSearch key={node.blockId} node={sectionNodes.transcriptNode} resolveSpeakerName={resolveSpeakerName}
                onDownloadVisible={(text) => downloadMeetingFile(text, 'meeting-search-results.txt', 'text/plain;charset=utf-8')}
                onJump={(id, source) => {
                  const content = contentRef.current;
                  const candidates = content?.querySelectorAll<HTMLElement>('[data-meeting-speaker-block]');
                  const matches = Array.from(candidates ?? []).filter((element) =>
                    element.dataset.meetingSpeakerBlock === id && element.closest('.ai-meeting-content') === content
                  );
                  const segment = matches.length === 1 ? matches[0] : undefined;
                  if (!segment?.scrollIntoView) return false;
                  segment.scrollIntoView({ block: 'center', behavior: 'auto' });
                  const header = segment.querySelector<HTMLElement>(':scope > [data-meeting-transcript-focus]');
                  if (source && header) {
                    transcriptJumpReturn.current = { source, target: header };
                    header.focus({ preventScroll: true });
                  }
                  return true;
                }} />
            )}
            {reviewCounts && (
              <details contentEditable={false} className='mx-4 mb-2 rounded-lg border border-border-primary p-3'
                data-testid='meeting-summary-review'
              >
                <summary className='cursor-pointer rounded text-sm font-medium text-text-primary focus-visible:outline focus-visible:outline-2'>
                  {t('document.aiMeeting.review.title')}
                </summary>
                <p className='mt-2 text-sm leading-6 text-text-secondary'>
                  {reviewCounts.notes + reviewCounts.transcript > 0
                    ? t('document.aiMeeting.review.followSources')
                    : t('document.aiMeeting.review.noSources')}
                </p>
                <div className='mt-2 flex flex-wrap gap-2'>
                  {(['transcript', 'notes'] as const).map((key) => {
                    if (!reviewCounts[key] || !availableTabs.some((tab) => tab.key === key)) return null;
                    return (
                      <Button key={key} type='button' size='sm' variant='outline' onClick={() => openReviewSource(key)}>
                        {t(`document.aiMeeting.review.${key}`)}
                        <span data-testid={`meeting-review-${key}-count`}>{reviewCounts[key]}</span>
                      </Button>
                    );
                  })}
                </div>
                {reviewCounts.unavailable > 0 && (
                  <p className='mt-1 text-sm leading-6 text-text-secondary' data-testid='meeting-review-unavailable'>
                    {t('document.aiMeeting.review.unavailable')} <bdi>{reviewCounts.unavailable}</bdi>
                  </p>
                )}
              </details>
            )}
            {decisionPreview && decisionPreview.items.length > 0 && (
              <details contentEditable={false} className='mx-4 mb-2 rounded-lg border border-border-primary p-3'
                data-testid='meeting-decision-preview' ref={decisionDetails}>
                <summary ref={decisionTitle} className='cursor-pointer rounded text-sm font-medium text-text-primary focus-visible:outline focus-visible:outline-2'>
                  {t('document.aiMeeting.decisionPreview.title')}
                </summary>
                <p className='mt-2 text-sm leading-6 text-text-secondary'>{t('document.aiMeeting.decisionPreview.explanation')}</p>
                <ul className='mt-2 list-disc space-y-1 ps-5 text-sm text-text-primary'>
                  {decisionPreview.items.map((decision, index) => {
                    const fullDecision = decisionPreview.sourceItems[index] ?? decision;
                    const isExcerpt = fullDecision !== decision;
                    const copyLabel = t(isExcerpt
                      ? 'document.aiMeeting.decisionPreview.copyFullOne'
                      : 'document.aiMeeting.decisionPreview.copyOne');

                    return (
                      <li key={index} data-meeting-decision-index={index}>
                        <div className={cn('flex min-w-0 items-center gap-2', isExcerpt && 'flex-wrap')}>
                          <span dir='auto' className={cn('min-w-0 flex-1 break-words', isExcerpt && 'basis-full')}>{decision}</span>
                          <ReviewCopyButton busy={copyingReview} label={`${copyLabel}: ${decision}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              void handleCopyActions([fullDecision], 'plain-line', 'decisionPreview');
                            }}>
                            <CopyIcon aria-hidden='true' className='h-4 w-4' />
                            {isExcerpt && copyLabel}
                          </ReviewCopyButton>
                          {decisionPreview.sources[index]?.filter(({ key }) => availableTabs.some((tab) => tab.key === key)).map(({ key, blockId }) => {
                            const SourceIcon = key === 'notes' ? NotesIcon : TranscriptIcon;
                            const tabLabel = t(`document.aiMeeting.review.${key}`);
                            const label = blockId ? tabLabel : `${tabLabel} · ${t('document.aiMeeting.review.multipleInTab')}`;

                            return (
                              <Button key={key} type='button' variant='ghost' size='sm'
                                title={label} aria-label={`${label}: ${decision}`} data-meeting-decision-source={key}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  if (summarySnapshot) setReviewSourceTrail({ kind: 'decision', key, index, snapshot: summarySnapshot });
                                  openReviewSource(key, blockId);
                                }}>
                                <SourceIcon aria-hidden='true' className='h-4 w-4' />
                              </Button>
                            );
                          })}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <ReviewCopyButton busy={copyingReview} className='mt-2'
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void handleCopyActions(decisionPreview.items, 'text', 'decisionPreview');
                  }}>
                  {t('document.aiMeeting.decisionPreview.copy')}
                </ReviewCopyButton>
                <ReviewCopyButton busy={copyingReview} className='mt-2 ms-2'
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void handleCopyActions(decisionPreview.items, 'markdown-list', 'decisionPreview');
                  }}>
                  {t('document.aiMeeting.decisionPreview.copyMarkdown')}
                </ReviewCopyButton>
                {decisionPreview.hasMore && (
                  <p className='mt-2 text-sm text-text-secondary'>{t('document.aiMeeting.decisionPreview.more')}</p>
                )}
              </details>
            )}
            {actionPreview && summarySnapshot && actionPreview.items.length > 0 && (
              <details contentEditable={false} className='mx-4 mb-2 rounded-lg border border-border-primary p-3'
                data-testid='meeting-action-preview'
                ref={actionDetails}
              >
                <summary ref={actionTitle} className='cursor-pointer rounded text-sm font-medium text-text-primary focus-visible:outline focus-visible:outline-2'>
                  {t('document.aiMeeting.actionPreview.title')}
                </summary>
                <p className='mt-2 text-sm leading-6 text-text-secondary'>{t('document.aiMeeting.actionPreview.explanation')}</p>
                <div className='mt-2 flex flex-wrap gap-2'>
                  {actionPreview.items.length > 1 && (
                    <Button asChild variant='ghost' size='sm'>
                      <button ref={selectShownActionButton} type='button'
                        aria-disabled={selectedItems.length === actionPreview.items.length || undefined}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (selectedItems.length === actionPreview.items.length) return;
                          setShownActionSelection(actionPreview.items.map((_, index) => index));
                        }}>
                        {t('document.aiMeeting.actionPreview.selectShown')}
                      </button>
                    </Button>
                  )}
                  {selectedItems.length > 0 && (
                    <Button type='button' variant='ghost' size='sm'
                      onClick={(event) => {
                        event.stopPropagation();
                        setShownActionSelection([]);
                        (selectShownActionButton.current ?? actionTitle.current)?.focus();
                      }}>
                      {t('document.aiMeeting.actionPreview.clearSelection')}
                    </Button>
                  )}
                </div>
                <p role='status' aria-atomic='true' className='mt-2 text-sm tabular-nums text-text-secondary'>
                  {t('document.aiMeeting.actionPreview.selectionCount', {
                    selected: selectedItems.length.toLocaleString(locale),
                    shown: actionPreview.items.length.toLocaleString(locale),
                  })}
                </p>
                <ul className='mt-2 space-y-2 text-sm leading-6 text-text-primary'>
                  {actionPreview.items.map((action, index) => (
                    <li key={index} data-meeting-action-index={index} className='flex flex-wrap items-start gap-x-2'>
                      <label className='flex min-h-8 min-w-0 flex-1 cursor-pointer items-start gap-2 rounded px-1 focus-within:outline focus-within:outline-2'>
                        <input
                          type='checkbox'
                          checked={selectedActions?.has(index) ?? false}
                          className='mt-1.5 shrink-0'
                          onChange={(event) => {
                            const checked = event.currentTarget.checked;

                            setActionSelection((previous) => {
                              const indices = new Set(previous && previous.snapshot === summarySnapshot ? previous.indices : undefined);

                              if (checked) indices.add(index);
                              else indices.delete(index);
                              return { snapshot: summarySnapshot, indices };
                            });
                          }}
                        />
                        <span dir='auto' className='min-w-0 break-words'>{action}</span>
                      </label>
                      <ReviewCopyButton busy={copyingReview} label={`${t('document.aiMeeting.actionPreview.copyOne')}: ${action}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          void handleCopyActions([action], 'plain-line');
                        }}>
                        <CopyIcon aria-hidden='true' className='h-4 w-4' />
                      </ReviewCopyButton>
                      {actionPreview.sources[index]?.filter(({ key }) => availableTabs.some((tab) => tab.key === key)).map(({ key, blockId }) => {
                        const SourceIcon = key === 'notes' ? NotesIcon : TranscriptIcon;
                        const tabLabel = t(`document.aiMeeting.review.${key}`);
                          const label = blockId ? tabLabel : `${tabLabel} · ${t('document.aiMeeting.review.multipleInTab')}`;

                        return (
                          <Button key={key} type='button' variant='ghost' size='sm'
                            title={label} aria-label={`${label}: ${action}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              setReviewSourceTrail({ kind: 'action', key, index, snapshot: summarySnapshot });
                              openReviewSource(key, blockId);
                            }}>
                            <SourceIcon aria-hidden='true' className='h-4 w-4' />
                          </Button>
                        );
                      })}
                    </li>
                  ))}
                </ul>
                <div className='mt-2 flex flex-wrap gap-2'>
                  <ReviewCopyButton
                    busy={copyingReview}
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleCopyActions(actionPreview.sourceItems);
                    }}
                  >
                    {t('document.aiMeeting.actionPreview.copy')}
                  </ReviewCopyButton>
                  <ReviewCopyButton
                    busy={copyingReview}
                    disabled={selectedItems.length === 0}
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleCopyActions(selectedItems);
                    }}
                  >
                    {t('document.aiMeeting.actionPreview.copySelected')}
                  </ReviewCopyButton>
                  {selectedItems.length > 0 && (
                    <ReviewCopyButton busy={copyingReview}
                      onClick={(event) => {
                        event.stopPropagation();
                        void handleCopyActions(selectedItems, 'checklist');
                      }}
                    >
                      {t('document.aiMeeting.actionPreview.copyChecklist')}
                    </ReviewCopyButton>
                  )}
                  {!readOnly && notesBlockId && selectedItems.length > 0 && (
                    <Button type='button' variant='outline' size='sm' onClick={(event) => {
                      event.stopPropagation();
                      handleAddSelectedTasks(event.currentTarget);
                    }}>
                      {t('document.aiMeeting.actionPreview.addToNotes')}
                    </Button>
                  )}
                </div>
                {actionPreview.hasMore && (
                  <p className='mt-2 text-sm text-text-secondary'>{t('document.aiMeeting.actionPreview.more')}</p>
                )}
              </details>
            )}
            <div
              ref={contentRef}
              onBlur={(event) => {
                if (event.target === transcriptJumpReturn.current?.target) transcriptJumpReturn.current = null;
              }}
              onKeyDown={(event) => {
                const jump = transcriptJumpReturn.current;
                if (event.key !== 'Escape' || event.defaultPrevented || !jump ||
                    event.target !== jump.target || !containerRef.current?.contains(jump.source)) return;
                event.preventDefault();
                event.stopPropagation();
                transcriptJumpReturn.current = null;
                jump.source.focus();
              }}
              className={cn('ai-meeting-content px-4 pb-4 pt-2', (showWelcome || importer.busy) && 'hidden')}
            >
              {children}
            </div>
          </div>
          {importer.showPromotion && <AIMeetingUpgradeBanner onDismiss={importer.dismissPromotion} />}
        </div>
      );
    }
  )
);

AIMeetingBlock.displayName = 'AIMeetingBlock';
