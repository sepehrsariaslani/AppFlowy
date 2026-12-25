import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

import { AgentError, agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

import { WorkerFrame, type WorkerKind, type WorkerPlacement } from './WorkerFrame';
import { confirmWorkerProfilePreview, workerLabel } from './worker-frame';

const labels = [
  'studio','studioNotice','newWorker','kind','database','sync','tool','webhook','oauth','pacer','customBlock','customView',
  'customPage','component','package','publish','share','reload','version','rollback','run','bindings','input','interval','schedule',
  'jobConsent','webhookJob','connections','secretName','secretValue','saveSecret','provider','connect','continue',
  'disconnect','runs','jobs','jobId','pause','resume','saved','unavailable','managed','provision','attach','syncStatus','syncRecover','maintenance','secrets','deleteSecret',
  'preview','previewTarget','previewSize','desktop','mobile','generate','generationPrompt','model','generationNotice',
  'placement','block','view','page','row','database','searchResource','configuration','select','noResources',
  'examples','loadExample','movieCarousel','diaryBook','imageMap','replaceDraftNotice',
  'loadingDefinitions','rateLimited','retryAfter','shareSource','shareSourceNotice','shareComponentNotice','aiConnectionRequired','aiReconnectRequired','aiModelsEmpty',
  'aiModelsUnavailable','aiModelsLoading','manageAIAccount','aiBudgetExhausted','usingAIAccount','retry','cancel','editorTab','executionTab','discardDraftNotice','workerName',
  'settingsSectionDescription','executionSectionDescription','connectionsSectionDescription',
] as const;
const studioErrorCodes = ['chatgpt_disconnected','provider_reconnect','model_unavailable','budget_exhausted','access_denied',
  'worker_creation_denied','webhook_secret_missing','worker_tool_input_invalid','worker_tool_output_invalid','worker_rate_limited',
  'worker_runner_unavailable','worker_build_failed'] as const;
const adminLabels = [
  'title','description','definitions','runs','calls','byType','byStatus','shared','jobs','privateWorker','webhook','schedule',
  'nextRun','blocked','release','noJobs','previous','next','pauseTitle','pauseNotice','releaseTitle','releaseNotice',
  'confirm','actionError','loadError','accessDenied',
  'policyTitle','policyEnabled','policyDisabled','enableWorkers','disableWorkers','enableTitle','disableTitle','enableNotice','disableNotice',
] as const;
const creationLabels = [
  'title','description','restrict','allMembers','selectedMembers','search','noMembers','save','confirmTitle','confirmNotice',
  'conflict','loadError','denied','actionError','ownerAlways',
] as const;
const pageActionLabels = {
  databasePageTitle:'databasePages',databasePageRead:'databasePageRead',databasePageWrite:'databasePageWrite',
  databasePageReadNotice:'databasePageReadNotice',databasePageWriteNotice:'databasePageWriteNotice',
  pageActionTitle:'title',pageActionInsert:'insert',pageActionArchive:'archive',
  pageActionInsertNotice:'insertNotice',pageActionArchiveNotice:'archiveNotice',
  pageActionMetadata:'metadata',pageActionMetadataNotice:'metadataNotice',
  pageActionDescendants:'descendants',pageActionEditDescendants:'editDescendants',
  pageActionDescendantsNotice:'descendantsNotice',pageActionEditDescendantsNotice:'editDescendantsNotice',
} as const;
const projectLabels = [
  'blockSettings','blockEnable','blockName','blockDescription','blockIcon','blockSlashCommand','blockSlashHelp',
  "managedSettings","managedSettingsNotice","managedOperationNotice","managedMode","managedMode_managed",
  "managedMode_attached","managedTitle","managedPrimary","managedFields","managedFieldName",
  "managedSchemaNotice","managedRemoveFieldNotice","managedRemoveNotice","managedBindingInUse","managedAddDatabase",
  "managedAddField","managedOption","managedConvertEmpty","managedSinglePerson","managedTarget","managedTwoWay",
  "managedRemoveEmpty","managedRemoveNotice","managedBackups","managedRestoreNotice","managedReviewRestore","managedRestore",
  "managedRemoveField","managedBackupFieldData","managedBackupFieldDataNotice","managedBackupRows","managedRemoveDataNotice",
  "managedRelatedName","managedDefaultName","managedDefaultId","managedType_title","managedType_text",
  "managedType_number","managedType_date","managedType_checkbox","managedType_url","managedType_select",
  "managedType_multi_select","managedType_person","managedType_relation","managedStatus_none",
  "managedStatus_pending","managedStatus_uncertain","managedStatus_migrating","managedStatus_ready","managedStatus_unconfigured",
  "managedStatus_detached","managedParent","managedDatabaseId","managedViewId","managedAttachNotice",
  "managedRenameTo","managedNoRename","managedReview","managedPlan","managedNoChanges",
  "managedAdopt","managedApply","managedRecover","managedDetach","managedConfirm",
  "managedDetachNotice","managedRecoverNotice","managedApplyNotice","managedActionError","managedConflict_binding_type_changed",
  "managedConflict_primary_key_changed","managedConflict_field_changed","managedConflict_primary_field_missing","managedConflict_field_type_changed","managedConflict_field_removed",
  "managedConvertField","managedBackupTypeData","managedBackupTypeNotice","managedReviewTypeRestore","managedRestoreType","managedRestoreTypeNotice","managedConversionPending",
  "managedConflict_field_not_empty","managedConflict_field_type_limit","managedConflict_field_data_limit","managedConflict_field_type_dependency",
  "managedConflict_field_conversion_unsupported","managedConflict_field_conversion_value","managedConflict_field_conversion_separate",
  "managedConflict_field_conversion_number","managedConflict_field_conversion_checkbox",
  "managedConflict_field_conversion_select","managedConflict_field_conversion_date","managedConflict_field_conversion_requires_backup",
  "managedConflict_unmanaged_field","managedConflict_target_unavailable","managedConflict_relation_target_changed","managedConflict_person_setting_changed","managedConflict_options_invalid",
  "managedConflict_option_removed","managedConflict_option_changed","provision","attach","loading",
  "retry","confirm",
  'draftTools','hideSource','secretReferences',
  'cancel','editSetting','saveSetting','oauthProvidersTitle','oauthProvidersNotice','oauthAuthorizationUrl',
  'oauthTokenUrl','oauthClientIdSecret','oauthClientSecret','oauthScopes','oauthResourceOrigins','oauthOriginsEmpty',
  'oauthAuthorizationParams','oauthExpiry','oauthAddProvider','oauthRemoveNotice','oauthRemoveOriginNotice','oauthSharedNotice',
  'oauthConnections','oauthNoConnections','oauthConnectionError','oauthDisconnectNotice',
  'scopedSecretTitle','scopedSecretNotice','scopedSecretScope','scopedSecretEmpty','scopedSecretLegacy',
  'scopedSecretMigrate','scopedSecretMigrateNotice','scopedSecretDeleteNotice','scopedSecretNoNames',
  'scopedSecretError','scopedSecretSaved',
  'publishCredentials','publishCredentialsNotice','publishProjectId','publishCredentialError','publishTokenNotice','publishToken',
  'publishTokenCopy','publishTokenDismiss','publishTokenCopyError','publishCredentialName','publishCredentialExpiry',
  'publishDays1','publishDays7','publishDays30','publishCredentialCreate','publishCredentialCreateNotice',
  'publishCredentialsEmpty','publishCredentialRevoked','publishCredentialExpired','publishCredentialExpires',
  'publishCredentialRevoke','publishCredentialRevokeNotice','publishAudit','publishAuditEmpty',
  'publishChannelCi','publishChannelSession','publishActor',
  'workerPublicationHistory','workerPublicationNotice','workerPublicationError','workerPublicationEmpty',
  'workerPublicationPublish','workerPublicationRestore','workerPublicationPrevious','workerPublicationActor',
  'workerRestoreNotice','workerRestoreError','workerRestoreSuccess',
  'workerRunnerUnavailable','workerBuildFailed',
  'publicationLoadMore','publicationMoreError',
  'publishAuditRestore','publishAuditRestoreNotice','publishAuditRestoreError','publishAuditRestored',
  'publishAuditActionPublish','publishAuditActionRestore','publishAuditActionUnknown',
  'newProject','project','capability','projectNotice','projectListError','projectConflict','entryFile',
  'removeCapability','removeNotice','capabilityKey','renameCapability','renameCapabilityNotice',
  'retireCapability','retireCapabilityNotice','undoRetirement','newCapabilityKind','addCapability','invalidEdit',
  'reactivateCapability','reactivateCapabilityNotice',
  'secretAccessTitle','secretAccessNotice','secretAccessNoMembers','secretAccessError',
  'sourceFile','sourceCode','newFile','addFile','visualEditor','advancedEditor',
  'showSettings','hideSettings','kindNotice','accessLevel','read','write','removeSetting','bindingName','addSetting',
  'settingName','origin','rateLimits','selectSetting','intervalMs','properties','propertyKey','propertyName','propertyType',
  'pageBindings','placements','rowAccess','origins','allowReplace',
  'workerUsers','workerUserScope','workerUserScope_none','workerUserScope_viewer','workerUserScope_workspace',
  'workerUserEmail','workerUserEmailNotice','workerNavigationOrigins','workerNavigationHelp',
  'removeBindingNotice','removeOriginNotice',
  'syncSettings','syncMode','syncMode_legacy','syncMode_incremental','syncMode_replace','syncNeedsWrite',
  'syncReplaceNotice','syncAllowDelete','syncDeleteNotice','syncAllowPageContent','syncPageContentNotice','syncGroup','syncSetGroup','syncGroupNotice','syncGroupHelp','syncContractNotice','syncCycles','syncReset','syncResetNotice','syncPreview',
  'memberAccess','memberAccessNotice','memberLoading','memberLoadError','memberSearch','memberAdd','memberEmpty',
  'memberEmptyGrants','memberLevel','memberConnect','memberManage','memberSource','memberRemove','memberSave',
  'memberReload','memberDiscard','memberConfirm','memberConfirmNotice','memberCancel','memberConflict','memberSaveError',
  'openConnection','sourceView','connectionNotice',
  'syncNoCycles','syncPhase_idle','syncPhase_pages','syncPhase_sweep','syncPhase_unknown','syncPages','syncVersion','syncUpdated',
  'webhookSettings','webhookManaged','webhookLegacyNotice','webhookRate','webhookRetrySafe','webhookRetryNotice',
  'webhookSigned','webhookHeader','webhookSecret','webhookPrefix','webhookNoPrefix','webhookSecretNotice','webhookSecretMissing',
  'webhookPayloadNotice','webhookRemoveSecretNotice','webhookUrl','webhookUrlNotice','webhookDeliveries',
  'webhookDedupe','webhookDedupeHeader','webhookDedupeNotice',
  'webhookCustomVerify','webhookCustomVerifyNotice','webhookReplaceVerifyNotice','webhookVerifyDisableNotice',
  'webhookRemoveVerifySecretNotice','webhookVerification','webhookVerificationEnabled','webhookVerificationDisabled',
  'webhookVerificationBlocked','webhookVerificationToggle','webhookVerificationToggleNotice','webhookVerificationFailures',
  'webhookVerificationReset','webhookVerificationResetNotice',
  'toolSettings','toolExpose','toolRemoveNotice','toolTitle','toolDescription','toolReadOnly','toolReadOnlyNotice',
  'toolSchemaNotice','toolInputSchema','toolOutputEnabled','toolOutputSchema','toolSchemaInvalid',
  'toolInputInvalid','toolOutputInvalid',
  'toolInputFields','toolVisualSchema','toolJsonSchema','toolFieldType','toolType_string','toolType_number','toolType_integer',
  'toolType_boolean','toolFieldDescription','toolFieldRequired','toolFieldNullable','toolFieldName','toolAddField',
  'toolMinimum','toolMaximum','toolFormat','toolNoRestriction','toolChoices','toolChoice','toolAddChoice','toolRestrictions','toolReference','toolUseReference','toolAlternatives','toolAddAlternative','toolDefinitions','toolAddDefinition','toolFormat_email','toolFormat_uuid','toolFormat_date','toolFormat_time','toolFormat_date-time','toolFormat_uri','toolFormat_hostname','toolFormat_ipv4','toolFormat_ipv6','toolFormat_duration',
  'toolType_object','toolType_array','toolType_null','toolSchemaPreserved','toolReplaceSchema','toolReplaceSchemaNotice','toolArrayItems','valueItem','valueAddItem','valueDepthNotice','valueType_object','valueType_array','valueType_string','valueType_number','valueType_boolean','valueType_null','oauthParamValue','oauthAddParam',
  'webhookNoDeliveries','webhookDeliveryError','webhookAttempts','webhookRetry',
  'webhookStatus_pending','webhookStatus_running','webhookStatus_completed','webhookStatus_failed',
  'webhookStatus_uncertain','webhookStatus_unknown',
] as const;
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const id = (value: unknown) => {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new Error();
  return value;
};

const name = (value: unknown) => {
  if (typeof value !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(value)) throw new Error();
  return value;
};

const publicationQuery = (before: unknown, paged=false) => {
  if (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d{0,18}$/.test(before))) throw new Error();
  if (paged) return '?page=1' + (before === undefined ? '' : '&before=' + before);
  return before === undefined ? '' : '?before=' + before;
};

