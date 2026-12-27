import { X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { v4 as uuidv4 } from 'uuid';

import { agentApi, streamRun, type Agent, type Run } from '@/components/app/agents/api';
import { ChatComposerSurface, ChatPanelHeader, ChatPanelMark, ChatSidePanel } from '@/components/app/agents/ChatPanelShell';
import { ChatGPTModelSelector, getChatGPTModelSelectorLabels } from '@/components/app/agents/ChatGPTModelSelector';
import { useCurrentUserOptional } from '@/components/main/app.hooks';
import { LocalModelDictation } from '@/components/shared/LocalModelDictation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { TextareaAutosize } from '@/components/ui/textarea-autosize';

import { customViewOperationKey } from './worker-view-drafts';
import { WorkerFrame } from './WorkerFrame';
import { WorkerPropertyMapping, type WorkerProperty } from './WorkerPropertyMapping';
import { WorkerResourcePicker } from './WorkerResourcePicker';
import { retryWorkerRequest } from './worker-request';
import { isWorkerBuildError, MAX_WORKER_REPAIRS, repairWorker, workerBuildDiagnostic } from './worker-recovery';
import { ComponentDraftSettings, type ComponentSnapshot } from './WorkerDraftSettings';
import { confirmWorkerProfilePreview, workerLabel, type WorkerPreviewCall } from './worker-frame';

import type { WorkerKind, WorkerPlacement } from './WorkerFrame';

const ComponentBuilderChat = lazy(() => import('@/components/app/agents/AgentStudio')
  .then(module => ({ default:module.ComponentBuilderChat })));

const ChatGptControls = lazy(() => import('@/components/app/agents/AgentStudio')
  .then(module => ({ default:module.ChatGptControls })));

type Definition = {
  id: string; name: string; kind: string; current_version: number;
  manifest: { databases: Record<string, 'read' | 'write'>; pages?: Record<string, 'read' | 'write'>;
    block?:{name:string};
    properties?: Record<string,Record<string,WorkerProperty>>; placements?: WorkerPlacement[];
    users?:{scope:'viewer'|'workspace';email?:boolean} };
};
type WorkerPackage = { manifest: Definition['manifest'] & { name: string; kind: WorkerKind; entry: string }; files: Record<string,string> };
type Model = { id: string; name?: string; isDefault?: boolean; hidden?: boolean };
type SavedPageDraft = { revision: number; data: { source: string; prompt: string;
  bindings: Record<string,string>; pages: Record<string,string>; properties: Record<string,Record<string,string>>;
  agentId?: string; chatId?: string; model?: string } };
type DraftVersion = { revision: number; created_at?: string };
const defaultPlacement = { customBlock:'block',customView:'view',customPage:'page' } as const;

function pickerErrorKey(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';

  if (code === 'worker_workspace_disabled') return 'workerAdmin.policyDisabled';
  if (['worker_denied','access_denied','PERMISSION_DENIED'].includes(code)) return 'workerPlatform.permissionUnavailable';
  if (['worker_missing','RESOURCE_NOT_FOUND'].includes(code)) return 'workerPlatform.componentUnavailable';
  if (['invalid_id'].includes(code)) return 'workerPlatform.resourceUnavailable';
  if (code === 'invalid_worker') return 'workerPlatform.generatedCodeInvalid';
  if (code === 'worker_build_failed') return 'workerPlatform.generatedBuildFailed';
  if (code === 'worker_runner_unavailable') return 'workerPlatform.runnerUnavailable';
  if (code === 'worker_conflict') return 'workerPlatform.versionConflict';
  if (code === 'session_expired') return 'workerPlatform.sessionExpired';
  return 'workerPlatform.unavailable';
}

function generatedPackage(value: unknown, kind: WorkerKind, placement: WorkerPlacement): WorkerPackage | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const pkg = value as Partial<WorkerPackage>;
  const manifest = pkg.manifest;
  const files = pkg.files;
  const placements: unknown = manifest?.placements ?? [defaultPlacement[kind]];
  const databases = manifest?.databases;
  const pages = manifest?.pages ?? {};
  const properties = manifest?.properties ?? {};

  if (!manifest || manifest.kind !== kind || typeof manifest.name !== 'string' || !manifest.name.trim() ||
      typeof manifest.entry !== 'string' || !databases || typeof databases !== 'object' || Array.isArray(databases) ||
      Object.values(databases).some(access => access !== 'read' && access !== 'write') ||
      !pages || typeof pages !== 'object' || Array.isArray(pages) ||
      Object.values(pages).some(access => access !== 'read' && access !== 'write') ||
      !properties || typeof properties !== 'object' || Array.isArray(properties) ||
      Object.entries(properties).some(([database,fields]) => !Object.hasOwn(databases,database) || !fields ||
        typeof fields !== 'object' || Array.isArray(fields) || Object.values(fields).some(field => !field ||
          typeof field !== 'object' || typeof field.name !== 'string' || typeof field.type !== 'string')) ||
      !files || typeof files !== 'object' || Array.isArray(files) || !Array.isArray(placements) ||
      !placements.includes(placement) ||
      typeof files[manifest.entry] !== 'string' || Object.values(files).some(file => typeof file !== 'string')) return undefined;
  return pkg as WorkerPackage;
}

function databaseBindingsFor(
  kind: WorkerKind,
  targetType: 'database' | 'page',
  targetId: string,
  databases: Record<string, 'read' | 'write'>,
  current: Record<string, string> = {}
) {
  const names = Object.keys(databases);

  return Object.fromEntries(names.map(name => [name, current[name] || (
    kind === 'customView' && targetType === 'database' && (name === 'source' || names.length === 1) ? targetId : ''
  )]));
}

function aiErrorKey(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : '';

  if (name === 'AbortError' || name === 'TimeoutError') return 'workerPlatform.aiGenerationTimedOut';
  if (code === 'worker_workspace_disabled') return 'workerAdmin.policyDisabled';
  if (code === 'chatgpt_disconnected') return 'workerPlatform.aiConnectionRequired';
  if (code === 'provider_reconnect' || code === 'codex_unavailable') return 'workerPlatform.aiReconnectRequired';
  if (code === 'budget_exhausted') return 'workerPlatform.aiBudgetExhausted';
  if (code === 'model_unavailable' || code === 'model_required') return 'workerPlatform.aiModelsUnavailable';
  if (code === 'codex_failed') return 'workerPlatform.aiGenerationFailed';
  if (code === 'no_available_model') return 'workerPlatform.aiModelsEmpty';
  if (code === 'invalid_output') return 'workerPlatform.generatedCodeInvalid';
  if (code === 'session_expired') return 'workerPlatform.sessionExpired';
  return 'workerPlatform.aiGenerationUnavailable';
}

async function withTimeout<T>(milliseconds: number, run: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(),milliseconds);

  try { return await run(controller.signal); }
  finally { window.clearTimeout(timer); }
}

function safeJsonParse(source: string): unknown {
  try { return JSON.parse(source) as unknown; } catch { return undefined; }
}

function stringMap(value: unknown): value is Record<string,string> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.values(value).every(entry => typeof entry === 'string');
}