function boundedRequest<T>(request: (signal: AbortSignal) => Promise<T>, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new AgentError('model_unavailable'));
    }, timeoutMs);
  });

  return Promise.race([request(controller.signal), timeout]).finally(() => clearTimeout(timer));
}

async function optionalAccountName(workspace: string) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const request = agentApi<{activeChatgptId:string|null;connections:Array<{id:string;data:{name:string}}> }>(
    workspace,'status','GET',undefined,controller.signal
  ).then(status => status.connections.find(item => item.id === status.activeChatgptId)?.data.name)
    .catch(() => undefined);
  const timeout = new Promise<undefined>(resolve => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(undefined);
    },1500);
  });

  return Promise.race([request,timeout]).finally(() => clearTimeout(timer));
}

async function studioRequest(workspace: string, operation: string, value: unknown) {
  const v = record(value) ? value : {};
  const call = (path: string, method='GET', body?: unknown) => agentApi(workspace, 'workers/' + path, method, body);

  switch (operation) {
    case 'list': return call('definitions');
    case 'projectList': return call('projects');
    case 'projectGet': return call('projects/' + id(v.id));
    case 'workerPublicationHistory': return call('definitions/' + id(v.id) + '/publications' + publicationQuery(v.before,true));
    case 'projectPublishCredentials': return call('projects/' + id(v.id) + '/publish-credentials' + publicationQuery(v.before));
    case 'projectCreatePublishCredential': return call('projects/' + id(v.id) + '/publish-credentials','POST',{
      name:v.name,days:v.days,confirm:v.confirm===true,
    });
    case 'projectRevokePublishCredential': return call('projects/' + id(v.id) + '/publish-credentials/' + id(v.credentialId),
      'DELETE',{confirm:v.confirm===true});
    case 'projectDeploy': return v.id
      ? call('projects/' + id(v.id),'PUT',{ ...(record(v.package) ? v.package : {}),
        expectedVersion:v.expectedVersion,idempotencyKey:id(v.idempotencyKey),
        ...(record(v.capabilityRenames) ? {capabilityRenames:v.capabilityRenames} : {}),
        ...(Array.isArray(v.retireCapabilities) ? {retireCapabilities:v.retireCapabilities,confirmRetirement:v.confirmRetirement===true} : {}),
        ...(Array.isArray(v.reactivateCapabilities) ? {reactivateCapabilities:v.reactivateCapabilities,confirmReactivation:v.confirmReactivation===true} : {}) })
      : call('projects','POST',{ ...(record(v.package) ? v.package : {}),idempotencyKey:id(v.idempotencyKey) });
    case 'projectRestore': return call('projects/' + id(v.id) + '/restore','POST',{
      version:v.version,expectedVersion:v.expectedVersion,idempotencyKey:id(v.idempotencyKey),
    });
    case 'models': {
      const [models,accountName] = await Promise.all([
        boundedRequest(signal => agentApi<{id:string;name:string}[]>(workspace,'models','GET',undefined,signal),30000),
        optionalAccountName(workspace),
      ]);

      return { models, accountName };
    }

    case 'examples': return call('examples');
    case 'example': {
      if (typeof v.name !== 'string' || !['movie-carousel','diary-book','image-map'].includes(v.name)) throw new Error();
      return call('examples/' + v.name);
    }

    case 'generate': return agentApi(workspace,'worker-generation','POST',{model:v.model,prompt:v.prompt});
    case 'catalog': return call('catalog','POST',{type:v.type,query:v.query});
    case 'catalogRows': return call('catalog/rows','POST',{databaseId:v.databaseId,query:v.query});
    case 'fields': return call('catalog/database/' + id(v.id));
    case 'preview': return call('previews','POST',v);
    case 'get': return call('definitions/' + id(v.id));
    case 'secretAccessGet':
    case 'secretAccessSet': {
      if (!Number.isSafeInteger(v.version) || Number(v.version)<1 || Number(v.version)>2147483647) throw new Error();
      const path='definitions/' + id(v.id) + '/secret-access/' + String(v.version);
      return operation==='secretAccessGet' ? call(path) : call(path,'POST',{
        revision:v.revision,users:v.users,confirm:v.confirm===true,
      });
    }
    case 'deploy': return v.id ? call('definitions/' + id(v.id),'PUT',{ ...(record(v.package) ? v.package : {}), expectedVersion:v.expectedVersion })
      : call('definitions','POST',v.package);
    case 'share': return call('definitions/' + id(v.id) + '/share','POST',{ shared:v.shared });
    case 'memberAccessGet':
    case 'memberAccessSet': {
      if (v.type !== 'worker' && v.type !== 'project') throw new Error();
      const path=(v.type==='worker' ? 'definitions/' : 'projects/') + id(v.id) + '/members';

      return operation==='memberAccessGet' ? call(path) : call(path,'POST',v);
    }

    case 'shareSource': return call('definitions/' + id(v.id) + '/share-source','POST',{ shared:v.shared });
    case 'rollback': return call('definitions/' + id(v.id) + '/rollback','POST',{ version:v.version,expectedVersion:v.expectedVersion,
      ...(v.idempotencyKey===undefined ? {} : {idempotencyKey:id(v.idempotencyKey)}) });
    case 'run': return call('run/' + id(v.id),'POST',{ version:v.version,bindings:v.bindings,input:v.input });
    case 'runs': return call('runs');
    case 'jobs': return call('jobs');
    case 'jobCreate': return call('jobs','POST',v);
    case 'jobToggle': return call('jobs/' + id(v.id),'POST',{ enabled:v.enabled,consent:v.consent });
    case 'webhookDeliveries': return call('webhook-deliveries/' + id(v.jobId));
    case 'webhookVerificationGet': return call('webhook-deliveries/' + id(v.jobId) + '/verification');
    case 'webhookVerificationSet': return call('webhook-deliveries/' + id(v.jobId) + '/verification',
      'POST',{enabled:v.enabled,confirm:v.confirm===true});
    case 'webhookRetry': return call('webhook-deliveries/' + id(v.jobId) + '/' + id(v.deliveryId) + '/retry',
      'POST',{confirm:v.confirm===true});
    case 'adminSummary': return call('workspace-admin');
    case 'adminJobs': return call('workspace-admin/jobs' + (v.before === undefined ? '' : '?before=' + id(v.before)));
    case 'adminPolicy': {
      if (typeof v.enabled !== 'boolean') throw new Error();
      return call('workspace-admin/policy','POST',{ enabled:v.enabled,confirm:true });
    }

    case 'adminCreation': return call('workspace-admin/creation-access');
    case 'adminCreationSet': return call('workspace-admin/creation-access','POST',v);

    case 'adminChange': {
      if (v.action !== 'pause' && v.action !== 'release') throw new Error();
      return call('workspace-admin/jobs/' + id(v.id) + '/' + v.action,'POST',{ confirm:true });
    }

    case 'secretSet': return call('secrets/' + name(v.name),'PUT',{ value:v.value });
    case 'scopeSecretList':
    case 'scopeSecretSet':
    case 'scopeSecretDelete':
    case 'scopeSecretMigrate': {
      if (v.kind!=='worker' && v.kind!=='project') throw new Error();
      const path='secret-scopes/'+v.kind+'/'+id(v.id);

      if (operation==='scopeSecretList') return call(path);
      if (operation==='scopeSecretMigrate') return call(path+'/migrate','POST',{confirm:v.confirm===true});
      return operation==='scopeSecretSet' ? call(path+'/'+name(v.name),'PUT',{value:v.value})
        : call(path+'/'+name(v.name),'DELETE',{});
    }

    case 'managedStatus': return call('managed/' + id(v.id) + '/status');
    case 'provision': return call('managed/' + id(v.id) + '/provision','POST',v.data);
    case 'attach': return call('managed/' + id(v.id) + '/attach','POST',v.data);
    case 'managedAction': {
      if (!['plan','migrate','detach','recover','restore-plan','restore'].includes(String(v.action))) throw new Error();
      return call('managed/' + id(v.id) + '/' + String(v.action),'POST',v.data);
    }

    case 'syncStatus': return call('sync/' + id(v.id) + '/status');
    case 'syncCycles': return call('sync/' + id(v.id) + '/cycles');
    case 'syncPreview': return call('sync/' + id(v.id) + '/preview','POST',{version:v.version,bindings:v.bindings,input:v.input});
    case 'syncReset': return call('sync/' + id(v.id) + '/reset','POST',v.data);
    case 'syncRecover': return call('sync/' + id(v.id) + '/recover','POST',v.data);
    case 'secretList': return call('secrets');
    case 'secretDelete': return call('secrets/' + name(v.name),'DELETE',{});
    case 'oauthList': return call('oauth/connections' + (v.workerId ? '?workerId=' + id(v.workerId) : ''));
    case 'oauthConnect': return call('oauth/connect/' + name(v.provider),'POST',
      v.workerId ? {workerId:id(v.workerId)} : {});
    case 'oauthDisconnect': return call('oauth/disconnect/' + name(v.provider),'POST',
      v.workerId ? {workerId:id(v.workerId)} : {});
    default: throw new Error();
  }
}