export function WorkerPicker({ open, onClose, workspaceId, kind, placement = defaultPlacement[kind], targetType, targetId, rowId, ownerPageId, instanceId, builderKey, initialChatId, initialDefinitionId, onCreated, libraryOnly = false, presentation = 'dialog', elevated = false, onDirtyChange }: {
  open: boolean; onClose: () => void; workspaceId: string; kind: WorkerKind;
  placement?: WorkerPlacement;
  targetType: 'page' | 'database'; targetId: string; rowId?: string;
  ownerPageId?: string; instanceId?: string; builderKey?: string; initialChatId?: string; initialDefinitionId?: string;
  libraryOnly?: boolean;
  presentation?: 'dialog' | 'panel';
  elevated?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onCreated: (id: string, name: string) => Promise<void> | void;
}) {
  const { t, i18n } = useTranslation();
  const user = useCurrentUserOptional();
  const panel = presentation === 'panel';
  const [definitions, setDefinitions] = useState<Definition[]>([]);
  const [selected, setSelected] = useState('');
  const [bindings, setBindings] = useState<Record<string, string>>({});
  const [pages,setPages] = useState<Record<string,string>>({});
  const [properties,setProperties] = useState<Record<string,Record<string,string>>>({});
  const [busy, setBusy] = useState(false);
  const [loadingDefinitions,setLoadingDefinitions] = useState(false);
  const [definitionsError,setDefinitionsError] = useState(false);
  const [submitError,setSubmitError] = useState<string | null>(null);
  const [buildPrompt,setBuildPrompt] = useState('');
  const [excluded,setExcluded] = useState('');
  const [turns,setTurns] = useState<Array<{prompt: string; excluded: string}>>([]);
  const [models,setModels] = useState<Model[]>([]);
  const [modelStatus,setModelStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const [model,setModel] = useState('');
  const [modelRetry,setModelRetry] = useState(0);
  const [connected,setConnected] = useState(false);
  const [confirmation,setConfirmation] = useState<'publish' | 'close' | 'reset' | null>(null);
  const autoPreview = useRef(false);
  const panelContent = useRef<HTMLDivElement>(null);
  const [generating,setGenerating] = useState(false);
  const [generationError,setGenerationError] = useState<string | null>(null);
  const [chatSession,setChatSession] = useState(0);
  const [seedState,setSeedState] = useState<'loading' | 'ready' | 'error'>('ready');
  const [draftSource,setDraftSource] = useState('');
  const [publishedDraft,setPublishedDraft] = useState<{ id: string; version: number }>();
  const [editDefinition,setEditDefinition] = useState<{ id:string; version:number }>();
  const originalPlacement = useRef<{bindings:Record<string,string>; configuration:{pages:Record<string,string>;properties:Record<string,Record<string,string>>}}>();
  const editingView = kind==='customView' && placement==='view' && Boolean(instanceId);
  const [pendingInstance,setPendingInstance] = useState<{ id: string; signature: string }>();
  const [previewItem,setPreviewItem] = useState<{ id: string; signature: string }>();
  const [previewing,setPreviewing] = useState(false);
  const [previewError,setPreviewError] = useState<string | null>(null);
  const [previewCalls,setPreviewCalls] = useState<WorkerPreviewCall[]>([]);
  const [previewFailure,setPreviewFailure] = useState<WorkerPreviewCall>();
  const previewCallFailed=Boolean(previewFailure);
  const [previewSize,setPreviewSize] = useState<'desktop' | 'mobile'>('desktop');
  const [draftStorageBusy,setDraftStorageBusy] = useState(false);
  const [draftStorageMessage,setDraftStorageMessage] = useState<string | null>(null);
  const [draftVersions,setDraftVersions] = useState<DraftVersion[]>([]);
  const [reviewedVersion,setReviewedVersion] = useState<SavedPageDraft>();
  const [agents,setAgents] = useState<Agent[]>([]);
  const [agentModels,setAgentModels] = useState<Model[]>([]);
  const [agentId,setAgentId] = useState('');
  const [agentModel,setAgentModel] = useState('');
  const [agentChatId,setAgentChatId] = useState('');
  const [agentPrompt,setAgentPrompt] = useState('');
  const [agentRuns,setAgentRuns] = useState<Run[]>([]);
  const [agentPanel,setAgentPanel] = useState(false);
  const draftRevision = useRef<number | null>(null);
  const restoredMappings = useRef(false);
  const generation = useRef(0);
  const definitionsRequest = useRef(0);
  const initialChoice = useRef(false);
  const operationKeys = useRef<{ publish?: { signature: string; key: string }; instance?: { signature: string; key: string } }>({});
  const operationKeyFor = (operation: 'publish' | 'instance', signature: string) =>
    kind === 'customView' && placement === 'view' && ownerPageId && builderKey
      ? customViewOperationKey(workspaceId, user?.uuid ?? user?.uid ?? '', ownerPageId, builderKey, operation, signature)
      : uuidv4();
  const previewRequest = useRef(0);
  const onPreviewCall=useCallback((outcome:WorkerPreviewCall)=>{
    setPreviewCalls(previous=>[...previous.filter(item=>item.binding!==outcome.binding || item.method!==outcome.method),outcome].slice(-20));
    if (outcome.status==='error') setPreviewFailure(outcome);
  },[]);
  const repairs = useRef(0);
  const repairing = useRef(false);
  const item = definitions.find(d => d.id === selected);
  const draft = useMemo(() => generatedPackage(draftSource ? safeJsonParse(draftSource) : undefined,kind,placement),
    [draftSource,kind,placement]);
  const manifest = draft?.manifest ?? (draftSource ? undefined : item?.manifest);
  const bindingNames = Object.keys(manifest?.databases ?? {}).sort().join('|');
  const pageNames = Object.keys(manifest?.pages ?? {}).sort().join('|');
  const propertyShape = JSON.stringify(Object.fromEntries(Object.entries(manifest?.properties ?? {}).map(([name,fields]) => [name,
    Object.entries(fields).map(([key,field]) => [key,field.name,field.type])])));
  const mappingSignature = JSON.stringify([bindingNames,pageNames,propertyShape,targetType,targetId]);
  const previousMappingSignature = useRef('');
  const previewSignature = JSON.stringify([draftSource,bindings,pages,properties,targetType,targetId,placement,rowId]);
  const currentPreviewSignature = useRef(previewSignature);

  currentPreviewSignature.current = previewSignature;
  const currentPreview = previewItem?.signature === previewSignature;

  useEffect(() => {
    if (panel) onDirtyChange?.(Boolean(draftSource || buildPrompt || excluded || selected));
  }, [panel,onDirtyChange,draftSource,buildPrompt,excluded,selected]);

  useEffect(() => {
    if (panel && panelContent.current) panelContent.current.scrollTop = panelContent.current.scrollHeight;
  }, [panel,turns,previewItem]);

  useEffect(() => {
    setConfirmation(previous => previous === 'publish' ? null : previous);
  }, [previewSignature,buildPrompt,excluded,selected]);

  useEffect(() => {
    if (!open || !panel) return;
    const controller = new AbortController();

    setModelStatus('loading');
    void agentApi<Model[]>(workspaceId,'models','GET',undefined,controller.signal).then(items => {
      if (controller.signal.aborted) return;
      const available = items.filter(item => !item.hidden);

      setModels(available); setModelStatus(available.length ? 'ready' : 'empty');
      setModel(previous => available.some(item => item.id === previous) ? previous :
        (available.find(item => item.isDefault) ?? available[0])?.id ?? '');
    },() => { if (!controller.signal.aborted) { setModels([]); setModel(''); setModelStatus('error'); } });
    return () => controller.abort();
  }, [open,panel,workspaceId,modelRetry]);

  useEffect(() => {
    if (!open || !panel || (modelStatus !== 'error' && modelStatus !== 'empty')) return;
    const controller = new AbortController();

    void agentApi<{activeChatgptId: string | null}>(workspaceId,'status','GET',undefined,controller.signal)
      .then(status => { if (!controller.signal.aborted) setConnected(Boolean(status.activeChatgptId)); },() => undefined);
    return () => controller.abort();
  }, [open,panel,workspaceId,modelStatus]);


  const loadDefinitions = useCallback(async (current: number, isCurrent = () => current === generation.current) => {
    const request = ++definitionsRequest.current;
    const canUpdate = () => isCurrent() && request === definitionsRequest.current;

    setLoadingDefinitions(true);
    setDefinitionsError(false);
    setSubmitError(null);
    try {
      const rows = await retryWorkerRequest(
        () => agentApi<Definition[]>(workspaceId, 'workers/definitions'), canUpdate,
        ['unavailable','worker_runner_unavailable']
      );

      if (canUpdate()) setDefinitions(rows.filter(d => (!libraryOnly || d.kind === kind) && (d.manifest.placements
        ? d.manifest.placements.includes(placement) : defaultPlacement[d.kind as WorkerKind] === placement)));
    } catch {
      if (canUpdate()) setDefinitionsError(true);
    } finally {
      if (canUpdate()) setLoadingDefinitions(false);
    }
  },[placement,workspaceId,libraryOnly,kind]);

  useEffect(() => {
    const generationRef = generation;
    const current = ++generation.current;
    let active = true;

    if (!open) return;
    operationKeys.current = {}; initialChoice.current=false;
    draftRevision.current = null; restoredMappings.current = false;
    setDraftStorageBusy(false); setDraftStorageMessage(null);
    setDraftVersions([]); setReviewedVersion(undefined);
    setAgents([]); setAgentModels([]); setAgentId(''); setAgentModel(''); setAgentChatId(''); setAgentPrompt(''); setAgentRuns([]); setAgentPanel(false);
    setDefinitions([]); setSelected(''); setBindings({}); setPages({}); setProperties({}); setSubmitError(null); setBusy(false);
    setBuildPrompt(''); setGenerating(false); setGenerationError(null); setDraftSource('');
    setPublishedDraft(undefined); setPendingInstance(undefined); setEditDefinition(undefined); originalPlacement.current=undefined;
    setExcluded(''); setTurns([]); setConfirmation(null); autoPreview.current = false;
    setPreviewItem(undefined); setPreviewing(false); setPreviewError(null); setPreviewSize('desktop');
    previewRequest.current++;
    void loadDefinitions(current,() => active && current === generation.current);
    return () => { active = false; if (generationRef.current === current) generationRef.current++; };
  }, [open, loadDefinitions,targetId,targetType,kind]);

  useEffect(() => {
    if (selected && !definitions.some(definition => definition.id === selected)) {
      setSelected(''); setBindings({}); setPages({}); setProperties({}); setSubmitError(null);
    }
  }, [definitions,selected]);

  useEffect(() => {
    if (!open || !panel || !instanceId || !ownerPageId) { setSeedState('ready'); return; }
    const controller = new AbortController();
    setSeedState('loading');
    const query = new URLSearchParams({instanceId,targetId,placement});
    void agentApi<{package:unknown; definition?:{id:string;version:number;canManage:boolean};
      bindings:Record<string,string>; pages:Record<string,string>; properties:Record<string,Record<string,string>>}>(workspaceId,
      'component-conversations/' + ownerPageId + '/seed?' + query,'GET',undefined,controller.signal).then(seed => {
      if (controller.signal.aborted) return;
      if (!generatedPackage(seed.package,kind,placement) || (editingView &&
          (!seed.definition?.canManage || !seed.definition.id || !Number.isSafeInteger(seed.definition.version)))) {
        setSeedState('error'); return;
      }
      if (editingView && seed.definition) {
        setEditDefinition(seed.definition);
        originalPlacement.current={bindings:seed.bindings,configuration:{pages:seed.pages,properties:seed.properties}};
        autoPreview.current=true;
      }
      restoredMappings.current = true;
      setBindings(seed.bindings ?? {}); setPages(seed.pages ?? {}); setProperties(seed.properties ?? {});
      setDraftSource(JSON.stringify(seed.package,null,2)); setSeedState('ready');
    },() => { if (!controller.signal.aborted) setSeedState('error'); });
    return () => controller.abort();
  }, [open,panel,instanceId,ownerPageId,targetId,placement,workspaceId,kind,editingView]);

  useEffect(() => {
    if (!draft) { if (!draftSource) previousMappingSignature.current = ''; return; }

    if (previousMappingSignature.current === mappingSignature) return;
    previousMappingSignature.current = mappingSignature;
    if (restoredMappings.current) { restoredMappings.current = false; return; }

    const databases = Object.keys(draft.manifest.databases ?? {});
    const pagesToBind = Object.keys(draft.manifest.pages ?? {});

    setBindings(Object.fromEntries(databases.map(name => [name,targetType === 'database' && (databases.length === 1 || name === 'source') ? targetId : ''])));
    setPages(Object.fromEntries(pagesToBind.map(name => [name,
      targetType === 'page' && pagesToBind.length === 1 ? targetId : ''])));
    setProperties(Object.fromEntries(Object.entries(draft.manifest.properties ?? {}).map(([name,fields]) => [name,
      Object.fromEntries(Object.keys(fields).map(key => [key,'']))])));
  }, [draft,draftSource,mappingSignature,targetId,targetType]);

  const retryDefinitions = () => {
    const current = generation.current;

    void loadDefinitions(current);
  };

  useEffect(() => {
    if (!open) return;
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      const current = generation.current;

      void loadDefinitions(current);
    };

    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [loadDefinitions, open]);

  const applyGeneratedDraft = (value: unknown, resetRepairs = true) => {
    if (resetRepairs) repairs.current = 0;
    const nextDraft = generatedPackage(value,kind,placement);
    if (!nextDraft) { setGenerationError('workerPlatform.generatedCodeInvalid'); return; }
    setSelected('');
    if (draft) {
      const next = nextDraft.manifest;
      setBindings(databaseBindingsFor(kind,targetType,targetId,next.databases ?? {},bindings));
      setPages(Object.fromEntries(Object.keys(next.pages ?? {}).map(key => [key,pages[key] ?? ''])));
      setProperties(Object.fromEntries(Object.entries(next.properties ?? {}).map(([db,fields]) => [db,
        Object.fromEntries(Object.entries(fields).map(([key,field]) => [key,
          draft.manifest.properties?.[db]?.[key]?.type === field.type ? properties[db]?.[key] ?? '' : '']))])));
      restoredMappings.current = true;
    } else {
      setBindings(databaseBindingsFor(kind,targetType,targetId,nextDraft.manifest.databases ?? {}));
      setPages({}); setProperties({});
    }
    setPublishedDraft(undefined); setPreviewItem(undefined); setPreviewError(null);
    previousMappingSignature.current = '';
    setDraftSource(JSON.stringify(nextDraft,null,2));
    setGenerationError(null); setSubmitError(null); autoPreview.current = true;
  };

  const generateDraft = async () => {
    if (!buildPrompt.trim() || generating || busy || (panel && (!model || publishedDraft || (draftSource && !draft)))) return;
    repairs.current = 0;
    const current = generation.current;
    const requestText = buildPrompt.trim();
    const avoid = excluded.trim();

    setGenerating(true); setGenerationError(null); setSubmitError(null);
    try {
      const availableModels = panel ? models : await withTimeout(30000,signal => agentApi<Model[]>(workspaceId,'models','GET',undefined,signal));

      if (current !== generation.current) return;
      const available = availableModels.filter(item => !item.hidden);
      const selectedModel = panel ? available.find(item => item.id === model) :
        available.find(candidate => candidate.isDefault) ?? available[0];

      if (!selectedModel) throw Object.assign(new Error('no_available_model'),{ code:'no_available_model' });
      const value = await withTimeout(240000,signal => agentApi<unknown>(workspaceId,'worker-generation','POST',{
        model:selectedModel.id,prompt:(panel && avoid ? `Requirements:\n${requestText}\nAvoid:\n${avoid}` : requestText).slice(0,4000),kind,placement,
        ...(kind==='customView' && placement==='view' && targetType==='database' ? {databaseId:targetId} : {}),
        ...(panel && draft ? {package:draft} : {}),
      },signal));

      if (current !== generation.current) return;
      const source = JSON.stringify(value,null,2);

      const nextDraft = generatedPackage(value,kind,placement);

      if (!nextDraft) throw Object.assign(new Error('invalid_output'),{ code:'invalid_output' });
      setSelected('');
      if (panel && draft) {
        const next = nextDraft.manifest;

        setBindings(databaseBindingsFor(kind,targetType,targetId,next.databases ?? {},bindings));
        setPages(Object.fromEntries(Object.keys(next.pages ?? {}).map(key => [key,pages[key] ?? ''])));
        setProperties(Object.fromEntries(Object.entries(next.properties ?? {}).map(([db,fields]) => [db,
          Object.fromEntries(Object.entries(fields).map(([key,field]) => [key,
            draft.manifest.properties?.[db]?.[key]?.type === field.type ? properties[db]?.[key] ?? '' : '']))])));
        restoredMappings.current = true;
      } else {
        setBindings(databaseBindingsFor(kind,targetType,targetId,nextDraft.manifest.databases ?? {}));
        setPages({}); setProperties({});
      }

      setPublishedDraft(undefined);
      setPreviewItem(undefined); setPreviewError(null);
      previousMappingSignature.current = '';
      setDraftSource(source);
      if (panel) {
        setTurns(previous => [...previous,{prompt:requestText,excluded:avoid}]);
        setBuildPrompt(''); setExcluded(''); autoPreview.current = true;
      }
    } catch (error) {
      if (current === generation.current) setGenerationError(aiErrorKey(error));
    } finally {
      if (current === generation.current) setGenerating(false);
    }
  };

  const startOver = () => {
    setDraftSource(''); setPublishedDraft(undefined); setGenerationError(null); setSubmitError(null);
    setPreviewItem(undefined); setPreviewError(null);
    setSelected(''); setBindings({}); setPages({}); setProperties({}); previousMappingSignature.current = '';
    if (panel) { setTurns([]); setBuildPrompt(''); setExcluded(''); setChatSession(value => value+1); autoPreview.current = false; }
  };

  const choose = useCallback((id: string) => {
    const def = definitions.find(d => d.id === id);
    const names = Object.keys(def?.manifest.databases ?? {});

    setSelected(id); setSubmitError(null);
    setBindings(Object.fromEntries(names.map(name => [name, targetType === 'database' && (names.length === 1 || name === 'source') ? targetId : ''])));
    const pageBindings = Object.keys(def?.manifest.pages ?? {});

    setPages(Object.fromEntries(pageBindings.map(name => [name,
      targetType === 'page' && pageBindings.length === 1 ? targetId : ''])));
    setProperties(Object.fromEntries(Object.keys(def?.manifest.properties ?? {}).map(name => [name,{}])));
  }, [definitions,targetType,targetId]);

  useEffect(() => {
    if (!open || !initialDefinitionId || initialChoice.current || loadingDefinitions ||
        !definitions.some(def=>def.id===initialDefinitionId)) return;
    initialChoice.current=true;
    choose(initialDefinitionId);
  }, [open,initialDefinitionId,loadingDefinitions,definitions,choose]);

  const activeDefinition = item && !draftSource ? item : undefined;
  const configurationReady = (draft || activeDefinition) && Object.keys(manifest?.databases ?? {}).every(name => !!bindings[name]) &&
    Object.keys(manifest?.pages ?? {}).every(name => !!pages[name]) && Object.entries(manifest?.properties ?? {}).every(([name,fields]) =>
      Object.keys(fields).every(key => !!properties[name]?.[key]) &&
      new Set(Object.values(properties[name] ?? {})).size === Object.keys(fields).length);
  const hasConnectedResources = Boolean(Object.keys(manifest?.databases ?? {}).length ||
    Object.keys(manifest?.pages ?? {}).length || placement === 'row');
  const ready = seedState === 'ready' && (!editingView || Boolean(editDefinition && draft)) && configurationReady && (!draft || currentPreview) &&
    !previewCallFailed &&
    (kind !== 'customView' || !draft || Object.values(bindings).includes(targetId));
  const repairDraft = async (diagnostic: string, signature: string) => {
    if (!draft || !model || repairing.current || repairs.current >= MAX_WORKER_REPAIRS) return false;
    repairing.current = true; repairs.current++; setGenerating(true); setPreviewError(null);
    try {
      const value = await repairWorker(workspaceId,model,kind,placement,draft,diagnostic,
        kind==='customView' && placement==='view' && targetType==='database' ? targetId : undefined);
      if (signature !== currentPreviewSignature.current) return false;
      applyGeneratedDraft(value,false);
      return true;
    } catch { setPreviewError('workerPlatform.generatedBuildFailed'); return false; }
    finally { repairing.current = false; setGenerating(false); }
  };
  const previewDraft = async () => {
    if (!draft || !configurationReady || previewing || busy) return;
    if (!confirmWorkerProfilePreview(draft.manifest.users,key=>workerLabel(t,key))) return;
    const current = ++previewRequest.current;
    const signature = previewSignature;

    setPreviewing(true); setPreviewError(null); setPreviewCalls([]); setPreviewFailure(undefined); setSubmitError(null);
    try {
      const result = await retryWorkerRequest(() => withTimeout(120000,signal => agentApi<{ id: string }>(workspaceId,'workers/previews','POST',{
        package:draft,targetType,targetId,placement,bindings,configuration:{ pages,properties },confirmUsers:!!draft.manifest.users,
      },signal)), () => current===previewRequest.current && signature===currentPreviewSignature.current,
      ['cloud_unavailable','worker_runner_unavailable']);

      if (current === previewRequest.current && signature === currentPreviewSignature.current)
        setPreviewItem({ id:result.id,signature });
    } catch (error) {
      if (current === previewRequest.current && signature === currentPreviewSignature.current) {
        if (!(panel && isWorkerBuildError(error) && await repairDraft(workerBuildDiagnostic(error),signature)))
          setPreviewError(pickerErrorKey(error));
      }
    } finally {
      if (current === previewRequest.current) setPreviewing(false);
    }
  };

  useEffect(() => {
    if (!panel || !autoPreview.current || !draft || !configurationReady || previewing || busy || generating ||
        (editingView && !model)) return;
    autoPreview.current = false;
    if (draft.manifest.users) return;
    void previewDraft();
    // Run once for each generated revision after its resources are mapped.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel,draft,configurationReady,previewing,busy,generating,previewSignature,editingView,model]);

  const submit = async () => {
    if ((!draft && !activeDefinition) || !manifest || !ready || busy || generating || previewing ||
      (panel && (buildPrompt.trim() || excluded.trim()))) return;
    const current = generation.current;
    const name = draft?.manifest.name ?? activeDefinition?.manifest.block?.name ?? activeDefinition?.name ?? '';

    setBusy(true); setSubmitError(null);
    try {
      const publishSignature = JSON.stringify([draft,editDefinition]);

      if (draft && operationKeys.current.publish?.signature !== publishSignature)
        operationKeys.current.publish = { signature:publishSignature,key:operationKeyFor('publish',publishSignature) };
      const published = draft
        ? publishedDraft ?? await retryWorkerRequest(
          () => agentApi<{ id: string; version: number }>(workspaceId,
            editingView ? 'workers/definitions/' + editDefinition!.id : 'workers/definitions',
            editingView ? 'PUT' : 'POST',{
              ...draft,...(editingView ? {expectedVersion:editDefinition!.version} : {}),
              idempotencyKey:operationKeys.current.publish!.key,
            }), () => current === generation.current, ['worker_runner_unavailable']
        )
        : { id:activeDefinition!.id,version:activeDefinition!.current_version };

      if (draft && !publishedDraft && current === generation.current) setPublishedDraft(published);
      const instanceInput = {
        workerId: published.id, version: published.version, targetType, targetId, placement, bindings,
        configuration:{ pages,properties },
      };
      const signature = JSON.stringify(instanceInput);

      if (operationKeys.current.instance?.signature !== signature)
        operationKeys.current.instance = { signature,key:operationKeyFor('instance',signature) };
      const result = pendingInstance?.signature === signature ? pendingInstance :
        editingView ? await agentApi<{id:string}>(workspaceId,'workers/instances/' + instanceId,'PUT',{
          ...instanceInput,expectedVersion:editDefinition!.version,expectedBindings:originalPlacement.current!.bindings,
          expectedConfiguration:originalPlacement.current!.configuration,confirm:true,
        }) : await agentApi<{ id: string }>(workspaceId, 'workers/instances', 'POST', {
          ...instanceInput,idempotencyKey:operationKeys.current.instance.key,
        });

      if (current !== generation.current) return;
      setPendingInstance({ id:result.id,signature });
      await onCreated(result.id,name);
      if (current === generation.current) onClose();
    } catch (error) { if (current === generation.current) setSubmitError(pickerErrorKey(error)); }
    finally { if (current === generation.current) setBusy(false); }
  };

  const invalidDraft = !!draftSource && !draft;

  const storeDraft = async () => {
    if (draftStorageBusy || !draft) return;
    const current = generation.current;

    setBusy(true); setDraftStorageBusy(true); setDraftStorageMessage(null);
    try {
      if (draftRevision.current === null) {
        const existing = await agentApi<SavedPageDraft | null>(workspaceId,'workers/page-drafts/' + targetId);

        if (current !== generation.current) return;
        if (existing) throw Object.assign(new Error('worker_conflict'),{ code:'worker_conflict' });
        draftRevision.current = 0;
      }

      const saved = await agentApi<SavedPageDraft>(workspaceId,'workers/page-drafts/' + targetId,'PUT',{
        expectedRevision:draftRevision.current,
        data:{ source:draftSource,prompt:buildPrompt,bindings,pages,properties,
          ...(agentId ? {agentId,chatId:agentChatId,model:agentModel} : {}) },
      });

      if (current === generation.current) { draftRevision.current = saved.revision; setDraftStorageMessage('workerPlatform.draftSaved'); }
    } catch (error) {
      if (current === generation.current) setDraftStorageMessage(
        error && typeof error === 'object' && 'code' in error && error.code === 'worker_conflict'
          ? 'workerPlatform.draftConflict' : pickerErrorKey(error));
    } finally { if (current === generation.current) { setBusy(false); setDraftStorageBusy(false); } }
  };

  const restoreDraft = async (revision?: number, automatic = false) => {
    if (draftStorageBusy || (!automatic && draftSource && !window.confirm(t('workerPlatform.restoreDraftNotice')))) return;
    const current = generation.current;

    setBusy(true); setDraftStorageBusy(true); setDraftStorageMessage(null);
    try {
      const latest = await agentApi<SavedPageDraft | null>(workspaceId,'workers/page-drafts/' + targetId);

      if (!latest) { if (!automatic && current === generation.current) setDraftStorageMessage('workerPlatform.noSavedDraft'); return; }

      const saved = revision === undefined ? latest : await agentApi<SavedPageDraft>(workspaceId,
        'workers/page-drafts/' + targetId + '/versions/' + revision);

      const data = saved.data;

      if (!data || typeof data.source !== 'string' || typeof data.prompt !== 'string' ||
          (data.source && !generatedPackage(safeJsonParse(data.source),kind,placement)) ||
          !stringMap(data.bindings) || !stringMap(data.pages) || !data.properties ||
          typeof data.properties !== 'object' || Array.isArray(data.properties) ||
          !Object.values(data.properties).every(stringMap)) throw new Error('invalid draft');
      if (current !== generation.current) return;
      restoredMappings.current = Boolean(data.source) && data.source !== draftSource;
      if (restoredMappings.current) previousMappingSignature.current = '';
      draftRevision.current = latest.revision;
      setDraftSource(data.source); setBuildPrompt(data.prompt); setBindings(data.bindings); setPages(data.pages);
      setProperties(data.properties); setSelected(''); setPublishedDraft(undefined); setPendingInstance(undefined);
      setAgentId(typeof data.agentId === 'string' ? data.agentId : '');
      setAgentChatId(typeof data.chatId === 'string' ? data.chatId : '');
      setAgentModel(typeof data.model === 'string' ? data.model : '');
      operationKeys.current = {}; setPreviewItem(undefined); setPreviewError(null);
      setDraftStorageMessage('workerPlatform.draftRestored');
    } catch (error) {
      if (current === generation.current) setDraftStorageMessage(pickerErrorKey(error));
    } finally { if (current === generation.current) { setBusy(false); setDraftStorageBusy(false); } }
  };

  const autoRestore = useRef(restoreDraft);

  autoRestore.current = restoreDraft;
  useEffect(() => {
    if (open && !libraryOnly && kind === 'customPage' && targetType === 'page') void autoRestore.current(undefined,true);
  },[open,libraryOnly,kind,targetType,targetId,workspaceId]);

  const reviewDraftVersions = async () => {
    const current = generation.current;

    setBusy(true); setDraftStorageMessage(null);
    try {
      const versions = await agentApi<DraftVersion[]>(workspaceId,'workers/page-drafts/' + targetId + '/versions');

      if (current === generation.current) { setDraftVersions(versions); setReviewedVersion(undefined); }
    } catch (error) { if (current === generation.current) setDraftStorageMessage(pickerErrorKey(error)); }
    finally { if (current === generation.current) setBusy(false); }
  };

  const reviewDraftVersion = async (revision: number) => {
    const current = generation.current;

    setBusy(true); setDraftStorageMessage(null);
    try {
      const version = await agentApi<SavedPageDraft>(workspaceId,'workers/page-drafts/' + targetId + '/versions/' + revision);

      if (typeof version.data?.source !== 'string') throw new Error('invalid draft');
      if (current === generation.current) setReviewedVersion(version);
    } catch (error) { if (current === generation.current) setDraftStorageMessage(pickerErrorKey(error)); }
    finally { if (current === generation.current) setBusy(false); }
  };

  const openAgentPanel = async () => {
    const current = generation.current;

    setBusy(true); setGenerationError(null);
    try {
      const [availableAgents,models,runs] = await Promise.all([
        agentApi<Agent[]>(workspaceId,'objects/agent'), agentApi<Model[]>(workspaceId,'models'),
        agentChatId ? agentApi<Run[]>(workspaceId,'runs?chatId=' + encodeURIComponent(agentChatId)) : Promise.resolve([]),
      ]);

      if (current !== generation.current) return;
      setAgents(availableAgents); setAgentModels(models.filter(model => !model.hidden)); setAgentRuns(runs);
      setAgentPanel(true);
    } catch (error) { if (current === generation.current) setGenerationError(aiErrorKey(error)); }
    finally { if (current === generation.current) setBusy(false); }
  };

  const runDraftAgent = async () => {
    if (!agentId || !agentModel || !agentPrompt.trim() || busy) return;
    const current = generation.current;

    setBusy(true); setGenerating(true); setGenerationError(null);
    try {
      if (draftRevision.current === null) {
        const existing = await agentApi<SavedPageDraft | null>(workspaceId,'workers/page-drafts/' + targetId);

        if (current !== generation.current) return;
        if (existing) throw Object.assign(new Error('worker_conflict'),{code:'worker_conflict'});
        draftRevision.current = 0;
      }

      let chatId = agentChatId;

      if (!chatId) {
        const chat = await agentApi<{id:string}>(workspaceId,'objects/chat','POST',{
          name:t('workerPlatform.customPage'),agentId,
        });

        chatId = chat.id;
        if (current !== generation.current) return;
        setAgentChatId(chatId);
      }

      const snapshot = { source:draftSource,prompt:buildPrompt,bindings,pages,properties,agentId,chatId,model:agentModel };
      const saved = await agentApi<SavedPageDraft>(workspaceId,'workers/page-drafts/' + targetId,'PUT',{
        expectedRevision:draftRevision.current,data:snapshot,
      });

      if (current !== generation.current) return;
      draftRevision.current = saved.revision;
      const run = await agentApi<{id:string}>(workspaceId,'chats/' + chatId + '/worker-draft','POST',{
        pageId:targetId,agentId,model:agentModel,prompt:agentPrompt.trim(),...(draft ? {package:draft} : {}),
      });
      let completed = false;

      await withTimeout(120000,signal => streamRun(workspaceId,run.id,signal,event => {
        if (event.type === 'completed') completed = true;
      }));
      if (!completed) throw new Error('agent run failed');
      const value = await agentApi<unknown>(workspaceId,'runs/' + run.id + '/worker-draft');
      const pkg = generatedPackage(value,'customPage','page');

      if (!pkg) throw new Error('invalid draft');
      const source = JSON.stringify(value,null,2);
      const nextBindings = Object.fromEntries(Object.keys(pkg.manifest.databases ?? {}).map(name => [name,bindings[name] ?? '']));
      const nextPages = Object.fromEntries(Object.keys(pkg.manifest.pages ?? {}).map(name => [name,pages[name] ?? '']));
      const nextProperties = Object.fromEntries(Object.entries(pkg.manifest.properties ?? {}).map(([name,fields]) => [name,
        Object.fromEntries(Object.entries(fields).map(([key,field]) => [key,
          draft?.manifest.properties?.[name]?.[key]?.type === field.type ? properties[name]?.[key] ?? '' : '']))]));

      if (current !== generation.current) return;
      restoredMappings.current = source !== draftSource;
      if (restoredMappings.current) previousMappingSignature.current = '';
      setDraftSource(source); setPublishedDraft(undefined); setPendingInstance(undefined); setPreviewItem(undefined);
      setBindings(nextBindings); setPages(nextPages); setProperties(nextProperties);
      setAgentPrompt('');
      const updated = await agentApi<SavedPageDraft>(workspaceId,'workers/page-drafts/' + targetId,'PUT',{
        expectedRevision:draftRevision.current,data:{...snapshot,source,bindings:nextBindings,pages:nextPages,properties:nextProperties},
      });

      if (current !== generation.current) return;
      draftRevision.current = updated.revision;
      const runs = await agentApi<Run[]>(workspaceId,'runs?chatId=' + encodeURIComponent(chatId));

      if (current === generation.current) setAgentRuns(runs);
    } catch (error) {
      if (current === generation.current) setGenerationError(
        error && typeof error === 'object' && 'code' in error && error.code === 'worker_conflict'
          ? 'workerPlatform.draftConflict' : aiErrorKey(error));
    } finally { if (current === generation.current) { setBusy(false); setGenerating(false); } }
  };

  const content = <>
      {kind === 'customView' && draft && !Object.values(bindings).includes(targetId) &&
        <p role='status' className='text-sm text-text-secondary'>{t('workerPlatform.viewSourceRequired')}</p>}
      {!libraryOnly && kind === 'customPage' && <div className='flex flex-wrap gap-2'>
        <Button type='button' variant='outline' disabled={busy || generating || previewing || draftStorageBusy || !draft}
          onClick={() => void storeDraft()}>{t('workerPlatform.saveDraft')}</Button>
        <Button type='button' variant='outline' disabled={busy || generating || previewing || draftStorageBusy}
          onClick={() => void restoreDraft()}>{t('workerPlatform.loadDraft')}</Button>
        <Button type='button' variant='outline' disabled={busy || generating || previewing || draftStorageBusy}
          onClick={() => void reviewDraftVersions()}>{t('workerPlatform.draftVersions')}</Button>
        <Button type='button' variant='outline' disabled={busy || generating || previewing || draftStorageBusy}
          onClick={() => void openAgentPanel()}>{t('workerPlatform.useAgent')}</Button>
        {draftStorageMessage && <p role='status' className='text-sm text-text-secondary'>{workerLabel(t,draftStorageMessage)}</p>}
      </div>}
      {kind === 'customPage' && agentPanel && <section className='flex flex-col gap-2 rounded-md border border-border-primary p-3'>
        <label className='flex flex-col gap-1 text-sm'>{t('workerPlatform.selectAgent')}
          <select value={agentId} disabled={busy} className='min-h-10 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary'
            onChange={event => { setAgentId(event.target.value); setAgentChatId(''); setAgentRuns([]); }}>
            <option value=''>{t('workerPlatform.select')}</option>
            {agents.map(agent => <option key={agent.id} value={agent.id}>{agent.data.name}</option>)}
          </select>
        </label>
        <label className='flex flex-col gap-1 text-sm'>{t('workerPlatform.selectModel')}
          <select value={agentModel} disabled={busy} className='min-h-10 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary'
            onChange={event => setAgentModel(event.target.value)}>
            <option value=''>{t('workerPlatform.select')}</option>
            {agentModels.map(model => <option key={model.id} value={model.id}>{model.id}</option>)}
          </select>
        </label>
        {agentRuns.length > 0 && <ol className='max-h-32 overflow-auto text-sm'>
          {agentRuns.slice().reverse().map(run => <li key={run.id}>{run.prompt}</li>)}
        </ol>}
        <label className='flex flex-col gap-1 text-sm'>{t('workerPlatform.agentRequest')}
          <TextareaAutosize value={agentPrompt} onChange={event => setAgentPrompt(event.target.value)}
            disabled={busy} maxLength={4000} minRows={2} maxRows={5} />
        </label>
        <Button type='button' variant='outline' disabled={busy || !agentId || !agentModel || !agentPrompt.trim()}
          onClick={() => void runDraftAgent()}>{t('workerPlatform.askAgent')}</Button>
      </section>}
      {kind === 'customPage' && draftVersions.length > 0 && <div className='flex flex-col gap-2'>
        <label className='flex flex-col gap-1 text-sm'>{t('workerPlatform.draftVersions')}
          <select className='min-h-10 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary'
            value={reviewedVersion?.revision ?? ''} disabled={busy} onChange={event => {
              if (event.target.value) void reviewDraftVersion(Number(event.target.value));
            }}>
            <option value=''>{t('workerPlatform.select')}</option>
            {draftVersions.map(version => <option key={version.revision} value={version.revision}>{version.revision}</option>)}
          </select>
        </label>
        {reviewedVersion && <Button type='button' variant='outline' disabled={busy} onClick={() => void restoreDraft(reviewedVersion.revision)}>
          {t('workerPlatform.restoreDraftVersion')}
        </Button>}
      </div>}
      {!libraryOnly && <section className='flex flex-col gap-2 rounded-md border border-border-primary bg-background-primary p-3' aria-label={t('workerPlatform.createWithAI')}>
        {!panel && <><h3 className='text-sm font-semibold text-text-primary'>{t('workerPlatform.createWithAI')}</h3>
        <label className='flex flex-col gap-1 text-sm text-text-primary'>
          <span>{t('workerPlatform.describeWhatToBuild')}</span>
          <TextareaAutosize value={buildPrompt} onChange={event => setBuildPrompt(event.target.value)}
            aria-label={t('workerPlatform.describeWhatToBuild')} placeholder={t('workerPlatform.buildPromptPlaceholder')}
            minRows={3} maxRows={6} maxLength={4000} disabled={busy || generating || previewing || Boolean(draftSource)}
            className='w-full rounded-md border border-border-primary bg-fill-content px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary focus-visible:border-border-theme-thick focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border-theme-thick' />
        </label>
        <p className='text-xs text-text-secondary'>{t('workerPlatform.buildPromptHelp')}</p>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <p className='text-xs text-text-secondary'>{t('workerPlatform.automaticModel')}</p>
          <div className='flex gap-2'>
            {draftSource && <Button type='button' variant='ghost' disabled={busy || generating || previewing || Boolean(publishedDraft)} onClick={startOver}>
              {t('workerPlatform.startOver')}
            </Button>}
            <Button type='button' variant='outline' disabled={busy || generating || previewing || !buildPrompt.trim() || Boolean(draftSource)} onClick={() => void generateDraft()}>
              {generating ? t('workerPlatform.aiWorking') : t('workerPlatform.generateCustomDraft')}
            </Button>
          </div>
        </div></>}
        {generating && <p role='status' className='text-sm text-text-secondary'>{t('workerPlatform.aiWorking')}</p>}
        {generationError && <p role='alert' className='text-sm text-text-error'>{workerLabel(t,generationError)}</p>}
        {draftSource && <div className='flex flex-col gap-2 rounded-md border border-border-primary bg-fill-content p-3'>
          {draft && <p className='text-sm font-medium text-text-primary'>{t('workerPlatform.generatedDraftReady', { name:draft.manifest.name })}</p>}
          <p className='text-xs text-text-secondary'>{t(panel ? 'workerRecovery.ready' : 'workerPlatform.generationNotice')}</p>
        </div>}
        {invalidDraft && <p role='alert' className='text-sm text-text-error'>{t('workerPlatform.generatedCodeInvalid')}</p>}
      </section>}
      {loadingDefinitions && <p role='status' className='text-sm text-text-secondary'>{t('workerPlatform.loadingDefinitions')}</p>}
      {definitionsError && <div className='flex flex-wrap items-center justify-between gap-2' role='alert'>
        <p className='text-sm text-text-error'>{t('workerPlatform.definitionsUnavailable')}</p>
        <Button type='button' size='sm' variant='ghost' onClick={retryDefinitions}>{t('workerPlatform.retry')}</Button>
      </div>}
      {!draftSource && !loadingDefinitions && !definitionsError && definitions.length === 0 && <div className='flex flex-col items-start gap-2'>
        <p className='text-sm text-text-secondary'>{t('workerPlatform.noDefinitions')}</p>
      </div>}
      {!draftSource && definitions.length > 0 && <label className='flex flex-col gap-1 text-sm'>
        {t('workerPlatform.component')}
        <select value={selected} onChange={e => choose(e.target.value)} disabled={busy || loadingDefinitions || definitionsError}
          className='min-h-10 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary'>
          <option value=''>{t('workerPlatform.select')}</option>
          {definitions.map(d => <option key={d.id} value={d.id}>{d.manifest.block?.name ?? d.name}</option>)}
        </select>
      </label>}
      {manifest && (Object.keys(manifest.databases ?? {}).length > 0 || Object.keys(manifest.pages ?? {}).length > 0) &&
        <details open={!configurationReady}>
          <summary className='cursor-pointer text-sm text-text-secondary'>{t('workerRecovery.connections')}</summary>
          <div className='mt-2 flex flex-col gap-2'>
      {manifest && Object.entries(manifest.databases ?? {}).map(([name, access]) => <div key={name} className='flex flex-col gap-1 text-sm'>
        <span>{name} · {workerLabel(t,'workerPlatform.' + access)}</span>
          <WorkerResourcePicker workspaceId={workspaceId} type='database' value={bindings[name] ?? ''} disabled={busy || generating || previewing}
          onChange={value => {
            autoPreview.current = true;
            setBindings(previous => ({ ...previous,[name]:value }));
            setProperties(previous => ({ ...previous,[name]:{} }));
          }} />
        {bindings[name] && manifest.properties?.[name] && <WorkerPropertyMapping key={bindings[name]}
          workspaceId={workspaceId} databaseId={bindings[name]} pageId={ownerPageId} properties={manifest.properties[name]}
          value={properties[name] ?? {}} disabled={busy || generating || previewing}
          onChange={mapping => {
            autoPreview.current = true;
            setProperties(previous => JSON.stringify(previous[name] ?? {}) === JSON.stringify(mapping)
              ? previous : { ...previous,[name]:mapping });
          }} />}
      </div>)}
      {manifest && Object.entries(manifest.pages ?? {}).map(([name,access]) => <div key={name} className='flex flex-col gap-1 text-sm'>
        <span>{name} · {workerLabel(t,'workerPlatform.' + access)}</span>
        <WorkerResourcePicker workspaceId={workspaceId} type='page' value={pages[name] ?? ''} disabled={busy || generating || previewing}
          onChange={value => setPages(previous => ({ ...previous,[name]:value }))} />
      </div>)}
          </div>
        </details>}
      {draft && configurationReady && <section className='flex flex-col gap-2 rounded-md border border-border-primary bg-background-primary p-3'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div>
            <h3 className='text-sm font-semibold text-text-primary'>{t('workerPlatform.preview')}</h3>
            <p className='text-xs text-text-secondary'>{t('workerPlatform.previewNotice')}</p>
          </div>
          <Button type='button' variant='outline' disabled={busy || generating || previewing} onClick={() => void previewDraft()}>
            {previewing ? t('workerPlatform.previewingDraft') : t(previewItem ? 'workerPlatform.refreshPreview' : 'workerPlatform.previewDraft')}
          </Button>
        </div>
        {previewError && <p role='alert' className='text-sm text-text-error'>{workerLabel(t,previewError)}</p>}
        {previewFailure && <p role='alert' className='text-xs text-text-error'>
          {previewFailure.code==='worker_denied'
            ? t('workerPlatform.previewAccessDenied',{binding:previewFailure.binding ?? previewFailure.method,
              access:workerLabel(t,`workerPlatform.${previewFailure.requiredAccess ?? 'read'}`)})
            : t('workerPlatform.previewCallFailed',{binding:previewFailure.binding ?? previewFailure.method,
              code:previewFailure.code ?? 'worker_call_failed'})}
        </p>}
        {previewCalls.filter(call=>call.status==='success').map((call,index)=><p key={`${call.binding ?? call.method}-${call.method}-${index}`}
          role='status' className='text-xs text-text-secondary'>
          {call.status==='success' && (call.rows!==undefined
              ? t('workerPlatform.previewRowsRead',{binding:call.binding ?? call.method,rows:call.rows,total:call.total ?? call.rows})
              : call.fields!==undefined
                ? t('workerPlatform.previewFieldsRead',{binding:call.binding ?? call.method,fields:call.fields})
                : t('workerPlatform.previewBindingRead',{binding:call.binding ?? call.method}))}
        </p>)}
        {currentPreview && previewItem && <div className='flex flex-col gap-2'>
          <div className='flex items-center gap-2'>
            <span className='text-xs text-text-secondary'>{t('workerPlatform.previewSize')}</span>
            <Button type='button' size='sm' variant={previewSize === 'desktop' ? 'outline' : 'ghost'}
              aria-pressed={previewSize === 'desktop'} onClick={() => setPreviewSize('desktop')}>
              {t('workerPlatform.desktop')}
            </Button>
            <Button type='button' size='sm' variant={previewSize === 'mobile' ? 'outline' : 'ghost'}
              aria-pressed={previewSize === 'mobile'} onClick={() => setPreviewSize('mobile')}>
              {t('workerPlatform.mobile')}
            </Button>
          </div>
          <div className={`mx-auto min-h-40 w-full overflow-hidden rounded-md border border-border-primary bg-background-primary ${previewSize === 'mobile' ? 'max-w-[390px]' : ''}`}>
            <WorkerFrame workspaceId={workspaceId} instanceId={previewItem.id} kind={kind} targetId={targetId}
              placement={placement} rowId={rowId} preview readOnly onPreviewExpired={() => {
                setPreviewItem(undefined); void previewDraft();
              }} onPreviewCall={onPreviewCall} onRuntimeError={diagnostic => {
                setPreviewItem(undefined);
                void repairDraft(diagnostic,previewSignature).then(ok => { if (!ok) setPreviewError('workerPlatform.generatedBuildFailed'); });
              }} />
          </div>
        </div>}
      </section>}
      {(draft || activeDefinition) && hasConnectedResources && <p className='text-xs text-text-secondary'>{t('workerPlatform.consent')}</p>}
      {submitError && <p role='alert' className='text-sm text-text-error'>{workerLabel(t,submitError)}</p>}
      {!panel && <div className='flex justify-end gap-2'>
        <Button type='button' variant='ghost' disabled={busy || generating || previewing} onClick={onClose}>{t('workerPlatform.cancel')}</Button>
        <Button type='button' disabled={!ready || busy || generating || previewing || invalidDraft} onClick={() => void submit()}>
          {busy ? t('workerPlatform.adding') : draft ? t('workerPlatform.publishAndAdd') : t('workerPlatform.add')}
        </Button>
      </div>}
      {panel && ready && <div className='flex flex-wrap gap-2'>
        {confirmation === 'publish' ? <>
          <p className='w-full text-sm text-text-secondary'>{t(hasConnectedResources ? 'workerPlatform.consent' : panel ? 'workerRecovery.ready' : 'workerPlatform.generationNotice')}</p>
          <Button type='button' disabled={busy || generating || previewing || Boolean(buildPrompt.trim() || excluded.trim())}
            onClick={() => { setConfirmation(null); void submit(); }}>{t('button.confirm')}</Button>
          <Button type='button' variant='ghost' onClick={() => setConfirmation(null)}>{t('workerPlatform.cancel')}</Button>
        </> : <Button type='button' disabled={busy || generating || previewing || invalidDraft || Boolean(buildPrompt.trim() || excluded.trim())}
          onClick={() => setConfirmation('publish')}>{t(editingView ? 'workerPlatform.publish' :
            draft ? 'workerPlatform.publishAndAdd' : 'workerPlatform.add')}</Button>}
      </div>}
    </>;

  if (panel) {
    const requestClose = () => {
      if (busy) return;
      if (buildPrompt || excluded) setConfirmation('close');
      else onClose();
    };

    return <ChatSidePanel testId='custom-block-builder' label={workerLabel(t,'workerPlatform.' + kind)} direction={i18n?.dir?.() ?? 'ltr'} elevated={elevated}>
      <div dir={i18n?.dir?.() ?? 'ltr'} className='flex h-full min-h-0 flex-col'
        onKeyDown={event => {
          if (event.key === 'Escape' && !event.defaultPrevented &&
            !(event.target instanceof HTMLElement && ['SELECT','CHATGPT-MODEL-SELECTOR'].includes(event.target.tagName))) {
            event.stopPropagation();
            if (confirmation) setConfirmation(null);
            else requestClose();
          }
        }}>
        <ChatPanelHeader>
          <div className='flex min-w-0 items-center gap-2'>
            <ChatPanelMark />
            <h2 className='truncate text-base font-medium'>{workerLabel(t,'workerPlatform.' + kind)}</h2>
          </div>
          <div className='flex items-center gap-1'>
            {!editingView && (draftSource || selected || turns.length > 0) && <Button type='button' variant='ghost' size='sm'
              disabled={busy || generating || previewing || Boolean(publishedDraft)} onClick={() => setConfirmation('reset')}>
              {t('workerPlatform.startOver')}
            </Button>}
            <Button type='button' variant='ghost' size='icon' disabled={busy}
              aria-label={t('button.close')} onClick={requestClose}><X size={20} /></Button>
          </div>
        </ChatPanelHeader>
        {(confirmation === 'close' || confirmation === 'reset') && <div role='alert' className='flex flex-wrap gap-2 border-b border-border-primary p-3'>
          <p className='w-full text-sm'>{t(confirmation === 'close' ? 'workerPlatform.blockBuilderCloseNotice' :
            kind === 'customView' ? 'workerPlatform.viewBuilderResetNotice' : 'workerPlatform.blockBuilderResetNotice')}</p>
          <Button type='button' onClick={() => { if (confirmation === 'close') onClose(); else { startOver(); setConfirmation(null); } }}>
            {t('button.confirm')}
          </Button>
          <Button type='button' variant='ghost' onClick={() => setConfirmation(null)}>{t('workerPlatform.cancel')}</Button>
        </div>}
        {seedState === 'loading' && <p role='status' className='text-sm text-text-secondary'>{t('workerPlatform.loading')}</p>}
        {seedState === 'error' && <p role='alert' className='text-sm text-text-error'>{t('workerPlatform.componentUnavailable')}</p>}
        {seedState === 'ready' && ownerPageId && (kind === 'customBlock' || kind === 'customView') && <div className='flex min-h-0 flex-1 flex-col'>
          <Suspense fallback={<p role='status'>{t('workerPlatform.loading')}</p>}>
            <ComponentBuilderChat key={chatSession} workspace={workspaceId} initialChatId={initialChatId}
              conversationKey={ownerPageId + ':' + (builderKey ?? targetId)} reset={chatSession > 0} builder={{pageId:ownerPageId,kind,
              placement:placement === 'row' ? 'row' : kind === 'customView' ? 'view' : 'block',
              databaseId:kind === 'customView' ? targetId : undefined, targetKey:builderKey ?? targetId,
              result:draftSource ? content : undefined,
              package:draft, onPackage:applyGeneratedDraft,onModelChange:setModel,restoreLatest:true, intro:t(kind === 'customView' ? 'workerPlatform.viewBuilderIntro' : 'workerPlatform.blockBuilderIntro')}} />
          </Suspense>
        </div>}
        {seedState === 'ready' && ownerPageId && (kind === 'customBlock' || kind === 'customView') && <ComponentDraftSettings
          key={ownerPageId + ':' + (builderKey ?? targetId)} workspace={workspaceId} pageId={ownerPageId} targetKey={builderKey ?? targetId}
          snapshot={draft ? {source:draftSource,bindings,pages,properties,model} : undefined}
          files={draft?.files} entry={draft?.manifest.entry} disabled={busy || generating || previewing || Boolean(publishedDraft)}
          onRestore={(saved:ComponentSnapshot) => {
            if (!generatedPackage(safeJsonParse(saved.source),kind,placement)) return;
            restoredMappings.current=true;previousMappingSignature.current='';
            setDraftSource(saved.source);setBindings(saved.bindings ?? {});setPages(saved.pages ?? {});
            setProperties(saved.properties ?? {});setPreviewItem(undefined);setPublishedDraft(undefined);
          }} />}
        {!draftSource && <div ref={panelContent} className='min-h-0 max-h-[45%] shrink-0 overflow-y-auto border-t border-border-primary p-3'>
          {selected ? content : <details>
            <summary className='cursor-pointer text-sm text-text-action'>{t('customPageChat.chooseExisting')}</summary>
            {content}
          </details>}
        </div>}
      </div>
    </ChatSidePanel>;
  }

  return <Dialog open={open} onOpenChange={value => { if (!value && !busy && !generating && !previewing) onClose(); }}>
    <DialogContent className='max-h-[85dvh] overflow-y-auto'>
      <DialogTitle>{workerLabel(t,libraryOnly ? 'workerPlatform.choose' : 'workerPlatform.' + kind)}</DialogTitle>
      <DialogDescription>{t(libraryOnly ? 'workerPlatform.consent' : 'workerPlatform.chooseOrCreate')}</DialogDescription>
      {content}
    </DialogContent>
  </Dialog>;
}