export function WorkerStudioSurface({ workspaceId, onManageAI, workerId, workspaceAdmin = false, embedded = false, visible = true, onDirtyChange }: {
  workspaceId: string; onManageAI: () => void; workerId?: string; workspaceAdmin?: boolean; embedded?: boolean; visible?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const latest = useRef({ t, language:i18n.language, onManageAI, onDirtyChange, visible });

  latest.current = { t, language:i18n.language, onManageAI, onDirtyChange, visible };
  const [preview,setPreview] = useState<{ id: string; targetId: string; placement: WorkerPlacement; kind: WorkerKind; rowId?: string }>();
  const [mobile,setMobile] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const sendInit = useRef<() => void>(() => undefined);

  useEffect(() => {
    let active = true;
    const init = () => frame.current?.contentWindow?.postMessage({
      type:'worker-studio-init', language:latest.current.language.startsWith('fa') ? 'fa' : 'en',
      workerId, workspaceAdmin, workspaceSettings:embedded, workspaceVisible:latest.current.visible,
      mode:document.documentElement.getAttribute('data-dark-mode') === 'true' ? 'dark' : 'light',
      labels:Object.fromEntries(labels.map(key => [key,workerLabel(latest.current.t,'workerPlatform.' + key)])),
      adminLabels:{
        ...Object.fromEntries(adminLabels.map(key => [key, workerLabel(latest.current.t,'workerAdmin.' + key)])),
        ...Object.fromEntries(['running','completed','uncertain','rate_limited','unknown','worker','status'].map(key => [key, workerLabel(latest.current.t,'workerHistory.' + key)])),
        ...Object.fromEntries(['active','paused','jobError','manage'].map(key => [key, workerLabel(latest.current.t,'workerSettings.' + key)])),
      },
      creationLabels:Object.fromEntries(creationLabels.map(key => [key, workerLabel(latest.current.t,'workerCreation.' + key)])),
      projectLabels:{...Object.fromEntries(projectLabels.map(key => [key, workerLabel(latest.current.t,'workerProjects.' + key)])),
        ...Object.fromEntries(Object.entries(pageActionLabels).map(([key,label])=>[key,workerLabel(latest.current.t,'workerPageActions.'+label)]))},
    },location.origin);
    const receive = (event: MessageEvent<unknown>) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== location.origin || !record(event.data)) return;
      const data = event.data;

      if (data.type === 'worker-studio-ready') { init(); return; }

      if (data.type === 'worker-studio-dirty' && typeof data.dirty === 'boolean') {
        latest.current.onDirtyChange?.(data.dirty);
        return;
      }

      if (data.type !== 'worker-studio-request' || typeof data.id !== 'string' || typeof data.operation !== 'string') return;
      const target = frame.current?.contentWindow;

      if (data.operation === 'manageAI') {
        target?.postMessage({ type:'worker-studio-response',id:data.id,result:true },location.origin);
        queueMicrotask(() => latest.current.onManageAI());
        return;
      }

      let value=data.value;
      if (data.operation==='preview' && record(value) && record(value.package) && record(value.package.manifest)) {
        const users=value.package.manifest.users;
        if (!confirmWorkerProfilePreview(users,key=>workerLabel(latest.current.t,key))) {
          target?.postMessage({type:'worker-studio-response',id:data.id,error:'unavailable'},location.origin);
          return;
        }
        value={...value,confirmUsers:!!users};
      }

      void studioRequest(workspaceId,data.operation,value).then(
        result => {
          if (!active) return;
          if (data.operation === 'preview' && record(data.value) && record(result)) {
            const v = data.value;

            if (typeof result.id === 'string' && typeof v.targetId === 'string' &&
                ['block','view','page','row'].includes(String(v.placement)) &&
                record(v.package) && record(v.package.manifest) &&
                ['customBlock','customView','customPage'].includes(String(v.package.manifest.kind))) {
              setPreview({ id:result.id,targetId:v.targetId,placement:v.placement as WorkerPlacement,
                kind:v.package.manifest.kind as WorkerKind,rowId:typeof v.rowId === 'string' ? v.rowId : undefined });
            }
          }

          target?.postMessage({ type:'worker-studio-response',id:data.id,result },location.origin);
        },
        error => {
          if (!active) return;
          const code = error instanceof AgentError && (studioErrorCodes.includes(error.code as typeof studioErrorCodes[number]) ||
            error.code === 'worker_conflict')
            ? error.code : 'unavailable';

          target?.postMessage({ type:'worker-studio-response',id:data.id,error:code,
            ...(error instanceof AgentError && error.retryAfterSeconds ? {retryAfterSeconds:error.retryAfterSeconds} : {}) },location.origin);
        }
      );
    };

    sendInit.current = init;
    const observer = new MutationObserver(init);

    observer.observe(document.documentElement, { attributes:true, attributeFilter:['data-dark-mode','class','style'] });
    const currentFrame = frame.current;

    currentFrame?.addEventListener('load', init);
    addEventListener('message',receive);
    init();
    return () => {
      active = false;
      observer.disconnect();
      currentFrame?.removeEventListener('load', init);
      removeEventListener('message',receive);
    };
  }, [workspaceId,workerId,workspaceAdmin,embedded]);

  useEffect(() => { sendInit.current(); }, [i18n.language, visible]);

  return <div className='flex h-full min-h-0 flex-1 flex-col overflow-hidden'>
    <iframe ref={frame} title={t('workerPlatform.studio')} src='/worker-studio/index.html'
      className={preview ? 'min-h-[35%] w-full flex-1 border-0' : 'min-h-0 w-full flex-1 border-0'} />
    {preview && <section className='flex max-h-[55%] flex-col gap-2 overflow-y-auto rounded-md border border-border-primary p-2'>
      <div className='flex flex-wrap items-center gap-2'>
        <h3 className='text-sm font-medium text-text-primary'>{t('workerPlatform.preview')}</h3>
        <Button type='button' size='sm' variant={mobile ? 'ghost' : 'outline'} onClick={() => setMobile(false)}>{t('workerPlatform.desktop')}</Button>
        <Button type='button' size='sm' variant={mobile ? 'outline' : 'ghost'} onClick={() => setMobile(true)}>{t('workerPlatform.mobile')}</Button>
        <Button type='button' size='sm' variant='ghost' onClick={() => setPreview(undefined)}>{t('workerPlatform.cancel')}</Button>
      </div>
      <div className={mobile ? 'mx-auto w-full max-w-[390px]' : 'w-full'}>
        <WorkerFrame workspaceId={workspaceId} instanceId={preview.id} kind={preview.kind} targetId={preview.targetId}
          placement={preview.placement} rowId={preview.rowId} preview readOnly />
      </div>
    </section>}
  </div>;
}

export function WorkerStudioDialog({ workspaceId, onManageAI }: { workspaceId: string; onManageAI: () => void }) {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const requestedWorker = searchParams.get('workerId');
  const workerId = requestedWorker && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedWorker)
    ? requestedWorker : undefined;
  const workspaceAdmin = searchParams.get('workerAdmin') === '1';
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (searchParams.get('workerStudio') === '1') setOpen(true);
  }, [searchParams]);

  return <>
    <Button type='button' variant='outline' size='sm' onClick={() => setOpen(true)}>{t('workerPlatform.studio')}</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className='max-h-[94dvh] max-w-[min(96vw,72rem)] overflow-y-auto p-3'>
        <DialogTitle>{t('workerPlatform.studio')}</DialogTitle>
        <DialogDescription className='sr-only'>{t('workerPlatform.studioNotice')}</DialogDescription>
        {open && <div className='flex h-[75dvh] min-h-0'>
          <WorkerStudioSurface workspaceId={workspaceId} onManageAI={onManageAI} workerId={workerId} workspaceAdmin={workspaceAdmin} />
        </div>}
      </DialogContent>
    </Dialog>
  </>;
}
