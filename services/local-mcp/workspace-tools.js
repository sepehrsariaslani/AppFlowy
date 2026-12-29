import { listSkills, getSkill, checkSkillCapabilities, listSkillTemplates, getSkillTemplate } from './skill-catalog.js';
import { encodePageIcon, listPageIcons, recolorPageIcon } from './page-icons.js';
import { inspectDatabaseIntegrity, restoreDatabaseView } from './database-integrity.js';
import { rowDetailsTool } from './row-details.js';
import { requireRevision } from './native-revision.js';
import { readStoreCollections, readStoreEntries, readStoreEntry, reserveStoreOperation, updateStoreOperation } from './store.js';
import { normalizeFormulaInput } from './formula-input.js';
import { readNativeFormulaValues } from './native-formula-values.js';
import { parseRecurringStart, publicRecurring, recurringRevision } from './recurring-templates.js';
import { MAX_WATCH_ROWS, MAX_WATCH_RULES, validateAutomationWatchSet } from './automation-watches.js';
import { mutateRowComment, readRowComments } from './native-row-comments.js';
import { documentSearchText, rankLocalSemantic } from './local-semantic.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { isUuid, parseScopes } from './oauth.js';
import { cellKeys, digest, filterSchema, queryGridView, queryRows, readRelationCells, personFilterIds, relationFilterIds, sortSchema, ToolError } from './tool-query.js';
import { appendNativeRowMedia, readNativeMediaItems, applyNativeCells, cloneNativeFieldCell, copyNativeRowCell, exportNativeCells, readNativeGroupIds, readNativeRelationIds, readNativeRow, readNativeRows, readNativeScalarValues, restoreNativeCells, snapshotNativeCells, updateNativeRow } from './native-row.js';
import { appendDocumentBlocks, findNativePageReferences, containsDocumentBlock, deletableNativeBlock, describeNativeBlock, exportSimpleMarkdown, inspectDocumentReplacement, mutateDocumentBlocks, parseSimpleMarkdown, readDocumentVersion, readSimpleDocumentVersion, readNativeDocument, readNativeDocumentBlocks, readNativeRichText, setDocumentRichText, updateDocumentBlock, validateNativeBlocks } from './native-document.js';
import * as Y from 'yjs';
import { describeRowDocument, ensureRowDocument, resolveRowDocument, rowDocumentStatus } from './row-document.js';
import { convertRowFields } from './row-field-conversion.js';
import { parseRowMarkdown } from './row-blocks.js';
import { prepareRowTree, runRowDocumentOperations, validateRowAction } from './row-document-operations.js';
import { executeRowTemplate } from './row-templates.js';
import { addNativeField, changeRowOrders, configureNativeChart, configureNativeDashboard, copyNativeViewConfiguration, deleteNativeSelectOption, deleteNativeSelfRelation, deleteNativeSimpleField, describeNativeFields, describeNativeView, duplicateNativeField, listDeletedRowIds, listNativeRowIds, mergeNativeFieldDescriptors, mutateNativeDatabase, nativeViewCopyFingerprint, newDashboardRow, readNativeChart, readNativeChartNumberColors, setNativeChartNumberColors, readNativeDashboard, readNativeDatabase, readNativeGridQuery, removeNativeLinkedView, renameNativeField, renameNativeView, reorderNativeFields, restoreNativeLinkedView, restoreNativeSimpleField, selectOptionColors, setNativeSelectOptions, setNativeViewFilters, setNativeViewGroup, setNativeViewSorts, setNativeViewVisibility, snapshotNativeLinkedView, switchNativeEmptyField, updateNativeFieldOptions, updateRowOrders, validateNativeChartConfig, writeNativeDashboardFilters, writeNativeDashboardRows } from './native-database.js';
import { formulaDependencies, formulaFunctions, previewFormula, validateFormula } from './formula-validator.js';
import { computeNativeRollup, resolveRollupTarget, rollupCalculations, rollupSelectOptions, validateNativeComputedGraph, validateRollupDisplay } from './native-rollup.js';
import { moveNativeViewRow, setNativeViewFilterTree, setNativeViewLayout, validateNativeViewLayout } from './native-database.js';
import { executePrintTemplateTool, isPrintTemplateTool, printTemplateDefinitions } from './print-templates.js';

const string = (maxLength = 256) => ({ type: 'string', minLength: 1, maxLength });
// Private, request-scoped snapshots for a single recalculation page.
const computedReadSession = Symbol('computedReadSession');
const uuid = { type: 'string', format: 'uuid' };
const fieldId = { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9_-]+$' };
const viewLayout = { type: 'string', enum: ['grid', 'board', 'calendar', 'list', 'gallery', 'feed', 'timeline'] };
const revisionSchema = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const integer = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const key = { type: 'string', minLength: 8, maxLength: 128, pattern: '^[A-Za-z0-9_.:-]+$' };
const write = (properties, required) => object({ ...properties, idempotency_key: key }, [...required, 'idempotency_key']);
const fieldTypes = { text: 0, number: 1, date: 2, select: 3, multi_select: 4, checkbox: 5, url: 6, checklist: 7,
  last_edited_time: 8, created_time: 9, relation: 10, media: 14, person: 15, created_by: 17, last_edited_by: 18 };
const fieldType = { type: 'string', enum: Object.keys(fieldTypes) };
const fieldDefinition = object({ name: string(200), type: fieldType, target_database_id: uuid,
  single_person: { type: 'boolean' } }, ['name', 'type']);
const specs = [];
function define(name, description, inputSchema, scope = 'read', destructive = false) {
  specs.push({ name, description, inputSchema, requiredScope: scope, destructive });
}

define('get_capabilities', 'امکانات واقعی این اتصال و محدودیت‌های آن را برمی‌گرداند.', object({}));

const searchReport=object({
  type:{type:'string',enum:['web','image','video','news']},country:string(3),
  device:{type:'string',enum:['DESKTOP','MOBILE','TABLET']},window:{type:'string',enum:['rolling','fixed']},
  start:string(10),end:string(10),
});
const searchFields=['title','property','clicks','impressions','ctr','position','start','end','searchType','sourceKey','status'];
const searchTable=(pair=false)=>{
  const keys=[...searchFields,...(pair ? ['queryRelation','pageRelation'] : [])];
  return object({databaseId:uuid,fields:object(Object.fromEntries(keys.map(k=>[k,fieldId])),keys)},['databaseId','fields']);
};
define('search_console_list_connections','حساب‌های شخصی Google Search Console را فهرست می‌کند.',object({}));
define('search_console_list_sites','ویژگی‌های قابل دسترسی حساب Google را می‌خواند.',object({connectionId:uuid},['connectionId']));
define('search_console_query','گزارش نهایی عبارت‌ها، صفحه‌ها یا ارتباط آن‌ها را می‌خواند.',object({
  connectionId:uuid,property:string(2048),report:searchReport,kind:{type:'string',enum:['query','page','pair']},
  offset:integer(0,1000000),
},['connectionId','property']));
define('search_console_list_databases','جدول‌های قابل ویرایش برای همگام‌سازی را فهرست می‌کند.',object({}));
define('search_console_get_database','فیلدها و ارتباط‌های جدول مقصد را می‌خواند.',object({databaseId:uuid},['databaseId']));
define('search_console_list_syncs','همگام‌سازی‌های شخصی و آخرین نتیجه آن‌ها را می‌خواند.',object({}));
define('search_console_configure_sync','پس از تأیید، جدول‌های خصوصی می‌سازد یا داده را به جدول‌های مشخص می‌فرستد.',write({
  connectionId:uuid,property:string(2048),report:searchReport,confirm:{type:'boolean'},sharedConfirmed:{type:'boolean'},
  daily:{type:'boolean'},locale:{type:'string',enum:['fa','en']},destination:object({mode:{type:'string',enum:['new','existing']},
    tables:object({query:searchTable(),page:searchTable(),pair:searchTable(true)},['query','page','pair'])},['mode']),
},['connectionId','property','confirm','destination']),'write');
define('search_console_sync_now','با تأیید کاربر یک همگام‌سازی را در صف قرار می‌دهد.',write({
  syncId:uuid,confirm:{type:'boolean'},
},['syncId','confirm']),'write');
define('search_console_set_sync_enabled','برنامه روزانه را با تأیید کاربر فعال یا متوقف می‌کند.',write({
  syncId:uuid,enabled:{type:'boolean'},confirm:{type:'boolean'},
},['syncId','enabled','confirm']),'write');
define('search_console_remove_sync','پس از تأیید، تنظیم همگام‌سازی را حذف می‌کند. جدول‌ها باقی می‌مانند.',write({
  syncId:uuid,confirm:{type:'boolean'},
},['syncId','confirm']),'delete',true);

define('list_skills', 'مهارت‌های پیش‌فرض قابل استفاده را فهرست می‌کند.', object({}));
define('search_skills', 'مهارت‌های پیش‌فرض را با نام و کاربرد جست‌وجو می‌کند.', object({ query: string(200) }, ['query']));
for (const name of ['get_skill', 'get_skill_requirements', 'validate_skill', 'check_skill_capabilities']) define(name,
  'محتوا یا نیازمندی‌های مهارت پیش‌فرض را بررسی می‌کند.', object({ skill_id: string(64) }, ['skill_id']));
define('list_skill_templates', 'قالب‌های نصب‌شدهٔ مهارت را فهرست می‌کند.', object({}));
define('get_skill_template', 'قالب مهارت نصب‌شده را می‌خواند.', object({ template_id: string(64) }, ['template_id']));

define('list_workspaces', 'فضای کاری مجاز این اتصال را فهرست می‌کند.', object({}));
define('get_workspace', 'اطلاعات فضای کاری مجاز این اتصال را می‌خواند.', object({}));
define('get_workspace_permissions', 'نقش کاربر و قابلیت‌های اتصال را در فضای کاری مجاز نشان می‌دهد.', object({}));
define('get_workspace_tree', 'درخت صفحات قابل مشاهده در فضای کاری را می‌خواند.', object({ depth: integer(1, 10), root_view_id: uuid }));
define('list_spaces', 'فضاهای قابل مشاهده فضای کاری را فهرست می‌کند.', object({}));
define('get_space', 'مشخصات یک فضا و نسخه آن را می‌خواند.', object({ space_id: uuid }, ['space_id']));
define('create_space', 'فضای خصوصی یا عمومی جدید می‌سازد.', write({
  name: string(200), visibility: { type: 'string', enum: ['private', 'public'] },
  icon: string(100), color: { type: 'string', pattern: '^#[A-Fa-f0-9]{6}$' },
}, ['name', 'visibility']), 'write');
define('update_space', 'نام و نشان فضای مجاز را با کنترل نسخه تغییر می‌دهد.', write({
  space_id: uuid, name: string(200), icon: string(100), color: { type: 'string', pattern: '^#[A-Fa-f0-9]{6}$' },
  expected_revision: revisionSchema,
}, ['space_id', 'expected_revision']), 'write');
const spaceAccessLevel = { enum: [null, 10, 20, 30, 50] };
const spacePermissionSchema = object({
  visibility: { type: 'string', enum: ['public', 'private', 'custom'] },
  owner_access_level: { type: 'integer', enum: [10, 20, 30, 50] },
  member_default_access_level: spaceAccessLevel, everyone_else_access_level: spaceAccessLevel,
  invite_policy: { type: 'string', enum: ['owners_only', 'members_and_owners'] },
  sidebar_edit_policy: { type: 'string', enum: ['owners_only', 'members_and_owners'] },
  invite_link_enabled: { type: 'boolean' },
  security: object({ disable_guests: { type: 'boolean' }, disable_public_links: { type: 'boolean' },
    disable_export: { type: 'boolean' } }, ['disable_guests', 'disable_public_links', 'disable_export']),
}, ['visibility', 'owner_access_level', 'member_default_access_level', 'invite_policy', 'sidebar_edit_policy', 'invite_link_enabled', 'security']);
define('get_space_permissions', 'مجوزها و سیاست دسترسی فضا را می‌خواند.', object({ space_id: uuid }, ['space_id']));
define('set_space_permissions', 'سیاست دسترسی فضا را با تأیید مالک و نسخه جاری تغییر می‌دهد.', write({
  space_id: uuid, permission: spacePermissionSchema, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['space_id', 'permission', 'expected_revision', 'confirm']), 'admin', true);
define('move_page_to_space', 'صفحه را به فضای مشخص منتقل می‌کند.', write({
  page_id: uuid, space_id: uuid, previous_id: uuid,
}, ['page_id', 'space_id']), 'write');
define('list_workspace_members', 'اعضای قابل مشاهده فضای کاری را می‌خواند.', object({}));
define('list_groups', 'گروه‌های قابل مشاهده فضای کاری را می‌خواند.', object({}));
define('list_group_members', 'اعضای قابل مشاهده یک گروه فضای کاری را می‌خواند.', object({ group_id: uuid }, ['group_id']));
define('list_notifications', 'اعلان‌های حساب فعلی را صفحه‌بندی می‌کند.', object({
  unread_only: { type: 'boolean' }, archived: { type: 'boolean' }, offset: integer(0, 100000), limit: integer(1, 100),
}));
define('mark_notification_read', 'اعلان‌های مشخص حساب فعلی را خوانده‌شده می‌کند.', write({
  ids: { type: 'array', minItems: 1, maxItems: 100, items: uuid },
}, ['ids']), 'write');
define('get_page_permissions', 'دسترسی‌های قابل مشاهده صفحه و نسخه آن‌ها را برای بررسی تغییرات می‌خواند.', object({
  page_id: uuid,
}, ['page_id']));
const emailAddress = { type: 'string', minLength: 3, maxLength: 254, pattern: '^[A-Za-z0-9.!#$%&\x27*+/=?^_\x60{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\\.[A-Za-z]{2,63}$' };
const emailList = { type: 'array', minItems: 1, maxItems: 20, items: emailAddress };
define('get_workspace_member', 'عضو یا دعوت در انتظار را با ایمیل در فضای کاری مجاز پیدا می‌کند.', object({
  email: emailAddress,
}, ['email']));
define('invite_member', 'با تأیید صریح، دعوت عضویت را برای یک ایمیل ارسال می‌کند.', write({
  email: emailAddress, confirm_send: { type: 'boolean' },
}, ['email', 'confirm_send']), 'admin');
define('promote_guest_to_member', 'با تأیید صریح، مهمان موجود را به عضو فضای کاری تبدیل می‌کند.', write({
  email: emailAddress, confirm: { type: 'boolean' },
}, ['email', 'confirm']), 'admin');
const memberRole = { type: 'string', enum: ['Member', 'Guest'] };
define('preview_update_member_role', 'تغییر نقش عضو یا مهمان را برای مالک پیش‌نمایش می‌کند.', object({
  email: emailAddress, role: memberRole,
}, ['email', 'role']));
define('update_member_role', 'نقش عضو یا مهمان را با تأیید و نسخه پیش‌نمایش تغییر می‌دهد. نقش مالک حفظ می‌شود.', write({
  email: emailAddress, role: memberRole, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['email', 'role', 'expected_revision', 'confirm']), 'admin', true);
define('preview_remove_workspace_member', 'عضویت مشخص را برای بررسی پیش از لغو دسترسی می‌خواند.', object({
  email: emailAddress,
}, ['email']));
define('remove_workspace_member', 'با تأیید و نسخه پیش‌نمایش، عضویت غیرمالک را لغو می‌کند.', write({
  email: emailAddress, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['email', 'expected_revision', 'confirm']), 'admin', true);
define('share_page', 'با تأیید صریح، دسترسی صفحه سند را به ایمیل‌های مشخص می‌دهد. نسخه را از get_page_permissions بگیرید.', write({
  page_id: uuid, emails: emailList, access_level: { type: 'integer', enum: [10, 20, 30, 50] },
  expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['page_id', 'emails', 'access_level', 'expected_revision', 'confirm']), 'admin');
define('revoke_page_access', 'با تأیید صریح، دسترسی ایمیل‌های مشخص به صفحه سند را لغو می‌کند.', write({
  page_id: uuid, emails: emailList, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['page_id', 'emails', 'expected_revision', 'confirm']), 'admin', true);
define('share_page_with_group', 'با تأیید صریح، دسترسی صفحه سند را به گروه فضای کاری می‌دهد.', write({
  page_id: uuid, group_id: uuid, access_level: { type: 'integer', enum: [10, 20, 30, 50] },
  expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['page_id', 'group_id', 'access_level', 'expected_revision', 'confirm']), 'admin');
define('revoke_page_group_access', 'با تأیید صریح، دسترسی مستقیم گروه به صفحه سند را لغو می‌کند.', write({
  page_id: uuid, group_id: uuid, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['page_id', 'group_id', 'expected_revision', 'confirm']), 'admin', true);
const storedFileId = { type: 'string', minLength: 1, maxLength: 256, pattern: '^[A-Za-z0-9][A-Za-z0-9._-]*$' };
define('upload_attachment', 'فایل کوچک را در فضای ذخیره‌سازی محلی صفحه بارگذاری می‌کند. سقف ۵۱۲ کیبی‌بایت است.', write({
  page_id: uuid, content_base64: string(699052),
  content_type: { type: 'string', maxLength: 100, pattern: '^[A-Za-z0-9][A-Za-z0-9.+-]*/[A-Za-z0-9][A-Za-z0-9.+-]*$' },
}, ['page_id', 'content_base64']), 'write');
define('get_attachment', 'اندازه و اثر انگشت فایل پیوست قابل دسترسی را می‌خواند.', object({
  page_id: uuid, file_id: storedFileId,
}, ['page_id', 'file_id']));
define('download_attachment', 'محتوای فایل پیوست قابل دسترسی را تا سقف ۵۱۲ کیبی‌بایت به صورت Base64 می‌خواند.', object({
  page_id: uuid, file_id: storedFileId,
}, ['page_id', 'file_id']));
define('get_attachment_preview', 'پیش‌نمایش متنی فایل UTF-8 محلی را تا ۴۰۰۰ نویسه می‌خواند.', object({
  page_id: uuid, file_id: storedFileId,
}, ['page_id', 'file_id']));
define('search_attachments', 'نام پیوست‌ها را در سندهای قابل مشاهده یا سلول‌های فایل مشخص‌شده جست‌وجو می‌کند.', object({
  query: string(500), page_ids: { type: 'array', minItems: 1, maxItems: 100, items: uuid },
  rows: { type: 'array', minItems: 1, maxItems: 100, items: object({ database_id: uuid, row_id: uuid, field_id: fieldId },
    ['database_id', 'row_id', 'field_id']) }, scan_limit: integer(1, 20), cursor: string(2048),
}, ['query']));
define('list_attachments', 'بلاک‌های فایل محلی متصل به سند را فهرست می‌کند.', object({ page_id: uuid }, ['page_id']));
define('attach_file_to_page', 'فایل بارگذاری‌شده در همین صفحه را به سند پیوست می‌کند.', write({
  page_id: uuid, file_id: storedFileId, name: string(200), expected_revision: revisionSchema,
}, ['page_id', 'file_id', 'name', 'expected_revision']), 'write');
define('list_row_attachments', 'فایل‌های یک سلول فایل و رسانه را می‌خواند.', object({
  database_id: uuid, row_id: uuid, field_id: fieldId,
}, ['database_id', 'row_id', 'field_id']));
define('attach_file_to_row', 'فایل کوچک را در فضای محلی ذخیره و به سلول فایل ردیف اضافه می‌کند.', write({
  database_id: uuid, view_id: uuid, row_id: uuid, field_id: fieldId, name: string(200),
  content_base64: string(699052), content_type: { type: 'string', maxLength: 100, pattern: '^[A-Za-z0-9][A-Za-z0-9.+-]*/[A-Za-z0-9][A-Za-z0-9.+-]*$' },
  expected_revision: revisionSchema,
}, ['database_id', 'view_id', 'row_id', 'field_id', 'name', 'content_base64', 'expected_revision']), 'write');
define('rename_attachment', 'نام نمایشی بلاک فایل را در سند با کنترل نسخه تغییر می‌دهد.', write({
  page_id: uuid, block_id: fieldId, name: string(200), expected_revision: revisionSchema,
}, ['page_id', 'block_id', 'name', 'expected_revision']), 'write');
define('delete_attachment', 'فایل ذخیره‌شده بدون ارجاع در سند را پس از پیش‌نمایش و تأیید برای همیشه حذف می‌کند.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('get_workspace_settings', 'تنظیمات پشتیبانی‌شده فضای کاری را می‌خواند.', object({}));
define('list_formula_functions', 'فهرست توابع فرمول ویرایشگر هم‌بافت را می‌خواند.', object({}));
define('validate_formula', 'فرمول را با نوع فیلدهای پایگاه بررسی می‌کند.', object({
  database_id: uuid, expression: string(4000),
}, ['database_id', 'expression']));
define('evaluate_formula', 'فرمول را با مقادیر آزمایشی فیلدهای ساده اجرا می‌کند. کلید مقادیر شناسه فیلد است.', object({
  database_id: uuid, expression: string(4000), values: { type: 'object', maxProperties: 100 },
  now: string(40),
}, ['database_id', 'expression', 'values']));
define('preview_formula', 'نتیجه فرمول را با مقادیر آزمایشی پیش‌نمایش می‌کند.', object({
  database_id: uuid, expression: string(4000), values: { type: 'object', maxProperties: 100 }, now: string(40),
}, ['database_id', 'expression', 'values']));
define('recalculate_database', 'مقادیر جاری فرمول و Rollup را با صفحه‌بندی محاسبه و گزارش می‌کند.', object({
  database_id: uuid, field_ids: { type: 'array', minItems: 1, maxItems: 5, items: fieldId },
  offset: integer(0, 100000), rows_revision: revisionSchema,
}, ['database_id', 'field_ids']));
define('get_formula_dependencies', 'وابستگی‌های مستقیم و زنجیره‌ای یک فیلد فرمول را می‌خواند.', object({
  database_id: uuid, field_id: fieldId,
}, ['database_id', 'field_id']));
define('get_computed_field_value', 'مقدار فرمول، Rollup یا انتساب پشتیبانی‌شده ردیف را می‌خواند.', object({
  database_id: uuid, row_id: uuid, field_id: fieldId,
}, ['database_id', 'row_id', 'field_id']));
define('update_workspace_settings', 'تنظیمات پشتیبانی‌شده فضای کاری را تغییر می‌دهد.', write({
  disable_search_indexing: { type: 'boolean' }, ai_model: string(100),
}, []), 'admin');
define('search_workspace', 'محتوای نمایه‌شده فضای کاری را جست‌وجو می‌کند.', object({ query: string(500), limit: integer(1, 100) }, ['query']));
const titleSearch = { query: string(500), limit: integer(1, 100), cursor: string(2048) };
define('search_pages', 'عنوان صفحات قابل مشاهده در درخت فضای کاری را جست‌وجو می‌کند.', object(titleSearch, ['query']));
define('search_databases', 'عنوان نماهای قابل مشاهده پایگاه‌های داده را جست‌وجو می‌کند.', object(titleSearch, ['query']));
define('get_backlinks', 'ارجاع‌های صریح صفحه در سندهای قابل خواندن را در دسته‌های محدود جست‌وجو می‌کند.', object({
  page_id: uuid, scan_limit: integer(1, 20), cursor: string(2048),
}, ['page_id']));
define('semantic_search', 'سندهای مجاز را با تحلیل مفهومی محلی و محدود جست‌وجو می‌کند.', object({
  query: string(500), page_ids: { type: 'array', minItems: 1, maxItems: 50, items: uuid }, limit: integer(1, 20),
}, ['query']));
define('search_documents', 'متن سندهای قابل دسترسی را در نمایه محلی جست‌وجو می‌کند.', object({
  query: string(500), limit: integer(1, 10), offset: integer(0, 10000),
}, ['query']));
define('search_rows', 'ردیف‌های یک پایگاه مجاز را با جست‌وجوی متن و صفحه‌بندی می‌خواند.', object({
  database_id: uuid, query: string(500), limit: integer(1, 100), cursor: string(2048),
}, ['database_id', 'query']));
const projectRow = { database_id: uuid, title_field_id: fieldId, title: string(500), cells: { type: 'object', maxProperties: 100 } };
define('create_project', 'یک ردیف پروژه در پایگاه موجود می‌سازد. شناسه فیلد عنوان را از ساختار پایگاه بگیرید.', write(
  projectRow, ['database_id', 'title_field_id', 'title']), 'write');
define('create_task', 'تسک را در پایگاه موجود می‌سازد و به ردیف پروژه وصل می‌کند.', write({
  ...projectRow, project_database_id: uuid, project_row_id: uuid, project_relation_field_id: fieldId,
}, ['database_id', 'title_field_id', 'title', 'project_database_id', 'project_row_id', 'project_relation_field_id']), 'write');
define('create_subtask', 'زیرتسک را با ارتباط به ردیف والد در همان پایگاه می‌سازد.', write({
  ...projectRow, parent_row_id: uuid, parent_relation_field_id: fieldId,
}, ['database_id', 'title_field_id', 'title', 'parent_row_id', 'parent_relation_field_id']), 'write');
define('create_goal', 'هدف را به‌صورت ردیف در پایگاه موجود می‌سازد.', write(
  projectRow, ['database_id', 'title_field_id', 'title']), 'write');
define('create_key_result', 'نتیجه کلیدی را در پایگاه موجود می‌سازد و به هدف وصل می‌کند.', write({
  ...projectRow, goal_database_id: uuid, goal_row_id: uuid, goal_relation_field_id: fieldId,
}, ['database_id', 'title_field_id', 'title', 'goal_database_id', 'goal_row_id', 'goal_relation_field_id']), 'write');
define('create_milestone', 'نقطه عطف را در پایگاه موجود می‌سازد و به پروژه وصل می‌کند.', write({
  ...projectRow, project_database_id: uuid, project_row_id: uuid, project_relation_field_id: fieldId,
}, ['database_id', 'title_field_id', 'title', 'project_database_id', 'project_row_id', 'project_relation_field_id']), 'write');
define('update_key_result', 'مقدار فعلی و هدف نتیجه کلیدی را در فیلدهای عددی با کنترل نسخه تغییر می‌دهد.', write({
  database_id: uuid, row_id: uuid, current_field_id: fieldId, target_field_id: fieldId,
  current: { type: 'number', minimum: 0 }, target: { type: 'number', exclusiveMinimum: 0 }, expected_revision: revisionSchema,
}, ['database_id', 'row_id', 'current_field_id', 'target_field_id', 'current', 'target', 'expected_revision']), 'write');
define('get_goal_progress', 'پیشرفت هدف را از مقدار فعلی و هدف نتایج کلیدی مرتبط با وزن اختیاری محاسبه می‌کند.', object({
  goal_database_id: uuid, goal_row_id: uuid, results_database_id: uuid, goal_relation_field_id: fieldId,
  current_field_id: fieldId, target_field_id: fieldId, weight_field_id: fieldId,
}, ['goal_database_id', 'goal_row_id', 'results_database_id', 'goal_relation_field_id', 'current_field_id', 'target_field_id']));
define('preview_project_plan', 'ساخت پروژه و حداکثر ۱۰ تسک مرتبط را با بررسی فیلدهای پایگاه‌های موجود پیش‌نمایش می‌کند.', object({
  project_database_id: uuid, project_title_field_id: fieldId, project_title: string(500),
  task_database_id: uuid, task_title_field_id: fieldId, task_relation_field_id: fieldId,
  task_titles: { type: 'array', minItems: 1, maxItems: 10, items: string(500) },
}, ['project_database_id', 'project_title_field_id', 'project_title', 'task_database_id', 'task_title_field_id',
  'task_relation_field_id', 'task_titles']));
define('apply_project_plan', 'پیش‌نمایش معتبر پروژه و تسک‌ها را با تأیید صریح اجرا می‌کند.', write({
  plan_id: uuid, confirm: { type: 'boolean' },
}, ['plan_id', 'confirm']), 'write');
const projectUpdate = { database_id: uuid, row_id: uuid, cells: { type: 'object', maxProperties: 100 }, expected_revision: revisionSchema };
define('update_project', 'سلول‌های پروژه را با کنترل نسخه ویرایش می‌کند.', write(projectUpdate,
  ['database_id', 'row_id', 'cells', 'expected_revision']), 'write');
define('update_task', 'سلول‌های تسک را با کنترل نسخه ویرایش می‌کند.', write(projectUpdate,
  ['database_id', 'row_id', 'cells', 'expected_revision']), 'write');
define('complete_task', 'تیک تکمیل تسک را با کنترل نسخه تغییر می‌دهد.', write({ database_id: uuid, row_id: uuid,
  completed_field_id: fieldId, completed: { type: 'boolean' }, expected_revision: revisionSchema,
}, ['database_id', 'row_id', 'completed_field_id', 'completed', 'expected_revision']), 'write');
const taskDependency = { database_id: uuid, task_row_id: uuid, depends_on_row_id: uuid,
  dependency_field_id: fieldId, expected_revision: revisionSchema };
define('add_task_dependency', 'وابستگی تسک را در ارتباط هم‌پایگاه پس از بررسی چرخه ثبت می‌کند.', write(
  taskDependency, ['database_id', 'task_row_id', 'depends_on_row_id', 'dependency_field_id', 'expected_revision']), 'write');
define('remove_task_dependency', 'وابستگی مشخص تسک را با کنترل نسخه حذف می‌کند.', write(
  taskDependency, ['database_id', 'task_row_id', 'depends_on_row_id', 'dependency_field_id', 'expected_revision']), 'write');
define('assign_task', 'فهرست مسئولان تسک را از اعضای قابل انتخاب فضای کاری جایگزین می‌کند. اعلان ارسال نمی‌شود.', write({
  database_id: uuid, row_id: uuid, person_field_id: fieldId,
  person_ids: { type: 'array', maxItems: 20, items: uuid }, expected_revision: revisionSchema,
}, ['database_id', 'row_id', 'person_field_id', 'person_ids', 'expected_revision']), 'write');
define('list_overdue_tasks', 'تسک‌های تکمیل‌نشده با تاریخ پیش از روز مبنا را صفحه‌بندی می‌کند.', object({
  database_id: uuid, due_field_id: fieldId, completed_field_id: fieldId, timezone: string(100),
  as_of: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }, limit: integer(1, 100), cursor: string(2048),
}, ['database_id', 'due_field_id', 'completed_field_id', 'timezone']));
define('list_my_tasks', 'تسک‌های منتسب به حساب فعلی را در پایگاه مشخص صفحه‌بندی می‌کند.', object({
  database_id: uuid, person_field_id: fieldId, completed_field_id: fieldId, limit: integer(1, 100), cursor: string(2048),
}, ['database_id', 'person_field_id']));
const projectSummary = object({
  project_database_id: uuid, project_row_id: uuid, task_database_id: uuid,
  project_relation_field_id: fieldId, completed_field_id: fieldId,
}, ['project_database_id', 'project_row_id', 'task_database_id', 'project_relation_field_id', 'completed_field_id']);
define('get_project_summary', 'تعداد و درصد تکمیل تسک‌های مرتبط با پروژه را از فیلد تیک محاسبه می‌کند.', projectSummary);
define('get_project_progress', 'پیشرفت پروژه را از شمار تسک‌های مرتبط و تکمیل‌شده محاسبه می‌کند.', projectSummary);
define('list_pages', 'صفحات قابل مشاهده را از درخت فضای کاری فهرست می‌کند.', object({ depth: integer(1, 10) }));
define('get_page_children', 'فرزندان مستقیم صفحه و نسخه ترتیب آن‌ها را می‌خواند.', object({ parent_id: uuid }, ['parent_id']));
define('reorder_pages', 'ترتیب کامل حداکثر ۵۰ فرزند مستقیم صفحه را با کنترل نسخه تغییر می‌دهد.', write({
  parent_id: uuid, page_ids: { type: 'array', minItems: 1, maxItems: 50, items: uuid }, expected_revision: revisionSchema,
}, ['parent_id', 'page_ids', 'expected_revision']), 'write');
define('get_page', 'مشخصات یک صفحه قابل دسترسی را می‌خواند.', object({ page_id: uuid, include_revision: { type: 'boolean' } }, ['page_id']));
define('create_page', 'یک صفحه سند در فضای کاری می‌سازد.', write({
  parent_id: uuid, name: string(200), page_data: { type: 'object' },
}, ['parent_id', 'name']), 'write');
define('list_templates', 'قالب‌های منتشرشده مرکز قالب همین سرور را می‌خواند.', object({ query: string(200), category_id: uuid }));
define('get_template', 'مشخصات یک قالب منتشرشده مرکز قالب را می‌خواند.', object({
  template_id: uuid, include_revision: { type: 'boolean' },
}, ['template_id']));
define('apply_template', 'یک قالب منتشرشده با امکان کپی را در فضای مقصد می‌سازد.', write({
  template_id: uuid, parent_id: uuid,
}, ['template_id', 'parent_id']), 'write');
define('list_recurring_templates', 'زمان‌بندی‌های قالب متعلق به همین حساب را می‌خواند.', object({}));
define('get_recurring_template', 'زمان‌بندی قالب و نسخه آن را می‌خواند.', object({ schedule_id: uuid }, ['schedule_id']));
define('create_recurring_template', 'زمان‌بندی غیرفعال برای کپی قالب در فضای مقصد می‌سازد.', write({
  name: string(200), template_id: uuid, parent_id: uuid, first_run_at: string(40), interval_seconds: integer(3600, 31536000),
}, ['name', 'template_id', 'parent_id', 'first_run_at', 'interval_seconds']), 'write');
define('update_recurring_template', 'زمان‌بندی را ویرایش و غیرفعال می‌کند.', write({
  schedule_id: uuid, expected_revision: revisionSchema, name: string(200), template_id: uuid, parent_id: uuid,
  first_run_at: string(40), interval_seconds: integer(3600, 31536000),
}, ['schedule_id', 'expected_revision']), 'write');
define('enable_recurring_template', 'زمان‌بندی را با تأیید صریح و اتصال دارای مجوز حفظ اتصال فعال می‌کند.', write({
  schedule_id: uuid, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['schedule_id', 'expected_revision', 'confirm']), 'write');
define('disable_recurring_template', 'زمان‌بندی قالب را متوقف می‌کند.', write({
  schedule_id: uuid, expected_revision: revisionSchema,
}, ['schedule_id', 'expected_revision']), 'write');
define('delete_recurring_template', 'زمان‌بندی را با تأیید صریح حذف نرم می‌کند.', write({
  schedule_id: uuid, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['schedule_id', 'expected_revision', 'confirm']), 'delete', true);
define('get_recurring_template_runs', 'تاریخچه اجرای زمان‌بندی قالب را می‌خواند.', object({
  schedule_id: uuid, limit: integer(1, 100),
}, ['schedule_id']));
define('list_template_categories', 'دسته‌های مرکز قالب همین سرور را می‌خواند.', object({}));
define('list_template_creators', 'سازندگان ثبت‌شده مرکز قالب را می‌خواند.', object({}));
define('create_template', 'صفحه از قبل منتشرشده را در مرکز قالب ثبت می‌کند. Cloud به دسترسی مدیر مرکز قالب نیاز دارد.', write({
  page_id: uuid, name: string(200), description: { type: 'string', maxLength: 2000 },
  about: { type: 'string', maxLength: 10000 }, creator_id: uuid,
  category_ids: { type: 'array', minItems: 1, maxItems: 20, items: uuid },
  related_view_ids: { type: 'array', maxItems: 20, items: uuid },
  is_new_template: { type: 'boolean' }, is_featured: { type: 'boolean' }, confirm_publish: { type: 'boolean' },
}, ['page_id', 'name', 'description', 'about', 'creator_id', 'category_ids', 'confirm_publish']), 'admin');
define('update_template', 'فراداده قالب منتشرشده را با نسخه معتبر و تأیید صریح ویرایش می‌کند.', write({
  template_id: uuid, name: string(200), description: { type: 'string', maxLength: 2000 },
  about: { type: 'string', maxLength: 10000 }, creator_id: uuid,
  category_ids: { type: 'array', minItems: 1, maxItems: 20, items: uuid },
  related_view_ids: { type: 'array', maxItems: 20, items: uuid },
  is_new_template: { type: 'boolean' }, is_featured: { type: 'boolean' },
  expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['template_id', 'name', 'description', 'about', 'creator_id', 'category_ids', 'expected_revision', 'confirm']), 'admin');
define('delete_template', 'ثبت قالب را از مرکز قالب حذف می‌کند. نسخه را از get_template بگیرید و تأیید کنید.', write({
  template_id: uuid, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['template_id', 'expected_revision', 'confirm']), 'admin', true);
define('create_folder', 'یک پوشه در زیر صفحه والد می‌سازد.', write({ parent_id: uuid, name: string(200) }, ['parent_id', 'name']), 'write');
define('update_page', 'نام صفحه را تغییر می‌دهد.', write({ page_id: uuid, name: string(200) }, ['page_id', 'name']), 'write');
define('move_page', 'صفحه را به والد دیگری منتقل می‌کند.', write({
  page_id: uuid, parent_id: uuid, previous_id: uuid,
}, ['page_id', 'parent_id']), 'write');
define('duplicate_page', 'از صفحه و زیرصفحه‌های آن کپی می‌سازد.', write({
  page_id: uuid, suffix: string(80), parent_id: uuid, include_children: { type: 'boolean' },
}, ['page_id']), 'write');
define('duplicate_database', 'از پایگاه و نمای اصلی آن در مقصد قابل ویرایش کپی می‌سازد.', write({
  database_id: uuid, parent_id: uuid, suffix: string(80),
}, ['database_id', 'parent_id']), 'write');
define('move_database', 'نمای اصلی پایگاه را به والد مقصد منتقل می‌کند. نماهای پیوندی دیگر حفظ می‌شوند.', write({
  database_id: uuid, parent_id: uuid, previous_id: uuid,
}, ['database_id', 'parent_id']), 'write');
const iconColorSchema = { type: 'string', pattern: '^(#[a-fA-F0-9]{6})?$' };
const pageIconSchema = object({ type: { type: 'string', enum: ['emoji', 'url', 'icon'] }, value: string(1024), color: iconColorSchema }, ['type', 'value']);
define('list_page_icons', 'آیکون‌های واقعی وب و رنگ‌های پیشنهادی را جست‌وجو می‌کند.', object({
  query: string(200), group_name: string(80), offset: integer(0, 100000), limit: integer(1, 100),
}));
define('set_page_icon', 'آیکون صفحه را با شناسه کتابخانه وب و رنگ اختیاری تغییر می‌دهد.', write({
  page_id: uuid, icon: pageIconSchema, expected_revision: revisionSchema,
}, ['page_id', 'icon']), 'write');
define('get_database_icon', 'آیکون صفحه اصلی پایگاه و نسخه آن را می‌خواند.', object({ database_id: uuid }, ['database_id']));
define('set_database_icon', 'آیکون صفحه اصلی پایگاه را تغییر می‌دهد.', write({
  database_id: uuid, icon: pageIconSchema, expected_revision: revisionSchema,
}, ['database_id', 'icon']), 'write');
for (const [name, id] of [['set_page_icon_color', 'page_id'], ['set_database_icon_color', 'database_id']]) {
  define(name, 'رنگ آیکون کتابخانه را با حفظ شکل آیکون تغییر می‌دهد. رنگ خالی رنگ را بازنشانی می‌کند.', write({
    [id]: uuid, color: iconColorSchema, expected_revision: revisionSchema,
  }, [id, 'color']), 'write');
}
define('set_page_cover', 'کاور صفحه را با حفظ دیگر تنظیمات و کنترل نسخه تغییر می‌دهد.', write({
  page_id: uuid, cover: object({ type: { type: 'string', enum: ['color', 'built_in', 'custom', 'none'] }, value: { type: 'string', maxLength: 2048 } }, ['type', 'value']),
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['page_id', 'cover', 'expected_revision']), 'write');
define('restore_page', 'صفحه منتقل‌شده به سطل زباله را بازیابی می‌کند.', write({ page_id: uuid }, ['page_id']), 'write');
define('get_document', 'سند صفحه را از Cloud محلی می‌خواند.', object({ page_id: uuid, include_revision: { type: 'boolean' } }, ['page_id']));
define('list_page_versions', 'نسخه‌های سند قابل دسترسی را فهرست می‌کند.', object({
  page_id: uuid, since: string(40), limit: integer(1, 100),
}, ['page_id']));
define('get_page_version', 'متن و بلاک‌های یک نسخه تاریخی سند را می‌خواند.', object({
  page_id: uuid, version_id: uuid,
}, ['page_id', 'version_id']));
define('restore_page_version', 'نسخه پیش‌نمایش‌شده سند ساده را با تأیید صریح بازیابی می‌کند.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('get_row_history', 'فراداده تاریخچه ردیف قابل دسترسی را فهرست می‌کند.', object({
  database_id: uuid, row_id: uuid, since: string(40), limit: integer(1, 100),
}, ['database_id', 'row_id']));
define('list_inline_comments', 'نظرات درون سند را صفحه‌بندی می‌کند.', object({
  page_id: uuid, limit: integer(1, 100), offset: integer(0, 100000),
}, ['page_id']));
define('create_inline_comment', 'روی یک بلاک موجود در سند نظر ثبت می‌کند.', write({
  page_id: uuid, block_id: fieldId, content: string(10000),
}, ['page_id', 'block_id', 'content']), 'write');
define('preview_inline_comment_delete', 'نظر مشخص سند را برای بررسی پیش از حذف می‌خواند.', object({
  page_id: uuid, comment_id: uuid,
}, ['page_id', 'comment_id']));
define('delete_inline_comment', 'نظر سند را با تأیید و نسخه پیش‌نمایش حذف می‌کند.', write({
  page_id: uuid, comment_id: uuid, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['page_id', 'comment_id', 'expected_revision', 'confirm']), 'delete', true);
define('reply_inline_comment', 'به یک نظر موجود در سند پاسخ می‌دهد.', write({
  page_id: uuid, comment_id: uuid, content: string(10000),
}, ['page_id', 'comment_id', 'content']), 'write');
define('resolve_inline_comment', 'وضعیت حل‌شدن یک نظر سند را تغییر می‌دهد.', write({
  page_id: uuid, comment_id: uuid, resolved: { type: 'boolean' },
}, ['page_id', 'comment_id', 'resolved']), 'write');
const rowCommentTarget = { database_id: uuid, view_id: uuid, row_id: uuid };
define('list_row_comments', 'نظرات بومی ردیف و نسخه آن را می‌خواند.', object({
  ...rowCommentTarget, offset: integer(0, 100000), limit: integer(1, 100),
}, ['database_id', 'view_id', 'row_id']));
define('create_row_comment', 'نظر ردیف را می‌نویسد و اشاره‌های معتبر را از مسیر اعلان وب ارسال می‌کند.', write({
  ...rowCommentTarget, content: string(2000), parent_comment_id: uuid, expected_revision: revisionSchema,
}, ['database_id', 'view_id', 'row_id', 'content', 'expected_revision']), 'write');
define('update_row_comment', 'متن نظر خود را با کنترل نسخه ویرایش می‌کند.', write({
  ...rowCommentTarget, comment_id: uuid, content: string(2000), expected_revision: revisionSchema,
}, ['database_id', 'view_id', 'row_id', 'comment_id', 'content', 'expected_revision']), 'write');
define('resolve_row_comment', 'وضعیت حل‌شدن نظر خود را تغییر می‌دهد.', write({
  ...rowCommentTarget, comment_id: uuid, resolved: { type: 'boolean' }, expected_revision: revisionSchema,
}, ['database_id', 'view_id', 'row_id', 'comment_id', 'resolved', 'expected_revision']), 'write');
define('delete_row_comment', 'نظر بدون پاسخ خود را با تأیید صریح حذف می‌کند.', write({
  ...rowCommentTarget, comment_id: uuid, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['database_id', 'view_id', 'row_id', 'comment_id', 'expected_revision', 'confirm']), 'delete', true);
const richAttributes = object({
  bold: { type: 'boolean' }, italic: { type: 'boolean' }, underline: { type: 'boolean' },
  strikethrough: { type: 'boolean' }, code: { type: 'boolean' }, href: string(2048), font_color: string(9),
});
const documentBlocksSchema = { type: 'array', minItems: 1, maxItems: 100, items: object({
  type: { type: 'string', enum: ['paragraph', 'heading', 'quote', 'todo_list', 'bulleted_list', 'numbered_list', 'code', 'divider', 'toggle_list', 'callout', 'math_equation', 'table'] },
    text: { type: 'string', maxLength: 100000 }, level: integer(1, 3), checked: { type: 'boolean' }, formula: string(10000),
  runs: { type: 'array', maxItems: 1000, items: object({ text: { type: 'string', maxLength: 100000 }, attributes: richAttributes }, ['text']) },
  rows: { type: 'array', minItems: 1, maxItems: 10, items: { type: 'array', minItems: 1, maxItems: 10, items: { type: 'string', maxLength: 10000 } } },
  header_row: { type: 'boolean' }, header_column: { type: 'boolean' },
  }, ['type']) };
const rowBlockProperties = { ...documentBlocksSchema.items.properties,
  type: { type: 'string', enum: [...documentBlocksSchema.items.properties.type.enum, 'image', 'attachment', 'link', 'database_view'] },
  url: string(2048), file_id: storedFileId, name: string(200), caption: string(500), database_id: uuid, view_id: uuid,
};
const rowBlockSchema = (depth) => object({ ...rowBlockProperties, ...(depth ? {
  children: { type: 'array', minItems: 1, maxItems: 100, items: rowBlockSchema(depth - 1) },
} : {}) }, ['type']);
const rowBlocksSchema = { type: 'array', minItems: 1, maxItems: 100, items: rowBlockSchema(5) };
const rowDocumentTarget = { workspace_id: uuid, database_id: uuid, row_id: uuid };
const rowDocumentNames = new Set(['ensure_row_document', 'get_row_document', 'get_row_document_blocks', 'append_row_blocks',
  'append_row_document_blocks', 'append_row_markdown', 'replace_row_blocks', 'replace_row_document_blocks',
  'update_row_document_block', 'move_row_document_block', 'delete_row_document_block', 'batch_update_row_documents']);
const rowTemplateNames = new Set(['create_database_row_template', 'get_database_row_template', 'list_database_row_templates',
  'update_database_row_template', 'set_default_database_row_template', 'apply_database_row_template', 'delete_database_row_template']);
define('ensure_row_document', 'سند داخلی ردیف را می‌سازد یا سند موجود را برمی‌گرداند. نسخه ورودی نسخه ردیف است.', write({
  ...rowDocumentTarget, expected_revision: revisionSchema,
}, ['database_id', 'row_id', 'expected_revision']), 'write');
for (const name of ['get_row_document', 'get_row_document_blocks']) define(name, 'سند داخلی ردیف و بلوک‌های مرتب آن را می‌خواند.', object({
  ...rowDocumentTarget, include_revision: { type: 'boolean' },
  ...(name === 'get_row_document_blocks' ? { offset: integer(0, 10000), limit: integer(1, 100) } : {}),
}, ['database_id', 'row_id']));
for (const name of ['append_row_blocks', 'append_row_document_blocks', 'append_row_markdown']) define(name,
  'محتوا را با کنترل نسخه به سند داخلی ردیف می‌افزاید. برای سند تازه نسخه ردیف را بدهید.', write({
  ...rowDocumentTarget, expected_revision: revisionSchema,
  ...(name !== 'append_row_markdown' ? { blocks: rowBlocksSchema } : { markdown: string(50000) }),
}, ['database_id', 'row_id', 'expected_revision', name !== 'append_row_markdown' ? 'blocks' : 'markdown']), 'write');
for (const name of ['replace_row_blocks', 'replace_row_document_blocks']) define(name,
  'جایگزینی سند ردیف را پیش‌نمایش می‌کند و با تأیید صریح انجام می‌دهد.', write({
  ...rowDocumentTarget, expected_revision: revisionSchema, blocks: rowBlocksSchema,
  confirm: { type: 'boolean' }, preview_id: uuid,
}, ['database_id', 'row_id', 'expected_revision', 'confirm']), 'delete', true);
const rowBlockChange = {
  block_id: fieldId, text: { type: 'string', maxLength: 100000 }, runs: documentBlocksSchema.items.properties.runs,
  level: integer(1, 3), checked: { type: 'boolean' }, parent_id: fieldId, after_block_id: fieldId,
  include_children: { type: 'boolean' }, confirm: { type: 'boolean' },
};
for (const [name, properties, scope] of [
  ['update_row_document_block', { block_id: fieldId, text: rowBlockChange.text, runs: rowBlockChange.runs,
    level: rowBlockChange.level, checked: rowBlockChange.checked }, 'write'],
  ['move_row_document_block', { block_id: fieldId, parent_id: fieldId, after_block_id: fieldId, include_children: rowBlockChange.include_children }, 'write'],
  ['delete_row_document_block', { block_id: fieldId, include_children: rowBlockChange.include_children, confirm: rowBlockChange.confirm }, 'delete'],
]) define(name, 'بلاک سند داخلی ردیف را با کنترل نسخه تغییر می‌دهد.', write({
  ...rowDocumentTarget, expected_revision: revisionSchema, ...properties,
}, ['database_id', 'row_id', 'expected_revision', 'block_id', ...(scope === 'delete' ? ['confirm'] : [])]), scope, scope === 'delete');
const rowDocumentAction = object({ action: { type: 'string', enum: ['append', 'update', 'move', 'delete'] },
  ...rowBlockChange, blocks: rowBlocksSchema }, ['action']);
define('batch_update_row_documents', 'تغییرهای چند سند را با نسخه هر ردیف اجرا و نتیجه جزئی را گزارش می‌کند.', write({
  workspace_id: uuid, database_id: uuid, rows: { type: 'array', minItems: 1, maxItems: 20, items: object({
    row_id: uuid, expected_revision: revisionSchema, operations: { type: 'array', minItems: 1, maxItems: 20, items: rowDocumentAction },
  }, ['row_id', 'expected_revision', 'operations']) },
}, ['database_id', 'rows']), 'write');
define('list_database_row_templates', 'قالب‌های بومی ردیف و قالب پیش‌فرض پایگاه را می‌خواند.', object({
  workspace_id: uuid, database_id: uuid,
}, ['database_id']));
define('get_database_row_template', 'قالب بومی ردیف و محتوای ذخیره‌شده آن را می‌خواند.', object({
  workspace_id: uuid, database_id: uuid, template_id: uuid,
}, ['database_id', 'template_id']));
define('create_database_row_template', 'قالب ردیف را از بلاک‌ها یا سند یک ردیف همین پایگاه می‌سازد.', write({
  workspace_id: uuid, database_id: uuid, name: string(200), source_row_id: uuid, blocks: rowBlocksSchema,
  expected_revision: revisionSchema,
}, ['database_id', 'name', 'expected_revision']), 'write');
define('update_database_row_template', 'نام یا محتوای قالب را با کنترل نسخه ویرایش می‌کند.', write({
  workspace_id: uuid, database_id: uuid, template_id: uuid, name: string(200), source_row_id: uuid, blocks: rowBlocksSchema,
  expected_revision: revisionSchema,
}, ['database_id', 'template_id', 'expected_revision']), 'write');
define('set_default_database_row_template', 'قالب پیش‌فرض را تنظیم می‌کند. حذف شناسه، پیش‌فرض را پاک می‌کند.', write({
  workspace_id: uuid, database_id: uuid, template_id: uuid, expected_revision: revisionSchema,
}, ['database_id', 'expected_revision']), 'write');
define('apply_database_row_template', 'بلاک‌های قالب را بدون حذف محتوای موجود به سند ردیف می‌افزاید.', write({
  workspace_id: uuid, database_id: uuid, row_id: uuid, template_id: uuid,
  expected_revision: revisionSchema, expected_database_revision: revisionSchema,
}, ['database_id', 'row_id', 'template_id', 'expected_revision', 'expected_database_revision']), 'write');
define('delete_database_row_template', 'قالب را با تأیید صریح حذف می‌کند. سند ردیف‌ها حفظ می‌شود.', write({
  workspace_id: uuid, database_id: uuid, template_id: uuid, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['database_id', 'template_id', 'expected_revision', 'confirm']), 'delete', true);
for (const name of ['convert_row_fields_to_blocks', 'bulk_convert_row_fields_to_blocks']) define(name,
  'متن فیلدها را با حفظ مقدار اصلی پیش‌نمایش و پس از تأیید به سند ردیف منتقل می‌کند.', write({
    workspace_id: uuid, database_id: uuid, ...(name === 'convert_row_fields_to_blocks' ? { row_id: uuid } :
      { row_ids: { type: 'array', minItems: 1, maxItems: 20, items: uuid }, offset: integer(0, 100000),
        limit: integer(1, 20), expected_database_revision: revisionSchema }),
    field_ids: { type: 'array', minItems: 1, maxItems: 20, items: fieldId },
    include_field_names: { type: 'boolean' }, hide_view_id: uuid, confirm: { type: 'boolean' }, preview_id: uuid,
  }, ['database_id', ...(name === 'convert_row_fields_to_blocks' ? ['row_id'] : []), 'field_ids', 'confirm']), 'write');
define('get_document_blocks', 'بلاک‌های سند و نسخه آن را با محدودیت اندازه می‌خواند.', object({ page_id: uuid }, ['page_id']));
define('get_block', 'مشخصات یک بلاک در سند و نسخه سند را می‌خواند.', object({ page_id: uuid, block_id: fieldId }, ['page_id', 'block_id']));
define('get_block_rich_text', 'بخش‌های متن و قالب‌بندی پشتیبانی‌شده بلاک را می‌خواند.', object({
  page_id: uuid, block_id: fieldId,
}, ['page_id', 'block_id']));
define('update_block', 'متن ساده، سطح تیتر یا وضعیت چک‌لیست بلاک را با کنترل نسخه ویرایش می‌کند.', write({
  page_id: uuid, block_id: fieldId, expected_revision: revisionSchema,
  text: { type: 'string', maxLength: 100000 }, level: integer(1, 3), checked: { type: 'boolean' },
}, ['page_id', 'block_id', 'expected_revision']), 'write');
define('set_block_rich_text', 'متن و قالب‌بندی بلاک را با کنترل نسخه جایگزین می‌کند. اشاره و نظر قابل جایگزینی نیستند.', write({
  page_id: uuid, block_id: fieldId, expected_revision: revisionSchema,
  runs: { type: 'array', maxItems: 1000, items: object({
    text: { type: 'string', maxLength: 100000 }, attributes: richAttributes,
  }, ['text']) },
}, ['page_id', 'block_id', 'expected_revision', 'runs']), 'write');
define('append_blocks', 'بلاک‌های سازگار با ویرایشگر هم‌بافت را به انتهای سند می‌افزاید.', write({
  page_id: uuid, blocks: documentBlocksSchema, expected_revision: revisionSchema,
}, ['page_id', 'blocks', 'expected_revision']), 'write');
define('create_column_layout', 'چیدمان ۲ تا ۴ ستون با بلاک‌های سند می‌سازد. نبود شناسه محل درج، آن را به انتهای سند می‌افزاید.', write({
  page_id: uuid, columns: { type: 'array', minItems: 2, maxItems: 4, items: object({
    blocks: { ...documentBlocksSchema, maxItems: 20 },
  }, ['blocks']) }, after_block_id: fieldId, expected_revision: revisionSchema,
}, ['page_id', 'columns', 'expected_revision']), 'write');
define('create_simple_table', 'جدول ساده با ردیف‌ها و سلول‌های متنی در سند می‌سازد.', write({
  page_id: uuid, rows: { type: 'array', minItems: 1, maxItems: 10, items: {
    type: 'array', minItems: 1, maxItems: 10, items: { type: 'string', maxLength: 10000 },
  } }, header_row: { type: 'boolean' }, header_column: { type: 'boolean' }, after_block_id: fieldId, expected_revision: revisionSchema,
}, ['page_id', 'rows', 'expected_revision']), 'write');
define('append_markdown', 'Markdown ساده شامل عنوان، فهرست، نقل‌قول و کد را با کنترل نسخه به سند می‌افزاید.', write({
  page_id: uuid, markdown: string(50000), expected_revision: revisionSchema,
}, ['page_id', 'markdown', 'expected_revision']), 'write');
define('export_document_markdown', 'سند دارای بلاک‌های ساده و بدون قالب‌بندی درون متن را به Markdown تبدیل می‌کند.', object({
  page_id: uuid,
}, ['page_id']));
define('insert_blocks', 'بلاک‌ها را در سطح اصلی یا داخل بلاک میزبان درج می‌کند.', write({
  page_id: uuid, blocks: documentBlocksSchema, after_block_id: fieldId, parent_block_id: fieldId, expected_revision: revisionSchema,
}, ['page_id', 'blocks', 'expected_revision']), 'write');
define('move_block', 'بلاک را میان هم‌سطح‌ها جابه‌جا می‌کند و بلاک ساده بدون فرزند را به میزبان دیگر می‌برد.', write({
  page_id: uuid, block_id: fieldId, after_block_id: fieldId, parent_block_id: fieldId,
  include_children: { type: 'boolean' }, expected_revision: revisionSchema,
}, ['page_id', 'block_id', 'expected_revision']), 'write');
define('duplicate_block', 'از بلاک ساده در همان سطح کپی می‌سازد. کپی فرزندان با گزینه صریح انجام می‌شود.', write({
  page_id: uuid, block_id: fieldId, include_children: { type: 'boolean' }, expected_revision: revisionSchema,
}, ['page_id', 'block_id', 'expected_revision']), 'write');
define('delete_block', 'بلاک ساده پیش‌نمایش‌شده را با تأیید صریح حذف می‌کند.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('replace_document_content', 'محتوای ساده سند را با پیش‌نمایش و تأیید صریح جایگزین می‌کند.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('update_document_block', 'متن ساده یک بلاک را با کنترل نسخه ویرایش می‌کند.', write({
  page_id: uuid, block_id: fieldId, text: { type: 'string', maxLength: 100000 },
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['page_id', 'block_id', 'text', 'expected_revision']), 'write');
define('set_block_equation', 'فرمول یک بلاک ریاضی را با کنترل نسخه تغییر می‌دهد.', write({
  page_id: uuid, block_id: fieldId, formula: string(10000), expected_revision: revisionSchema,
}, ['page_id', 'block_id', 'formula', 'expected_revision']), 'write');
define('get_database', 'ساختار فیلدها و نماهای یک پایگاه داده را می‌خواند.', object({ database_id: uuid }, ['database_id']));
define('list_database_views', 'نماهای پایگاه داده را فهرست می‌کند.', object({ database_id: uuid }, ['database_id']));
define('get_database_view_order', 'ترتیب تب‌های پایگاه در محفظه و نسخه ترتیب را می‌خواند.', object({
  database_id: uuid, parent_id: uuid,
}, ['database_id', 'parent_id']));
define('reorder_database_views', 'ترتیب تب‌های پایگاه در یک محفظه را با کنترل نسخه تغییر می‌دهد.', write({
  database_id: uuid, parent_id: uuid, view_ids: { type: 'array', minItems: 1, maxItems: 50, items: uuid },
  expected_revision: revisionSchema,
}, ['database_id', 'parent_id', 'view_ids', 'expected_revision']), 'write');
define('get_database_view', 'تنظیمات ذخیره‌شده یک نمای پایگاه داده را می‌خواند.', object({
  database_id: uuid, view_id: uuid,
}, ['database_id', 'view_id']));
define('query_database_view', 'ردیف‌های نمای جدولی را با فیلترهای ساده و مرتب‌سازی ذخیره‌شده می‌خواند.', object({
  database_id: uuid, view_id: uuid, limit: integer(1, 100), cursor: string(2048), include_relations: { type: 'boolean' }, time_zone: string(100),
}, ['database_id', 'view_id']));
define('query_database_groups', 'شناسه ردیف‌های نمای گروه‌بندی‌شده جدول یا برد را با گروه‌های بومی می‌خواند. سقف نما ۲۰۰ ردیف است.', object({
  database_id: uuid, view_id: uuid, time_zone: string(100),
}, ['database_id', 'view_id']));
define('set_view_field_visibility', 'نمایش فیلد را در یک نما با کنترل نسخه تغییر می‌دهد.', write({
  database_id: uuid, view_id: uuid, field_id: fieldId,
  visibility: { type: 'string', enum: ['always_shown', 'hide_when_empty', 'always_hidden'] },
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'view_id', 'field_id', 'visibility', 'expected_revision']), 'write');
define('set_view_sorts', 'مرتب‌سازی ذخیره‌شده نما را با کنترل نسخه جایگزین می‌کند.', write({
  database_id: uuid, view_id: uuid, sorts: sortSchema,
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'view_id', 'sorts', 'expected_revision']), 'write');
define('set_view_groups', 'نمای جدول، برد، فهرست، گالری یا خط زمان را با فیلد انتخاب یا تیک گروه‌بندی می‌کند. حذف شناسه فیلد گروه‌بندی را پاک می‌کند.', write({
  database_id: uuid, view_id: uuid, field_id: fieldId, expected_revision: revisionSchema,
}, ['database_id', 'view_id', 'expected_revision']), 'write');
const viewFilterRule = object({
    field_id: fieldId,
    condition: { type: 'string', enum: ['equals', 'not_equals', 'contains', 'not_contains', 'starts_with', 'ends_with',
      'is_empty', 'is_not_empty', 'greater_than', 'less_than', 'at_least', 'at_most', 'checked', 'unchecked',
      'on', 'before', 'after', 'on_or_before', 'on_or_after', 'between', 'end_on', 'end_before', 'end_after',
      'end_on_or_before', 'end_on_or_after', 'end_between', 'end_is_empty', 'end_is_not_empty',
      'today', 'yesterday', 'tomorrow', 'this_week', 'last_week', 'next_week', 'end_today', 'end_yesterday',
      'end_tomorrow', 'end_this_week', 'end_last_week', 'end_next_week', 'relative', 'end_relative'] },
    value: { type: 'string', maxLength: 1000 },
  }, ['field_id', 'condition']);
const filterOperator = { type: 'string', enum: ['and', 'or'] };
const viewFilterRules = { type: 'array', maxItems: 20, items: viewFilterRule };
function viewFilterGroup(depth = 0) {
  return object({ operator: filterOperator, rules: viewFilterRules,
    ...(depth < 3 ? { groups: { type: 'array', maxItems: 20, items: viewFilterGroup(depth + 1) } } : {}) },
  ['operator', 'rules']);
}
define('set_view_filters', 'فیلترهای نمای جدولی را با قواعد متن، عدد، تیک، انتخاب و ارتباط و کنترل نسخه جایگزین می‌کند.', write({
  database_id: uuid, view_id: uuid, operator: filterOperator, rules: viewFilterRules,
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'view_id', 'operator', 'rules', 'expected_revision']), 'write');
define('set_view_filter_tree', 'گروه‌های تو در توی فیلتر نمای جدولی را با کنترل نسخه جایگزین می‌کند.', write({
  database_id: uuid, view_id: uuid, tree: viewFilterGroup(), expected_revision: revisionSchema,
}, ['database_id', 'view_id', 'tree', 'expected_revision']), 'write');
define('get_database_schema', 'ساختار فیلدها و نماهای پایگاه داده را می‌خواند.', object({
  database_id: uuid, include_revision: { type: 'boolean' },
}, ['database_id']));
define('list_database_history', 'فراداده نسخه‌های تاریخچه پایگاه داده را می‌خواند.', object({
  database_id: uuid, before_changed_at: string(64), before_version: uuid,
}, ['database_id']));
define('list_trashed_database_rows', 'شناسه ردیف‌های سطل زباله پایگاه داده و نسخه آن را می‌خواند.', object({
  database_id: uuid, offset: integer(0, 100000), limit: integer(1, 100),
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id']));
define('restore_database_rows', 'حداکثر ۲۰ ردیف سطل زباله را با کنترل نسخه بازیابی می‌کند.', write({
  database_id: uuid, row_ids: { type: 'array', minItems: 1, maxItems: 20, items: uuid },
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'row_ids', 'expected_revision']), 'write');
define('create_database_view', 'نمای پیوندی را از یک نمای موجود می‌سازد. خط زمان به فیلد تاریخ نیاز دارد.', write({
  view_id: uuid, name: string(200), layout: viewLayout, field_id: fieldId,
}, ['view_id', 'name', 'layout']), 'write');
define('duplicate_database_view', 'نمای پشتیبانی‌شده را همراه تنظیمات آن کپی می‌کند.', write({
  database_id: uuid, view_id: uuid, name: string(200), expected_revision: revisionSchema,
}, ['database_id', 'view_id', 'name', 'expected_revision']), 'write');
define('create_linked_database_view', 'نمای پیوندی پایگاه را زیر صفحه مقصد می‌سازد.', write({
  database_id: uuid, view_id: uuid, parent_id: uuid, name: string(200),
  layout: viewLayout, field_id: fieldId,
}, ['database_id', 'view_id', 'parent_id', 'name', 'layout']), 'write');
const dashboardSource = object({ database_id: uuid, view_id: uuid }, ['database_id', 'view_id']);
const widgetId = string(128);
define('create_dashboard', 'داشبورد پیوندی با نماهای یک یا چند پایگاه داده مجاز می‌سازد.', write({
  database_id: uuid, view_id: uuid, name: string(200),
  widget_view_ids: { type: 'array', minItems: 1, maxItems: 12, items: uuid },
  widgets: { type: 'array', minItems: 1, maxItems: 12, items: dashboardSource },
}, ['database_id', 'view_id', 'name']), 'write');
define('resume_mcp_operation', 'عملیات ناقص ساخت داشبورد یا ارتباط را با شناسه عملیات و نسخه‌های جاری ادامه می‌دهد.', write({
  operation_id: { type: 'string', pattern: '^[a-f0-9]{64}$' }, expected_revision: revisionSchema,
  target_expected_revision: revisionSchema,
}, ['operation_id', 'expected_revision']), 'write');
const operationIdSchema = { type: 'string', pattern: '^[a-f0-9]{64}$' };
for (const name of ['get_operation_status', 'get_operation_result', 'reconcile_operation']) define(name,
  'وضعیت عملیات همین کاربر را در فضای کاری بررسی می‌کند.', object({ operation_id: operationIdSchema }, ['operation_id']));
define('list_failed_operations', 'عملیات ناموفق یا نامشخص همین کاربر را فهرست می‌کند.', object({ limit: integer(1, 100) }));
define('resume_operation', 'عملیات ناقص قابل بازیابی را با نسخه‌های جاری ادامه می‌دهد.', write({
  operation_id: operationIdSchema, expected_revision: revisionSchema, target_expected_revision: revisionSchema,
}, ['operation_id', 'expected_revision']), 'write');
define('get_dashboard', 'چیدمان و شناسه ویجت‌های داشبورد را می‌خواند.', object({
  database_id: uuid, view_id: uuid,
}, ['database_id', 'view_id']));
define('update_dashboard', 'نام داشبورد را با کنترل نسخه تغییر می‌دهد.', write({
  database_id: uuid, view_id: uuid, name: string(200), expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'view_id', 'name', 'expected_revision']), 'write');
define('add_dashboard_widget', 'نمای مجاز را به‌عنوان ویجت به داشبورد پیوند می‌دهد.', write({
  database_id: uuid, view_id: uuid, source: dashboardSource, expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'view_id', 'source', 'expected_revision']), 'write');
define('update_dashboard_widget', 'منبع یک ویجت را بدون تغییر نمای مقصد عوض می‌کند.', write({
  database_id: uuid, view_id: uuid, widget_id: widgetId, source: dashboardSource,
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'view_id', 'widget_id', 'source', 'expected_revision']), 'write');
define('remove_dashboard_widget', 'پیوند ویجت را از داشبورد برمی‌دارد و نمای مقصد را حفظ می‌کند.', write({
  database_id: uuid, view_id: uuid, widget_id: widgetId,
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'view_id', 'widget_id', 'expected_revision']), 'write');
define('set_dashboard_layout', 'ترتیب، اندازه و ردیف‌بندی همه ویجت‌های داشبورد را تغییر می‌دهد.', write({
  database_id: uuid, view_id: uuid, expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
  rows: { type: 'array', maxItems: 12, items: object({
    id: widgetId, height: integer(240, 1200),
    widgets: { type: 'array', minItems: 1, maxItems: 12, items: object({
      id: widgetId, width: integer(1, 12),
    }, ['id', 'width']) },
  }, ['height', 'widgets']) },
}, ['database_id', 'view_id', 'expected_revision', 'rows']), 'write');
define('set_dashboard_filters', 'فهرست فیلترهای سراسری داشبورد را با کنترل نسخه جایگزین می‌کند.', write({
  database_id: uuid, view_id: uuid, expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
  filters: { type: 'array', maxItems: 20, items: object({
    id: widgetId, name: string(200),
    condition: { type: 'string', enum: ['equals', 'not_equals', 'contains', 'not_contains', 'starts_with', 'ends_with',
      'is_empty', 'is_not_empty', 'greater_than', 'less_than', 'at_least', 'at_most', 'checked', 'unchecked'] },
    value: { type: 'string', maxLength: 1000 },
    option_names: { type: 'array', minItems: 1, maxItems: 50, items: string(200) },
    targets: { type: 'array', minItems: 1, maxItems: 12, items: object({
      database_id: uuid, field_id: fieldId,
    }, ['database_id', 'field_id']) },
  }, ['name', 'condition', 'targets']) },
}, ['database_id', 'view_id', 'expected_revision', 'filters']), 'write');
const chartConfig = object({
  chart_type: { type: 'string', enum: ['bar', 'line', 'horizontal_bar', 'donut', 'number'] },
  aggregation: { type: 'string', enum: ['count', 'sum', 'average', 'min', 'max'] },
  x_field_id: fieldId, y_field_id: fieldId,
}, ['chart_type', 'aggregation']);
define('create_chart', 'نمای نمودار پیوندی با گروه‌بندی متن، انتخاب یا تیک می‌سازد.', write({
  database_id: uuid, view_id: uuid, name: string(200), chart: chartConfig,
}, ['database_id', 'view_id', 'name', 'chart']), 'write');
define('update_chart', 'نوع، فیلدها و محاسبه نمودار را با کنترل نسخه تغییر می‌دهد.', write({
  database_id: uuid, view_id: uuid, chart: chartConfig, expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'view_id', 'chart', 'expected_revision']), 'write');
const numberChartColor = { type: 'string', enum: ['default', 'gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] };
define('get_chart_number_colors', 'رنگ و قواعد شرطی کارت عددی نمودار را می‌خواند.', object({
  database_id: uuid, view_id: uuid,
}, ['database_id', 'view_id']));
define('set_chart_number_colors', 'رنگ و قواعد شرطی کارت عددی نمودار را تغییر می‌دهد.', write({
  database_id: uuid, view_id: uuid, expected_revision: revisionSchema, color: numberChartColor,
  enabled: { type: 'boolean' }, else_color: numberChartColor,
  rules: { type: 'array', maxItems: 20, items: object({
    id: string(104), operator: { type: 'string', enum: ['gt', 'gte', 'lt', 'lte', 'eq', 'neq'] },
    value: { type: 'number' }, color: numberChartColor,
  }, ['operator', 'value', 'color']) },
}, ['database_id', 'view_id', 'expected_revision', 'color', 'enabled', 'rules']), 'write');
define('query_chart_data', 'داده نمودارهای ساده را تا ۲۰۰ ردیف محاسبه می‌کند.', object({
  database_id: uuid, view_id: uuid,
}, ['database_id', 'view_id']));
define('create_database', 'پایگاه داده جدولی و فیلدهای اولیه را می‌سازد.', write({
  parent_id: uuid, name: string(200), fields: { type: 'array', maxItems: 20, items: fieldDefinition },
  create_default_fields: { type: 'boolean' }, create_sample_rows: { type: 'boolean' },
  primary_field: object({ name: string(200), type: { type: 'string', enum: ['text'] } }, ['name']),
  default_view: object({ name: string(200), layout: { type: 'string', enum: ['grid'] } }, ['name']),
}, ['parent_id', 'name']), 'write');
define('update_database', 'نام نمای اصلی یا پیوندی پایگاه را با کنترل نسخه ساختار تغییر می‌دهد.', write({
  database_id: uuid, view_id: uuid, name: string(200), expected_revision: revisionSchema,
}, ['database_id', 'view_id', 'name', 'expected_revision']), 'write');
define('get_database_field', 'مشخصات یک فیلد را می‌خواند.', object({ database_id: uuid, field_id: fieldId }, ['database_id', 'field_id']));
define('create_database_field', 'فیلد از نوع پشتیبانی‌شده را به پایگاه داده می‌افزاید.', write({
  database_id: uuid, name: string(200), type: { type: 'string', enum: [...Object.keys(fieldTypes), 'subtable'] }, target_database_id: uuid, relation_field_id: fieldId, single_person: { type: 'boolean' }, expected_revision: revisionSchema,
}, ['database_id', 'name', 'type']), 'write');
define('duplicate_database_field', 'فیلد ساده را با تنظیمات نما و در صورت درخواست مقدار ردیف‌ها کپی می‌کند.', write({
  database_id: uuid, field_id: fieldId, name: string(200), copy_values: { type: 'boolean' },
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'field_id', 'copy_values', 'expected_revision']), 'write');
define('change_database_field_type', 'نوع فیلد خالی را به متن، عدد، تیک یا نشانی تغییر می‌دهد. حداکثر ۵۰ ردیف بررسی می‌شود.', write({
  database_id: uuid, field_id: fieldId, new_type: { type: 'string', enum: ['text', 'number', 'checkbox', 'url'] },
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'field_id', 'new_type', 'expected_revision']), 'write');
define('set_database_select_options', 'گزینه‌های انتخاب را اضافه، ویرایش یا مرتب می‌کند. همه شناسه‌های موجود باید حفظ شوند.', write({
  database_id: uuid, field_id: fieldId,
  options: { type: 'array', maxItems: 100, items: object({
    id: fieldId, name: string(200), color: { type: 'string', enum: selectOptionColors },
  }, ['name']) },
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'field_id', 'options', 'expected_revision']), 'write');
const calculationSchema = { type: 'string', enum: Object.keys(rollupCalculations) };
const rollupDisplaySchema = { type: 'string', enum: ['calculated', 'original_list', 'unique_list'] };
const rollupConditionSchema = { type: 'array', minItems: 1, maxItems: 100, items: fieldId };
define('create_relation_field', 'فیلد ارتباط با پایگاه مقصد می‌سازد. ارتباط دوطرفه به مجوز ویرایش هر دو پایگاه نیاز دارد.', write({
  database_id: uuid, name: string(200), target_database_id: uuid, expected_revision: revisionSchema,
  two_way: { type: 'boolean' }, reciprocal_name: string(200),
  hierarchical: { type: 'boolean' },
  source_limit: { type: 'string', enum: ['unlimited', 'one'] },
  reciprocal_limit: { type: 'string', enum: ['unlimited', 'one'] },
}, ['database_id', 'name', 'target_database_id', 'expected_revision']), 'write');
define('repair_self_relation', 'ارتباط معکوس یک فیلد هم‌پایگاه را با بررسی ردیف‌های موجود بازسازی می‌کند.', write({
  database_id: uuid, field_id: fieldId, reciprocal_name: string(200), hierarchical: { type: 'boolean' },
  expected_revision: revisionSchema,
}, ['database_id', 'field_id', 'reciprocal_name', 'expected_revision']), 'write');
define('update_relation_field', 'سقف انتخاب ارتباط را پس از بررسی ردیف‌های موجود تغییر می‌دهد.', write({
  database_id: uuid, field_id: fieldId, source_limit: { type: 'string', enum: ['unlimited', 'one'] },
  expected_revision: revisionSchema,
}, ['database_id', 'field_id', 'source_limit', 'expected_revision']), 'write');
define('create_rollup_field', 'از فیلد ارتباط و فیلد مقصد یک Rollup می‌سازد.', write({
  database_id: uuid, name: string(200), relation_field_id: fieldId, target_field_id: fieldId,
  calculation: calculationSchema, show_as: rollupDisplaySchema, condition_option_ids: rollupConditionSchema,
  expected_revision: revisionSchema,
}, ['database_id', 'name', 'relation_field_id', 'target_field_id', 'calculation', 'expected_revision']), 'write');
define('create_formula_field', 'فرمول را با قواعد ویرایشگر هم‌بافت اعتبارسنجی و به‌صورت فیلد محاسباتی ذخیره می‌کند.', write({
  database_id: uuid, name: string(200), expression: string(4000), expected_revision: revisionSchema,
}, ['database_id', 'name', 'expression', 'expected_revision']), 'write');
define('update_database_view', 'نام و مرتب‌سازی نمای موجود را با کنترل نسخه تغییر می‌دهد.', write({
  database_id: uuid, view_id: uuid, name: string(200), sorts: sortSchema, expected_revision: revisionSchema,
}, ['database_id', 'view_id', 'expected_revision']), 'write');
define('set_view_layout', 'چیدمان نما را با فیلد لازم و کنترل نسخه تغییر می‌دهد.', write({
  database_id: uuid, view_id: uuid, layout: viewLayout, field_id: fieldId,
  field_id: fieldId, expected_revision: revisionSchema,
}, ['database_id', 'view_id', 'layout', 'expected_revision']), 'write');
define('update_database_field', 'نام، فرمول یا تنظیمات Rollup فیلد را با کنترل نسخه تغییر می‌دهد.', write({
  database_id: uuid, field_id: fieldId, name: string(200), expression: string(4000),
  rollup: object({ relation_field_id: fieldId, target_field_id: fieldId, calculation: calculationSchema,
    show_as: rollupDisplaySchema, condition_option_ids: rollupConditionSchema },
    ['relation_field_id', 'target_field_id', 'calculation']), expected_revision: revisionSchema,
}, ['database_id', 'field_id', 'expected_revision']), 'write');
define('reorder_database_fields', 'ترتیب فیلدها را در همه نماهای پایگاه تغییر می‌دهد.', write({
  database_id: uuid, field_ids: { type: 'array', minItems: 1, maxItems: 200, items: fieldId },
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'field_ids', 'expected_revision']), 'write');
define('create_database_row', 'ردیف جدید با مقادیر کلیدخورده بر اساس شناسه فیلد می‌سازد.', write({
  database_id: uuid, cells: { type: 'object', maxProperties: 100 },
}, ['database_id', 'cells']), 'write');
define('get_supported_cell_formats', 'قالب مقادیر قابل نوشتن و نوع‌های فقط‌خواندنی را برمی‌گرداند.', object({}));
for (const name of ['validate_database_row', 'preview_create_database_row']) define(name,
  'مقادیر ردیف را با ساختار و مجوزهای پایگاه بررسی می‌کند و چیزی نمی‌نویسد.', object({
    database_id: uuid, cells: { type: 'object', maxProperties: 100 },
  }, ['database_id', 'cells']));
define('validate_cell_value', 'مقدار یک سلول را با نوع فیلد بررسی می‌کند.', object({
  database_id: uuid, field_id: fieldId, value: {},
}, ['database_id', 'field_id', 'value']));
define('duplicate_database_row', 'ردیف ساده و بدون سند داخلی را با کنترل نسخه رونوشت می‌کند. فیلدهای ناسازگار رد می‌شوند.', write({
  database_id: uuid, row_id: uuid, expected_revision: revisionSchema, expected_database_revision: revisionSchema,
}, ['database_id', 'row_id', 'expected_revision', 'expected_database_revision']), 'write');
define('bulk_create_database_rows', 'حداکثر ۲۰ ردیف را پس از اعتبارسنجی همه مقادیر می‌سازد.', write({
  database_id: uuid, rows: { type: 'array', minItems: 1, maxItems: 20, items: object({
    cells: { type: 'object', maxProperties: 100 },
  }, ['cells']) },
}, ['database_id', 'rows']), 'write');
define('get_database_row', 'یک ردیف متعلق به پایگاه داده را می‌خواند.', object({
  workspace_id: uuid, database_id: uuid, row_id: uuid, include_relations: { type: 'boolean' }, include_revision: { type: 'boolean' },
}, ['database_id', 'row_id']));
define('update_database_row', 'سلول‌های ردیف را با بررسی نسخه خوانده‌شده و مجوز ویرایش تغییر می‌دهد.', write({
  database_id: uuid, row_id: uuid, cells: { type: 'object', maxProperties: 100 },
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'row_id', 'cells', 'expected_revision']), 'write');
define('bulk_update_database_rows', 'حداکثر ۲۰ ردیف را با کنترل نسخه و مجوز ویرایش می‌کند. نتیجه جزئی گزارش می‌شود.', write({
  database_id: uuid, rows: { type: 'array', minItems: 1, maxItems: 20, items: object({
    row_id: uuid, cells: { type: 'object', maxProperties: 100 }, expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
  }, ['row_id', 'cells', 'expected_revision']) },
}, ['database_id', 'rows']), 'write');
define('get_relation_schema', 'ساختار ارتباط و پایگاه مقصد مجاز را می‌خواند.', object({
  database_id: uuid, field_id: fieldId,
}, ['database_id', 'field_id']));
define('list_related_rows', 'ردیف‌های مرتبط با یک فیلد ارتباطی را از پایگاه مقصد می‌خواند.', object({
  database_id: uuid, row_id: uuid, field_id: fieldId, offset: integer(0, 100000), limit: integer(1, 100),
}, ['database_id', 'row_id', 'field_id']));
define('get_relation_graph', 'ارتباط‌های خروجی پایگاه‌های مجاز را با عمق و تعداد محدود فهرست می‌کند.', object({
  database_id: uuid, depth: integer(1, 3), max_databases: integer(1, 30),
}, ['database_id']));
define('search_by_relation', 'ردیف‌های دارای ارتباط با یک ردیف مقصد را در هر صفحه بررسی می‌کند. صفحه ممکن است بدون نتیجه باشد.',
  object({ database_id: uuid, field_id: fieldId, target_row_id: uuid, cursor: string(2048), limit: integer(1, 100) },
    ['database_id', 'field_id', 'target_row_id']));
define('set_row_relations', 'مجموعه ارتباط‌های یک ردیف را پس از بررسی نسخه و دسترسی جایگزین می‌کند.', write({
  database_id: uuid, row_id: uuid, field_id: fieldId, row_ids: { type: 'array', maxItems: 100, items: uuid },
  expected_revision: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}, ['database_id', 'row_id', 'field_id', 'row_ids', 'expected_revision']), 'write');
const relationEdit = { database_id: uuid, row_id: uuid, field_id: fieldId, target_row_id: uuid, expected_revision: revisionSchema };
define('add_row_relation', 'یک ردیف مقصد را به ارتباط موجود اضافه می‌کند.', write(relationEdit,
  ['database_id', 'row_id', 'field_id', 'target_row_id', 'expected_revision']), 'write');
define('remove_row_relation', 'یک ردیف مقصد را از ارتباط موجود جدا می‌کند.', write(relationEdit,
  ['database_id', 'row_id', 'field_id', 'target_row_id', 'expected_revision']), 'write');
const bulkLinks = { database_id: uuid, field_id: fieldId, rows: { type: 'array', minItems: 1, maxItems: 20,
  items: object({ row_id: uuid, target_row_ids: { type: 'array', minItems: 1, maxItems: 20, items: uuid },
    expected_revision: revisionSchema }, ['row_id', 'target_row_ids', 'expected_revision']) } };
define('preview_bulk_link_rows', 'افزودن گروهی ارتباط را با بررسی نسخه و دسترسی پیش‌نمایش می‌کند.',
  object(bulkLinks, ['database_id', 'field_id', 'rows']));
define('bulk_link_rows', 'ارتباط‌های پیش‌نمایش‌شده را با تأیید صریح اضافه می‌کند.', write({
  preview_id: uuid, confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'write');
define('move_database_row', 'ردیف را در جدول بدون فیلتر و مرتب‌سازی پس از ردیف مشخص جابه‌جا می‌کند. نبود مقصد آن را به ابتدا می‌برد.', write({
  database_id: uuid, view_id: uuid, row_id: uuid, after_row_id: uuid, expected_revision: revisionSchema,
}, ['database_id', 'view_id', 'row_id', 'expected_revision']), 'write');
define('query_database', 'ردیف‌ها را با صفحه‌بندی، جست‌وجو، فیلتر و مرتب‌سازی می‌خواند. شناسه فیلدها از ساختار پایگاه داده گرفته می‌شود.', object({
  database_id: uuid, limit: integer(1, 100), cursor: string(2048), search: string(500),
  filters: filterSchema, sorts: sortSchema, include_relations: { type: 'boolean' },
}, ['database_id']));
define('export_database', 'ردیف‌های قابل تبدیل پایگاه را با شناسه فیلد و گزارش فیلدهای حذف‌شده صفحه‌بندی می‌کند.', object({
  database_id: uuid, limit: integer(1, 50), cursor: string(2048),
}, ['database_id']));
const importRows = { type: 'array', minItems: 1, maxItems: 20, items: object({
  source_row_id: uuid, cells: { type: 'object', maxProperties: 100 },
  omitted_field_ids: { type: 'array', maxItems: 100, items: fieldId },
}, ['cells']) };
define('preview_import_database', 'ردیف‌های ورودی را با ساختار مقصد بررسی می‌کند و پیش‌نمایش می‌دهد.', object({
  database_id: uuid, rows: importRows, allow_omitted_fields: { type: 'boolean' },
}, ['database_id', 'rows']));
define('import_database', 'پس از بررسی نسخه ساختار، حداکثر ۲۰ ردیف جدید وارد می‌کند.', write({
  database_id: uuid, rows: importRows, allow_omitted_fields: { type: 'boolean' }, expected_schema_revision: revisionSchema,
}, ['database_id', 'rows', 'expected_schema_revision']), 'write');
const automationCondition = object({
  field_id: fieldId, operator: { type: 'string', enum: ['equals', 'not_equals', 'is_empty', 'is_not_empty', 'gt', 'gte', 'lt', 'lte'] },
  value: {},
}, ['field_id', 'operator']);
const automationConditions = { type: 'array', maxItems: 10, items: automationCondition };
const automationCells = { type: 'object', maxProperties: 20 };
const automationNotification = object({ view_id: uuid, recipient_id: uuid, message: string(1800) }, ['view_id', 'recipient_id', 'message']);
define('list_automations', 'گردش‌کارهای دستی همین حساب در MCP را فهرست می‌کند.', object({ database_id: uuid }));
define('get_automation', 'گردش‌کار دستی و نسخه آن را می‌خواند.', object({ automation_id: uuid }, ['automation_id']));
define('create_automation', 'گردش‌کار دستی غیرفعال برای تغییر سلول‌های همان ردیف می‌سازد.', write({
  database_id: uuid, name: string(200), trigger: { type: 'string', enum: ['manual', 'field_changed'] }, trigger_field_id: fieldId,
  conditions: automationConditions, cells: automationCells, notification: automationNotification,
}, ['database_id', 'name', 'trigger', 'conditions', 'cells']), 'write');
define('update_automation', 'گردش‌کار دستی همین حساب را با کنترل نسخه ویرایش می‌کند.', write({
  automation_id: uuid, expected_revision: revisionSchema, name: string(200),
  conditions: automationConditions, cells: automationCells, trigger: { type: 'string', enum: ['manual', 'field_changed'] }, trigger_field_id: fieldId,
  notification: automationNotification, clear_notification: { type: 'boolean' },
}, ['automation_id', 'expected_revision']), 'write');
for (const [name, description] of [
  ['disable_automation', 'گردش‌کار دستی را غیرفعال می‌کند.'],
]) define(name, description, write({ automation_id: uuid, expected_revision: revisionSchema },
  ['automation_id', 'expected_revision']), 'write');
define('enable_automation', 'گردش‌کار را فعال می‌کند. محرک تغییر فیلد به تأیید و اتصال پایدار نیاز دارد.', write({
  automation_id: uuid, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['automation_id', 'expected_revision']), 'write');
define('delete_automation', 'گردش‌کار دستی همین حساب را با تأیید حذف می‌کند.', write({
  automation_id: uuid, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['automation_id', 'expected_revision', 'confirm']), 'delete', true);
define('test_automation', 'شرط‌های گردش‌کار دستی را روی ردیف بدون تغییر داده بررسی می‌کند.', object({
  automation_id: uuid, row_id: uuid,
}, ['automation_id', 'row_id']));
define('run_automation', 'گردش‌کار دستی فعال را روی یک ردیف با کنترل نسخه اجرا می‌کند.', write({
  automation_id: uuid, row_id: uuid, expected_revision: revisionSchema, expected_row_revision: revisionSchema,
  confirm: { type: 'boolean' },
}, ['automation_id', 'row_id', 'expected_revision', 'expected_row_revision', 'confirm']), 'write');
define('get_automation_runs', 'تاریخچه اجرای گردش‌کار دستی همین حساب را می‌خواند.', object({
  automation_id: uuid, limit: integer(1, 100),
}, ['automation_id']));
define('list_buttons', 'دکمه‌های عملیاتی این حساب در MCP را فهرست می‌کند.', object({ database_id: uuid }));
define('get_button', 'تنظیمات و نسخه دکمه عملیاتی را می‌خواند.', object({ button_id: uuid }, ['button_id']));
define('create_button', 'دکمه عملیاتی MCP برای تغییر سلول‌های همان ردیف می‌سازد.', write({
  database_id: uuid, name: string(200), cells: automationCells,
}, ['database_id', 'name', 'cells']), 'write');
define('update_button', 'نام و عمل دکمه MCP را با کنترل نسخه ویرایش می‌کند.', write({
  button_id: uuid, expected_revision: revisionSchema, name: string(200), cells: automationCells,
}, ['button_id', 'expected_revision']), 'write');
define('execute_button', 'عمل دکمه MCP را با تأیید و نسخه فعلی ردیف اجرا می‌کند.', write({
  button_id: uuid, row_id: uuid, expected_revision: revisionSchema, expected_row_revision: revisionSchema,
  confirm: { type: 'boolean' },
}, ['button_id', 'row_id', 'expected_revision', 'expected_row_revision', 'confirm']), 'write');
define('test_button', 'نسخه ردیف و فیلدهای عمل دکمه را بدون تغییر می‌خواند.', object({
  button_id: uuid, row_id: uuid,
}, ['button_id', 'row_id']));
define('delete_button', 'دکمه MCP را با مجوز حذف و تأیید صریح حذف نرم می‌کند.', write({
  button_id: uuid, expected_revision: revisionSchema, confirm: { type: 'boolean' },
}, ['button_id', 'expected_revision', 'confirm']), 'delete', true);
define('get_button_runs', 'تاریخچه اجرای دکمه MCP را می‌خواند.', object({
  button_id: uuid, limit: integer(1, 100),
}, ['button_id']));
define('restore_database_version', 'بازیابی پیش‌نمایش‌شده پایگاه را با درخواست نقطه بازگشت در صف سرور قرار می‌دهد.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('get_database_restore_job', 'وضعیت درخواست بازیابی پایگاه را می‌خواند.', object({
  database_id: uuid, job_id: uuid,
}, ['database_id', 'job_id']));
define('preview_changes', 'عملیات حذف یا بازیابی پایگاه را پیش از تأیید پیش‌نمایش می‌کند.', object({
  operation: { type: 'string', enum: ['delete_page', 'delete_pages', 'delete_block', 'replace_document_content', 'delete_attachment', 'delete_database', 'delete_database_view', 'delete_database_rows', 'delete_select_option', 'delete_database_field', 'restore_database_version', 'restore_page_version'] }, page_id: uuid, view_id: uuid, block_id: fieldId, file_id: storedFileId,
  blocks: documentBlocksSchema,
  include_children: { type: 'boolean' },
  page_ids: { type: 'array', minItems: 1, maxItems: 20, items: uuid },
  database_id: uuid, row_ids: { type: 'array', minItems: 1, maxItems: 20, items: uuid },
  field_id: fieldId, option_id: fieldId, version_id: uuid,
}, ['operation']));
define('apply_changes', 'پیش‌نمایش معتبر را پس از تأیید صریح اعمال می‌کند.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('delete_page', 'با پیش‌نمایش معتبر و تأیید صریح، صفحه را به سطل زباله می‌برد.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('delete_database_rows', 'ردیف‌های پیش‌نمایش‌شده را به سطل زباله پایگاه می‌برد.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('delete_database_row', 'یک ردیف را پس از پیش‌نمایش حذف ردیف‌ها به سطل زباله می‌برد.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('delete_database', 'پایگاه تک‌نمای پیش‌نمایش‌شده را به سطل زباله می‌برد.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('delete_database_view', 'نمای پیوندی پیش‌نمایش‌شده را حذف می‌کند.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('delete_select_option', 'گزینه انتخاب پیش‌نمایش‌شده را با تأیید صریح حذف می‌کند.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('delete_database_field', 'فیلد یا جفت ارتباط پیش‌نمایش‌شده را با تأیید صریح حذف می‌کند.', write({
  preview_id: string(128), confirm: { type: 'boolean' },
}, ['preview_id', 'confirm']), 'delete', true);
define('rollback_changes', 'عملیات دارای نسخه بازگشت را با بررسی مجوز و نسخه بازیابی می‌کند.', write({
  operation_id: string(128), confirm: { type: 'boolean' },
}, ['operation_id', 'confirm']), 'write');
define('list_activity_logs', 'فراداده تغییرات ثبت‌شده همین کاربر در فضای کاری را می‌خواند.', object({ limit: integer(1, 100) }));
define('list_trash', 'صفحات قابل مشاهده در سطل زباله فضای کاری را می‌خواند.', object({}));

// Row detail and related subtables use the same metadata as the web editor.
const rowLayoutSchema = object({
  version: { type: 'integer', enum: [1] }, structure: { type: 'string', enum: ['simple', 'tabbed'] },
  pinned: { type: 'array', maxItems: 15, items: fieldId }, details: { type: 'array', maxItems: 200, items: fieldId },
  groups: { type: 'array', maxItems: 50, items: object({ id: fieldId, name: string(64),
    fields: { type: 'array', maxItems: 200, items: fieldId } }, ['id', 'name', 'fields']) },
  linked_databases: { type: 'array', maxItems: 200, items: fieldId },
  discussions: { type: 'boolean' }, full_width: { type: 'boolean' },
}, ['version', 'structure', 'pinned', 'details', 'groups', 'linked_databases', 'discussions', 'full_width']);
define('check_database_integrity', 'هویت نماهای پایگاه، محفظه و ردیف‌های سطل را بررسی می‌کند.', object({ database_id: uuid }, ['database_id']));
define('get_database_primary_view', 'نمای حاکم و وضعیت دسترسی آن را می‌خواند.', object({ database_id: uuid }, ['database_id']));
for (const name of ['restore_database_view', 'repair_database_integrity']) define(name,
  'نمای تأییدشده در سطل زباله پایگاه را پس از تهیه نسخه پشتیبان بازیابی می‌کند.', write({
    database_id: uuid, view_id: uuid, expected_revision: revisionSchema, confirm: { type: 'boolean' },
  }, ['database_id', 'view_id', 'expected_revision', 'confirm']), 'write');
define('get_row_detail_layout', 'چیدمان مشترک صفحه جزئیات ردیف‌ها را می‌خواند.', object({
  database_id: uuid, view_id: uuid,
}, ['database_id']));
define('set_row_detail_layout', 'چیدمان مشترک جزئیات ردیف‌ها را در فراداده نمای مالک ذخیره می‌کند.', write({
  database_id: uuid, view_id: uuid, layout: rowLayoutSchema, expected_revision: revisionSchema,
}, ['database_id', 'layout', 'expected_revision']), 'write');
define('reset_row_detail_layout', 'چیدمان جزئیات را به پیش‌فرض برمی‌گرداند.', write({
  database_id: uuid, view_id: uuid, expected_revision: revisionSchema,
}, ['database_id', 'expected_revision']), 'write');
define('set_row_detail_width', 'عرض صفحه جزئیات را تنظیم می‌کند.', write({
  database_id: uuid, view_id: uuid, width: { type: 'string', enum: ['normal', 'full'] }, expected_revision: revisionSchema,
}, ['database_id', 'width', 'expected_revision']), 'write');
for (const name of ['set_row_property_pinned', 'set_row_property_order']) define(name,
  'ترتیب مشخصات صفحه جزئیات را تنظیم می‌کند.', write({ database_id: uuid, view_id: uuid,
    field_ids: { type: 'array', maxItems: 15, items: fieldId }, expected_revision: revisionSchema,
  }, ['database_id', 'field_ids', 'expected_revision']), 'write');
define('set_row_detail_tabs', 'تب‌های مشخصات و زیرجدول‌های جزئیات را تنظیم می‌کند.', write({
  database_id: uuid, view_id: uuid, groups: rowLayoutSchema.properties.groups,
  linked_databases: rowLayoutSchema.properties.linked_databases, expected_revision: revisionSchema,
}, ['database_id', 'groups', 'linked_databases', 'expected_revision']), 'write');
for (const name of ['create_subtable_field', 'set_subtable_relation', 'update_subtable_field']) define(name,
  'نمای زیرجدول را روی یک فیلد ارتباط موجود فعال می‌کند.', write({ database_id: uuid,
    relation_field_id: fieldId, field_id: fieldId, target_database_id: uuid, name: string(200),
    reciprocal_name: string(200), hierarchical: { type: 'boolean' },
    expected_revision: revisionSchema,
  }, ['database_id', 'expected_revision']), 'write');
define('list_subtables', 'زیرجدول‌های ارتباطی قابل دسترس پایگاه را فهرست می‌کند.', object({
  database_id: uuid, view_id: uuid,
}, ['database_id']));
define('set_subtable_visibility', 'نمایش زیرجدول ارتباطی را فعال یا غیرفعال می‌کند و فیلد ارتباط و داده‌ها را نگه می‌دارد.', write({
  database_id: uuid, field_id: fieldId, visible: { type: 'boolean' }, expected_revision: revisionSchema,
}, ['database_id', 'field_id', 'visible', 'expected_revision']), 'write');
define('delete_subtable', 'نمای زیرجدول را حذف می‌کند و ارتباط و ردیف‌های آن را نگه می‌دارد.', write({
  database_id: uuid, field_id: fieldId, expected_revision: revisionSchema,
}, ['database_id', 'field_id', 'expected_revision']), 'write');
define('get_subtable_field', 'تنظیم زیرجدول ارتباطی را می‌خواند.', object({
  database_id: uuid, field_id: fieldId, view_id: uuid,
}, ['database_id', 'field_id']));
define('query_subtable_rows', 'فقط ردیف‌های مرتبط با ردیف جاری را می‌خواند.', object({
  database_id: uuid, row_id: uuid, field_id: fieldId, view_id: uuid, offset: integer(0, 100000), limit: integer(1, 100),
}, ['database_id', 'row_id', 'field_id']));
define('list_subtable_rows', 'ردیف‌های مرتبط با ردیف جاری را فهرست می‌کند.', object({
  database_id: uuid, row_id: uuid, field_id: fieldId, view_id: uuid, offset: integer(0, 100000), limit: integer(1, 100),
}, ['database_id', 'row_id', 'field_id']));
define('reorder_subtables', 'ترتیب زیرجدول‌های موجود در چیدمان مشترک ردیف را تنظیم می‌کند.', write({
  database_id: uuid, view_id: uuid, field_ids: { type: 'array', maxItems: 200, items: fieldId }, expected_revision: revisionSchema,
}, ['database_id', 'field_ids', 'expected_revision']), 'write');

for (const name of ['create_subtable_row', 'update_subtable_row', 'link_subtable_row', 'unlink_subtable_row', 'delete_subtable_row']) {
  const props = { database_id: uuid, row_id: uuid, field_id: fieldId, expected_revision: revisionSchema };
  const required = ['database_id', 'row_id', 'field_id', 'expected_revision'];
  if (name === 'create_subtable_row' || name === 'update_subtable_row') { props.cells = { type: 'object', maxProperties: 100 }; required.push('cells'); }
  if (name !== 'create_subtable_row') { props.target_row_id = uuid; required.push('target_row_id'); }
  if (name === 'update_subtable_row') { props.target_expected_revision = revisionSchema; required.push('target_expected_revision'); }
  if (name === 'delete_subtable_row') { props.confirm = { type: 'boolean' }; required.push('confirm'); }
  define(name, 'ردیف زیرجدول را با حفظ ارتباط و کنترل نسخه مدیریت می‌کند.', write(props, required),
    name === 'delete_subtable_row' ? 'delete' : 'write', name === 'delete_subtable_row');
}

const subtableColumnIds = { type: 'array', minItems: 1, maxItems: 20, items: fieldId };
const subtableFilters = object({
  range: object({ id: fieldId, minimum: { type: ['number', 'null'] }, maximum: { type: ['number', 'null'] }, emptyOnly: { type: 'boolean' } }, ['id', 'minimum', 'maximum', 'emptyOnly']),
  checkbox: object({ id: fieldId, state: { type: 'string', enum: ['checked', 'unchecked', 'unknown'] } }, ['id', 'state']),
  date: object({ id: fieldId, presence: { type: 'string', enum: ['recorded', 'missing', 'invalid', 'between'] },
    from: string(10), to: string(10), start: { type: ['number', 'null'] }, end: { type: ['number', 'null'] }, persian: { type: 'boolean' } }, ['id', 'presence']),
  select: object({ id: fieldId, optionId: fieldId }, ['id', 'optionId']),
});
for (const [name, property, schema] of [
  ['set_subtable_columns', 'columns', subtableColumnIds],
  ['set_subtable_filters', 'filters', subtableFilters],
  ['set_subtable_sorts', 'sorts', { type: 'array', maxItems: 1, items: object({
    id: fieldId, direction: { type: 'string', enum: ['ascending', 'descending'] } }, ['id', 'direction']) }],
]) define(name, 'تنظیم نمای زیرجدول را برای همه ردیف‌های این نما ذخیره می‌کند.', write({
  database_id: uuid, view_id: uuid, field_id: fieldId, expected_revision: revisionSchema, [property]: schema,
}, ['database_id', 'view_id', 'field_id', 'expected_revision', property]), 'write');

specs.push(...printTemplateDefinitions);
export const extendedDefinitions = specs;
const byName = new Map(specs.map((spec) => [spec.name, spec]));

export function validateSchema(schema, value, path = 'arguments', depth = 0) {
  const fail = () => { throw new ToolError('VALIDATION_ERROR', `مقدار ${path} معتبر نیست.`); };
  if (depth > 20) fail();
  if (!schema || !Object.keys(schema).length) return;
  if (Array.isArray(schema.type)) {
    if (value === null && schema.type.includes('null')) return;
    if (typeof value !== 'number' || !schema.type.includes('number')) fail();
    return validateSchema({ ...schema, type: 'number' }, value, path, depth + 1);
  }
  if (schema.type === 'object') {
    if (!value || Array.isArray(value) || typeof value !== 'object') fail();
    if (Object.keys(value).length > (schema.maxProperties ?? 1000)) fail();
    for (const k of schema.required ?? []) if (!Object.hasOwn(value, k)) fail();
    for (const [k, v] of Object.entries(value)) {
      if (!schema.properties?.[k]) { if (schema.additionalProperties === false) fail(); continue; }
      validateSchema(schema.properties[k], v, path + '.' + k, depth + 1);
    }
  } else if (schema.type === 'array') {
    if (!Array.isArray(value) || value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? 1000)) fail();
    for (let i = 0; i < value.length; i++) validateSchema(schema.items ?? {}, value[i], path + '[' + i + ']', depth + 1);
  } else if (schema.type === 'string') {
    if (typeof value !== 'string' || value.length < (schema.minLength ?? 0) || value.length > (schema.maxLength ?? 100000)) fail();
    if (schema.format === 'uuid' && !isUuid(value) || schema.pattern && !new RegExp(schema.pattern).test(value)) fail();
  } else if (schema.type === 'integer') {
    if (!Number.isSafeInteger(value) || value < (schema.minimum ?? 0) || value > (schema.maximum ?? Number.MAX_SAFE_INTEGER)) fail();
  } else if (schema.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value) ||
        schema.minimum !== undefined && value < schema.minimum ||
        schema.maximum !== undefined && value > schema.maximum ||
        schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) fail();
  } else if (schema.type === 'boolean' && typeof value !== 'boolean') fail();
  if (schema.enum && !schema.enum.includes(value)) fail();
}

function flatten(tree) {
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...(Array.isArray(tree.children) ? tree.children.flatMap(flatten) : [])];
}

async function readInBatches(pages, read) {
  const results = [];
  for (let i = 0; i < pages.length; i += 4) {
    const batch = await Promise.allSettled(pages.slice(i, i + 4).map(read));
    const failure = batch.find((item) => item.status === 'rejected');
    if (failure) throw failure.reason;
    results.push(...batch.map((item) => item.value));
  }
  return results;
}

function attachmentPrefix(origin, workspaceId, pageId) {
  try { origin = new URL(origin).origin; } catch { throw new ToolError('UPSTREAM_ERROR', 'نشانی محلی فایل تنظیم نشده است.'); }
  if (!/^https?:\/\//.test(origin)) throw new ToolError('UPSTREAM_ERROR', 'نشانی محلی فایل معتبر نیست.');
  return `${origin}/api/file_storage/${workspaceId}/v1/blob/${pageId}/`;
}

async function readPageAttachments({ cloud, token, workspaceId, origin }, pageId, includeRevision = true) {
  const prefix = attachmentPrefix(origin, workspaceId, pageId);
  const state = await readNativeDocument({ cloud, token, workspaceId, pageId, includeRevision });
  try {
    const { blocks, truncated } = readNativeDocumentBlocks(state.doc);
    const attachments = [];
    for (const block of blocks) {
      if (!['file', 'image', 'video', 'audio', 'pdf'].includes(block.type) || typeof block.data?.url !== 'string') continue;
      const fileId = block.data.url.startsWith(prefix) ? block.data.url.slice(prefix.length) : block.data.url;
      if (!new RegExp(storedFileId.pattern).test(fileId) || fileId.length > storedFileId.maxLength) continue;
      attachments.push({ block_id: block.id, file_id: fileId, name: typeof block.data.name === 'string' ? block.data.name : null });
    }
    return { attachments, truncated, ...(includeRevision ? { revision: state.revision } : {}) };
  } finally { state.doc.destroy(); }
}

async function readRowAttachmentFields({ cloud, token, workspaceId }, base, databaseId, write = false) {
  await databaseAccess(cloud, token, base, databaseId, write);
  const db = await readNativeDatabase({ cloud, token, workspaceId, databaseId, includeRevision: false });
  try { return new Set(describeNativeFields(db).filter((field) => field.type === 14).map((field) => field.id)); }
  finally { db.doc.destroy(); }
}

async function readRowAttachmentIds(cloud, token, base, databaseId) {
  const refs = await cloud(base + '/database/' + databaseId + '/row', token);
  if (!Array.isArray(refs)) throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف متعلق به این پایگاه نیست.');
  return new Set(refs.map((row) => row.id));
}

const normalizeTitle = (value) => String(value ?? '').normalize('NFKC').replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLocaleLowerCase('fa').trim();

function paginateTitles(items, args) {
  const signature = digest([normalizeTitle(args.query), items]);
  let offset = 0;
  if (args.cursor) {
    let cursor;
    try { cursor = JSON.parse(Buffer.from(args.cursor, 'base64url').toString('utf8')); } catch { /* rejected below */ }
    if (cursor?.signature !== signature || !Number.isSafeInteger(cursor.offset) || cursor.offset < 0 || cursor.offset > items.length) {
      throw new ToolError('VERSION_CONFLICT', 'نتیجه جست‌وجو تغییر کرده است؛ از ابتدا تلاش کنید.');
    }
    offset = cursor.offset;
  }
  const end = Math.min(offset + (args.limit ?? 50), items.length);
  return { results: items.slice(offset, end), total: items.length, has_more: end < items.length,
    next_cursor: end < items.length ? Buffer.from(JSON.stringify({ offset: end, signature })).toString('base64url') : null };
}

function checkedRestoreJob(job, workspaceId, databaseId, versionId, jobId) {
  if (!job || !isUuid(job.job_id) || job.workspace_id !== workspaceId || job.database_id !== databaseId ||
      versionId && job.target_version !== versionId || jobId && job.job_id !== jobId || typeof job.state !== 'string' ||
      job.state === 'succeeded' && !isUuid(job.result?.pre_restore_version)) {
    throw new ToolError('UPSTREAM_ERROR', 'شناسه درخواست بازیابی با پایگاه موردنظر مطابقت ندارد.', true);
  }
  return job;
}

function safePagePath(base, id) { return base + '/page-view/' + id; }

async function workspaceInfo(cloud, token, workspaceId) {
  const list = await cloud('/api/workspace?include_role=true', token);
  const workspace = Array.isArray(list) && list.find((w) => (w.workspace_id ?? w.id) === workspaceId);
  if (!workspace || !['Owner', 'Member', 'owner', 'member', 1, 2].includes(workspace.role)) {
    throw new ToolError('PERMISSION_DENIED', 'دسترسی به فضای کاری مجاز نیست.');
  }
  return workspace;
}

export async function databaseAccess(cloud, token, base, id, write = false) {
  if (!isUuid(id)) throw new ToolError('VALIDATION_ERROR', 'شناسه پایگاه داده معتبر نیست.');
  // The Cloud permission endpoint is used by the web client. Fail closed if absent.
  const permission = await cloud(`${base}/collab/${id}/permission?collab_type=1`, token);
  if (permission?.object_id !== id || permission?.collab_type !== 1 ||
      permission?.can_read !== true || write && permission?.can_write !== true) {
    throw new ToolError('PERMISSION_DENIED', 'مجوز لازم برای این پایگاه داده تأیید نشد.');
  }
  if (write) {
    if (!isUuid(permission.governing_view_id)) throw new ToolError('PERMISSION_DENIED', 'نمای مجاز پایگاه داده مشخص نیست.');
    let view;
    try {
      view = await cloud(base + '/folder?' + new URLSearchParams({ root_view_id: permission.governing_view_id, depth: '1' }), token);
    } catch (error) {
      if (error.diagnostics?.cloud_code !== 1012 || error.diagnostics?.stage !== 'folder_read') throw error;
      // Folder reads can trigger a legacy folder migration requiring write
      // access. The page endpoint reads the specific view and its lock state.
      try {
        const page = await cloud(safePagePath(base, permission.governing_view_id), token);
        view = page?.view;
        const extra = viewExtra(view);
        if (view?.view_id !== permission.governing_view_id ||
            !Object.hasOwn(view, 'is_locked') || ![false, null, true].includes(view.is_locked) ||
            !([1, 2, 3].includes(view.layout) ||
              view.layout === 0 && extra.is_database_container === true && extra.database_id === id)) {
          throw new ToolError('PERMISSION_DENIED', 'نمای پایگاه داده تأیید نشد.', false, { stage: 'database_view_lookup', cause: 'invalid_page_view' });
        }
      } catch (pageError) {
        if (pageError.diagnostics?.cloud_code !== 1012 || pageError.diagnostics?.stage !== 'page_read') throw pageError;
        // Older installations may expose the view only through the filtered tree.
        let tree;
        try {
          tree = await cloud(base + '/folder?' + new URLSearchParams({ depth: '10' }), token);
        } catch (treeError) {
          if (treeError.diagnostics) treeError.diagnostics = { ...treeError.diagnostics, lookup: 'workspace_tree_after_page_denial' };
          throw treeError;
        }
        const pending = tree?.view_id === base.split('/').at(-1) ? [tree] : [];
        const matches = [];
        let visited = 0;
        while (pending.length && visited++ < 20000) {
          const entry = pending.pop();
          if (entry?.view_id === permission.governing_view_id) matches.push(entry);
          if (Array.isArray(entry?.children)) pending.push(...entry.children);
        }
        if (pending.length || matches.length !== 1 || !Object.hasOwn(matches[0], 'is_locked') ||
            ![false, null, true].includes(matches[0].is_locked)) {
          throw new ToolError('PERMISSION_DENIED', 'نمای پایگاه داده تأیید نشد.', false, { stage: 'database_view_lookup', cause: 'view_not_visible' });
        }
        view = matches[0];
      }
    }
    if (view?.view_id !== permission.governing_view_id || view.is_locked === true)
      throw new ToolError('PERMISSION_DENIED', 'پایگاه داده قفل است یا نمای آن تأیید نشد.');
  }
}

async function assertPageWritable(cloud, token, base, id) {
  const view = await cloud(base + '/folder?' + new URLSearchParams({ root_view_id: id, depth: '1' }), token);
  if (view?.view_id !== id || view.is_locked === true)
    throw new ToolError('PERMISSION_DENIED', 'صفحه قفل است یا مجوز ویرایش آن تأیید نشد.');
  if (view.access_level !== undefined) {
    if (![30, 50].includes(view.access_level)) throw new ToolError('PERMISSION_DENIED', 'مجوز ویرایش صفحه تأیید نشد.');
    return view;
  }
  const permission = view.is_space === true
    ? await cloud(base + '/spaces/' + id + '/permission', token)
    : await cloud(base + '/collab/' + id + '/permission?collab_type=0', token);
  if (view.is_space === true ? permission?.space_id !== id || permission.can_edit_sidebar !== true
    : permission?.object_id !== id || permission.collab_type !== 0 || permission.can_write !== true)
    throw new ToolError('PERMISSION_DENIED', 'مجوز ویرایش صفحه تأیید نشد.');
  return view;
}

function pageRevision(view) {
  if (!view || typeof view !== 'object' || !isUuid(view.view_id)) throw new ToolError('RESOURCE_NOT_FOUND', 'صفحه پیدا نشد.');
  const { view_id, parent_view_id, name, icon, is_locked, extra, version, last_edited_time } = view;
  return digest({ view_id, parent_view_id, name, icon, is_locked, extra, version, last_edited_time });
}

async function createField(cloud, token, base, path, field, nativeContext) {
  const body = { name: field.name, field_type: fieldTypes[field.type] };
  if (field.expected_revision && !['created_by', 'last_edited_by'].includes(field.type)) {
    throw new ToolError('VALIDATION_ERROR', 'نسخه ورودی برای فیلدهای انتساب بومی پشتیبانی می‌شود.');
  }
  if (field.single_person !== undefined && field.type !== 'person') {
    throw new ToolError('VALIDATION_ERROR', 'انتخاب یک نفر فقط برای فیلد شخص معتبر است.');
  }
  if (field.type === 'person') {
    const options = { is_single_select: field.single_person ?? false, fill_with_creator: false, disable_notification: false };
    body.type_option_data = { ...options, persons: '[]', content: JSON.stringify({ ...options, persons: [] }) };
  } else if (field.type === 'media') {
    body.type_option_data = { content: JSON.stringify({ hide_file_names: true }) };
  } else if (['created_time', 'last_edited_time'].includes(field.type)) {
    body.type_option_data = { include_time: true,
      content: JSON.stringify({ field_type: fieldTypes[field.type], include_time: true }) };
  }
  if (field.type === 'relation') {
    if (!isUuid(field.target_database_id)) throw new ToolError('VALIDATION_ERROR', 'پایگاه مقصد ارتباط لازم است.');
    await databaseAccess(cloud, token, base, field.target_database_id);
    body.type_option_data = { database_id: field.target_database_id };
  } else if (field.target_database_id) {
    throw new ToolError('VALIDATION_ERROR', 'پایگاه مقصد فقط برای فیلد ارتباط معتبر است.');
  }
  if (['created_by', 'last_edited_by'].includes(field.type)) {
    const native = await readNativeDatabase(nativeContext);
    let revision;
    try {
      revision = native.revision;
      if (field.expected_revision && field.expected_revision !== revision) throw new ToolError('VERSION_CONFLICT', 'ساختار پایگاه تغییر کرده است.');
      if (describeNativeFields(native).some((item) => item.name === field.name)) throw new ToolError('VALIDATION_ERROR', 'نام فیلد تکراری است.');
    } finally { native.doc.destroy(); }
    const id = randomBytes(6).toString('base64url');
    await mutateNativeDatabase(nativeContext, revision, (state) => addNativeField(state, { id, name: field.name, type: fieldTypes[field.type], options: {} }));
    return id;
  }
  return cloud(path + '/fields', token, { method: 'POST', body });
}

// The Cloud field DTO can omit relation or person settings. Read them from
// the same database collab that the web editor uses before accepting writes.
async function hydrateRelationFields(context, fields, cellObjects) {
  const ids = new Set(cellObjects.flatMap((cells) => Object.keys(cells)));
  if (!fields.some((field) => ids.has(field.id) && ['relation', 'person'].includes(String(field.field_type).toLowerCase()))) return fields;
  const state = await readNativeDatabase({ ...context, includeRevision: false });
  try {
    const native = new Map(describeNativeFields(state).map((field) => [field.id, field]));
    return fields.map((field) => {
      const type = String(field.field_type).toLowerCase();
      if (!ids.has(field.id) || !['relation', 'person'].includes(type)) return field;
      const current = native.get(field.id);
      if (type === 'person') {
        if (current?.type !== 15) throw new ToolError('VERSION_CONFLICT', 'ساختار فیلد شخص تغییر کرده است.');
        return { ...field, type_option: current.options };
      }
      if (current?.type !== 10 || !isUuid(current.options.database_id)) {
        throw new ToolError('VERSION_CONFLICT', 'ساختار فیلد ارتباطی تغییر کرده است.');
      }
      return { ...field, type_option: current.options };
    });
  } finally { state.doc.destroy(); }
}

async function validateCells(cloud, token, base, fields, cells, allowTwoWay = false) {
  if (!Array.isArray(fields)) throw new ToolError('UPSTREAM_ERROR', 'ساختار فیلدها معتبر نیست.', true);
  const result = {};
  const targets = new Map();
  let people;
  for (const [id, value] of Object.entries(cells)) {
    const field = fields.find((f) => f.id === id);
    if (!field) throw new ToolError('VALIDATION_ERROR', 'فیلد در پایگاه داده وجود ندارد.', false, { field_id: id });
    const type = String(field.field_type).toLowerCase();
    const invalid = () => { throw new ToolError('INVALID_FIELD_TYPE', 'مقدار با نوع فیلد سازگار نیست.', false, { field_id: id }); };
    if (type === 'relation') {
      const target = field.type_option?.database_id;
      const ids = Array.isArray(value) ? value : value?.row_ids;
      if (!isUuid(target) || !Array.isArray(ids) || ids.length > 100 || ids.some((v) => !isUuid(v)) || new Set(ids).size !== ids.length) invalid();
      const limit = Number(field.type_option?.source_limit ?? 0);
      if (![0, 1].includes(limit)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'محدودیت ارتباط پشتیبانی نمی‌شود.');
      if (limit === 1 && ids.length > 1) throw new ToolError('LIMIT_EXCEEDED', 'این فیلد فقط یک ارتباط می‌پذیرد.');
      if (field.type_option?.is_two_way && !allowTwoWay) {
        throw new ToolError('UNSUPPORTED_CAPABILITY', 'برای ارتباط دوطرفه از ویرایش تکی ردیف استفاده کنید.');
      }
      if (!targets.has(target)) {
        await databaseAccess(cloud, token, base, target);
        const refs = await cloud(base + '/database/' + target + '/row', token);
        if (!Array.isArray(refs)) throw new ToolError('UPSTREAM_ERROR', 'ردیف‌های مقصد معتبر نیستند.', true);
        targets.set(target, new Set(refs.map((r) => r.id)));
      }
      if (ids.some((v) => !targets.get(target).has(v))) throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف ارتباطی در پایگاه مقصد پیدا نشد.');
      result[id] = { row_ids: ids };
    } else if (type === 'richtext' || type === 'text') {
      if (typeof value !== 'string') invalid();
      result[id] = value;
    } else if (type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) invalid();
      result[id] = value;
    } else if (type === 'checkbox') {
      if (typeof value !== 'boolean') invalid();
      result[id] = value;
    } else if (type === 'person') {
      if (!Array.isArray(value) || value.length > 100 || value.some((person) => !isUuid(person)) ||
          new Set(value).size !== value.length) invalid();
      let options = field.type_option;
      if (typeof options?.content === 'string') {
        try { options = { ...JSON.parse(options.content), ...options }; } catch { invalid(); }
      }
      if (!options || typeof options.is_single_select !== 'boolean' || options.is_single_select && value.length > 1) invalid();
      if (!people) {
        const directory = await cloud(base + '/mentionable-person', token);
        if (!Array.isArray(directory?.persons)) throw new ToolError('UPSTREAM_ERROR', 'فهرست افراد قابل انتخاب معتبر نیست.', true);
        people = new Set(directory.persons.filter((p) => p.invited === false && isUuid(p.person_id ?? p.uuid))
          .map((p) => p.person_id ?? p.uuid));
      }
      if (value.some((person) => !people.has(person))) {
        throw new ToolError('PERMISSION_DENIED', 'یکی از افراد در فضای کاری قابل انتخاب نیست.');
      }
      result[id] = value;
    } else if (type === 'checklist') {
      if (!value || typeof value !== 'object' || Array.isArray(value) ||
          Object.keys(value).some((key) => !['options', 'selected_option_ids'].includes(key)) ||
          !Array.isArray(value.options) || value.options.length > 100 || !Array.isArray(value.selected_option_ids) ||
          value.selected_option_ids.length > 100 ||
          value.options.some((option) => !option || typeof option !== 'object' ||
            Object.keys(option).some((key) => !['id', 'name', 'color'].includes(key)) ||
            typeof option.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(option.id) ||
            typeof option.name !== 'string' || !option.name.trim() || option.name.length > 200 ||
            !selectOptionColors.includes(option.color)) ||
          new Set(value.options.map((option) => option.id)).size !== value.options.length ||
          new Set(value.selected_option_ids).size !== value.selected_option_ids.length ||
          value.selected_option_ids.some((selected) => !value.options.some((option) => option.id === selected))) invalid();
      result[id] = { options: value.options, selected_option_ids: value.selected_option_ids };
    } else if (type === 'datetime' || type === 'date') {
      const validDate = (date) => {
        if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(date) ||
            !Number.isFinite(Date.parse(date))) return false;
        const day = date.slice(0, 10), parsed = new Date(day + 'T00:00:00Z');
        return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day &&
          (date.length === 10 || Number(date.slice(11, 13)) < 24);
      };
      if (typeof value === 'string') {
        if (!validDate(value)) invalid();
      } else {
        if (!value || Array.isArray(value) || typeof value !== 'object' ||
            Object.keys(value).some((key) => !['start', 'end', 'include_time'].includes(key)) ||
            !validDate(value.start) || value.end !== undefined && (!validDate(value.end) || Date.parse(value.end) < Date.parse(value.start)) ||
            value.include_time !== undefined && typeof value.include_time !== 'boolean') invalid();
      }
      result[id] = value;
    } else if (type === 'url') {
      try { if (!['http:', 'https:'].includes(new URL(value).protocol)) invalid(); } catch { invalid(); }
      if (typeof value !== 'string') invalid();
      result[id] = value;
    } else if (type === 'singleselect' || type === 'multiselect') {
      let optionData = field.type_option?.content ?? field.type_option;
      if (typeof optionData === 'string') {
        try { optionData = JSON.parse(optionData); } catch { optionData = null; }
      }
      const options = optionData?.options;
      const values = Array.isArray(value) ? value : [value];
      if (!Array.isArray(options) || values.length > 100 || type === 'singleselect' && values.length !== 1) invalid();
      const selected = values.map((v) => options.find((o) => typeof v === 'string' ? o.name === v : v && (v.id ? o.id === v.id : o.name === v.name)));
      if (selected.some((o) => !o)) invalid();
      result[id] = selected.map((o) => ({ id: o.id }));
    } else {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوشتن مستقیم در این نوع فیلد پشتیبانی نمی‌شود.', false, { field_id: id });
    }
  }
  return result;
}

// Each side has its own collab revision and permission. Cross-row writes are
// sequential, so an interrupted operation must identify the rows to inspect.
async function updateRowWithReciprocal(context, fields, cells, expectedRevision, actorUid) {
  const { cloud, token, workspaceId, databaseId, rowId } = context;
  const base = '/api/workspace/' + workspaceId;
  const twoWay = fields.filter((field) => Object.hasOwn(cells, field.id) && field.type_option?.is_two_way);
  if (!twoWay.length) return updateNativeRow(context, fields, cells, expectedRevision, actorUid);
  if (twoWay.length !== 1) throw new ToolError('UNSUPPORTED_CAPABILITY', 'هر بار یک ارتباط دوطرفه را تغییر دهید.');
  const field = twoWay[0], option = field.type_option;
  const targetId = option.database_id, reciprocalId = option.reciprocal_field_id;
  if (!isUuid(targetId) || typeof reciprocalId !== 'string' || ![0, 1].includes(Number(option.source_limit ?? 0)) ||
      Number(option.target_limit ?? 0) !== 0) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'این نوع ارتباط دوطرفه پشتیبانی نمی‌شود.');
  }
  await databaseAccess(cloud, token, base, targetId, true);
  const target = await readNativeDatabase({ cloud, token, workspaceId, databaseId: targetId });
  let reciprocalLimit;
  try {
    const reverse = describeNativeFields(target).find((f) => f.id === reciprocalId);
    if (reverse?.type !== 10 || reverse.options.is_two_way !== true ||
        reverse.options.database_id !== databaseId || reverse.options.reciprocal_field_id !== field.id ||
        ![0, 1].includes(Number(reverse.options.source_limit ?? 0)) || Number(reverse.options.target_limit ?? 0) !== 0) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار ارتباط معکوس سازگار نیست.');
    }
    reciprocalLimit = Number(reverse.options.source_limit ?? 0);
  } finally { target.doc.destroy(); }
  if (option.hambaft_hierarchy_role) {
    if (targetId !== databaseId || !['parent', 'children'].includes(option.hambaft_hierarchy_role)) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار سلسله‌مراتب معتبر نیست.');
    }
    const parentField = option.hambaft_hierarchy_role === 'parent' ? field.id : reciprocalId;
    const proposed = cells[field.id].row_ids;
    if (proposed.includes(rowId)) throw new ToolError('VALIDATION_ERROR', 'ردیف نمی‌تواند به خودش متصل شود.');
    // Walk the proposed parent's ancestors before either side is written.
    const forbidden = new Set(option.hambaft_hierarchy_role === 'parent' ? [rowId] : proposed);
    let cursor = option.hambaft_hierarchy_role === 'parent' ? proposed[0] : rowId;
    const seen = new Set();
    while (cursor) {
      if (forbidden.has(cursor) || seen.has(cursor)) throw new ToolError('VALIDATION_ERROR', 'این ارتباط چرخه ایجاد می‌کند.');
      if (seen.size >= 100) throw new ToolError('LIMIT_EXCEEDED', 'بررسی سلسله‌مراتب تا ۱۰۰ ردیف پشتیبانی می‌شود.');
      seen.add(cursor);
      const ancestor = await readNativeRow({ ...context, rowId: cursor, includeRevision: false });
      try {
        const parents = readNativeRelationIds(ancestor, parentField);
        if (parents.length > 1) throw new ToolError('VERSION_CONFLICT', 'ردیف بیش از یک والد دارد.');
        cursor = parents[0];
      } finally { ancestor.doc.destroy(); }
    }
  }
  const source = await readNativeRow({ ...context, write: true });
  let previous, sourceSnapshot;
  try {
    if (source.revision !== expectedRevision) throw new ToolError('VERSION_CONFLICT', 'ردیف پس از خواندن تغییر کرده است.');
    previous = readNativeRelationIds(source, field.id);
    sourceSnapshot = snapshotNativeCells(source, Object.keys(cells));
    applyNativeCells(source, fields, cells, actorUid);
  } finally { source.doc.destroy(); }
  const next = cells[field.id].row_ids;
  // Check retained links too, so a caller can repair an interrupted mirror
  // by submitting the current source value with its latest revision.
  const affected = [...new Set([...previous.filter((id) => !next.includes(id)), ...next])];
  if (affected.length > 20 || targetId === databaseId && affected.includes(rowId)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'حداکثر ۲۰ ردیف مقصد و بدون ارتباط ردیف با خودش پشتیبانی می‌شود.');
  }
  const refs = await cloud(base + '/database/' + targetId + '/row', token);
  if (!Array.isArray(refs) || affected.some((id) => !refs.some((r) => r.id === id))) {
    throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف مقصد ارتباط معکوس پیدا نشد.');
  }
  const updates = [];
  const reverseFields = [{ id: reciprocalId, field_type: 'Relation' }];
  for (const id of affected) {
    const targetContext = { cloud, token, workspaceId, databaseId: targetId, rowId: id };
    const row = await readNativeRow({ ...targetContext, write: true });
    try {
      const old = readNativeRelationIds(row, reciprocalId);
      const ids = next.includes(id) ? [...new Set([...old, rowId])] : old.filter((r) => r !== rowId);
      if (reciprocalLimit === 1 && ids.length > 1) {
        throw new ToolError('VERSION_CONFLICT', 'ارتباط معکوس مقصد از قبل به ردیف دیگری وصل است.');
      }
      if (ids.length > 100) throw new ToolError('VALIDATION_ERROR', 'تعداد ارتباط‌های مقصد بیش از حد مجاز است.');
      if (ids.length === old.length && ids.every((value, index) => value === old[index])) continue;
      const values = { [reciprocalId]: { row_ids: ids } };
      const snapshot = snapshotNativeCells(row, [reciprocalId]);
      applyNativeCells(row, reverseFields, values, actorUid);
      updates.push({ context: targetContext, revision: row.revision, values,
        snapshot });
    } finally { row.doc.destroy(); }
  }
  const confirmed = [], applied = [];
  let sourceConfirmed = false, currentId = rowId, sourceAfter;
  try {
    sourceAfter = await updateNativeRow(context, fields, cells, expectedRevision, actorUid);
    sourceConfirmed = true;
    for (const item of updates) {
      currentId = item.context.rowId;
      const saved = await updateNativeRow(item.context, reverseFields, item.values, item.revision, actorUid);
      applied.push({ ...item, after: saved.revision });
      confirmed.push(currentId);
    }
  } catch (error) {
    // Compensate only writes whose returned revision is still current. An
    // uncertain write is never repeated or overwritten automatically.
    const restored = [], restoreFailed = [];
    const definitive = error instanceof ToolError && ['VERSION_CONFLICT', 'PERMISSION_DENIED',
      'VALIDATION_ERROR', 'RESOURCE_NOT_FOUND'].includes(error.code);
    for (const item of definitive ? [...applied].reverse() : []) {
      try {
        await restoreNativeCells(item.context, [reciprocalId], item.snapshot, item.after, actorUid);
        restored.push(item.context.rowId);
      } catch { restoreFailed.push(item.context.rowId); }
    }
    let sourceRestored = false;
    if (sourceConfirmed && definitive) {
      try {
        await restoreNativeCells(context, Object.keys(cells), sourceSnapshot, sourceAfter.revision, actorUid);
        sourceRestored = true;
      } catch { /* Preserve concurrent changes for reconciliation. */ }
    }
    throw new ToolError('PARTIAL_FAILURE', 'نتیجه همگام‌سازی ارتباط دوطرفه کامل تأیید نشد. ردیف‌ها را بررسی کنید.', false,
      { source_row_id: rowId, source_confirmed: sourceConfirmed, target_database_id: targetId,
        confirmed_target_rows: confirmed, uncertain_row_id: currentId, cause: error.code ?? 'UPSTREAM_ERROR',
        rollback: { attempted: definitive, source_restored: sourceRestored, restored_target_rows: restored, failed_target_rows: restoreFailed } });
  }
  return { row_id: rowId, accepted: true, reciprocal_row_ids: confirmed };
}

// Row creation uses the Cloud creation API, followed by the same reciprocal
// update used for editing. Validate every destination before creating any rows.
async function prepareRowCreations(context, databaseId, rows) {
  const { cloud, token, workspaceId, userId } = context;
  const base = '/api/workspace/' + workspaceId, path = base + '/database/' + databaseId;
  const native = { cloud, token, workspaceId, databaseId };
  await databaseAccess(cloud, token, base, databaseId, true);
  const fields = await hydrateRelationFields(native, await cloud(path + '/fields', token), rows);
  const plans = [];
  let linkCount = 0;
  let needsPostUpdate = false;
  const checked = new Map(), plannedTargets = new Set();
  for (const input of rows) {
    const cells = await validateCells(cloud, token, base, fields, input, true);
    const relations = fields.filter((field) => Object.hasOwn(cells, field.id) && field.type_option?.is_two_way);
    if (relations.length > 1) throw new ToolError('UNSUPPORTED_CAPABILITY', 'ساخت ردیف با بیش از یک ارتباط دوطرفه پشتیبانی نمی‌شود.');
    const initial = { ...cells }, postCells = {};
    for (const field of fields.filter((f) => ['person', 'checklist', 'date', 'datetime'].includes(String(f.field_type).toLowerCase()) && Object.hasOwn(cells, f.id))) {
      postCells[field.id] = cells[field.id];
      delete initial[field.id];
      needsPostUpdate = true;
    }
    // Native relation cells use a Y.Array in the editor. Cloud's row creation
    // writes a plain JSON array, so apply relations through the native writer.
    for (const field of fields.filter((f) => String(f.field_type).toLowerCase()==='relation' &&
      !f.type_option?.is_two_way && Object.hasOwn(cells,f.id))) {
      postCells[field.id]=cells[field.id].row_ids;
      delete initial[field.id];
      needsPostUpdate=true;
    }
    const relation = relations[0];
    if (!relation) { plans.push({ initial, postCells }); continue; }
    const option = relation.type_option, ids = cells[relation.id].row_ids;
    if (!isUuid(option.database_id) || typeof option.reciprocal_field_id !== 'string' ||
        ![0, 1].includes(Number(option.source_limit ?? 0)) || Number(option.target_limit ?? 0) || ids.length > 20 ||
        (linkCount += ids.length) > 50) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'ساختار یا تعداد ارتباط دوطرفه پشتیبانی نمی‌شود.');
    }
    if (!checked.has(relation.id)) {
      await databaseAccess(cloud, token, base, option.database_id, true);
      const target = await readNativeDatabase({ ...native, databaseId: option.database_id });
      try {
        const reverse = describeNativeFields(target).find((f) => f.id === option.reciprocal_field_id);
        if (reverse?.type !== 10 || reverse.options.is_two_way !== true || reverse.options.database_id !== databaseId ||
            reverse.options.reciprocal_field_id !== relation.id || ![0, 1].includes(Number(reverse.options.source_limit ?? 0)) ||
            Number(reverse.options.target_limit ?? 0)) throw new ToolError('VERSION_CONFLICT', 'ساختار ارتباط معکوس سازگار نیست.');
        checked.set(relation.id, Number(reverse.options.source_limit ?? 0));
      } finally { target.doc.destroy(); }
    }
    for (const id of ids) {
      const row = await readNativeRow({ ...native, databaseId: option.database_id, rowId: id, write: true });
      try {
        const existing = readNativeRelationIds(row, option.reciprocal_field_id);
        const key = JSON.stringify([option.database_id, option.reciprocal_field_id, id]);
        if (checked.get(relation.id) === 1 && (existing.length || plannedTargets.has(key))) {
          throw new ToolError('VERSION_CONFLICT', 'ارتباط معکوس مقصد از قبل به ردیف دیگری وصل است.');
        }
        plannedTargets.add(key);
      } finally { row.doc.destroy(); }
    }
    postCells[relation.id] = ids;
    delete initial[relation.id];
    needsPostUpdate = true;
    plans.push({ initial, postCells });
  }
  let schemaRevision;
  if (needsPostUpdate) {
    const state = await readNativeDatabase(native);
    try { schemaRevision = digest(describeNativeFields(state)); } finally { state.doc.destroy(); }
    const profile = await cloud('/api/user/profile', token);
    if (profile?.uuid !== userId || !/^\d+$/.test(profile.uid_string ?? '')) {
      throw new ToolError('PERMISSION_DENIED', 'شناسه نویسنده تغییر تأیید نشد.');
    }
  }
  return { plans, schemaRevision };
}

const rowPreflightErrors = new WeakSet();

async function rowPreflight(check) {
  try { return await check(); }
  catch (error) {
    if (error instanceof Error) rowPreflightErrors.add(error);
    throw error;
  }
}

function rowCreationProgress(context, args, total) {
  const { store, userId, workspaceId } = context;
  const operationId = digest([userId, workspaceId, args.idempotency_key]);
  const name = total === 1 && !args.rows ? 'create_database_row' : 'bulk_create_database_rows';
  return async (index, stage, rowId) => {
    if (!store) return;
    await updateStoreOperation(store, operationId, (operation) => {
      if (!operation || operation.status !== 'pending' || operation.name !== name ||
          operation.fingerprint !== digest([name, args])) return;
      const progress = operation.row_creation ??= { database_id: args.database_id, total, rows: [] };
      progress.index = index;
      progress.stage = stage;
      if (rowId) {
        const row = progress.rows.find((entry) => entry.index === index);
        if (row) Object.assign(row, { row_id: rowId, complete: stage === 'complete' });
        else progress.rows.push({ index, row_id: rowId, complete: stage === 'complete' });
      }
    });
  };
}

async function createPreparedRow(context, databaseId, plan, schemaRevision, key, progress, index) {
  const { cloud, token, workspaceId } = context;
  const base = '/api/workspace/' + workspaceId;
  if (schemaRevision) {
    const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId });
    try {
      if (digest(describeNativeFields(state)) !== schemaRevision) throw new ToolError('VERSION_CONFLICT', 'ساختار پایگاه هنگام ساخت ردیف تغییر کرده است.');
    } finally { state.doc.destroy(); }
  }
  await progress(index, 'creating');
  const rowId = await cloud(base + '/database/' + databaseId + '/row', token, {
    method: 'POST', body: { cells: plan.initial, document: null },
  });
  if (!isUuid(rowId)) throw new ToolError('PARTIAL_FAILURE', 'شناسه ردیف ساخته‌شده تأیید نشد.', false, { stage: 'create' });
  const needsPostUpdate = Object.keys(plan.postCells ?? {}).length > 0;
  await progress(index, needsPostUpdate ? 'finishing' : 'complete', rowId);
  if (needsPostUpdate) {
    try {
      const row = await readNativeRow({ cloud, token, workspaceId, databaseId, rowId, write: true });
      let revision;
      try { revision = row.revision; } finally { row.doc.destroy(); }
      await executeExtended('update_database_row', { database_id: databaseId, row_id: rowId,
        cells: plan.postCells, expected_revision: revision,
        idempotency_key: key }, context);
    } catch (error) {
      throw new ToolError('PARTIAL_FAILURE', 'ردیف ساخته شد اما تکمیل فیلدهای آن تأیید نشد.', false,
        { created_row_id: rowId, cause: error.code ?? 'UPSTREAM_ERROR' });
    }
    await progress(index, 'complete', rowId);
  }
  return rowId;
}

// Cloud creates a grid with three default fields and three blank rows. Apply
// explicit creation options only to the newly created database, after checking
// that its defaults have not acquired user data.
export async function configureCreatedDatabase(native, viewId, args) {
  if (args.create_default_fields !== false && args.create_sample_rows !== false && !args.primary_field && !args.default_view) return;
  const state = await readNativeDatabase(native);
  let revision, defaults, rowIds;
  try {
    revision = state.revision;
    defaults = describeNativeFields(state);
    const views = state.database.get('views');
    const view = views instanceof Y.Map && views.get(viewId), orders = view instanceof Y.Map && view.get('row_orders');
    const inlineId = state.database.get('metas')?.get?.('iid');
    const inline = views instanceof Y.Map && views.get(inlineId);
    // Cloud may keep an internal inline view alongside the visible grid tab.
    // Only accept it when both views describe the same database and rows.
    const matchingInline = views instanceof Y.Map && views.size === 2 && inlineId !== viewId &&
      inline instanceof Y.Map && inline.get('id') === inlineId && inline.get('database_id') === native.databaseId &&
      Number(inline.get('layout')) === 0 && inline.get('row_orders') instanceof Y.Array &&
      orders instanceof Y.Array && JSON.stringify(inline.get('row_orders').toArray().map(r => [r?.id, !!r?.is_deleted])) ===
        JSON.stringify(orders.toArray().map(r => [r?.id, !!r?.is_deleted]));
    if (!(views instanceof Y.Map) || views.size !== 1 && !matchingInline ||
        !(view instanceof Y.Map) || view.get('id') !== viewId || view.get('database_id') !== native.databaseId ||
        Number(view.get('layout')) !== 0 || !(orders instanceof Y.Array) || defaults.length !== 3 ||
        !defaults.some((f) => f.is_primary && f.name === 'Name' && f.type === 0) ||
        !defaults.some((f) => !f.is_primary && f.name === 'Type' && f.type === 3) ||
        !defaults.some((f) => !f.is_primary && f.name === 'Done' && f.type === 5)) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار اولیه پایگاه تغییر کرده است.');
    }
    const rows = orders.toArray();
    if (rows.length > 3 || rows.some((r) => !isUuid(r?.id) || r.is_deleted)) {
      throw new ToolError('VERSION_CONFLICT', 'ردیف‌های اولیه پایگاه تغییر کرده‌اند.');
    }
    rowIds = rows.map((r) => r.id);
  } finally { state.doc.destroy(); }
  if (args.create_sample_rows === false || args.create_default_fields === false) {
    for (const rowId of rowIds) {
      const row = await readNativeRow({ ...native, rowId, write: true });
      try {
        const cells = row.row.get('cells');
        for (const [id, cell] of cells.entries()) {
          const field = defaults.find((f) => f.id === id);
          const value = cell instanceof Y.Map && cell.get('data');
          const empty = value == null || value === '' || value === false ||
            field?.type === 5 && ['No', 'no', 'false', '0'].includes(String(value)) ||
            value instanceof Y.Array && value.length === 0 || value instanceof Y.Text && value.length === 0;
          if (!field || !(cell instanceof Y.Map) || !empty) throw new ToolError('VERSION_CONFLICT', 'ردیف اولیه دارای داده است.');
        }
        const comment=row.doc.getMap('data').get('comment');
        if (comment!=null && comment!=='' && !(comment instanceof Y.Map && comment.size===0) &&
            !(comment instanceof Y.Array && comment.length===0)) {
          throw new ToolError('VERSION_CONFLICT', 'ردیف اولیه دارای نظر است.');
        }
      } finally { row.doc.destroy(); }
    }
  }
  await mutateNativeDatabase(native, revision, (current) => {
    if (args.create_sample_rows === false && rowIds.length) changeRowOrders(current, rowIds, true);
    if (args.create_default_fields === false) {
      for (const field of defaults.filter((f) => !f.is_primary)) deleteNativeSimpleField(current, field.id);
    }
    if (args.primary_field) renameNativeField(current, defaults.find((f) => f.is_primary).id, args.primary_field.name);
    if (args.default_view) renameNativeView(current, viewId, args.default_view.name);
  });
}

async function confirmNativeDatabase(native, matches) {
  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
    const state = await readNativeDatabase(native);
    try {
      if (matches(state)) return state.revision;
    } catch (error) {
      if (error.code !== 'RESOURCE_NOT_FOUND') throw error;
    } finally { state.doc.destroy(); }
  }
  throw new ToolError('PARTIAL_FAILURE', 'نتیجه تغییر در Cloud تأیید نشد.', false, { stage: 'verify' });
}

function hasNativeRelation(state, definition) {
  const field = describeNativeFields(state).find((item) => item.id === definition.id);
  return Boolean(field && field.name === definition.name && field.type === definition.type &&
    Object.entries(definition.options).every(([key, value]) => field.options[key] === value));
}

function hasDashboardSources(state, viewId, widgets) {
  const view = describeNativeView(state, viewId);
  if (Number(view.layout) !== 9) return false;
  const actual = readNativeDashboard(state, viewId).rows.flatMap((row) =>
    row.widgets.map(({ database_id, view_id }) => ({ database_id, view_id })));
  return digest(actual) === digest(widgets);
}

async function createTwoWayRelation({ cloud, token, workspaceId, base }, args, fieldId) {
  const sourceId = args.database_id, targetId = args.target_database_id;
  const source = { cloud, token, workspaceId, databaseId: sourceId };
  const target = { cloud, token, workspaceId, databaseId: targetId };
  await databaseAccess(cloud, token, base, targetId, true);
  const reciprocalId = randomBytes(6).toString('base64url');
  const reciprocalName = args.reciprocal_name ?? args.name;
  if (sourceId === targetId && reciprocalName === args.name) {
    throw new ToolError('VALIDATION_ERROR', 'برای ارتباط با همین پایگاه نام متفاوتی برای فیلد معکوس انتخاب کنید.');
  }
  const forward = { id: fieldId, name: args.name, type: 10, options: {
    database_id: targetId, is_two_way: true, reciprocal_field_id: reciprocalId,
    reciprocal_field_name: reciprocalName, source_limit: args.source_limit === 'one' || args.hierarchical ? 1 : 0, target_limit: 0,
    ...(args.hierarchical ? { hambaft_hierarchy_role: 'parent' } : {}),
  } };
  const reverse = { id: reciprocalId, name: reciprocalName, type: 10, options: {
    database_id: sourceId, is_two_way: true, reciprocal_field_id: fieldId, reciprocal_field_name: args.name,
    source_limit: args.reciprocal_limit === 'one' ? 1 : 0, target_limit: 0,
    ...(args.hierarchical ? { hambaft_hierarchy_role: 'children' } : {}),
  } };
  const check = async (context, definitions, revision) => {
    const state = await readNativeDatabase(context);
    try {
      if (revision) requireRevision(state.revision, revision, 'ساختار پایگاه داده تغییر کرده است.');
      const names = new Set(describeNativeFields(state).map((field) => field.name));
      for (const definition of definitions) {
        if (names.has(definition.name)) throw new ToolError('VALIDATION_ERROR', 'نام فیلد از قبل وجود دارد.');
        names.add(definition.name);
        addNativeField(state, definition);
      }
      return state.revision;
    } finally { state.doc.destroy(); }
  };
  if (sourceId === targetId) {
    await check(source, [forward, reverse], args.expected_revision);
    const revision = await mutateNativeDatabase(source, args.expected_revision, (state) => {
      addNativeField(state, forward); addNativeField(state, reverse);
    });
    return { field_id: fieldId, reciprocal_field_id: reciprocalId, revision };
  }
  await check(source, [forward], args.expected_revision);
  // Capture the unmodified target revision after checking its proposed field.
  const targetState = await readNativeDatabase(target);
  const targetRevision = targetState.revision;
  targetState.doc.destroy();
  await check(target, [reverse], targetRevision);
  let targetConfirmed = false;
  try {
    await mutateNativeDatabase(target, targetRevision, (state) => addNativeField(state, reverse));
    await confirmNativeDatabase(target, (state) => hasNativeRelation(state, reverse));
    targetConfirmed = true;
    await mutateNativeDatabase(source, args.expected_revision, (state) => addNativeField(state, forward));
    const revision = await confirmNativeDatabase(source, (state) => hasNativeRelation(state, forward));
    return { field_id: fieldId, reciprocal_field_id: reciprocalId, revision };
  } catch (error) {
    throw new ToolError('PARTIAL_FAILURE', 'ساخت هر دو فیلد ارتباطی تأیید نشد. ساختار هر دو پایگاه را بررسی کنید.', false,
      { source_database_id: sourceId, field_id: fieldId, target_database_id: targetId,
        reciprocal_field_id: reciprocalId, target_confirmed: targetConfirmed, cause: error.code ?? 'UPSTREAM_ERROR',
        stage: targetConfirmed ? 'source_write' : 'target_write', forward, reverse });
  }
}

async function prepareCrossRelationDelete(context, databaseId, fieldId, expected) {
  const { cloud, token, workspaceId } = context;
  const base = '/api/workspace/' + workspaceId;
  await databaseAccess(cloud, token, base, databaseId, true);
  const source = { cloud, token, workspaceId, databaseId };
  const first = await readNativeDatabase(source);
  let forward, sourceRevision, firstSnapshot;
  try {
    sourceRevision = first.revision;
    if (expected?.sourceRevision && sourceRevision !== expected.sourceRevision) throw new ToolError('VERSION_CONFLICT', 'ساختار پایگاه مبدأ تغییر کرده است.');
    forward = describeNativeFields(first).find((field) => field.id === fieldId);
    if (forward?.type !== 10 || forward.options.is_two_way !== true ||
        !isUuid(forward.options.database_id) || forward.options.database_id === databaseId ||
        typeof forward.options.reciprocal_field_id !== 'string') {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'ارتباط دوطرفه بین دو پایگاه معتبر نیست.');
    }
    if (expected && (forward.options.database_id !== expected.targetId || forward.options.reciprocal_field_id !== expected.reciprocalId)) {
      throw new ToolError('VERSION_CONFLICT', 'مقصد ارتباط تغییر کرده است.');
    }
    firstSnapshot = deleteNativeSimpleField(first, fieldId, forward.options.reciprocal_field_id, forward.options.database_id);
  } finally { first.doc.destroy(); }
  const targetId = forward.options.database_id, reciprocalId = forward.options.reciprocal_field_id;
  await databaseAccess(cloud, token, base, targetId, true);
  const target = { cloud, token, workspaceId, databaseId: targetId };
  const second = await readNativeDatabase(target);
  let targetRevision, secondSnapshot;
  try {
    targetRevision = second.revision;
    if (expected?.targetRevision && targetRevision !== expected.targetRevision) throw new ToolError('VERSION_CONFLICT', 'ساختار پایگاه مقصد تغییر کرده است.');
    const reverse = describeNativeFields(second).find((field) => field.id === reciprocalId);
    if (reverse?.type !== 10 || reverse.options.is_two_way !== true || reverse.options.database_id !== databaseId ||
        reverse.options.reciprocal_field_id !== fieldId) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار ارتباط معکوس سازگار نیست.');
    }
    secondSnapshot = deleteNativeSimpleField(second, reciprocalId, fieldId, databaseId);
  } finally { second.doc.destroy(); }
  return { targetId, reciprocalId, sourceRevision, targetRevision, firstSnapshot, secondSnapshot };
}

async function deleteCrossRelation(context, preview, operationKey) {
  const { cloud, token, workspaceId, store, userId } = context;
  const plan = await prepareCrossRelationDelete(context, preview.databaseId, preview.fieldId, preview.pair);
  const source = { cloud, token, workspaceId, databaseId: preview.databaseId };
  const target = { cloud, token, workspaceId, databaseId: plan.targetId };
  const operationId = digest([userId, workspaceId, operationKey]);
  await updateStoreOperation(store, operationId, (op) => {
    if (!op || op.status !== 'pending') throw new ToolError('VERSION_CONFLICT', 'ثبت پشتیبان ارتباط تأیید نشد.');
    op.pairedFieldRecovery = { database_id: preview.databaseId, field_id: preview.fieldId, ...plan, stage: 'prepared' };
  });
  let sourceRevision;
  try {
    sourceRevision = await mutateNativeDatabase(source, plan.sourceRevision,
      (state) => deleteNativeSimpleField(state, preview.fieldId, plan.reciprocalId, plan.targetId));
    await updateStoreOperation(store, operationId, (storedOperation) => Object.assign(storedOperation.pairedFieldRecovery,
      { stage: 'source_deleted', source_after_revision: sourceRevision }));
    const targetRevision = await mutateNativeDatabase(target, plan.targetRevision,
      (state) => deleteNativeSimpleField(state, plan.reciprocalId, preview.fieldId, preview.databaseId));
    return { deleted: true, database_id: preview.databaseId, field_id: preview.fieldId, reciprocal_field_id: plan.reciprocalId,
      inverse: { operation: 'restore_cross_fields', database_id: preview.databaseId, target_database_id: plan.targetId,
        entries: [
          { database_id: preview.databaseId, field_id: preview.fieldId, snapshot: plan.firstSnapshot, revision: sourceRevision },
          { database_id: plan.targetId, field_id: plan.reciprocalId, snapshot: plan.secondSnapshot, revision: targetRevision },
        ] } };
  } catch (error) {
    if (!sourceRevision && error.code === 'VERSION_CONFLICT') {
      await updateStoreOperation(store, operationId, (storedOperation) => { storedOperation.pairedFieldRecovery.stage = 'not_written'; });
      throw error;
    }
    // A revision conflict occurs before the target update is sent. Restore the
    // confirmed source change only in that case, using its new revision.
    if (sourceRevision && error.code === 'VERSION_CONFLICT') {
      try {
        await mutateNativeDatabase(source, sourceRevision, (state) => restoreNativeSimpleField(state, preview.fieldId, plan.firstSnapshot));
        await updateStoreOperation(store, operationId, (storedOperation) => { storedOperation.pairedFieldRecovery.stage = 'source_restored'; });
      } catch {
        throw new ToolError('PARTIAL_FAILURE', 'بازگردانی فیلد مبدأ تأیید نشد. تاریخچه عملیات را بررسی کنید.', false,
          { operation_id: operationId, source_database_id: preview.databaseId, target_database_id: plan.targetId });
      }
      throw new ToolError('VERSION_CONFLICT', 'پایگاه مقصد تغییر کرد و فیلد مبدأ بازگردانی شد.');
    }
    throw new ToolError('PARTIAL_FAILURE', 'حذف هر دو فیلد تأیید نشد. ساختار هر دو پایگاه و تاریخچه عملیات را بررسی کنید.', false,
      { operation_id: operationId, source_database_id: preview.databaseId, field_id: preview.fieldId,
        target_database_id: plan.targetId, reciprocal_field_id: plan.reciprocalId, source_confirmed: Boolean(sourceRevision),
        cause: error.code ?? 'UPSTREAM_ERROR' });
  }
}

export async function listDatabases(cloud, token, base) {
  const databases = await cloud(base + '/database', token);
  if (!Array.isArray(databases)) throw new ToolError('UPSTREAM_ERROR', 'فهرست پایگاه داده معتبر نیست.', true);
  return databases;
}

async function databaseTrashPage(cloud, token, base, databaseId) {
  await databaseAccess(cloud, token, base, databaseId, true);
  const db = (await listDatabases(cloud, token, base)).find((item) => item.id === databaseId);
  const permission = await cloud(`${base}/collab/${databaseId}/permission?collab_type=1`, token);
  const viewId = permission.governing_view_id;
  if (!db || !isUuid(viewId) || !Array.isArray(db.views) || db.views.length !== 1 || db.views[0].view_id !== viewId) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'حذف پایگاه دارای چند نما یا والد نامشخص پشتیبانی نمی‌شود.');
  }
  const page = await assertPageWritable(cloud, token, base, viewId);
  if (page.has_children || page.children?.length) throw new ToolError('UNSUPPORTED_CAPABILITY', 'ابتدا زیرصفحه‌های پایگاه را بررسی کنید.');
  return page;
}

async function pageInfo(cloud, token, base, id) {
  const page = await cloud(safePagePath(base, id), token);
  return page?.view ?? page;
}

function viewExtra(page) {
  if (typeof page?.extra !== 'string') return page?.extra ?? {};
  try { return JSON.parse(page.extra) ?? {}; } catch { return {}; }
}

async function databaseIconPage(cloud, token, base, databaseId, write = false) {
  await databaseAccess(cloud, token, base, databaseId, write);
  const permission = await cloud(`${base}/collab/${databaseId}/permission?collab_type=1`, token);
  if (permission?.object_id !== databaseId || !isUuid(permission.governing_view_id)) {
    throw new ToolError('PERMISSION_DENIED', 'نمای اصلی پایگاه تأیید نشد.');
  }
  let page = await pageInfo(cloud, token, base, permission.governing_view_id);
  if (page?.view_id !== permission.governing_view_id) throw new ToolError('UPSTREAM_ERROR', 'نمای اصلی پایگاه معتبر نیست.', true);
  // Database tabs can be children of a separate, visible database container.
  // Only select the parent when its metadata identifies this exact database.
  if (!viewExtra(page).is_database_container && isUuid(page.parent_view_id)) {
    const parent = await pageInfo(cloud, token, base, page.parent_view_id);
    const extra = viewExtra(parent);
    if (parent?.view_id === page.parent_view_id && extra.is_database_container === true && extra.database_id === databaseId) page = parent;
  }
  if (write) await assertPageWritable(cloud, token, base, page.view_id);
  return page;
}

async function updatePageIcon(cloud, token, base, page, icon, expectedRevision) {
  const revision = pageRevision(page);
  if (expectedRevision && expectedRevision !== revision) throw new ToolError('VERSION_CONFLICT', 'مشخصات صفحه تغییر کرده است.');
  const latest = await pageInfo(cloud, token, base, page.view_id);
  if (pageRevision(latest) !== revision) throw new ToolError('VERSION_CONFLICT', 'مشخصات صفحه هنگام ویرایش تغییر کرد.');
  await cloud(safePagePath(base, page.view_id) + '/update-icon', token, { method: 'POST', body: { icon } });
  const saved = await pageInfo(cloud, token, base, page.view_id);
  let matches = saved?.icon?.ty === icon.ty && saved.icon.value === icon.value;
  if (!matches && saved?.icon?.ty === 2 && icon.ty === 2) {
    try { matches = isDeepStrictEqual(JSON.parse(saved.icon.value), JSON.parse(icon.value)); } catch { /* unconfirmed */ }
  }
  if (!matches) throw new ToolError('PARTIAL_FAILURE', 'درخواست تغییر آیکون ارسال شد اما بازخوانی آن تأیید نشد.', false, { page_id: page.view_id });
  return { page_id: page.view_id, icon: saved.icon, revision: pageRevision(saved) };
}

async function pageChildren(cloud, token, base, parentId) {
  const tree = await cloud(base + '/folder?' + new URLSearchParams({ root_view_id: parentId, depth: '1' }), token);
  if (tree?.view_id !== parentId || !Array.isArray(tree.children) || tree.children.some((v) =>
    !isUuid(v.view_id) || v.parent_view_id !== parentId) || new Set(tree.children.map((v) => v.view_id)).size !== tree.children.length) {
    throw new ToolError('UPSTREAM_ERROR', 'ترتیب فرزندان صفحه معتبر نیست.', true);
  }
  const children = tree.children.map(({ view_id, name, layout }) => ({ page_id: view_id, name, layout }));
  return { children, revision: digest([parentId, children.map((v) => v.page_id)]) };
}

// The web persists database tab order as folder child order. Dashboard-owned
// views are hidden tabs and must keep their positions.
async function databaseViewOrder(cloud, token, base, workspaceId, databaseId, parentId) {
  await databaseAccess(cloud, token, base, databaseId);
  const parent = await cloud(base + '/folder?' + new URLSearchParams({ root_view_id: parentId, depth: '1' }), token);
  if (parent?.view_id !== parentId || parent.extra?.is_database_container !== true || parent.extra?.database_id !== databaseId) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'محفظه تب‌های این پایگاه تأیید نشد.');
  }
  const database = (await listDatabases(cloud, token, base)).find((item) => item.id === databaseId);
  if (!Array.isArray(database?.views)) throw new ToolError('RESOURCE_NOT_FOUND', 'نماهای پایگاه پیدا نشدند.');
  if (!Array.isArray(parent.children) || parent.children.some((child) => !isUuid(child.view_id) || child.parent_view_id !== parentId)) {
    throw new ToolError('UPSTREAM_ERROR', 'فرزندان محفظه معتبر نیستند.', true);
  }
  const allIds = parent.children.map((child) => child.view_id);
  if (new Set(allIds).size !== allIds.length) throw new ToolError('VERSION_CONFLICT', 'ترتیب محفظه معتبر نیست.');
  if (allIds.length > 50) throw new ToolError('LIMIT_EXCEEDED', 'مرتب‌سازی تا ۵۰ فرزند محفظه پشتیبانی می‌شود.');
  const members = new Set(database.views.map((view) => view.view_id));
  const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId });
  let viewIds;
  try {
    const views = native.database.get('views');
    viewIds = parent.children.filter((child) => members.has(child.view_id) && !child.extra?.dashboard_owner).filter((child) => {
      const view = views?.get(child.view_id);
      if (!view?.get) throw new ToolError('VERSION_CONFLICT', 'نمای محفظه در پایگاه پیدا نشد.');
      return !view.get('dashboard_owner');
    }).map((child) => child.view_id);
  } finally { native.doc.destroy(); }
  return { viewIds, allIds, revision: digest([databaseId, parentId, allIds, viewIds]) };
}

async function checkPageDestination(cloud, token, base, workspaceId, pageId, parentId, previousId) {
  if (pageId === parentId || pageId === previousId) throw new ToolError('VALIDATION_ERROR', 'مقصد انتقال صفحه معتبر نیست.');
  const seen = new Set();
  let current = parentId;
  while (current !== workspaceId) {
    if (!isUuid(current) || seen.has(current) || current === pageId || seen.size >= 100) {
      throw new ToolError('VALIDATION_ERROR', 'انتقال به زیرصفحه خود صفحه مجاز نیست.');
    }
    seen.add(current);
    const view = await pageInfo(cloud, token, base, current);
    if (view?.view_id !== current) throw new ToolError('PERMISSION_DENIED', 'مسیر والد صفحه تأیید نشد.');
    if (!view.parent_view_id && view.is_space === true) break;
    current = view.parent_view_id;
  }
  if (previousId) {
    const previous = await pageInfo(cloud, token, base, previousId);
    if (previous?.view_id !== previousId || previous.parent_view_id !== parentId) {
      throw new ToolError('VALIDATION_ERROR', 'صفحه پیشین در والد مقصد نیست.');
    }
  }
}

async function attachmentDeleteSnapshot({ cloud, token, workspaceId }, pageId, fileId) {
  const state = await readNativeDocument({ cloud, token, workspaceId, pageId, write: true });
  let revision;
  try {
    revision = state.revision;
    const snapshot = readDocumentVersion(Y.encodeStateAsUpdate(state.doc));
    if (snapshot.truncated || snapshot.blocks.some((block) => JSON.stringify(block.data).includes(fileId))) {
      throw new ToolError('VALIDATION_ERROR', 'ابتدا ارجاع فایل را از سند بردارید. بررسی کامل سند برای حذف لازم است.');
    }
  } finally { state.doc.destroy(); }
  const bytes = await cloud(`/api/file_storage/${workspaceId}/v1/blob/${pageId}/${fileId}`, token, { binary: true });
  if (!Buffer.isBuffer(bytes) || bytes.length > 512 * 1024) throw new ToolError('LIMIT_EXCEEDED', 'فایل از سقف بررسی ابزار بزرگ‌تر است.');
  return { revision, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}

async function pageAccessDetails({ cloud, token, workspaceId }, pageId, sharing = false) {
  const base = '/api/workspace/' + workspaceId;
  const page = await pageInfo(cloud, token, base, pageId);
  if (page?.view_id !== pageId) throw new ToolError('RESOURCE_NOT_FOUND', 'صفحه پیدا نشد.');
  if (sharing) {
    // Sharing a document requires the authoritative object capability. The
    // Cloud sharing endpoint also checks the caller for each mutation.
    if (page.layout !== 0 && page.layout !== 'Document') {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'اشتراک‌گذاری از این ابزار فقط برای صفحه سند پشتیبانی می‌شود.');
    }
    const permission = await cloud(`${base}/collab/${pageId}/permission?collab_type=0`, token);
    if (permission?.object_id !== pageId || permission.collab_type !== 0 ||
        permission.can_read !== true || permission.can_share !== true) {
      throw new ToolError('PERMISSION_DENIED', 'مجوز اشتراک‌گذاری صفحه تأیید نشد.');
    }
  }
  const params = new URLSearchParams({ type: 'page', page_id: pageId });
  const details = await cloud(`/api/sharing/workspace/${workspaceId}/access-details/v2?${params}`, token);
  if ((details?.view_id ?? details?.target?.page_id) !== pageId || !Array.isArray(details.shared_with) ||
      details.groups != null && !Array.isArray(details.groups)) {
    throw new ToolError('UPSTREAM_ERROR', 'اطلاعات دسترسی صفحه معتبر نیست.', true);
  }
  const ordered = (items) => [...(items ?? [])].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b), 'en'));
  const revision = digest([pageId, details.current_user_permission ?? null,
    ordered(details.shared_with), ordered(details.groups)]);
  return { details, revision };
}

async function commentAccess({ cloud, token, workspaceId }, pageId, writing = false) {
  const base = '/api/workspace/' + workspaceId;
  const page = await pageInfo(cloud, token, base, pageId);
  if (page?.view_id !== pageId || page.layout !== 0 && page.layout !== 'Document') {
    throw new ToolError('VALIDATION_ERROR', 'صفحه از نوع سند نیست.');
  }
  const permission = await cloud(`${base}/collab/${pageId}/permission?collab_type=0`, token);
  if (permission?.object_id !== pageId || permission.collab_type !== 0 || permission.can_read !== true ||
      writing && (permission.can_comment !== true || page.is_locked === true)) {
    throw new ToolError('PERMISSION_DENIED', 'مجوز لازم برای نظرات سند تأیید نشد.');
  }
}

async function findInlineComment(context, pageId, commentId) {
  await commentAccess(context, pageId);
  const { cloud, token, workspaceId } = context;
  let offset = 0;
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({ limit: '100', offset: String(offset) });
    const result = await cloud(`/api/workspace/${workspaceId}/document/${pageId}/inline-comment?${params}`, token);
    if (!Array.isArray(result?.comments)) throw new ToolError('UPSTREAM_ERROR', 'فهرست نظرات معتبر نیست.', true);
    const found = result.comments.find((item) => item.comment_id === commentId && !item.is_deleted);
    if (found) return { comment: found, revision: digest([pageId, found]) };
    if (!result.has_more) throw new ToolError('RESOURCE_NOT_FOUND', 'نظر در این سند پیدا نشد.');
    if (!Number.isSafeInteger(result.next_offset) || result.next_offset <= offset) {
      throw new ToolError('UPSTREAM_ERROR', 'صفحه‌بندی نظرات معتبر نیست.', true);
    }
    offset = result.next_offset;
  }
  throw new ToolError('LIMIT_EXCEEDED', 'جست‌وجوی نظر از سقف صفحه‌بندی فراتر رفت.');
}

function formulaGraph(expression, fields) {
  const all = new Set(), visiting = new Set();
  function visit(source) {
    let ids;
    try { ids = formulaDependencies(source, fields); }
    catch (error) {
      throw new ToolError('VALIDATION_ERROR', 'وابستگی‌های فرمول معتبر نیستند.', false,
        { diagnostic: String(error.message).slice(0, 300) });
    }
    for (const id of ids) {
      if (visiting.has(id) || visiting.size >= 15) throw new ToolError('VALIDATION_ERROR', 'ارجاع فرمول چرخه‌ای یا بیش از اندازه عمیق است.');
      if (all.has(id)) continue;
      all.add(id);
      const field = fields.find((f) => f.id === id);
      if (field.type === 19) {
        if (typeof field.options?.expression !== 'string') throw new ToolError('VALIDATION_ERROR', 'فرمول وابسته معتبر نیست.');
        visiting.add(id);
        visit(field.options.expression);
        visiting.delete(id);
      }
    }
    return ids;
  }
  const direct = visit(expression);
  return { direct, transitive: [...all] };
}

function runFormulaPreview(expression, fields, values, now, rowId) {
  try { return previewFormula(expression, fields, values, now, rowId); }
  catch (error) {
    throw new ToolError('VALIDATION_ERROR', 'اجرای فرمول با مقادیر داده‌شده ممکن نیست.', false,
      { diagnostic: String(error.message).slice(0, 300) });
  }
}

function checkFormula(expression, fields) {
  try { return validateFormula(expression, fields); }
  catch (error) {
    throw new ToolError('VALIDATION_ERROR', 'فرمول با قواعد ویرایشگر سازگار نیست.', false,
      { diagnostic: String(error.message).slice(0, 300) });
  }
}

function automationRevision(rule) {
  const { revision, ...content } = rule;
  return digest(content);
}

function publicAutomation(rule) {
  const { session_family_id, ...safe } = rule;
  return safe;
}

async function validateAutomationTrigger(context, databaseId, trigger, fieldId, cells) {
  if (trigger === 'manual') {
    if (fieldId) throw new ToolError('VALIDATION_ERROR', 'گردش‌کار دستی فیلد محرک ندارد.');
    return;
  }
  if (trigger !== 'field_changed' || !fieldId || Object.hasOwn(cells, fieldId)) {
    throw new ToolError('VALIDATION_ERROR', 'فیلد محرک لازم است و عمل نباید همان فیلد را تغییر دهد.');
  }
  const native = await readNativeDatabase({ ...context, databaseId });
  try {
    const field = describeNativeFields(native).find((item) => item.id === fieldId);
    if (!field || ![0, 1, 3, 5, 6].includes(field.type)) throw new ToolError('INVALID_FIELD_TYPE', 'نوع فیلد محرک پشتیبانی نمی‌شود.');
  } finally { native.doc.destroy(); }
}

async function validateAutomationNotification(context, databaseId, notification) {
  if (!notification) return;
  const { cloud, token, workspaceId } = context, base = '/api/workspace/' + workspaceId;
  if (notification.recipient_id === context.userId) throw new ToolError('VALIDATION_ERROR', 'گیرنده اعلان باید فرد دیگری باشد.');
  if (notification.message !== notification.message.trim() || !notification.message || /@\[/.test(notification.message)) {
    throw new ToolError('VALIDATION_ERROR', 'متن اعلان باید ساده و بدون اشاره دیگر باشد.');
  }
  const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId });
  try { describeNativeView(native, notification.view_id); } finally { native.doc.destroy(); }
  await assertPageWritable(cloud, token, base, notification.view_id);
  const directory = await cloud(base + '/mentionable-person', token);
  if (!Array.isArray(directory?.persons) || !directory.persons.some((p) => p.invited === false &&
      (p.person_id ?? p.uuid) === notification.recipient_id)) {
    throw new ToolError('PERMISSION_DENIED', 'گیرنده اعلان در فضای کاری قابل انتخاب نیست.');
  }
}

// Capture only fingerprints and revisions. Cell contents never enter the watch journal.
export async function snapshotAutomationTrigger(context, databaseId, fieldId) {
  const { cloud, token, workspaceId } = context, base = '/api/workspace/' + workspaceId;
  await databaseAccess(cloud, token, base, databaseId, true);
  const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId });
  let field;
  try { field = describeNativeFields(native).find((item) => item.id === fieldId); }
  finally { native.doc.destroy(); }
  if (!field || ![0, 1, 3, 5, 6].includes(field.type)) {
    throw new ToolError('INVALID_FIELD_TYPE', 'محرک فقط فیلد متن، عدد، گزینه، تیک یا پیوند را می‌پذیرد.');
  }
  const refs = await cloud(base + '/database/' + databaseId + '/row', token);
  if (!Array.isArray(refs) || refs.length > MAX_WATCH_ROWS || refs.some((r) => !isUuid(r.id)) || new Set(refs.map((r) => r.id)).size !== refs.length) {
    throw new ToolError('LIMIT_EXCEEDED', 'محرک حداکثر ۱۰۰ ردیف معتبر را پشتیبانی می‌کند.');
  }
  const snapshot = {};
  for (let i = 0; i < refs.length; i += 4) {
    await Promise.all(refs.slice(i, i + 4).map(async ({ id }) => {
      const row = await readNativeRow({ cloud, token, workspaceId, databaseId, rowId: id });
      try {
        let value;
        if (field.type === 3) {
          let options;
          try { options = JSON.parse(field.options.content).options; } catch { /* rejected below */ }
          if (!Array.isArray(options)) throw new ToolError('VERSION_CONFLICT', 'گزینه‌های محرک معتبر نیستند.');
          value = readNativeGroupIds(row, field, options)[0];
          if (value === field.id) value = null;
        } else value = readNativeScalarValues(row, [field])[field.id];
        snapshot[id] = { value_hash: digest(value ?? null), revision: row.revision };
      } finally { row.doc.destroy(); }
    }));
  }
  return snapshot;
}

function publicButton(rule) {
  const { automation_id, ...rest } = publicAutomation(rule);
  return { ...rest, button_id: automation_id };
}

async function automationFromStore(context, id, includeDeleted = false) {
  if (!context.store) throw new ToolError('UNSUPPORTED_CAPABILITY', 'مخزن گردش‌کار در دسترس نیست.');
  const rule = await readStoreEntry(context.store, 'automations', id);
  if (!rule || rule.user_id !== context.userId || rule.workspace_id !== context.workspaceId || rule.deleted && !includeDeleted) {
    throw new ToolError('RESOURCE_NOT_FOUND', 'گردش‌کار این حساب پیدا نشد.');
  }
  return rule;
}

async function validateAutomationPlan(context, databaseId, conditions, cells, writeAccess = true) {
  const { cloud, token, workspaceId } = context, base = '/api/workspace/' + workspaceId;
  if (Buffer.byteLength(JSON.stringify({ conditions, cells }), 'utf8') > 16 * 1024) {
    throw new ToolError('LIMIT_EXCEEDED', 'شرط‌ها و عمل‌های گردش‌کار از سقف مجاز بزرگ‌تر هستند.');
  }
  if (!Object.keys(cells).length) throw new ToolError('VALIDATION_ERROR', 'حداقل یک عمل لازم است.');
  await databaseAccess(cloud, token, base, databaseId, writeAccess);
  const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId });
  let fields;
  try { fields = describeNativeFields(native); } finally { native.doc.destroy(); }
  for (const id of Object.keys(cells)) {
    const field = fields.find((item) => item.id === id);
    if (!field || ![0, 1, 2, 3, 4, 5, 6].includes(field.type)) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'عمل گردش‌کار فقط برای فیلدهای ساده مجاز است.');
    }
  }
  for (const condition of conditions) {
    const field = fields.find((item) => item.id === condition.field_id);
    const { operator, value } = condition;
    if (!field || ![0, 1, 3, 5, 6].includes(field.type)) throw new ToolError('INVALID_FIELD_TYPE', 'نوع فیلد شرط پشتیبانی نمی‌شود.');
    const empty = ['is_empty', 'is_not_empty'].includes(operator);
    const ordered = ['gt', 'gte', 'lt', 'lte'].includes(operator);
    if (field.type === 3 && !empty) {
      let options;
      try { options = JSON.parse(field.options.content).options; } catch { /* rejected below */ }
      if (ordered || !Array.isArray(options) || !options.some((option) => option.id === value)) {
        throw new ToolError('VALIDATION_ERROR', 'گزینه شرط معتبر نیست.');
      }
    }
    if (empty ? Object.hasOwn(condition, 'value') :
        ordered ? field.type !== 1 || typeof value !== 'number' || !Number.isFinite(value) :
          field.type === 1 ? typeof value !== 'number' || !Number.isFinite(value) :
            field.type === 5 ? typeof value !== 'boolean' : typeof value !== 'string' || value.length > 2000) {
      throw new ToolError('VALIDATION_ERROR', 'مقدار شرط با نوع فیلد سازگار نیست.');
    }
  }
  const raw = await cloud(base + '/database/' + databaseId + '/fields', token);
  await validateCells(cloud, token, base, raw, cells);
  return fields;
}

function readAutomationValues(row, fields) {
  const result = readNativeScalarValues(row, fields.filter((field) => field.type !== 3));
  for (const field of fields.filter((item) => item.type === 3)) {
    let options;
    try { options = JSON.parse(field.options.content).options; } catch { /* rejected below */ }
    if (!Array.isArray(options)) throw new ToolError('VERSION_CONFLICT', 'گزینه‌های شرط معتبر نیستند.');
    const id = readNativeGroupIds(row, field, options)[0];
    if (id !== field.id) result[field.id] = id;
  }
  return result;
}

function matchesAutomationCondition(condition, values) {
  const actual = values[condition.field_id], expected = condition.value;
  const empty = actual == null || typeof actual === 'string' && !actual.trim();
  switch (condition.operator) {
    case 'is_empty': return empty;
    case 'is_not_empty': return !empty;
    case 'equals': return !empty && actual === expected;
    case 'not_equals': return !empty && actual !== expected;
    case 'gt': return typeof actual === 'number' && actual > expected;
    case 'gte': return typeof actual === 'number' && actual >= expected;
    case 'lt': return typeof actual === 'number' && actual < expected;
    case 'lte': return typeof actual === 'number' && actual <= expected;
    default: throw new ToolError('VALIDATION_ERROR', 'عملگر شرط معتبر نیست.');
  }
}

function validateAutomationName(name) {
  if (typeof name !== 'string' || name !== name.trim() || !name || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new ToolError('VALIDATION_ERROR', 'نام گردش‌کار معتبر نیست.');
  }
}

async function prepareRollup(context, fields, args) {
  const { cloud, token, workspaceId, base } = context;
  const relation = fields.find((field) => field.id === args.relation_field_id && field.type === 10);
  const targetId = relation?.options?.database_id;
  if (!isUuid(targetId)) throw new ToolError('VALIDATION_ERROR', 'فیلد ارتباط معتبر نیست.');
  await databaseAccess(cloud, token, base, targetId);
  const target = await readNativeDatabase({ cloud, token, workspaceId, databaseId: targetId, includeRevision: false });
  let targetField, resolved;
  try {
    const targetFields = describeNativeFields(target);
    targetField = targetFields.find((field) => field.id === args.target_field_id);
    if (targetField) resolved = resolveRollupTarget(targetField, targetFields);
  }
  finally { target.doc.destroy(); }
  if (!targetField) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد مقصد Rollup پیدا نشد.');
  const calculation = rollupCalculations[args.calculation];
  const showAs = ({ calculated: 0, original_list: 1, unique_list: 2 })[args.show_as ?? 'calculated'];
  validateRollupDisplay(showAs, calculation, resolved.type);
  const condition = args.condition_option_ids ?? [];
  if ([18, 21].includes(calculation)) {
    const options = rollupSelectOptions(targetField);
    if (!condition.length || new Set(condition).size !== condition.length ||
        condition.some((id) => !options.some((option) => option.id === id))) {
      throw new ToolError('VALIDATION_ERROR', 'گزینه‌های شرط Rollup معتبر نیستند.');
    }
  } else if (condition.length) {
    throw new ToolError('VALIDATION_ERROR', 'شرط گزینه فقط برای شمارش یا درصد گزینه معتبر است.');
  }
  return { relation_field_id: relation.id, target_field_id: targetField.id,
    calculation_type: calculation, show_as: showAs,
    condition_value: condition.length > 1 ? JSON.stringify(condition) : condition[0] ?? '' };
}

async function validateDashboardSources(context, sources, forbiddenViewId) {
  const { cloud, token, workspaceId, base } = context;
  if (new Set(sources.map((source) => source.view_id)).size !== sources.length) {
    throw new ToolError('VALIDATION_ERROR', 'نمای ویجت باید یکتا باشد.');
  }
  for (const source of sources) {
    if (source.view_id === forbiddenViewId) throw new ToolError('VALIDATION_ERROR', 'داشبورد نمی‌تواند ویجت خودش باشد.');
    await databaseAccess(cloud, token, base, source.database_id);
    await pageInfo(cloud, token, base, source.view_id);
    const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId: source.database_id });
    try {
      if (Number(describeNativeView(state, source.view_id).layout) === 9) {
        throw new ToolError('VALIDATION_ERROR', 'داشبورد نمی‌تواند ویجت داشبورد دیگری باشد.');
      }
    } finally { state.doc.destroy(); }
  }
}

function chartCell(row, field) {
  const cell = row.row.get('cells').get(field.id);
  if (!cell) return null;
  const type = Number(cell.get?.('field_type'));
  const source = cell.get?.('source_field_type');
  if (type !== field.type || source != null && Number(source) !== field.type || cell.has?.('rich_text')) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'قالب سلول نمودار برای محاسبه پشتیبانی نمی‌شود.');
  }
  const value = cell.get('data');
  if (value == null || value === '') return null;
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'مقدار سلول نمودار معتبر نیست.');
  }
  return value;
}

export function aggregateChartRows(rows, aggregation) {
  const numbers = rows.map((r) => r.number).filter((n) => n !== null);
  if (numbers.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
    throw new ToolError('VALIDATION_ERROR', 'مقدار عددی نمودار معتبر نیست.');
  }
  if (aggregation === 'count') return rows.length;
  if (aggregation === 'sum') return numbers.reduce((a, b) => a + b, 0);
  if (!numbers.length) return null;
  if (aggregation === 'average') return numbers.reduce((a, b) => a + b, 0) / numbers.length;
  if (aggregation === 'min') return Math.min(...numbers);
  if (aggregation === 'max') return Math.max(...numbers);
  throw new ToolError('UNSUPPORTED_CAPABILITY', 'محاسبه نمودار پشتیبانی نمی‌شود.');
}

export function calculateGoalProgress(results) {
  let weighted = 0, weights = 0;
  const items = results.map(({ id, current, target, weight = 1 }) => {
    if (![current, target, weight].every(Number.isFinite) || current < 0 || target <= 0 || weight <= 0) {
      throw new ToolError('VALIDATION_ERROR', 'مقدار فعلی، هدف و وزن نتیجه کلیدی معتبر نیستند.', false, { row_id: id });
    }
    const fraction = current >= target ? 1 : current / target;
    weighted += fraction * weight; weights += weight;
    return { row_id: id, current, target, weight, progress_percent: Math.round(fraction * 10000) / 100 };
  });
  if (!Number.isFinite(weighted) || !Number.isFinite(weights)) throw new ToolError('VALIDATION_ERROR', 'مجموع وزن‌ها معتبر نیست.');
  return { results: items, progress_percent: weights ? Math.round(weighted / weights * 10000) / 100 : null };
}

function localDay(timestamp, timezone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date(timestamp));
    const part = (name) => parts.find((p) => p.type === name)?.value;
    return [part('year'), part('month'), part('day')].join('-');
  } catch { throw new ToolError('VALIDATION_ERROR', 'منطقه زمانی یا تاریخ معتبر نیست.'); }
}

async function validateProjectPlan(context, plan) {
  const { cloud, token, workspaceId } = context, base = '/api/workspace/' + workspaceId;
  if ([plan.project_title, ...plan.task_titles].some((title) => !title.trim())) {
    throw new ToolError('VALIDATION_ERROR', 'عنوان پروژه و تسک‌ها نباید خالی باشد.');
  }
  const schemas = [];
  for (const id of [plan.project_database_id, plan.task_database_id]) {
    await databaseAccess(cloud, token, base, id, true);
    const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId: id });
    try { schemas.push(describeNativeFields(state)); } finally { state.doc.destroy(); }
  }
  const projectTitle = schemas[0].find((f) => f.id === plan.project_title_field_id);
  const taskTitle = schemas[1].find((f) => f.id === plan.task_title_field_id);
  const relation = schemas[1].find((f) => f.id === plan.task_relation_field_id);
  if (projectTitle?.type !== 0 || taskTitle?.type !== 0 || taskTitle.id === relation?.id ||
      relation?.type !== 10 || relation.options.database_id !== plan.project_database_id || relation.options.is_two_way) {
    throw new ToolError('INVALID_FIELD_TYPE', 'فیلدهای عنوان و ارتباط یک‌طرفه پروژه معتبر نیستند.');
  }
  return digest(schemas);
}

async function prepareBulkLinks(context, args) {
  const { cloud, token, workspaceId } = context, base = '/api/workspace/' + workspaceId;
  const db = args.database_id, native = { cloud, token, workspaceId, databaseId: db };
  if (new Set(args.rows.map((r) => r.row_id)).size !== args.rows.length ||
      args.rows.reduce((n, r) => n + r.target_row_ids.length, 0) > 50 ||
      args.rows.some((r) => new Set(r.target_row_ids).size !== r.target_row_ids.length)) {
    throw new ToolError('VALIDATION_ERROR', 'ردیف یا مقصد تکراری است یا سقف ۵۰ ارتباط رعایت نشده است.');
  }
  await databaseAccess(cloud, token, base, db, true);
  const state = await readNativeDatabase(native);
  let field;
  try { field = describeNativeFields(state).find((f) => f.id === args.field_id); } finally { state.doc.destroy(); }
  if (field?.type !== 10 || !isUuid(field.options.database_id)) {
    throw new ToolError('INVALID_FIELD_TYPE', 'پیوند گروهی به فیلد ارتباط نیاز دارد.');
  }
  const targetDb = field.options.database_id;
  const twoWay = field.options.is_two_way === true, reciprocalId = field.options.reciprocal_field_id;
  const sourceLimit = Number(field.options.source_limit ?? 0);
  if (![0, 1].includes(sourceLimit)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'محدودیت ارتباط پشتیبانی نمی‌شود.');
  let reciprocalLimit = 0;
  await databaseAccess(cloud, token, base, targetDb, twoWay);
  if (twoWay) {
    if (typeof reciprocalId !== 'string' ||
        Number(field.options.target_limit ?? 0)) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'ساختار پیوند گروهی دوطرفه پشتیبانی نمی‌شود.');
    }
    const target = await readNativeDatabase({ ...native, databaseId: targetDb });
    try {
      const reverse = describeNativeFields(target).find((f) => f.id === reciprocalId);
      if (reverse?.type !== 10 || reverse.options.is_two_way !== true || reverse.options.database_id !== db ||
          reverse.options.reciprocal_field_id !== field.id || ![0, 1].includes(Number(reverse.options.source_limit ?? 0)) ||
          Number(reverse.options.target_limit ?? 0)) {
        throw new ToolError('VERSION_CONFLICT', 'ساختار ارتباط معکوس سازگار نیست.');
      }
      reciprocalLimit = Number(reverse.options.source_limit ?? 0);
    } finally { target.doc.destroy(); }
  }
  const prepared = [];
  for (const item of args.rows) {
    const row = await readNativeRow({ ...native, rowId: item.row_id, write: true });
    try {
      if (row.revision !== item.expected_revision) throw new ToolError('VERSION_CONFLICT', 'نسخه یکی از ردیف‌ها تغییر کرده است.');
      const current = readNativeRelationIds(row, args.field_id);
      const ids = [...new Set([...current, ...item.target_row_ids])];
      if (ids.length > (sourceLimit === 1 ? 1 : twoWay ? 20 : 100)) throw new ToolError('LIMIT_EXCEEDED', 'سقف ارتباط ردیف پر شده است.');
      prepared.push({ row_id: item.row_id, revision: row.revision, previous_ids: current, ids, added: ids.length - current.length });
    } finally { row.doc.destroy(); }
  }
  const targetRevisions = [];
  const targetIds = new Set(twoWay ? prepared.flatMap((r) => r.ids) : args.rows.flatMap((r) => r.target_row_ids));
  if (twoWay && targetDb === db && prepared.some((row) => targetIds.has(row.row_id))) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'در پیوند دوطرفه گروهی، ردیف مبدأ نمی‌تواند مقصد ردیف دیگری در همان گروه باشد.');
  }
  if (twoWay && prepared.reduce((n, r) => n + r.ids.length, 0) > 50) {
    throw new ToolError('LIMIT_EXCEEDED', 'پیوند دوطرفه گروهی تا ۵۰ ارتباط پشتیبانی می‌شود.');
  }
  for (const id of targetIds) {
    const target = await readNativeRow({ ...native, databaseId: targetDb, rowId: id, write: twoWay });
    try {
      if (twoWay) {
        const reverse = readNativeRelationIds(target, reciprocalId);
        if (prepared.some((r) => r.previous_ids.includes(id) !== reverse.includes(r.row_id))) {
          throw new ToolError('VERSION_CONFLICT', 'ارتباط معکوس با ردیف مبدأ سازگار نیست.');
        }
        if (reciprocalLimit === 1 && new Set([...reverse, ...prepared.filter((r) => r.ids.includes(id)).map((r) => r.row_id)]).size > 1) {
          throw new ToolError('VERSION_CONFLICT', 'ارتباط معکوس مقصد از قبل به ردیف دیگری وصل است.');
        }
        targetRevisions.push([id, target.revision]);
      }
    } finally { target.doc.destroy(); }
  }
  return { rows: prepared, field_revision: digest(field), target_revision: digest(targetRevisions),
    two_way: twoWay, target_database_id: targetDb, reciprocal_field_id: reciprocalId };
}

async function validateViewReferences(context, state, groups) {
  const { cloud, token, workspaceId, databaseId } = context;
  const base = '/api/workspace/' + workspaceId;
  const fields = describeNativeFields(state), targets = new Map(), people = new Set();
  function visit(group) {
    for (const rule of group.rules ?? []) {
      const field = fields.find((item) => item.id === rule.field_id);
      if (field?.type === 15 && ['contains', 'not_contains'].includes(rule.condition)) {
        for (const id of personFilterIds(rule.value)) people.add(id);
      }
      if (field?.type !== 10) continue;
      const target = field.options.database_id;
      if (!isUuid(target)) throw new ToolError('VERSION_CONFLICT', 'پایگاه مقصد ارتباط معتبر نیست.');
      if (!targets.has(target)) targets.set(target, new Set());
      if (['contains', 'not_contains'].includes(rule.condition)) {
        for (const id of relationFilterIds(rule.value)) targets.get(target).add(id);
      }
    }
    for (const child of group.groups ?? []) visit(child);
  }
  for (const group of groups) visit(group);
  if (people.size) {
    const directory = await cloud(base + '/mentionable-person', token);
    if (!Array.isArray(directory?.persons)) throw new ToolError('UPSTREAM_ERROR', 'فهرست افراد قابل انتخاب معتبر نیست.', true);
    const allowed = new Set(directory.persons.filter((p) => p.invited === false).map((p) => p.person_id ?? p.uuid));
    if ([...people].some((id) => !allowed.has(id))) throw new ToolError('PERMISSION_DENIED', 'فرد فیلتر در فضای کاری قابل انتخاب نیست.');
  }
  for (const [target, rows] of targets) {
    await databaseAccess(cloud, token, base, target);
    for (const rowId of rows) {
      const row = await readNativeRow({ cloud, token, workspaceId, databaseId: target, rowId, includeRevision: false });
      row.doc.destroy();
    }
  }
}

// Read the editor's saved grouping without changing the view or its rows.
async function queryNativeGroups(context, databaseId, viewId, timeZone) {
  const { cloud, token, workspaceId } = context;
  const base = '/api/workspace/' + workspaceId;
  const native = { cloud, token, workspaceId, databaseId };
  const state = await readNativeDatabase(native);
  let view, fields, revision;
  try {
    view = readNativeGridQuery(state, viewId);
    fields = describeNativeFields(state);
    revision = state.revision;
  } finally { state.doc.destroy(); }
  if (![0, 1].includes(Number(view.layout)) || !Array.isArray(view.groups) || view.groups.length !== 1) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'فقط نمای جدول یا برد با یک گروه‌بندی پشتیبانی می‌شود.');
  }
  const group = view.groups[0], field = fields.find((f) => f.id === group.field_id);
  if (view.filters === undefined) view.filters = [];
  if (!field || ![3, 4, 5].includes(field.type) || Number(group.ty) !== field.type ||
      !Array.isArray(group.groups) || !Array.isArray(view.filters)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'ساختار گروه‌بندی نما پشتیبانی نمی‌شود.');
  }
  const orders = view.row_orders.filter((r) => !r.is_deleted);
  if (orders.length > 200) throw new ToolError('LIMIT_EXCEEDED', 'خواندن گروه‌ها تا ۲۰۰ ردیف پشتیبانی می‌شود.');
  if (orders.some((r) => !isUuid(r.id))) throw new ToolError('VERSION_CONFLICT', 'شناسه ردیف نما معتبر نیست.');
  let options = [];
  if (field.type !== 5) {
    let content;
    try { content = JSON.parse(field.options.content ?? '{"options":[]}'); } catch { /* rejected below */ }
    if (!Array.isArray(content?.options) || content.options.some((o) => typeof o?.id !== 'string' || typeof o.name !== 'string')) {
      throw new ToolError('VERSION_CONFLICT', 'گزینه‌های گروه‌بندی معتبر نیستند.');
    }
    options = content.options;
  }
  if (options.length > 200) throw new ToolError('LIMIT_EXCEEDED', 'گروه‌بندی تا ۲۰۰ گزینه پشتیبانی می‌شود.');
  const labels = new Map(field.type === 5 ? [['Yes', 'بله'], ['No', 'خیر']] :
    [[field.id, 'بدون انتخاب'], ...options.map((o) => [o.id, o.name])]);
  const configured = group.groups;
  if (new Set(configured.map((g) => g.id)).size !== configured.length ||
      configured.some((g) => typeof g.id !== 'string' || typeof g.visible !== 'boolean')) {
    throw new ToolError('VERSION_CONFLICT', 'ستون‌های گروه‌بندی معتبر نیستند.');
  }
  const configuredById = new Map(configured.map((g) => [g.id, g]));
  const collapsed = new Set(Array.isArray(group.collapsed_group_ids) ? group.collapsed_group_ids : []);
  const groupIds = [...configured.map((g) => g.id).filter((id) => labels.has(id)),
    ...[...labels.keys()].filter((id) => !configuredById.has(id))];
  const result = new Map(groupIds.map((id) => [id, { id, label: labels.get(id),
    visible: configuredById.get(id)?.visible ?? true, collapsed: collapsed.has(id), row_ids: [] }]));
  // The grouped view is already bounded to 200 rows. Evaluate it once so
  // filtered and sorted views do not reload every row for a second page.
  const ungrouped = { ...view, layout: 0, groups: [] };
  const page = await queryGridView({ cloud, base, token, databaseId, view: ungrouped, nativeFields: fields,
    args: { limit: 200, time_zone: timeZone }, authorizeDatabase: databaseAccess });
  if (page.next_cursor) throw new ToolError('LIMIT_EXCEEDED', 'خواندن گروه‌ها تا ۲۰۰ ردیف پشتیبانی می‌شود.');
  const rows = page.rows;
  for (let i = 0; i < rows.length; i += 8) {
    const batch = await Promise.all(rows.slice(i, i + 8).map(async ({ id }) => {
      const row = await readNativeRow({ ...native, rowId: id, includeRevision: false });
      try { return { id, groups: readNativeGroupIds(row, field, options) }; }
      finally { row.doc.destroy(); }
    }));
    for (const row of batch) for (const id of row.groups) result.get(id)?.row_ids.push(row.id);
  }
  const current = await readNativeDatabase(native);
  try {
    if (current.revision !== revision) throw new ToolError('VERSION_CONFLICT', 'نما هنگام خواندن گروه‌ها تغییر کرد.', true);
  } finally { current.doc.destroy(); }
  return { view_id: viewId, field_id: field.id, revision, matched_rows: rows.length, groups: [...result.values()] };
}

async function queryNativeChart(context, databaseId, viewId) {
  const { cloud, token, workspaceId, base } = context;
  await databaseAccess(cloud, token, base, databaseId);
  await pageInfo(cloud, token, base, viewId);
  const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId });
  let chart, fields, orders, revision;
  try {
    chart = readNativeChart(native, viewId);
    validateNativeChartConfig(native, chart);
    fields = describeNativeFields(native);
    const view = readNativeGridQuery(native, viewId);
    orders = view.row_orders.filter((row) => !row.is_deleted);
    revision = native.revision;
  } finally { native.doc.destroy(); }
  if (orders.length > 200 || orders.some((r) => !isUuid(r.id)) || new Set(orders.map((r) => r.id)).size !== orders.length) {
    throw new ToolError('LIMIT_EXCEEDED', 'خواندن نمودار تا ۲۰۰ ردیف معتبر پشتیبانی می‌شود.');
  }
  const x = fields.find((f) => f.id === chart.x_field_id);
  const y = fields.find((f) => f.id === chart.y_field_id);
  let options = [];
  if (x?.type === 3) {
    try { options = JSON.parse(x.options.content ?? '{}').options ?? []; }
    catch { throw new ToolError('VERSION_CONFLICT', 'گزینه‌های فیلد نمودار معتبر نیستند.'); }
  }
  const data = [];
  for (let i = 0; i < orders.length; i += 8) {
    const batch = await Promise.all(orders.slice(i, i + 8).map(async ({ id }) => {
      const state = await readNativeRow({ cloud, token, workspaceId, databaseId, rowId: id, includeRevision: false });
      try {
        const raw = x ? chartCell(state, x) : null;
        const group = !x ? null : x.type === 5 ? (raw === true || /^(1|true|yes)$/i.test(String(raw))) : raw;
        const label = x?.type === 3 ? options.find((option) => option.id === group)?.name ?? null : group;
        const rawNumber = y ? chartCell(state, y) : null;
        const number = rawNumber === null ? null : Number(rawNumber);
        if (number !== null && !Number.isFinite(number)) throw new ToolError('VALIDATION_ERROR', 'عدد نمودار معتبر نیست.');
        return { id, group, label, number };
      } finally { state.doc.destroy(); }
    }));
    data.push(...batch);
  }
  const groups = new Map();
  if (chart.chart_type === 'number') groups.set('all', { key: 'all', label: null, rows: [] });
  for (const row of data) {
    const key = chart.chart_type === 'number' ? 'all' : JSON.stringify(row.group);
    if (!groups.has(key)) groups.set(key, { key, label: row.label, rows: [] });
    groups.get(key).rows.push(row);
  }
  return { chart, revision, row_count: data.length, groups: [...groups.values()].map(({ key, label, rows }) => ({
    key, label, value: aggregateChartRows(rows, chart.aggregation), row_ids: rows.map((row) => row.id),
  })) };
}

function arrangeDashboardRows(current, requested) {
  const widgets = new Map(current.flatMap((row) => row.widgets.map((widget) => [widget.id, widget])));
  const oldRows = new Map(current.map((row) => [row.id, row]));
  const seenWidgets = new Set(), seenRows = new Set();
  const rows = requested.map((row) => {
    if (row.id && (!oldRows.has(row.id) || seenRows.has(row.id))) {
      throw new ToolError('VALIDATION_ERROR', 'شناسه ردیف چیدمان معتبر نیست.');
    }
    const id = row.id ?? 'r:' + randomBytes(6).toString('base64url');
    seenRows.add(id);
    if (row.widgets.reduce((sum, widget) => sum + widget.width, 0) !== 12) {
      throw new ToolError('VALIDATION_ERROR', 'مجموع عرض ویجت‌های هر ردیف باید ۱۲ باشد.');
    }
    return { ...(oldRows.get(id) ?? {}), id, height: row.height, widgets: row.widgets.map((item) => {
      if (!widgets.has(item.id) || seenWidgets.has(item.id)) throw new ToolError('VALIDATION_ERROR', 'شناسه ویجت معتبر نیست.');
      seenWidgets.add(item.id);
      return { ...widgets.get(item.id), width: item.width };
    }) };
  });
  if (seenWidgets.size !== widgets.size) throw new ToolError('VALIDATION_ERROR', 'چیدمان باید همه ویجت‌ها را یک بار شامل شود.');
  return rows;
}

async function prepareDashboardFilters(context, current, requested, rows) {
  const { cloud, token, workspaceId, base } = context;
  const allowed = new Set(rows.flatMap((row) => row.widgets.map((w) => w.database_id)));
  const old = new Map(current.map((filter) => [filter.id, filter]));
  const seen = new Set(), sources = new Map();
  const conditions = {
    0: { equals: 0, not_equals: 1, contains: 2, not_contains: 3, starts_with: 4, ends_with: 5, is_empty: 6, is_not_empty: 7 },
    1: { equals: 0, not_equals: 1, greater_than: 2, less_than: 3, at_least: 4, at_most: 5, is_empty: 6, is_not_empty: 7 },
    3: { equals: 0, not_equals: 1, contains: 2, not_contains: 3, is_empty: 4, is_not_empty: 5 },
    4: { equals: 0, not_equals: 1, contains: 2, not_contains: 3, is_empty: 4, is_not_empty: 5 },
    5: { checked: 0, unchecked: 1 },
  };
  const result = [];
  for (const filter of requested) {
    if (filter.id && (!old.has(filter.id) || seen.has(filter.id))) {
      throw new ToolError('VALIDATION_ERROR', 'شناسه فیلتر داشبورد معتبر نیست.');
    }
    const id = filter.id ?? 'gf:' + randomBytes(6).toString('base64url');
    seen.add(id);
    const targetIds = filter.targets.map((target) => target.database_id);
    if (new Set(targetIds).size !== targetIds.length || targetIds.some((target) => !allowed.has(target))) {
      throw new ToolError('VALIDATION_ERROR', 'پایگاه مقصد باید در ویجت‌های داشبورد باشد.');
    }
    const fields = [];
    for (const target of filter.targets) {
      if (!sources.has(target.database_id)) {
        await databaseAccess(cloud, token, base, target.database_id);
        const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId: target.database_id });
        try { sources.set(target.database_id, describeNativeFields(state)); } finally { state.doc.destroy(); }
      }
      const field = sources.get(target.database_id).find((f) => f.id === target.field_id);
      if (!field) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد مقصد فیلتر پیدا نشد.');
      fields.push(field);
    }
    const type = fields[0].type;
    const condition = conditions[type]?.[filter.condition];
    if (condition === undefined || fields.some((field) => field.type !== type)) {
      throw new ToolError('INVALID_FIELD_TYPE', 'نوع فیلدها یا شرط فیلتر سازگار نیست.');
    }
    let content = '', optionNames;
    if (type === 3 || type === 4) {
      if (filter.value !== undefined) throw new ToolError('VALIDATION_ERROR', 'برای فیلتر انتخاب از نام گزینه استفاده کنید.');
      if (!['is_empty', 'is_not_empty'].includes(filter.condition)) {
        optionNames = filter.option_names;
        if (!optionNames?.length || new Set(optionNames).size !== optionNames.length) {
          throw new ToolError('VALIDATION_ERROR', 'نام گزینه‌های یکتا لازم است.');
        }
        let primary;
        for (const field of fields) {
          let options;
          try { options = JSON.parse(field.options.content ?? '{}').options; } catch { /* rejected below */ }
          if (!Array.isArray(options)) throw new ToolError('VERSION_CONFLICT', 'گزینه‌های فیلد معتبر نیستند.');
          const ids = optionNames.map((name) => options.find((option) => option.name === name)?.id);
          if (ids.some((option) => typeof option !== 'string')) throw new ToolError('VALIDATION_ERROR', 'گزینه در یکی از پایگاه‌ها وجود ندارد.');
          primary ??= ids;
        }
        content = primary.join(',');
      } else if (filter.option_names) throw new ToolError('VALIDATION_ERROR', 'این شرط به گزینه نیاز ندارد.');
    } else {
      if (filter.option_names) throw new ToolError('VALIDATION_ERROR', 'این فیلتر گزینه انتخابی ندارد.');
      const noValue = type === 5 || ['is_empty', 'is_not_empty'].includes(filter.condition);
      if (noValue && filter.value) throw new ToolError('VALIDATION_ERROR', 'این شرط مقدار نمی‌پذیرد.');
      if (!noValue) {
        if (typeof filter.value !== 'string' || !filter.value.length ||
            type === 1 && (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(filter.value) || !Number.isFinite(Number(filter.value)))) {
          throw new ToolError('VALIDATION_ERROR', 'مقدار فیلتر معتبر نیست.');
        }
        content = filter.value;
      }
    }
    const targets = Object.fromEntries(filter.targets.map((target) => [target.database_id, target.field_id]));
    const entry = { ...(old.get(id) ?? {}), id, name: filter.name, ty: type, condition, content,
      targets, target_order: targetIds };
    delete entry.option_names;
    if (optionNames) entry.option_names = optionNames;
    result.push(entry);
  }
  return result;
}

// Inspect the same rows and dependencies used by the writer. Deleted rows are
// included so restoring a row cannot expose a cell encoded for the old type.
async function inspectEmptyDatabaseField(native, fieldId, expectedRevision, inspect) {
  const {cloud,token,workspaceId,databaseId}=native, base='/api/workspace/'+workspaceId;
  await databaseAccess(cloud,token,base,databaseId,true);
  const readIds=async()=>{
    const state=await readNativeDatabase(native);
    try {
      requireRevision(state.revision,expectedRevision,'ساختار پایگاه داده تغییر کرده است.');
      const ordered=listNativeRowIds(state);
      if (ordered.some(id=>!isUuid(id))) throw new ToolError('UPSTREAM_ERROR','شناسه ردیف معتبر نیست.',true);
      // Dry run validates field type and references without writing to Cloud.
      const result=inspect(state);
      const rows=await cloud(base+'/database/'+databaseId+'/row',token);
      if (!Array.isArray(rows) || rows.some(r=>!isUuid(r.id)) || new Set(rows.map(r=>r.id)).size!==rows.length)
        throw new ToolError('UPSTREAM_ERROR','شناسه ردیف‌های پایگاه معتبر نیست.',true);
      const ids=[...new Set([...rows.map(r=>r.id),...ordered])].sort();
      if (ids.length>50) throw new ToolError('LIMIT_EXCEEDED','بررسی تغییر نوع تا ۵۰ ردیف پشتیبانی می‌شود.');
      return {ids,result};
    } finally { state.doc.destroy(); }
  };
  const {ids,result}=await readIds();
  for await (const {row} of readNativeRows(native,ids)) {
    if (row.row.get('cells').has(fieldId))
      throw new ToolError('UNSUPPORTED_CAPABILITY','فیلد دارای سلول است.',false,{reason:'field_not_empty'});
  }
  if (JSON.stringify(ids)!==JSON.stringify((await readIds()).ids))
    throw new ToolError('VERSION_CONFLICT','ردیف‌های پایگاه داده تغییر کرده‌اند.',true);
  return result;
}

export async function checkEmptyDatabaseFieldType(native, fieldId, newType, expectedRevision) {
  if (!['text','number','checkbox','url'].includes(newType)) throw new ToolError('UNSUPPORTED_CAPABILITY','نوع مقصد پشتیبانی نمی‌شود.');
  return inspectEmptyDatabaseField(native,fieldId,expectedRevision,state=>{
    if (describeNativeFields(state).find(field=>field.id===fieldId)?.type===fieldTypes[newType])
      throw new ToolError('VALIDATION_ERROR','نوع فیلد از قبل همین است.');
    switchNativeEmptyField(state,fieldId,fieldTypes[newType]);
  });
}

// The returned snapshot restores the field and view settings with the same ID.
export async function prepareEmptyDatabaseFieldRemoval(native, fieldId, expectedRevision) {
  return inspectEmptyDatabaseField(native,fieldId,expectedRevision,state=>deleteNativeSimpleField(state,fieldId));
}

export async function executeExtended(name, args, context) {
  const spec = byName.get(name);
  if (!spec) throw new ToolError('UNSUPPORTED_CAPABILITY', 'ابزار پشتیبانی نمی‌شود.');
  validateSchema(spec.inputSchema, args);
  if (args.workspace_id && args.workspace_id !== context.workspaceId) throw new ToolError('PERMISSION_DENIED', 'فضای کاری با اتصال فعلی مطابقت ندارد.');
  if (typeof args.expression === 'string') args = { ...args, expression: normalizeFormulaInput(args.expression) };
  // Buttons share the validated manual action engine and its permission checks.
  // They are MCP shortcuts, not native editor blocks.
  const buttonOperations = { list_buttons: 'list_automations', get_button: 'get_automation', create_button: 'create_automation',
    update_button: 'update_automation', execute_button: 'run_automation', test_button: 'test_automation',
    delete_button: 'delete_automation', get_button_runs: 'get_automation_runs' };
  const buttonMode = Object.hasOwn(buttonOperations, name);
  if (buttonMode) {
    const operation = name;
    name = buttonOperations[name];
    const { button_id, ...rest } = args;
    args = { ...rest, ...(button_id ? { automation_id: button_id } : {}),
      ...(operation === 'create_button' ? { trigger: 'manual', conditions: [] } : {}) };
  }
  const { cloud, token, workspaceId, userId, store } = context;
  if (isPrintTemplateTool(name)) return executePrintTemplateTool(name,args,context,context.agentsFetch ?? fetch);
  const base = '/api/workspace/' + workspaceId;
  // The worker host opts in only for a resource-scoped placement. Guest access
  // still requires Cloud authorization for the specific resource on every call.
  let workspace;
  if (context.workerPlacement === true) {
    const databaseOps = ['get_database_schema','query_database','get_database_row','create_database_row','update_database_row'];
    const pageOps = ['get_page','get_document_blocks','update_page','update_block'];
    if (databaseOps.includes(name)) {
      const check = () => databaseAccess(cloud,token,base,args.database_id,['create_database_row','update_database_row'].includes(name));
      await (name === 'create_database_row' ? rowPreflight(check) : check());
    } else if (pageOps.includes(name)) {
      const permission = await cloud(`${base}/collab/${args.page_id}/permission?collab_type=0`,token);
      if (permission?.object_id !== args.page_id || permission.collab_type !== 0 || permission.can_read !== true)
        throw new ToolError('PERMISSION_DENIED','مجوز خواندن صفحه تأیید نشد.');
      if (['update_page','update_block'].includes(name)) await assertPageWritable(cloud,token,base,args.page_id);
    } else throw new ToolError('PERMISSION_DENIED','عملیات برای نمای سفارشی مجاز نیست.');
    workspace = { role:'Guest' };
  } else workspace = await workspaceInfo(cloud, token, workspaceId);
  const request = (path, method, body) => cloud(path, token, { method, ...(body === undefined ? {} : { body }) });
  if (name.startsWith('search_console_')) {
    if (!context.agentsUrl) throw new ToolError('UNSUPPORTED_CAPABILITY', 'سرویس Google Search Console پیکربندی نشده است.');
    const origin=new URL(context.agentsUrl);
    if (origin.protocol!=='http:' || !['hambaft_agents','localhost','127.0.0.1'].includes(origin.hostname) ||
        origin.username || origin.password || origin.pathname!=='/' || origin.search || origin.hash)
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'نشانی سرویس اتصال معتبر نیست.');
    const routes={
      search_console_list_connections:['connections','GET'],
      search_console_list_sites:['connections/'+args.connectionId+'/sites','GET'],
      search_console_query:['connections/'+args.connectionId+'/report','POST',args],
      search_console_list_databases:['databases','GET'],
      search_console_get_database:['databases/'+args.databaseId,'GET'],
      search_console_list_syncs:['jobs','GET'],
      search_console_configure_sync:['jobs','POST',{...args,requestId:(()=>{
        const hex=createHash('sha256').update(JSON.stringify([workspaceId,userId,args.idempotency_key])).digest('hex').split('');
        hex[12]='4'; hex[16]='8';
        const s=hex.join('').slice(0,32);
        return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-');
      })()}],
      search_console_sync_now:['jobs/'+args.syncId,'POST',{confirm:args.confirm,run:true}],
      search_console_set_sync_enabled:['jobs/'+args.syncId,'POST',{confirm:args.confirm,enabled:args.enabled}],
      search_console_remove_sync:['jobs/'+args.syncId,'DELETE',{confirm:args.confirm}],
    };
    const route=routes[name];
    if (!route) throw new ToolError('UNSUPPORTED_CAPABILITY', 'عملیات اتصال پشتیبانی نمی‌شود.');
    let response;
    try {
      response=await (context.agentsFetch ?? fetch)(new URL('/agent-api/w/'+workspaceId+'/search-console/'+route[0],origin),{
        method:route[1],redirect:'error',signal:AbortSignal.timeout(180000),
        headers:{authorization:'Bearer '+token,accept:'application/json','content-type':'application/json'},
        ...(route[2] ? {body:JSON.stringify(route[2])} : {})
      });
    } catch { throw new ToolError('UPSTREAM_ERROR', 'پاسخ سرویس اتصال دریافت نشد. وضعیت عملیات را بررسی کنید.', true); }
    const result=await response.json().catch(()=>null);
    if (!response.ok) {
      const code=response.status===401 || response.status===403 ? 'PERMISSION_DENIED' :
        response.status===409 ? 'VERSION_CONFLICT' : response.status===404 ? 'RESOURCE_NOT_FOUND' : 'UPSTREAM_ERROR';
      throw new ToolError(code, 'عملیات اتصال انجام نشد.',response.status>=500,
        {reason:typeof result?.error==='string' && /^[a-z_]{1,64}$/.test(result.error) ? result.error : 'unavailable'});
    }
    return result;
  }
  if (rowTemplateNames.has(name)) {
    if (name === 'delete_database_row_template' && args.confirm !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید حذف قالب لازم است.');
    if (name === 'update_database_row_template' && !args.name && !args.source_row_id && !args.blocks) {
      throw new ToolError('VALIDATION_ERROR', 'نام یا محتوای تازه لازم است.');
    }
    return executeRowTemplate(name, args, context, databaseAccess, listDatabases, attachmentPrefix);
  }
  if (name === 'list_skills' || name === 'search_skills') return { skills: listSkills(args.query ?? '') };
  if (name === 'list_page_icons') return listPageIcons(args);
  if (['get_database_icon', 'set_database_icon', 'set_database_icon_color'].includes(name)) {
    const page = await databaseIconPage(cloud, token, base, args.database_id, name !== 'get_database_icon');
    if (name === 'get_database_icon') return { database_id: args.database_id, page_id: page.view_id,
      icon: page.icon ?? null, revision: pageRevision(page) };
    const icon = name === 'set_database_icon' ? encodePageIcon(args.icon) : recolorPageIcon(page.icon, args.color);
    return { database_id: args.database_id, ...await updatePageIcon(cloud, token, base, page, icon, args.expected_revision) };
  }
  if (name === 'list_skill_templates') return { templates: listSkillTemplates() };
  if (name === 'get_skill_template') return getSkillTemplate(args.template_id);
  if (name === 'get_skill') return getSkill(args.skill_id);
  if (name === 'get_skill_requirements') {
    const skill = getSkill(args.skill_id);
    return { skill_id: skill.id, version: skill.version, required_tools: skill.required_tools };
  }
  if (name === 'validate_skill') {
    const skill = getSkill(args.skill_id);
    return { skill_id: skill.id, version: skill.version, revision: skill.revision, valid: true };
  }
  if (name === 'check_skill_capabilities') {
    const names = context.toolNames ?? ['list_databases', 'list_database_fields', ...specs.map((item) => item.name)];
    const scopes = context.scope ? new Set(parseScopes(context.scope)) : null;
    const permitted = scopes ? names.filter((tool) => {
      const spec = byName.get(tool);
      return scopes.has(spec?.requiredScope ?? 'read') &&
        (!['remove_workspace_member', 'delete_template', 'update_member_role'].includes(tool) || scopes.has('delete'));
    }) : names;
    return { ...checkSkillCapabilities(args.skill_id, permitted), object_permissions_checked: false };
  }
  if (name === 'get_supported_cell_formats') return {
    keys: 'database_field_id',
    formats: {
      text: 'string', number: 'finite number', checkbox: 'boolean', url: 'http(s) URL',
      select: 'option name or {id}', multi_select: 'array of option names or {id}',
      date: 'YYYY-MM-DD, ISO 8601, or {start,end?,include_time?}',
      person: 'array of workspace user UUIDs', relation: 'array of row UUIDs or {row_ids: [...]}',
      checklist: '{options: [{id,name,color}], selected_option_ids: [...]}',
    },
    readonly: ['created_time', 'last_edited_time', 'created_by', 'last_edited_by', 'formula', 'rollup'],
    notes: ['مقادیر ارتباط دوطرفه به مجوز ویرایش پایگاه مقصد نیاز دارند.', 'شناسه گزینه‌ها از اسکیمای پایگاه خوانده می‌شود.'],
  };
  if (['validate_database_row', 'preview_create_database_row', 'validate_cell_value'].includes(name)) {
    const preview = name === 'preview_create_database_row';
    await databaseAccess(cloud, token, base, args.database_id, preview);
    const input = name === 'validate_cell_value' ? { [args.field_id]: args.value } : args.cells;
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    const fields = await hydrateRelationFields(native, await cloud(base + '/database/' + args.database_id + '/fields', token), [input]);
    const normalized = await validateCells(cloud, token, base, fields, input, true);
    if (preview) await prepareRowCreations(context, args.database_id, [input]);
    const state = await readNativeDatabase(native);
    try { return { valid: true, normalized_cells: normalized, revision: state.revision, writes: false }; }
    finally { state.doc.destroy(); }
  }
  if (name === 'resume_operation') return executeExtended('resume_mcp_operation', args, context);
  if (['get_operation_status', 'get_operation_result', 'list_failed_operations', 'reconcile_operation'].includes(name)) {
    if (!store) throw new ToolError('UNSUPPORTED_CAPABILITY', 'تاریخچه عملیات در دسترس نیست.');
    const publicStatus = (id, op) => ({ operation_id: id, operation: op.name,
      status: op.status === 'complete' ? 'succeeded' : op.status === 'pending' ? 'pending' : op.status,
      started_at: op.started, ...(op.finished ? { finished_at: op.finished } : {}),
      ...(op.error_code ? { error_code: op.error_code } : {}),
      ...(typeof op.error_details?.stage === 'string' ? { stage: op.error_details.stage } : {}) });
    if (name === 'list_failed_operations') {
      const entries = await readStoreEntries(store, 'operations', { userId, workspaceId },
        ['name', 'status', 'started', 'finished', 'error_code', 'error_details'],
        { oneOf: { status: ['failed', 'unknown'] }, orderBy: 'started', limit: args.limit ?? 50 });
      return { operations: entries.map(([id, op]) => publicStatus(id, op)) };
    }
    let op = await readStoreEntry(store, 'operations', args.operation_id);
    if (!op || op.userId !== userId || op.workspaceId !== workspaceId) throw new ToolError('RESOURCE_NOT_FOUND', 'عملیات پیدا نشد.');
    if (op.name==='generate_worker_component' && op.status==='running' && Date.now()-op.started>6*60*1000) {
      await updateStoreOperation(store,args.operation_id,current=>{
        if (current?.name==='generate_worker_component' && current.status==='running' && Date.now()-current.started>6*60*1000) {
          current.status='unknown'; current.error_code='generation_interrupted'; current.finished=Date.now();
        }
      });
      op=await readStoreEntry(store,'operations',args.operation_id);
    }
    const status = publicStatus(args.operation_id, op);
    if (name === 'get_operation_status') return status;
    const detail = op.error_details ?? {};
    if (name === 'reconcile_operation') {
      if (['create_database_row', 'bulk_create_database_rows'].includes(op.name)) {
        if (op.status === 'failed' && detail.write_not_started === true && !op.row_creation)
          return { ...status, reconciliation: 'not_applied' };
        const progress = op.row_creation;
        const completedIds = op.status === 'complete'
          ? (op.result?.row_ids ?? (op.result?.row_id ? [op.result.row_id] : [])) : [];
        const rows = progress?.rows ?? completedIds.map((row_id, index) => ({ row_id, index, complete: true }));
        const databaseId = progress?.database_id ?? op.resourceRefs?.database_id;
        const total = progress?.total ?? completedIds.length;
        if (!isUuid(databaseId) || !Number.isInteger(total) || total < 1 || total > 20 ||
            !Array.isArray(rows) || rows.some((row) => !isUuid(row.row_id) ||
              !Number.isInteger(row.index) || row.index < 0 || row.index >= total) ||
            new Set(rows.map((row) => row.index)).size !== rows.length) {
          return { ...status, reconciliation: 'manual_review_required' };
        }
        await databaseAccess(cloud, token, base, databaseId);
        const visible = await cloud(base + '/database/' + databaseId + '/row', token);
        if (!Array.isArray(visible)) throw new ToolError('UPSTREAM_ERROR', 'فهرست ردیف‌ها معتبر نیست.', true);
        const visibleIds = new Set(visible.map((row) => row.id));
        const confirmed = rows.filter((row) => row.complete === true && visibleIds.has(row.row_id));
        const confirmedIndexes = new Set(confirmed.map((row) => row.index));
        return { ...status, reconciliation: confirmed.length === total ? 'applied' : 'manual_review_required',
          confirmed_row_ids: confirmed.map((row) => row.row_id),
          unconfirmed_row_indexes: Array.from({ length: total }, (_, index) => index).filter((index) => !confirmedIndexes.has(index)) };
      }
      if (op.name !== 'create_relation_field' || !detail.forward || !detail.reverse) {
        return { ...status, reconciliation: 'manual_review_required' };
      }
      const sourceId = detail.source_database_id, targetId = detail.target_database_id;
      if (!isUuid(sourceId) || !isUuid(targetId)) throw new ToolError('VERSION_CONFLICT', 'فراداده عملیات معتبر نیست.');
      const sides = [];
      for (const [databaseId, definition] of [[sourceId, detail.forward], [targetId, detail.reverse]]) {
        await databaseAccess(cloud, token, base, databaseId);
        const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId });
        try {
          const field = describeNativeFields(state).find((f) => f.id === definition.id);
          const matches = !!field && field.type === definition.type && field.name === definition.name &&
            Object.entries(definition.options).every(([key, value]) => field.options[key] === value);
          sides.push({ database_id: databaseId, field_id: definition.id, revision: state.revision,
            state: !field ? 'missing' : matches ? 'matching' : 'conflicting' });
        } finally { state.doc.destroy(); }
      }
      return { ...status, sides, reconciliation: sides.some((s) => s.state === 'conflicting') ? 'conflict' :
        sides.every((s) => s.state === 'matching') ? 'applied' : 'incomplete' };
    }
    if (op.status !== 'complete') return { ...status, result: null,
      ...(op.name==='generate_worker_component' && op.error_details ? {details:op.error_details} : {}) };
    const result = op.result ?? {};
    if (op.name==='generate_worker_component') {
      if (!isUuid(result.draft_id) || !Number.isSafeInteger(result.revision) ||
          typeof result.name!=='string' || typeof result.kind!=='string' || typeof result.placement!=='string')
        throw new ToolError('UPSTREAM_ERROR','نتیجهٔ ساخت پیش‌نویس معتبر نیست.');
      const databaseIds=new Set([result.database_id,...Object.values(result.database_bindings ?? {})].filter(isUuid));
      for (const databaseId of databaseIds) await databaseAccess(cloud,token,base,databaseId);
      return { ...status, result: Object.fromEntries(['draft_id','revision','name','kind','placement']
        .filter(key=>result[key]!==undefined).map(key=>[key,result[key]])) };
    }
    const db = result.database_id ?? op.resourceRefs?.database_id;
    if (!isUuid(db) || !['create_database_row', 'update_database_row', 'create_relation_field',
      'create_database_view', 'create_dashboard'].includes(op.name)) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'بازخوانی نتیجه کامل این عملیات پشتیبانی نمی‌شود.');
    }
    await databaseAccess(cloud, token, base, db);
    const target = result.target_database_id ?? op.resourceRefs?.target_database_id;
    if (isUuid(target)) await databaseAccess(cloud, token, base, target);
    if (isUuid(result.view_id)) await pageInfo(cloud, token, base, result.view_id);
    if (isUuid(result.row_id)) {
      const row = await readNativeRow({ cloud, token, workspaceId, databaseId: db, rowId: result.row_id });
      row.doc.destroy();
    }
    const allowed = ['database_id', 'target_database_id', 'view_id', 'row_id', 'field_id', 'reciprocal_field_id', 'revision'];
    return { ...status, result: Object.fromEntries(allowed.filter((key) => typeof result[key] === 'string').map((key) => [key, result[key]])) };
  }
  if (['check_database_integrity', 'get_database_primary_view', 'restore_database_view', 'repair_database_integrity'].includes(name)) {
    const native = { cloud, token, workspaceId, databaseId: args.database_id, store, userId };
    if (name === 'restore_database_view' || name === 'repair_database_integrity') return restoreDatabaseView(native, args);
    const report = await inspectDatabaseIntegrity(native);
    return name === 'get_database_primary_view' ? { database_id: args.database_id,
      governing_view_id: report.governing_view_id, view: report.views.find((v) => v.view_id === report.governing_view_id) ?? null,
      revision: report.revision } : report;
  }
  if (['set_subtable_columns', 'set_subtable_filters', 'set_subtable_sorts', 'list_subtables', 'set_subtable_visibility', 'delete_subtable', 'get_subtable_field', 'create_subtable_field', 'set_subtable_relation', 'update_subtable_field',
    'query_subtable_rows', 'list_subtable_rows', 'reorder_subtables', 'create_subtable_row', 'update_subtable_row', 'link_subtable_row',
    'unlink_subtable_row', 'delete_subtable_row', 'get_row_detail_layout', 'set_row_detail_layout',
    'reset_row_detail_layout', 'set_row_detail_width', 'set_row_property_pinned', 'set_row_property_order', 'set_row_detail_tabs'].includes(name)) {
    return rowDetailsTool(name, args, context, { databaseAccess, executeExtended, assertPageWritable, pageInfo });
  }
  if (name === 'get_capabilities') return {
    schema_version: '1.0', tools: context.toolDefinitions
      ? context.toolDefinitions.map(({ name, requiredScope, destructive }) => ({ name, scope: requiredScope, destructive: Boolean(destructive) }))
      : [
      { name: 'list_databases', scope: 'read', destructive: false },
      { name: 'list_database_fields', scope: 'read', destructive: false },
      ...specs.map(({ name, requiredScope, destructive }) => ({ name, scope: requiredScope, destructive })),
      ].filter((tool) => !context.toolNames || context.toolNames.includes(tool.name)),
    limits: { query_page_size: 100, advanced_query_rows: 2000, grouped_view_rows: 200, dashboard_widgets: 12, dashboard_filters: 20, chart_rows: 200, reciprocal_rows: 20, bulk_reciprocal_links: 50, view_filter_rules: 20, field_copy_rows: 20, field_type_check_rows: 50, relation_limit_check_rows: 100, rollup_related_rows: 50, automation_watch_rows: MAX_WATCH_ROWS, automation_watch_rules_per_database: MAX_WATCH_RULES },
    unsupported: ['multiple_two_way_fields_per_row', 'bulk_overlapping_self_reciprocal_relation', 'two_way_relation_displacement', 'multiple_two_way_fields_per_update',
      'formula_cloud_evaluation', 'populated_field_type_change_or_complex_delete', 'duplicate_complex_field', 'permanent_row_delete',
      'primary_or_embedded_view_delete', 'other_view_layouts', 'other_field_type_view_filters', 'multiple_or_other_field_view_groups', 'advanced_chart_query',
      'attachment_row_link', 'list_valued_rollup_dependencies', 'workspace_owner_transfer',
      'native_database_event_triggers', 'scheduled_database_automations', 'native_web_automation_buttons', 'complex_page_version_restore'],
  };
  if (name === 'list_workspaces') return [workspace];
  if (name === 'get_workspace') return workspace;
  if (name === 'get_space_permissions' || name === 'set_space_permissions') {
    const space = await pageInfo(cloud, token, base, args.space_id);
    if (space?.is_space !== true && space?.extra?.is_space !== true) throw new ToolError('RESOURCE_NOT_FOUND', 'فضا پیدا نشد.');
    const path = base + '/spaces/' + args.space_id + '/permission';
    const current = await cloud(path, token);
    if (current?.space_id !== args.space_id || !current.permission || typeof current.permission !== 'object') {
      throw new ToolError('UPSTREAM_ERROR', 'سیاست دسترسی ساختاریافته فضا در Cloud در دسترس نیست.', false, { stage: 'space_permission_read' });
    }
    const revision = digest(current.permission);
    if (name === 'get_space_permissions') return { ...current, revision };
    if (args.confirm !== true || current.can_manage_space !== true) throw new ToolError('PERMISSION_DENIED', 'تأیید و مجوز مدیریت فضا لازم است.');
    requireRevision(revision, args.expected_revision);
    if (args.permission.visibility !== 'custom' && args.permission.everyone_else_access_level != null) {
      throw new ToolError('VALIDATION_ERROR', 'دسترسی سایر افراد فقط برای فضای سفارشی معتبر است.');
    }
    await request(path, 'PATCH', { ...current.permission, ...args.permission });
    const updated = await cloud(path, token);
    if (updated?.space_id !== args.space_id || !updated.permission || Object.entries(args.permission).some(
      ([key, value]) => !isDeepStrictEqual(updated.permission[key], value))) {
      throw new ToolError('PARTIAL_FAILURE', 'تغییر سیاست فضا تأیید نشد.', false, { space_id: args.space_id, stage: 'space_permission_verify' });
    }
    return { ...updated, revision: digest(updated.permission) };
  }
  if (name === 'list_spaces' || name === 'get_space' || name === 'update_space' || name === 'move_page_to_space') {
    const isSpace = (view) => view?.is_space === true || view?.extra?.is_space === true;
    if (name === 'list_spaces') {
      const tree = await cloud(base + '/folder?depth=1', token);
      if (!tree || !Array.isArray(tree.children)) throw new ToolError('UPSTREAM_ERROR', 'فهرست فضاها معتبر نیست.', true);
      return tree.children.filter(isSpace).map((view) => ({ ...view, revision: pageRevision(view) }));
    }
    const space = await pageInfo(cloud, token, base, args.space_id);
    if (!isSpace(space)) throw new ToolError('RESOURCE_NOT_FOUND', 'فضای قابل مشاهده پیدا نشد.');
    if (name === 'get_space') return { space, revision: pageRevision(space) };
    if (name === 'move_page_to_space') {
      return executeExtended('move_page', { page_id: args.page_id, parent_id: args.space_id,
        ...(args.previous_id ? { previous_id: args.previous_id } : {}), idempotency_key: args.idempotency_key }, context);
    }
    if (!args.name && !args.icon && !args.color) throw new ToolError('VALIDATION_ERROR', 'نام یا نشان فضا لازم است.');
    requireRevision(pageRevision(space), args.expected_revision);
    await assertPageWritable(cloud, token, base, args.space_id);
    if (args.icon || args.color) {
      // Structured space settings preserve the existing access policy.
      const permission = await cloud(base + '/spaces/' + args.space_id + '/permission', token);
      if (permission?.space_id !== args.space_id || permission.can_manage_space !== true) {
        throw new ToolError('PERMISSION_DENIED', 'مجوز مدیریت فضای کاری تأیید نشد.');
      }
      await request(base + '/spaces/' + args.space_id, 'PATCH', {
        ...(args.name ? { name: args.name } : {}), ...(args.icon ? { space_icon: args.icon } : {}),
        ...(args.color ? { space_icon_color: args.color } : {}),
      });
    } else await request(safePagePath(base, args.space_id) + '/update-name', 'POST', { name: args.name });
    const updated = await pageInfo(cloud, token, base, args.space_id);
    if (args.name && updated?.name !== args.name ||
        args.icon && updated?.extra?.space_icon !== args.icon ||
        args.color && updated?.extra?.space_icon_color !== args.color) {
      throw new ToolError('PARTIAL_FAILURE', 'تغییر مشخصات فضا تأیید نشد.', false, { space_id: args.space_id, stage: 'space_update_verify' });
    }
    return { space: updated, revision: pageRevision(updated) };
  }
  if (name === 'create_space') {
    if (!['Owner', 'owner', 'Member', 'member', 1, 2].includes(workspace.role)) {
      throw new ToolError('PERMISSION_DENIED', 'مجوز ساخت فضا تأیید نشد.');
    }
    const id = randomUUID();
    try {
      await request(base + '/space', 'POST', { view_id: id, name: args.name,
        space_permission: args.visibility === 'private' ? 1 : 0, space_icon: args.icon ?? '', space_icon_color: args.color ?? '' });
      const space = await pageInfo(cloud, token, base, id);
      if (!(space?.is_space === true || space?.extra?.is_space === true) ||
          args.visibility === 'private' && space.is_private !== true && space.extra?.space_permission !== 1 ||
          args.visibility === 'public' && (space.is_private === true || space.extra?.space_permission !== 0)) {
        throw new ToolError('VERSION_CONFLICT', 'مشخصات فضای ساخته‌شده تأیید نشد.');
      }
      return { space, revision: pageRevision(space) };
    } catch (error) {
      throw new ToolError('PARTIAL_FAILURE', 'ساخت فضا تأیید نشد. شناسه فضا را بررسی کنید.', false,
        { space_id: id, stage: 'space_create', cause: error.code ?? 'UPSTREAM_ERROR' });
    }
  }
  if (name === 'get_workspace_permissions') return { workspace_id: workspaceId, role: workspace.role, user_id: userId, scope: context.scope };
  if (name === 'get_workspace_settings') return cloud(base + '/settings', token);
  if (name === 'update_workspace_settings') {
    if (!['Owner', 'owner', 1].includes(workspace.role)) throw new ToolError('PERMISSION_DENIED', 'تغییر تنظیمات فقط برای مالک فضای کاری مجاز است.');
    const { idempotency_key, ...settings } = args;
    if (!Object.keys(settings).length) throw new ToolError('VALIDATION_ERROR', 'حداقل یک تنظیم لازم است.');
    return request(base + '/settings', 'POST', settings);
  }
  if (name === 'list_workspace_members') return cloud(base + '/member', token);
  if (name === 'preview_update_member_role' || name === 'update_member_role') {
    if (!['Owner', 'owner', 1].includes(workspace.role)) {
      throw new ToolError('PERMISSION_DENIED', 'تغییر نقش فقط برای مالک فضای کاری مجاز است.');
    }
    if (name === 'update_member_role' && (args.confirm !== true ||
        !String(context.scope ?? '').split(/\s+/).includes('delete'))) {
      throw new ToolError('PERMISSION_DENIED', 'مجوز مدیریت و حذف دسترسی و تأیید صریح لازم است.');
    }
    const members = await cloud(base + '/member?include_pending=true', token);
    if (!Array.isArray(members)) throw new ToolError('UPSTREAM_ERROR', 'فهرست اعضا معتبر نیست.', true);
    const member = members.find((m) => typeof m.email === 'string' && m.email.toLowerCase() === args.email.toLowerCase());
    const role = ['Member', 'member', 2].includes(member?.role) ? 'Member' :
      ['Guest', 'guest', 3].includes(member?.role) ? 'Guest' : null;
    if (!member || !role || member.is_pending_invitation) {
      throw new ToolError('PERMISSION_DENIED', 'فقط نقش عضو یا مهمان فعال قابل تغییر است.');
    }
    if (role === args.role) throw new ToolError('VALIDATION_ERROR', 'نقش درخواستی از قبل برقرار است.');
    const revision = digest([workspaceId, member.email, member.uid ?? null, member.role, member.is_pending_invitation ?? false]);
    if (name === 'preview_update_member_role') return { email: member.email, current_role: role, new_role: args.role, revision };
    requireRevision(revision, args.expected_revision, 'عضویت تغییر کرده است؛ پیش‌نمایش تازه بگیرید.');
    await request(base + '/member', 'PUT', { email: member.email, role: args.role });
    const updated = await cloud(base + '/member?include_pending=true', token);
    const result = Array.isArray(updated) && updated.find((m) => m.email?.toLowerCase() === member.email.toLowerCase());
    const expectedRoles = args.role === 'Member' ? ['Member', 'member', 2] : ['Guest', 'guest', 3];
    if (!result || !expectedRoles.includes(result.role)) {
      throw new ToolError('PARTIAL_FAILURE', 'تغییر نقش ارسال شد اما نتیجه تأیید نشد. عضویت را دوباره بررسی کنید.');
    }
    return { email: member.email, role: args.role };
  }
  if (['get_workspace_member', 'invite_member', 'promote_guest_to_member', 'preview_remove_workspace_member', 'remove_workspace_member'].includes(name)) {
    const removing = name === 'remove_workspace_member';
    const previewing = name === 'preview_remove_workspace_member';
    if (name !== 'get_workspace_member' && !['Owner', 'owner', 1].includes(workspace.role)) {
      throw new ToolError('PERMISSION_DENIED', 'تغییر اعضا فقط برای مالک فضای کاری مجاز است.');
    }
    if (removing && (!String(context.scope ?? '').split(/\s+/).includes('delete') || args.confirm !== true)) {
      throw new ToolError('PERMISSION_DENIED', 'مجوز حذف و تأیید صریح لغو عضویت لازم است.');
    }
    if (name === 'invite_member' && args.confirm_send !== true || name === 'promote_guest_to_member' && args.confirm !== true) {
      throw new ToolError('VALIDATION_ERROR', 'تأیید صریح تغییر عضویت لازم است.');
    }
    const members = await cloud(base + '/member?include_pending=true', token);
    if (!Array.isArray(members)) throw new ToolError('UPSTREAM_ERROR', 'فهرست اعضا معتبر نیست.', true);
    const member = members.find((item) => typeof item.email === 'string' && item.email.toLowerCase() === args.email.toLowerCase());
    if (name === 'get_workspace_member') {
      if (!member) throw new ToolError('RESOURCE_NOT_FOUND', 'عضو پیدا نشد.');
      return member;
    }
    if (previewing || removing) {
      if (!member || !['Member', 'member', 2, 'Guest', 'guest', 3].includes(member.role)) {
        throw new ToolError('PERMISSION_DENIED', 'عضو غیرمالک قابل لغو پیدا نشد.');
      }
      const revision = digest([workspaceId, member.email, member.uid ?? null, member.role, member.is_pending_invitation ?? false]);
      if (previewing) return { member, revision };
      requireRevision(revision, args.expected_revision, 'عضویت تغییر کرده است؛ پیش‌نمایش تازه بگیرید.');
      await request(base + '/member', 'DELETE', [args.email]);
      return { removed: true };
    }
    if (name === 'invite_member') {
      if (member) throw new ToolError('VERSION_CONFLICT', 'این ایمیل از قبل عضو یا در انتظار دعوت است.');
      await request(base + '/invite', 'POST', [{ email: args.email, role: 'Member' }]);
      return { invited: true };
    }
    if (!member || !['Guest', 'guest', 3].includes(member.role) || member.is_pending_invitation) {
      throw new ToolError('VALIDATION_ERROR', 'این ایمیل مهمان فعال فضای کاری نیست.');
    }
    await request(base + '/member', 'PUT', { email: args.email, role: 'Member' });
    return { promoted: true };
  }
  if (name === 'list_formula_functions') return formulaFunctions();
  if (['list_automations', 'get_automation', 'create_automation', 'update_automation', 'enable_automation',
    'disable_automation', 'delete_automation', 'test_automation', 'run_automation', 'get_automation_runs'].includes(name)) {
    if (!store) throw new ToolError('UNSUPPORTED_CAPABILITY', 'مخزن گردش‌کار در دسترس نیست.');
    if (name === 'list_automations') {
      const rules = await readStoreCollections(store, ['automations'], (state) => Object.values(state.automations ?? {}).filter((rule) =>
        rule.user_id === userId && rule.workspace_id === workspaceId && !rule.deleted &&
        (rule.kind === 'button') === buttonMode &&
        (!args.database_id || rule.database_id === args.database_id)));
      const visible = [];
      for (const rule of rules) {
        try { await databaseAccess(cloud, token, base, rule.database_id); visible.push(rule); }
        catch (error) { if (error.code !== 'PERMISSION_DENIED') throw error; }
      }
      return buttonMode ? visible.map(publicButton) : visible.map(publicAutomation);
    }
    if (name === 'create_automation') {
      validateAutomationName(args.name);
      await validateAutomationPlan(context, args.database_id, args.conditions, args.cells);
      await validateAutomationTrigger(context, args.database_id, args.trigger, args.trigger_field_id, args.cells);
      await validateAutomationNotification(context, args.database_id, args.notification);
      const rule = { automation_id: randomUUID(), user_id: userId, workspace_id: workspaceId,
        database_id: args.database_id, name: args.name, trigger: args.trigger,
        ...(args.trigger_field_id ? { trigger_field_id: args.trigger_field_id } : {}), conditions: args.conditions,
        cells: args.cells, ...(args.notification ? { notification: args.notification } : {}),
        enabled: buttonMode, ...(buttonMode ? { kind: 'button' } : {}), version: 1, updated_at: Date.now() };
      rule.revision = automationRevision(rule);
      await store.update((state) => {
        state.automations ??= {};
        const count = Object.values(state.automations).filter((item) => item.user_id === userId && item.workspace_id === workspaceId && !item.deleted).length;
        if (count >= 100) throw new ToolError('LIMIT_EXCEEDED', 'سقف گردش‌کارهای این حساب پر شده است.');
        state.automations[rule.automation_id] = rule;
      });
      return buttonMode ? publicButton(rule) : publicAutomation(rule);
    }
    const rule = await automationFromStore(context, args.automation_id, name === 'get_automation_runs');
    if ((rule.kind === 'button') !== buttonMode) throw new ToolError('RESOURCE_NOT_FOUND', 'عملیات در این فهرست پیدا نشد.');
    const mutating = ['update_automation', 'enable_automation', 'disable_automation', 'delete_automation', 'run_automation'].includes(name);
    await databaseAccess(cloud, token, base, rule.database_id, mutating);
    if (name === 'get_automation') return buttonMode ? publicButton(rule) : publicAutomation(rule);
    if (name === 'get_automation_runs') {
      const runs = await readStoreCollections(store, buttonMode ? ['automationRuns'] : ['automationRuns', 'automationWatchRuns'], (state) => [...(state.automationRuns ?? []), ...(buttonMode ? [] :
        (state.automationWatchRuns ?? []).map(({ key, ...run }) => ({ ...run, kind: 'trigger' })))].filter((run) =>
        run.automation_id === rule.automation_id && run.user_id === userId && run.workspace_id === workspaceId)
        .sort((a, b) => b.started_at - a.started_at).slice(0, args.limit ?? 50));
      return buttonMode ? runs.map(publicButton) : runs;
    }
    if (mutating && rule.revision !== args.expected_revision) throw new ToolError('VERSION_CONFLICT', 'گردش‌کار تغییر کرده است.');
    if (['update_automation', 'enable_automation', 'disable_automation', 'delete_automation'].includes(name)) {
      let watchSnapshot;
      if (name === 'delete_automation' && (args.confirm !== true || !String(context.scope ?? '').split(/\s+/).includes('delete'))) {
        throw new ToolError('PERMISSION_DENIED', 'مجوز حذف و تأیید صریح لازم است.');
      }
      if (name === 'update_automation' || name === 'enable_automation') {
        if (args.name !== undefined) validateAutomationName(args.name);
        if (args.clear_notification && args.notification) throw new ToolError('VALIDATION_ERROR', 'تنظیم و پاک‌کردن اعلان هم‌زمان مجاز نیست.');
        await validateAutomationPlan(context, rule.database_id, args.conditions ?? rule.conditions, args.cells ?? rule.cells);
        await validateAutomationNotification(context, rule.database_id, args.clear_notification ? undefined : args.notification ?? rule.notification);
        const trigger = args.trigger ?? rule.trigger;
        const fieldId = trigger === 'manual' ? args.trigger_field_id : args.trigger_field_id ?? rule.trigger_field_id;
        await validateAutomationTrigger(context, rule.database_id, trigger, fieldId, args.cells ?? rule.cells);
        if (name === 'enable_automation' && trigger === 'field_changed') {
          if (rule.enabled || args.confirm !== true || !context.sessionId ||
              !['read', 'write', 'offline_access'].every((scope) => String(context.scope ?? '').split(/\s+/).includes(scope))) {
            throw new ToolError('PERMISSION_DENIED', 'فعال‌سازی محرک به تأیید و اتصال پایدار دارای مجوز نوشتن نیاز دارد.');
          }
          watchSnapshot = await snapshotAutomationTrigger(context, rule.database_id, fieldId);
        }
      }
      const updated = await store.update((state) => {
        const current = state.automations?.[rule.automation_id];
        if (!current || current.deleted || current.revision !== args.expected_revision) {
          throw new ToolError('VERSION_CONFLICT', 'گردش‌کار هم‌زمان تغییر کرده است.');
        }
        if (watchSnapshot) validateAutomationWatchSet(Object.values(state.automations ?? {}), current);
        if (name === 'update_automation') {
          for (const key of ['name', 'conditions', 'cells', 'trigger', 'trigger_field_id', 'notification']) if (args[key] !== undefined) current[key] = args[key];
          if (args.clear_notification) delete current.notification;
          if (current.trigger === 'manual') delete current.trigger_field_id;
          current.enabled = buttonMode;
        } else if (name === 'delete_automation') { current.deleted = true; current.enabled = false; }
        else current.enabled = name === 'enable_automation';
        if (watchSnapshot) {
          current.session_family_id = context.sessionId;
          state.automationWatches ??= {};
          state.automationWatches[current.automation_id] = { snapshot: watchSnapshot, checked_at: Date.now() };
        } else if (!current.enabled) {
          delete current.session_family_id;
          if (state.automationWatches) delete state.automationWatches[current.automation_id];
        }
        current.version++; current.updated_at = Date.now(); current.revision = automationRevision(current);
        return current;
      });
      return buttonMode ? publicButton(updated) : publicAutomation(updated);
    }
    if (name === 'run_automation' && (args.confirm !== true || !rule.enabled)) {
      throw new ToolError('VALIDATION_ERROR', 'گردش‌کار باید فعال و اجرای آن تأیید شده باشد.');
    }
    if (name === 'run_automation' && rule.trigger === 'field_changed' && context.eventAutomationId !== rule.automation_id) {
      throw new ToolError('PERMISSION_DENIED', 'محرک خودکار فقط از مسیر اجرای مجاز اجرا می‌شود.');
    }
    const fields = await validateAutomationPlan(context, rule.database_id, rule.conditions, rule.cells, name === 'run_automation');
    await validateAutomationNotification(context, rule.database_id, rule.notification);
    const refs = await cloud(base + '/database/' + rule.database_id + '/row', token);
    if (!Array.isArray(refs) || !refs.some((ref) => ref.id === args.row_id)) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف به پایگاه گردش‌کار تعلق ندارد.');
    }
    const row = await readNativeRow({ cloud, token, workspaceId, databaseId: rule.database_id, rowId: args.row_id,
      write: name === 'run_automation' });
    let matched, revision;
    try {
      revision = row.revision;
      const values = readAutomationValues(row, [...new Set(rule.conditions.map((condition) => condition.field_id))]
        .map((id) => fields.find((field) => field.id === id)));
      matched = rule.conditions.every((condition) => matchesAutomationCondition(condition, values));
    } finally { row.doc.destroy(); }
    if (name === 'test_automation') return { matched, row_revision: revision,
      [buttonMode ? 'button_revision' : 'automation_revision']: rule.revision, action_field_ids: Object.keys(rule.cells) };
    requireRevision(revision, args.expected_row_revision, 'ردیف پس از بررسی تغییر کرده است.');
    const run = { run_id: randomUUID(), automation_id: rule.automation_id, workspace_id: workspaceId,
      user_id: userId, row_id: args.row_id, revision: rule.revision, started_at: Date.now(), status: 'pending' };
    await store.update((state) => {
      const current = state.automations?.[rule.automation_id];
      if (!current || current.deleted || !current.enabled || current.revision !== rule.revision) {
        throw new ToolError('VERSION_CONFLICT', 'گردش‌کار پیش از اجرا تغییر کرده است.');
      }
      state.automationRuns ??= [];
      state.automationRuns.push(run);
      if (state.automationRuns.length > 2000) state.automationRuns = state.automationRuns.slice(-2000);
    });
    try {
      let notificationStatus;
      if (matched) await executeExtended('update_database_row', { database_id: rule.database_id, row_id: args.row_id,
        cells: rule.cells, expected_revision: revision, idempotency_key: args.idempotency_key }, context);
      if (matched && rule.notification) {
        const row = await readNativeRow({ cloud, token, workspaceId, databaseId: rule.database_id, rowId: args.row_id, write: true });
        let nextRevision;
        try { nextRevision = row.revision; } finally { row.doc.destroy(); }
        const notification = rule.notification;
        const comment = await executeExtended('create_row_comment', { database_id: rule.database_id, view_id: notification.view_id,
          row_id: args.row_id, expected_revision: nextRevision, content: notification.message + ' @[عضو](' + notification.recipient_id + ')',
          idempotency_key: 'notify-' + digest([args.idempotency_key, rule.automation_id]) }, context);
        notificationStatus = comment.notification_status;
        if (notificationStatus !== 'sent') throw new ToolError('PARTIAL_FAILURE', 'ارسال اعلان تأیید نشد.', false, { comment_id: comment.comment_id });
      }
      await store.update((state) => { const item = state.automationRuns.find((r) => r.run_id === run.run_id);
        if (item) { item.status = matched ? 'completed' : 'skipped'; item.finished_at = Date.now(); } });
      return { run_id: run.run_id, status: matched ? 'completed' : 'skipped', matched,
        ...(notificationStatus ? { notification_status: notificationStatus } : {}) };
    } catch (error) {
      await store.update((state) => { const item = state.automationRuns.find((r) => r.run_id === run.run_id);
        if (item) { item.status = 'unknown'; item.finished_at = Date.now();
          if (error instanceof ToolError) item.error_code = error.code; } });
      throw new ToolError('PARTIAL_FAILURE', 'نتیجه اجرای گردش‌کار تأیید نشد. تاریخچه اجرا را بررسی کنید.', false,
        { run_id: run.run_id, ...(error instanceof ToolError && isUuid(error.details?.comment_id) ? { comment_id: error.details.comment_id } : {}) });
    }
  }
  if (name === 'export_database' || name === 'preview_import_database' || name === 'import_database') {
    const databaseId = args.database_id;
    await databaseAccess(cloud, token, base, databaseId, name === 'import_database');
    const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId, includeRevision: false });
    let fields;
    try { fields = describeNativeFields(native); } finally { native.doc.destroy(); }
    const schemaRevision = digest(fields);
    if (name === 'export_database') {
      for (const field of fields.filter((field) => field.type === 10 && !field.options?.is_two_way)) {
        await databaseAccess(cloud, token, base, field.options?.database_id);
      }
      let cursor;
      if (args.cursor) {
        let value;
        try { value = JSON.parse(Buffer.from(args.cursor, 'base64url').toString('utf8')); } catch { /* rejected below */ }
        if (value?.database_id !== databaseId || value.schema_revision !== schemaRevision || typeof value.cursor !== 'string') {
          throw new ToolError('VERSION_CONFLICT', 'ساختار یا صفحه‌بندی خروجی تغییر کرده است.');
        }
        cursor = value.cursor;
      }
      const page = await queryRows({ cloud, base, token, args: { database_id: databaseId, limit: args.limit ?? 20, cursor },
        authorizeDatabase: databaseAccess });
      if (page.rows.some((ref) => !isUuid(ref.id))) {
        throw new ToolError('UPSTREAM_ERROR', 'شناسه ردیف خروجی معتبر نیست.', true);
      }
      const rows = [];
      for await (const { id, row } of readNativeRows({ cloud, token, workspaceId, databaseId }, page.rows.map((ref) => ref.id))) {
        rows.push({ source_row_id: id, ...exportNativeCells(row, fields) });
      }
      return { format: 'hambaft-cells-v1', database_id: databaseId, schema_revision: schemaRevision, fields,
        non_importable_field_ids: fields.filter((field) => ![0, 1, 2, 3, 4, 5, 6, 10].includes(field.type) ||
          field.type === 10 && field.options?.is_two_way).map((field) => field.id),
        rows, total: page.total, has_more: page.has_more,
        next_cursor: page.next_cursor ? Buffer.from(JSON.stringify({ database_id: databaseId, schema_revision: schemaRevision,
          cursor: page.next_cursor })).toString('base64url') : null };
    }
    if (name === 'import_database' && args.expected_schema_revision !== schemaRevision) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار پایگاه مقصد تغییر کرده است؛ پیش‌نمایش تازه بگیرید.');
    }
    if (!args.allow_omitted_fields && args.rows.some((row) => row.omitted_field_ids?.length)) {
      throw new ToolError('VALIDATION_ERROR', 'برای ورود داده دارای فیلد حذف‌شده باید حذف آن‌ها را تأیید کنید.');
    }
    const raw = await cloud(base + '/database/' + databaseId + '/fields', token);
    const hydrated = await hydrateRelationFields({ cloud, token, workspaceId, databaseId }, raw, args.rows.map((row) => row.cells));
    for (const row of args.rows) await validateCells(cloud, token, base, hydrated, row.cells);
    if (name === 'preview_import_database') return { schema_revision: schemaRevision, row_count: args.rows.length,
      omitted_field_count: args.rows.reduce((count, row) => count + (row.omitted_field_ids?.length ?? 0), 0) };
    const result = await executeExtended('bulk_create_database_rows', { database_id: databaseId,
      rows: args.rows.map(({ cells }) => ({ cells })), idempotency_key: args.idempotency_key }, context);
    return { ...result, source_row_ids: args.rows.map((row) => row.source_row_id ?? null) };
  }
  if (name === 'preview_formula') return executeExtended('evaluate_formula', args, context);
  if (name === 'recalculate_database') {
    await databaseAccess(cloud, token, base, args.database_id);
    const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id, includeRevision: false });
    let fields;
    try { fields = describeNativeFields(state); } finally { state.doc.destroy(); }
    if (new Set(args.field_ids).size !== args.field_ids.length ||
        args.field_ids.some((id) => !fields.some((field) => field.id === id && [16, 19].includes(field.type)))) {
      throw new ToolError('VALIDATION_ERROR', 'فیلدهای محاسباتی باید معتبر و یکتا باشند.');
    }
    const refs = await cloud(base + '/database/' + args.database_id + '/row', token);
    if (!Array.isArray(refs) || refs.some((ref) => !isUuid(ref.id))) {
      throw new ToolError('UPSTREAM_ERROR', 'فهرست ردیف‌های پایگاه معتبر نیست.', true);
    }
    const ids = refs.map((ref) => ref.id), rowIds = new Set(ids);
    if (rowIds.size !== ids.length) throw new ToolError('UPSTREAM_ERROR', 'فهرست ردیف‌های پایگاه معتبر نیست.', true);
    const rowsRevision = digest(ids), offset = args.offset ?? 0;
    if (offset > ids.length || offset > 0 && !args.rows_revision) throw new ToolError('VALIDATION_ERROR', 'نسخه و جایگاه صفحه‌بندی لازم است.');
    if (args.rows_revision) requireRevision(rowsRevision, args.rows_revision, 'فهرست ردیف‌ها تغییر کرده است.');
    const selected = ids.slice(offset, offset + Math.floor(20 / args.field_ids.length)), rows = [];
    const calculationContext = { ...context, [computedReadSession]: {
      databaseId: args.database_id, fields, rowIds,
    } };
    // Independent read-only calculations run in bounded groups. Each call
    // still checks its own workspace, database and row permissions.
    for (let i = 0; i < selected.length; i += 4) {
      const batch = await Promise.allSettled(selected.slice(i, i + 4).map(async (rowId) => {
        const values = {};
        for (const fieldId of args.field_ids) {
          try {
            const result = await executeExtended('get_computed_field_value', {
              database_id: args.database_id, row_id: rowId, field_id: fieldId,
            }, calculationContext);
            values[fieldId] = result.value;
          } catch (error) {
            if (!(error instanceof ToolError)) throw error;
            values[fieldId] = { error: { code: error.code, retryable: error.retryable } };
          }
        }
        return { row_id: rowId, values };
      }));
      const failure = batch.find((item) => item.status === 'rejected');
      if (failure) throw failure.reason;
      rows.push(...batch.map((item) => item.value));
    }
    const next = offset + rows.length;
    return { rows, total: ids.length, rows_revision: rowsRevision, next_offset: next < ids.length ? next : null,
      calculation: 'mcp_read_time' };
  }
  if (['validate_formula', 'evaluate_formula', 'get_formula_dependencies', 'get_computed_field_value'].includes(name)) {
    await databaseAccess(cloud, token, base, args.database_id);
    const candidate = context[computedReadSession];
    const session = name === 'get_computed_field_value' && candidate?.databaseId === args.database_id ? candidate : null;
    let fields = session?.fields;
    if (!fields) {
      const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id, includeRevision: false });
      try { fields = describeNativeFields(native); } finally { native.doc.destroy(); }
    }
    const requireComputedRow = async (message) => {
      if (session) {
        if (session.rowIds.has(args.row_id)) return;
      } else {
        const refs = await cloud(`${base}/database/${args.database_id}/row`, token);
        if (Array.isArray(refs) && refs.some((ref) => ref.id === args.row_id)) return;
      }
      throw new ToolError('RESOURCE_NOT_FOUND', message);
    };
    const attribution = fields.find((field) => field.id === args.field_id && [17, 18].includes(field.type));
    if (name === 'get_computed_field_value' && attribution) {
      await requireComputedRow('ردیف به پایگاه تعلق ندارد.');
      const row = await readNativeRow({ cloud, token, workspaceId, databaseId: args.database_id, rowId: args.row_id, includeRevision: false });
      try {
        const raw = row.row.get(attribution.type === 17 ? 'created_by' : 'last_edited_by');
        const uid = typeof raw === 'string' || Number.isSafeInteger(raw) ? String(raw) : '';
        if (uid && !/^[1-9]\d*$/.test(uid)) throw new ToolError('VERSION_CONFLICT', 'شناسه انتساب ردیف معتبر نیست.');
        return { field_id: args.field_id, row_id: args.row_id, result_type: 'person',
          value: uid ? { type: 'person', uid } : { type: 'empty' } };
      } finally { row.doc.destroy(); }
    }
    if (name === 'get_computed_field_value' && fields.find((field) => field.id === args.field_id)?.type === 16) {
      await requireComputedRow('ردیف به پایگاه داده تعلق ندارد.');
      const source = await readNativeRow({ cloud, token, workspaceId, databaseId: args.database_id, rowId: args.row_id, includeRevision: false });
      try {
        const result = await computeNativeRollup(context, fields, source, fields.find((field) => field.id === args.field_id), databaseAccess);
        const options = fields.find((field) => field.id === args.field_id).options;
        const resultType = Number(options?.show_as ?? 0) !== 0 ? 'list'
          : [8, 9, 10].includes(Number(options?.calculation_type)) ? 'date' : 'number';
        return { field_id: args.field_id, row_id: args.row_id, result_type: resultType,
          ...result, value: result.value === null ? { type: 'empty' } : { type: resultType, value: result.value } };
      } finally { source.doc.destroy(); }
    }
    let expression = args.expression;
    if (args.field_id) {
      const field = fields.find((item) => item.id === args.field_id);
      if (!field) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد پیدا نشد.');
      if (field.type !== 19 || typeof field.options?.expression !== 'string') {
        throw new ToolError('VALIDATION_ERROR', 'فیلد انتخاب‌شده فرمول معتبر ندارد.');
      }
      expression = field.options.expression;
    }
    const graph = formulaGraph(expression, fields);
    if (name === 'get_formula_dependencies') return { field_id: args.field_id, ...graph };
    if (name === 'validate_formula') return { valid: true, result_type: checkFormula(expression, fields), ...graph };
    if (name === 'evaluate_formula') {
      for (const id of Object.keys(args.values)) {
        if (!fields.some((field) => field.id === id && [0, 1, 2, 3, 4, 5, 6, 10].includes(field.type))) {
          throw new ToolError('VALIDATION_ERROR', 'شناسه یا نوع فیلد آزمایشی معتبر نیست.');
        }
      }
      if (args.now && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(args.now) ||
          !Number.isFinite(Date.parse(args.now)))) throw new ToolError('VALIDATION_ERROR', 'زمان آزمایشی معتبر نیست.');
      return runFormulaPreview(expression, fields, args.values, args.now ? Date.parse(args.now) : undefined);
    }
    await requireComputedRow('ردیف به پایگاه داده تعلق ندارد.');
    const row = await readNativeRow({ cloud, token, workspaceId, databaseId: args.database_id, rowId: args.row_id, includeRevision: false });
    try {
      const dependencies = graph.transitive.map((id) => fields.find((field) => field.id === id));
      const scalarFields = dependencies.filter((field) => ![16, 19].includes(field.type));
      const budget = { remaining: 50 };
      const values = await readNativeFormulaValues(context, row, scalarFields, databaseAccess, budget);
      for (const field of dependencies.filter((field) => field.type === 16)) {
        const rollup = await computeNativeRollup(context, fields, row, field, databaseAccess, budget);
        values[field.id] = rollup.value;
      }
      return { field_id: args.field_id, row_id: args.row_id, ...runFormulaPreview(expression, fields, values, undefined, args.row_id) };
    } finally { row.doc.destroy(); }
  }
  if (name === 'list_groups' || name === 'list_group_members') {
    const result = await cloud(base + '/groups' + (name === 'list_group_members' ? '/' + args.group_id + '/members' : ''), token);
    const key = name === 'list_groups' ? 'groups' : 'members';
    if (!Array.isArray(result?.[key])) throw new ToolError('UPSTREAM_ERROR', 'فهرست گروه معتبر نیست.', true);
    return result;
  }
  if (name === 'list_notifications') {
    const params = new URLSearchParams({ limit: String(args.limit ?? 50), offset: String(args.offset ?? 0) });
    if (args.unread_only !== undefined) params.set('unread_only', String(args.unread_only));
    if (args.archived !== undefined) params.set('archived', String(args.archived));
    const result = await cloud(base + '/notifications?' + params, token);
    if (!Array.isArray(result?.notifications)) throw new ToolError('UPSTREAM_ERROR', 'فهرست اعلان‌ها معتبر نیست.', true);
    return result;
  }
  if (name === 'mark_notification_read') {
    if (new Set(args.ids).size !== args.ids.length) throw new ToolError('VALIDATION_ERROR', 'شناسه اعلان تکراری است.');
    await request(base + '/notifications/read', 'POST', { ids: args.ids });
    return { ids: args.ids, read: true };
  }
  if (name === 'get_page_permissions') return pageAccessDetails(context, args.page_id);
  if (name === 'share_page' || name === 'revoke_page_access') {
    if (args.confirm !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید صریح تغییر دسترسی لازم است.');
    if (new Set(args.emails.map((email) => email.toLowerCase())).size !== args.emails.length) {
      throw new ToolError('VALIDATION_ERROR', 'ایمیل تکراری است.');
    }
    const { revision } = await pageAccessDetails(context, args.page_id, true);
    requireRevision(revision, args.expected_revision, 'دسترسی صفحه تغییر کرده است؛ دوباره بررسی کنید.');
    const path = `/api/sharing/workspace/${workspaceId}/view`;
    if (name === 'share_page') await request(path, 'PUT', {
      view_id: args.page_id, emails: args.emails, access_level: args.access_level,
    });
    else await request(path + '/' + args.page_id + '/revoke-access', 'POST', { emails: args.emails });
    return { page_id: args.page_id, updated: true };
  }
  if (name === 'share_page_with_group' || name === 'revoke_page_group_access') {
    if (args.confirm !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید صریح تغییر دسترسی لازم است.');
    const { revision } = await pageAccessDetails(context, args.page_id, true);
    requireRevision(revision, args.expected_revision, 'دسترسی صفحه تغییر کرده است؛ دوباره بررسی کنید.');
    const groups = await cloud(base + '/groups', token);
    if (!Array.isArray(groups?.groups) || !groups.groups.some((group) => group.group_id === args.group_id)) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'گروه در فضای کاری پیدا نشد.');
    }
    const path = `${base}/views/${args.page_id}/group/${args.group_id}`;
    if (name === 'share_page_with_group') await request(path, 'POST', { access_level: args.access_level });
    else {
      const direct = await cloud(`${base}/views/${args.page_id}/group`, token);
      if (!Array.isArray(direct?.groups) || !direct.groups.some((group) => group.group_id === args.group_id)) {
        throw new ToolError('RESOURCE_NOT_FOUND', 'دسترسی مستقیم گروه روی این صفحه پیدا نشد.');
      }
      await request(path, 'DELETE');
    }
    return { page_id: args.page_id, group_id: args.group_id, updated: true };
  }
  if (name === 'create_inline_comment') {
    if (!args.content.trim()) throw new ToolError('VALIDATION_ERROR', 'متن نظر خالی است.');
    await commentAccess(context, args.page_id, true);
    const state = await readNativeDocument({ cloud, token, workspaceId, pageId: args.page_id });
    try {
      if (!containsDocumentBlock(state, args.block_id)) throw new ToolError('RESOURCE_NOT_FOUND', 'بلاک در سند پیدا نشد.');
    } finally { state.doc.destroy(); }
    return request(`${base}/document/${args.page_id}/inline-comment/v2`, 'POST', {
      content: args.content, block_id: args.block_id, mentioned_user_uuids: [],
    });
  }
  if (name === 'preview_inline_comment_delete') return findInlineComment(context, args.page_id, args.comment_id);
  if (['list_row_comments', 'create_row_comment', 'update_row_comment', 'resolve_row_comment', 'delete_row_comment'].includes(name)) {
    const writing = name !== 'list_row_comments';
    await databaseAccess(cloud, token, base, args.database_id, writing);
    const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id });
    try { describeNativeView(native, args.view_id); } finally { native.doc.destroy(); }
    if (writing) await assertPageWritable(cloud, token, base, args.view_id);
    else await pageInfo(cloud, token, base, args.view_id);
    const refs = await cloud(base + '/database/' + args.database_id + '/row', token);
    if (!Array.isArray(refs) || !refs.some((row) => row.id === args.row_id)) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف به این پایگاه تعلق ندارد.');
    }
    const rowContext = { cloud, token, workspaceId, databaseId: args.database_id, rowId: args.row_id };
    const row = await readNativeRow({ ...rowContext, write: writing });
    let comments, revision;
    try { comments = readRowComments(row); revision = row.revision; } finally { row.doc.destroy(); }
    if (!writing) {
      const offset = args.offset ?? 0, limit = args.limit ?? 50;
      return { revision, comments: comments.slice(offset, offset + limit),
        next_offset: offset + limit < comments.length ? offset + limit : null };
    }
    if (name === 'delete_row_comment' && (args.confirm !== true || !String(context.scope ?? '').split(/\s+/).includes('delete'))) {
      throw new ToolError('PERMISSION_DENIED', 'مجوز حذف و تأیید صریح لازم است.');
    }
    if (args.content !== undefined && !args.content.trim()) throw new ToolError('VALIDATION_ERROR', 'متن نظر خالی است.');
    const profile = await cloud('/api/user/profile', token);
    if (!isUuid(userId) || profile?.uuid !== userId) throw new ToolError('PERMISSION_DENIED', 'هویت نویسنده تأیید نشد.');
    const mentions = (text) => [...new Set([...String(text ?? '').matchAll(/@\[[^\]\n]+\]\(([^)\s]+)\)/g)]
      .map((match) => match[1]).filter(isUuid))];
    const previous = comments.find((item) => item.id === args.comment_id);
    const oldMentions = new Set(mentions(previous?.content));
    const mentioned = mentions(args.content).filter((id) => !oldMentions.has(id) && id !== userId);
    let participants = args.parent_comment_id ? [...new Set(comments.filter((item) =>
      item.id === args.parent_comment_id || item.parent_comment_id === args.parent_comment_id)
      .map((item) => item.author_id).filter((id) => isUuid(id) && id !== userId))] : [];
    if (mentioned.length || participants.length) {
      const directory = await cloud(base + '/mentionable-person', token);
      if (!Array.isArray(directory?.persons)) throw new ToolError('UPSTREAM_ERROR', 'فهرست افراد قابل انتخاب معتبر نیست.', true);
      const allowed = new Set(directory.persons.filter((p) => p.invited === false).map((p) => p.person_id ?? p.uuid));
      if (mentioned.length > 20 || mentioned.some((id) => !allowed.has(id))) {
        throw new ToolError('PERMISSION_DENIED', 'اشاره به یکی از افراد مجاز نیست یا تعداد اشاره‌ها زیاد است.');
      }
      participants = participants.filter((id) => allowed.has(id));
    }
    const action = ({ create_row_comment: 'create', update_row_comment: 'update', resolve_row_comment: 'resolve', delete_row_comment: 'delete' })[name];
    const result = await mutateRowComment(rowContext, action, args, userId);
    let notificationStatus = 'not_requested';
    if (mentioned.length || participants.length) {
      try {
        await request(`${base}/database/${args.view_id}/row/${args.row_id}/comment/notification`, 'POST', {
          comment_id: result.comment_id, content: args.content, ...(args.parent_comment_id ? { parent_comment_id: args.parent_comment_id } : {}),
          mentioned_user_uuids: mentioned, reply_participant_uuids: participants,
        });
        notificationStatus = 'sent';
      } catch { notificationStatus = 'unknown'; }
    }
    return { ...result, notification_status: notificationStatus };
  }
  if (name === 'delete_inline_comment') {
    if (args.confirm !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید صریح حذف نظر لازم است.');
    await commentAccess(context, args.page_id, true);
    const { revision } = await findInlineComment(context, args.page_id, args.comment_id);
    requireRevision(revision, args.expected_revision, 'نظر تغییر کرده است؛ پیش‌نمایش تازه بگیرید.');
    await request(`${base}/document/${args.page_id}/inline-comment`, 'DELETE', { comment_id: args.comment_id });
    return { page_id: args.page_id, comment_id: args.comment_id, deleted: true };
  }
  if (name === 'list_row_attachments' || name === 'attach_file_to_row') {
    const writing = name === 'attach_file_to_row';
    const fields = await readRowAttachmentFields(context, base, args.database_id, writing);
    if (!fields.has(args.field_id)) throw new ToolError('INVALID_FIELD_TYPE', 'فیلد باید از نوع فایل و رسانه باشد.');
    if (!(await readRowAttachmentIds(cloud, token, base, args.database_id)).has(args.row_id)) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف متعلق به این پایگاه نیست.');
    }
    const native = { cloud, token, workspaceId, databaseId: args.database_id, rowId: args.row_id };
    const row = await readNativeRow({ ...native, write: writing });
    let items;
    try {
      items = readNativeMediaItems(row, args.field_id);
      if (writing) requireRevision(row.revision, args.expected_revision, 'ردیف تغییر کرده است.');
      if (writing && items.length >= 100) throw new ToolError('LIMIT_EXCEEDED', 'سقف فایل‌های سلول پر است.');
      if (!writing) return { attachments: items, revision: row.revision };
    } finally { row.doc.destroy(); }
    const views = await listDatabases(cloud, token, base);
    if (!views.find((d) => d.id === args.database_id)?.views?.some((v) => v.view_id === args.view_id)) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'نما متعلق به این پایگاه نیست.');
    }
    await assertPageWritable(cloud, token, base, args.view_id);
    const profile = await cloud('/api/user/profile', token);
    if (profile?.uuid !== userId || !/^\d+$/.test(profile.uid_string ?? '')) {
      throw new ToolError('PERMISSION_DENIED', 'شناسه نویسنده تغییر تأیید نشد.');
    }
    const bytes = Buffer.from(args.content_base64, 'base64');
    if (!bytes.length || bytes.length > 512 * 1024 || bytes.toString('base64') !== args.content_base64 ||
        /[\u0000-\u001f\u007f/\\]/.test(args.name) || args.name !== args.name.trim()) {
      throw new ToolError('VALIDATION_ERROR', 'نام، محتوا یا اندازه فایل معتبر نیست.');
    }
    let origin;
    try { origin = new URL(context.origin).origin; } catch { throw new ToolError('UPSTREAM_ERROR', 'نشانی محلی فایل تنظیم نشده است.'); }
    const upload = await cloud('/api/file_storage/' + workspaceId + '/v1/blob/' + args.view_id, token, {
      method: 'PUT', rawBody: bytes, contentType: args.content_type ?? 'application/octet-stream',
    });
    if (typeof upload?.file_id !== 'string' || !new RegExp(storedFileId.pattern).test(upload.file_id) ||
        upload.file_id.length > storedFileId.maxLength) throw new ToolError('UPSTREAM_ERROR', 'شناسه فایل بارگذاری‌شده معتبر نیست.', true);
    const type = /\.(gif|jpe?g|tiff?|png|webp|bmp|heic|heif)$/i.test(args.name) ? 1
      : /\.(mp4|mov|avi|webm|flv|m4v|mpeg|h264)$/i.test(args.name) ? 5
      : /\.(mp3|wav|ogg|flac|aac|wma|alac|aiff)$/i.test(args.name) ? 6
      : /\.(pdf|doc|docx)$/i.test(args.name) ? 3 : /\.(zip|tar|gz|7z|rar)$/i.test(args.name) ? 4
      : /\.(txt|md|html|css|js|json|xml|csv)$/i.test(args.name) ? 7 : 0;
    const item = { id: randomUUID(), name: args.name, file_type: type, upload_type: 2,
      url: origin + '/api/file_storage/' + workspaceId + '/v1/blob/' + args.view_id + '/' + upload.file_id };
    try { return await appendNativeRowMedia(native, args.field_id, item, args.expected_revision, profile.uid_string); }
    catch (error) {
      throw new ToolError('PARTIAL_FAILURE', 'فایل بارگذاری شد اما اتصال آن به ردیف تأیید نشد.', false,
        { view_id: args.view_id, file_id: upload.file_id, row_id: args.row_id, cause: error instanceof ToolError ? error.code : 'UPSTREAM_ERROR' });
    }
  }
  if (name === 'search_attachments') {
    const query = normalizeTitle(args.query);
    if (!query) throw new ToolError('VALIDATION_ERROR', 'عبارت جست‌وجوی پیوست لازم است.');
    let pageIds = args.page_ids ?? [], rows = args.rows ?? [];
    if (!args.page_ids && !args.rows) {
      const tree = await cloud(base + '/folder?' + new URLSearchParams({ depth: '10' }), token);
      if (!tree || !isUuid(tree.view_id) || !Array.isArray(tree.children)) throw new ToolError('UPSTREAM_ERROR', 'درخت فضای کاری معتبر نیست.', true);
      pageIds = [...new Set(flatten(tree).slice(1).filter((page) => isUuid(page.view_id) && (page.layout === 0 || page.layout === 'Document')).map((page) => page.view_id))];
    }
    const sources = [...pageIds.map((page_id) => ({ page_id })), ...rows.map(({ database_id, row_id, field_id }) => ({ database_id, row_id, field_id }))];
    const key = (source) => JSON.stringify(source);
    if (new Set(sources.map(key)).size !== sources.length) throw new ToolError('VALIDATION_ERROR', 'منبع‌های جست‌وجو باید یکتا باشند.');
    if (sources.length > 2000) throw new ToolError('LIMIT_EXCEEDED', 'برای جست‌وجو شناسه صفحه‌های مشخص را بفرستید.');
    sources.sort((a, b) => key(a).localeCompare(key(b)));
    const signature = digest([workspaceId, context.userId, query, sources]);
    let offset = 0;
    if (args.cursor) {
      let cursor; try { cursor = JSON.parse(Buffer.from(args.cursor, 'base64url').toString('utf8')); } catch { /* rejected below */ }
      if (cursor?.signature !== signature || !Number.isSafeInteger(cursor.offset) || cursor.offset < 0 || cursor.offset > sources.length) {
        throw new ToolError('VERSION_CONFLICT', 'نشانگر جست‌وجوی پیوست معتبر نیست.');
      }
      offset = cursor.offset;
    }
    const selected = sources.slice(offset, offset + (args.scan_limit ?? 10));
    // Share schema and membership reads within this search. Each row still checks its own permission.
    const databases = new Map();
    const readRowSource = async ({ database_id, row_id, field_id }) => {
      let pending = databases.get(database_id);
      if (!pending) {
        pending = readRowAttachmentFields(context, base, database_id).then((fields) => ({ fields }));
        databases.set(database_id, pending);
      }
      const database = await pending;
      if (!database.fields.has(field_id)) throw new ToolError('INVALID_FIELD_TYPE', 'فیلد باید از نوع فایل و رسانه باشد.');
      database.rows ??= readRowAttachmentIds(cloud, token, base, database_id);
      if (!(await database.rows).has(row_id)) throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف متعلق به این پایگاه نیست.');
      const row = await readNativeRow({ cloud, token, workspaceId, databaseId: database_id, rowId: row_id, includeRevision: false });
      try { return { attachments: readNativeMediaItems(row, field_id) }; }
      finally { row.doc.destroy(); }
    };
    const scanned = await readInBatches(selected, async (source) => {
      try {
        let result;
        if (source.page_id) {
          result = await readPageAttachments(context, source.page_id, false);
        } else result = await readRowSource(source);
        const found = result.attachments.filter((item) => normalizeTitle(item.name ?? item.file_id ?? '').includes(query));
        return { source, found: found.slice(0, 50), truncated: result.truncated || found.length > 50 };
      } catch (error) {
        if (error.code === 'PERMISSION_DENIED' || error.code === 'RESOURCE_NOT_FOUND' || error.status === 403 || error.status === 404) return null;
        throw error;
      }
    });
    const matches = [], truncated = [];
    for (const item of scanned) {
      if (!item) continue;
      if (item.truncated) truncated.push(item.source);
      for (const file of item.found) matches.push({ ...item.source,
        ...(file.block_id ? { block_id: file.block_id, file_id: file.file_id } : { attachment_id: file.id }), name: file.name ?? null });
    }
    const next = offset + selected.length;
    return { matches, scanned: selected.length, truncated_sources: truncated, has_more: next < sources.length,
      next_cursor: next < sources.length ? Buffer.from(JSON.stringify({ offset: next, signature })).toString('base64url') : null,
      ...(!args.page_ids && !args.rows ? { tree_depth: 10 } : {}) };
  }
  if (name === 'list_attachments' || name === 'attach_file_to_page' || name === 'rename_attachment') {
    if (name === 'list_attachments') return readPageAttachments(context, args.page_id);
    const native = { cloud, token, workspaceId, pageId: args.page_id };
    const prefix = attachmentPrefix(context.origin, workspaceId, args.page_id);
    await assertPageWritable(cloud, token, base, args.page_id);
    if (name === 'rename_attachment') return mutateDocumentBlocks(native, args.expected_revision, 'rename_file', args.block_id, args.name);
    const bytes = await cloud(`/api/file_storage/${workspaceId}/v1/blob/${args.page_id}/${args.file_id}`, token, { binary: true });
    if (!Buffer.isBuffer(bytes) || bytes.length > 512 * 1024) throw new ToolError('LIMIT_EXCEEDED', 'فایل از سقف پیوست ابزار بزرگ‌تر است.');
    return mutateDocumentBlocks(native, args.expected_revision, 'attach_file', prefix + args.file_id, args.name);
  }
  if (name === 'upload_attachment') {
    const bytes = Buffer.from(args.content_base64, 'base64');
    if (!bytes.length || bytes.length > 512 * 1024 || bytes.toString('base64') !== args.content_base64) {
      throw new ToolError('VALIDATION_ERROR', 'محتوای Base64 یا اندازه فایل معتبر نیست.');
    }
    await assertPageWritable(cloud, token, base, args.page_id);
    const result = await cloud(`/api/file_storage/${workspaceId}/v1/blob/${args.page_id}`, token, {
      method: 'PUT', rawBody: bytes, contentType: args.content_type ?? 'application/octet-stream',
    });
    if (typeof result?.file_id !== 'string' || !new RegExp(storedFileId.pattern).test(result.file_id) ||
        result.file_id.length > storedFileId.maxLength) {
      throw new ToolError('UPSTREAM_ERROR', 'شناسه فایل بارگذاری‌شده معتبر نیست.', true);
    }
    return { page_id: args.page_id, file_id: result.file_id, size: bytes.length };
  }
  if (['get_attachment', 'download_attachment', 'get_attachment_preview'].includes(name)) {
    const view = await cloud(base + '/folder?' + new URLSearchParams({ root_view_id: args.page_id, depth: '1' }), token);
    if (view?.view_id !== args.page_id || ![10, 20, 30, 50].includes(view.access_level)) {
      throw new ToolError('PERMISSION_DENIED', 'مجوز خواندن صفحه پیوست تأیید نشد.');
    }
    const bytes = await cloud(`/api/file_storage/${workspaceId}/v1/blob/${args.page_id}/${args.file_id}`, token, { binary: true });
    if (!Buffer.isBuffer(bytes) || bytes.length > 512 * 1024) throw new ToolError('LIMIT_EXCEEDED', 'فایل از سقف دریافت ابزار بزرگ‌تر است.');
    let preview;
    if (name === 'get_attachment_preview') {
      try { preview = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { /* rejected below */ }
      if (preview === undefined || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(preview)) {
        throw new ToolError('UNSUPPORTED_CAPABILITY', 'پیش‌نمایش فقط برای فایل متنی UTF-8 پشتیبانی می‌شود.');
      }
    }
    return { page_id: args.page_id, file_id: args.file_id, size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      ...(preview === undefined ? {} : { preview: preview.slice(0, 4000), truncated: preview.length > 4000 }),
      ...(name === 'download_attachment' ? { content_base64: bytes.toString('base64') } : {}) };
  }
  if (['list_recurring_templates', 'get_recurring_template', 'create_recurring_template', 'update_recurring_template',
    'enable_recurring_template', 'disable_recurring_template', 'delete_recurring_template', 'get_recurring_template_runs'].includes(name)) {
    if (!store) throw new ToolError('UNSUPPORTED_CAPABILITY', 'مخزن زمان‌بندی در دسترس نیست.');
    const validatePlan = async (templateId, parentId) => {
      const template = await cloud('/api/template-center/template/' + templateId, token);
      const info = await cloud('/api/workspace/v1/published-info/' + templateId, token);
      if (template?.view_id !== templateId || info?.view_id !== templateId || info.unpublished_timestamp ||
          info.duplicate_enabled !== true || !/^[A-Za-z0-9_-]+$/.test(info.namespace ?? '') ||
          !/^[A-Za-z0-9_-]+$/.test(info.publish_name ?? '')) {
        throw new ToolError('PERMISSION_DENIED', 'قالب منتشرشده قابل کپی نیست.');
      }
      const parent = await assertPageWritable(cloud, token, base, parentId);
      let extra = parent.extra ?? {};
      if (typeof extra === 'string') { try { extra = JSON.parse(extra); } catch { extra = {}; } }
      if (parent.is_space !== true && extra?.is_space !== true) throw new ToolError('VALIDATION_ERROR', 'مقصد باید فضای کاری قابل ویرایش باشد.');
    };
    if (name === 'list_recurring_templates') {
      return readStoreCollections(store, ['recurringTemplates'], (state) => Object.values(state.recurringTemplates ?? {})
        .filter((r) => r.user_id === userId && r.workspace_id === workspaceId && !r.deleted).map(publicRecurring));
    }
    if (name === 'create_recurring_template') {
      await validatePlan(args.template_id, args.parent_id);
      const now = Date.now(), next = parseRecurringStart(args.first_run_at, now);
      const rule = { id: randomUUID(), user_id: userId, workspace_id: workspaceId, name: args.name,
        template_id: args.template_id, parent_id: args.parent_id, interval_seconds: args.interval_seconds,
        next_run_at: next, enabled: false, updated_at: now };
      rule.revision = recurringRevision(rule);
      await store.update((state) => {
        state.recurringTemplates ??= {};
        if (Object.values(state.recurringTemplates).filter((r) => r.user_id === userId && r.workspace_id === workspaceId && !r.deleted).length >= 50) {
          throw new ToolError('LIMIT_EXCEEDED', 'سقف زمان‌بندی‌های این حساب پر شده است.');
        }
        state.recurringTemplates[rule.id] = rule;
      });
      return publicRecurring(rule);
    }
    const rule = await readStoreEntry(store, 'recurringTemplates', args.schedule_id);
    if (!rule || rule.user_id !== userId || rule.workspace_id !== workspaceId || rule.deleted) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'زمان‌بندی این حساب پیدا نشد.');
    }
    if (name === 'get_recurring_template') return publicRecurring(rule);
    if (name === 'get_recurring_template_runs') return readStoreCollections(store, ['recurringRuns'], (state) => (state.recurringRuns ?? [])
      .filter((run) => run.schedule_id === rule.id && run.user_id === userId && run.workspace_id === workspaceId)
      .sort((a, b) => b.started_at - a.started_at).slice(0, args.limit ?? 50).map(({ user_id, ...run }) => run));
    requireRevision(rule.revision, args.expected_revision, 'زمان‌بندی تغییر کرده است.');
    if (name === 'enable_recurring_template') {
      if (rule.running_id) throw new ToolError('VERSION_CONFLICT', 'زمان‌بندی در حال اجراست.');
      if (!args.confirm || !context.sessionId || !['write', 'offline_access'].every((scope) => String(context.scope ?? '').split(/\s+/).includes(scope))) {
        throw new ToolError('PERMISSION_DENIED', 'تأیید و اتصال دارای مجوز نوشتن و حفظ اتصال لازم است.');
      }
      if (rule.next_run_at < Date.now()) throw new ToolError('VALIDATION_ERROR', 'ابتدا زمان آغاز آینده را تنظیم کنید.');
      await validatePlan(rule.template_id, rule.parent_id);
    }
    if (name === 'delete_recurring_template' && (args.confirm !== true || !String(context.scope ?? '').split(/\s+/).includes('delete'))) {
      throw new ToolError('PERMISSION_DENIED', 'مجوز حذف و تأیید صریح لازم است.');
    }
    if (name === 'delete_recurring_template' && rule.running_id) throw new ToolError('VERSION_CONFLICT', 'ابتدا اجرای جاری زمان‌بندی را بررسی کنید.');
    if (name === 'update_recurring_template') {
      if (rule.running_id) throw new ToolError('VERSION_CONFLICT', 'زمان‌بندی در حال اجراست.');
      await validatePlan(args.template_id ?? rule.template_id, args.parent_id ?? rule.parent_id);
      if (args.first_run_at) parseRecurringStart(args.first_run_at);
    }
    return store.update((state) => {
      const current = state.recurringTemplates?.[rule.id];
      if (!current || current.deleted || current.revision !== args.expected_revision) throw new ToolError('VERSION_CONFLICT', 'زمان‌بندی هم‌زمان تغییر کرده است.');
      if (current.running_id && name !== 'disable_recurring_template') throw new ToolError('VERSION_CONFLICT', 'زمان‌بندی در حال اجراست.');
      if (name === 'update_recurring_template') {
        for (const key of ['name', 'template_id', 'parent_id', 'interval_seconds']) if (args[key] !== undefined) current[key] = args[key];
        if (args.first_run_at) current.next_run_at = parseRecurringStart(args.first_run_at);
        current.enabled = false; delete current.session_family_id;
      } else if (name === 'enable_recurring_template') { current.enabled = true; current.session_family_id = context.sessionId; }
      else { current.enabled = false; delete current.session_family_id; if (name === 'delete_recurring_template') current.deleted = true; }
      current.updated_at = Date.now(); current.revision = recurringRevision(current);
      return publicRecurring(current);
    });
  }
  if (name === 'list_templates') {
    const params = new URLSearchParams();
    if (args.query) params.set('name_contains', args.query);
    if (args.category_id) params.set('category_id', args.category_id);
    const result = await cloud('/api/template-center/template' + (params.size ? '?' + params : ''), token);
    if (!Array.isArray(result?.templates)) throw new ToolError('UPSTREAM_ERROR', 'فهرست قالب‌ها معتبر نیست.', true);
    return result.templates;
  }
  if (['get_template', 'apply_template', 'update_template', 'delete_template'].includes(name)) {
    const templateId = args.template_id;
    const template = await cloud('/api/template-center/template/' + templateId, token);
    if (template?.view_id !== templateId) throw new ToolError('RESOURCE_NOT_FOUND', 'قالب در مرکز قالب پیدا نشد.');
    const revision = digest(template);
    if (name === 'get_template') return args.include_revision ? { template, revision } : template;
    if (name === 'update_template' || name === 'delete_template') {
      if (name === 'delete_template' && !String(context.scope ?? '').split(/\s+/).includes('delete')) {
        throw new ToolError('PERMISSION_DENIED', 'مجوز حذف ثبت قالب لازم است.');
      }
      if (args.confirm !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید صریح تغییر ثبت قالب لازم است.');
      await assertPageWritable(cloud, token, base, templateId);
      requireRevision(revision, args.expected_revision, 'مشخصات قالب تغییر کرده است.');
      const path = '/api/template-center/template/' + templateId;
      if (name === 'delete_template') {
        await request(path, 'DELETE');
        return { template_id: templateId, deleted: true };
      }
      if (!context.origin || !/^https:\/\//.test(context.origin)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'نشانی عمومی سرور تنظیم نشده است.');
      const info = await cloud('/api/workspace/v1/published-info/' + templateId, token);
      if (info?.view_id !== templateId || info.unpublished_timestamp || info.duplicate_enabled !== true ||
          typeof info.namespace !== 'string' || typeof info.publish_name !== 'string' ||
          !/^[A-Za-z0-9_-]+$/.test(info.namespace) || !/^[A-Za-z0-9_-]+$/.test(info.publish_name)) {
        throw new ToolError('VALIDATION_ERROR', 'صفحه باید منتشر شده و امکان کپی آن فعال باشد.');
      }
      if (template.related_templates != null && !Array.isArray(template.related_templates)) {
        throw new ToolError('UPSTREAM_ERROR', 'قالب‌های مرتبط معتبر نیستند.', true);
      }
      const related = args.related_view_ids ?? (template.related_templates ?? []).map((item) => item.view_id);
      if (related.some((id) => !isUuid(id))) throw new ToolError('UPSTREAM_ERROR', 'شناسه قالب مرتبط معتبر نیست.', true);
      if (new Set(args.category_ids).size !== args.category_ids.length || new Set(related).size !== related.length) {
        throw new ToolError('VALIDATION_ERROR', 'شناسه تکراری مجاز نیست.');
      }
      if (related.length) {
        const catalog = await executeExtended('list_templates', {}, context);
        if (related.some((id) => !catalog.some((item) => item.view_id === id))) {
          throw new ToolError('VALIDATION_ERROR', 'قالب مرتبط پیدا نشد.');
        }
      }
      await request(path, 'PUT', {
        view_id: templateId, name: args.name, description: args.description, about: args.about,
        view_url: context.origin + '/' + info.namespace + '/' + info.publish_name,
        creator_id: args.creator_id, category_ids: args.category_ids, related_view_ids: related,
        is_new_template: args.is_new_template ?? template.is_new_template ?? false,
        is_featured: args.is_featured ?? template.is_featured ?? false,
      });
      return { template_id: templateId, updated: true };
    }
    const destination = await assertPageWritable(cloud, token, base, args.parent_id);
    let extra = destination.extra ?? {};
    if (typeof extra === 'string') {
      try { extra = JSON.parse(extra); } catch { extra = {}; }
    }
    if (destination.is_space !== true && extra?.is_space !== true) {
      throw new ToolError('VALIDATION_ERROR', 'مقصد باید فضای کاری قابل ویرایش باشد.');
    }
    const info = await cloud('/api/workspace/v1/published-info/' + args.template_id, token);
    if (info?.view_id !== args.template_id || info.unpublished_timestamp || info.duplicate_enabled !== true ||
        typeof info.namespace !== 'string' || typeof info.publish_name !== 'string' ||
        !/^[A-Za-z0-9_-]+$/.test(info.namespace) || !/^[A-Za-z0-9_-]+$/.test(info.publish_name)) {
      throw new ToolError('PERMISSION_DENIED', 'کپی این قالب منتشرشده مجاز نیست.');
    }
    const meta = await cloud('/api/workspace/v1/published/' + info.namespace + '/' + info.publish_name, token);
    if (meta?.view?.view_id !== args.template_id) throw new ToolError('UPSTREAM_ERROR', 'مشخصات قالب منتشرشده معتبر نیست.', true);
    const layout = meta.view.layout;
    const collabType = layout === 0 ? 0 : [1, 2, 3, 5, 6, 7, 8, 9, 10, 11].includes(layout) ? 1 : null;
    if (collabType === null) throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوع قالب برای کپی پشتیبانی نمی‌شود.');
    const copy = await request(base + '/published-duplicate', 'POST', {
      published_collab_type: collabType, published_view_id: args.template_id, dest_view_id: args.parent_id,
    });
    if (!isUuid(copy?.view_id) || copy.view_id === args.template_id || copy.view_id === args.parent_id) {
      throw new ToolError('UPSTREAM_ERROR', 'شناسه نسخه کپی‌شده معتبر نیست؛ پیش از تلاش دوباره وضعیت مقصد را بررسی کنید.', true);
    }
    return { page_id: copy.view_id, database_mappings: copy.database_mappings ?? {} };
  }
  if (name === 'list_template_categories' || name === 'list_template_creators') {
    const category = name === 'list_template_categories';
    const result = await cloud('/api/template-center/' + (category ? 'category' : 'creator'), token);
    const items = result?.[category ? 'categories' : 'creators'];
    if (!Array.isArray(items)) throw new ToolError('UPSTREAM_ERROR', 'فهرست مرکز قالب معتبر نیست.', true);
    return items;
  }
  if (name === 'create_template') {
    if (args.confirm_publish !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید ثبت عمومی قالب لازم است.');
    await assertPageWritable(cloud, token, base, args.page_id);
    const info = await cloud('/api/workspace/v1/published-info/' + args.page_id, token);
    if (info?.view_id !== args.page_id || info.unpublished_timestamp || info.duplicate_enabled !== true ||
        typeof info.namespace !== 'string' || typeof info.publish_name !== 'string' ||
        !/^[A-Za-z0-9_-]+$/.test(info.namespace) || !/^[A-Za-z0-9_-]+$/.test(info.publish_name)) {
      throw new ToolError('VALIDATION_ERROR', 'صفحه باید قبلاً منتشر شده و امکان کپی آن فعال باشد.');
    }
    if (!context.origin || !/^https:\/\//.test(context.origin)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'نشانی عمومی سرور تنظیم نشده است.');
    if (new Set(args.category_ids).size !== args.category_ids.length) throw new ToolError('VALIDATION_ERROR', 'دسته تکراری مجاز نیست.');
    const related = args.related_view_ids ?? [];
    if (related.length) {
      const catalog = await executeExtended('list_templates', {}, context);
      if (new Set(related).size !== related.length || related.some((id) => !catalog.some((item) => item.view_id === id))) {
        throw new ToolError('VALIDATION_ERROR', 'قالب مرتبط در مرکز قالب پیدا نشد.');
      }
    }
    return request('/api/template-center/template', 'POST', {
      view_id: args.page_id, name: args.name, description: args.description, about: args.about,
      view_url: context.origin + '/' + info.namespace + '/' + info.publish_name, creator_id: args.creator_id,
      category_ids: args.category_ids, related_view_ids: related,
      is_new_template: args.is_new_template ?? false, is_featured: args.is_featured ?? false,
    });
  }
  if (name === 'list_trash') return cloud(base + '/trash', token);
  if (name === 'get_workspace_tree' || name === 'list_pages') {
    const params = new URLSearchParams({ depth: String(args.depth ?? 10) });
    if (args.root_view_id) params.set('root_view_id', args.root_view_id);
    const tree = await cloud(base + '/folder?' + params, token);
    return name === 'list_pages' ? flatten(tree).slice(1) : tree;
  }
  if (name === 'get_page_children') return pageChildren(cloud, token, base, args.parent_id);
  if (name === 'get_database_view_order' || name === 'reorder_database_views') {
    let current = await databaseViewOrder(cloud, token, base, workspaceId, args.database_id, args.parent_id);
    if (name === 'get_database_view_order') return { view_ids: current.viewIds, revision: current.revision };
    await databaseAccess(cloud, token, base, args.database_id, true);
    await assertPageWritable(cloud, token, base, args.parent_id);
    requireRevision(current.revision, args.expected_revision, 'ترتیب تب‌ها تغییر کرده است.');
    const selected = new Set(current.viewIds);
    if (new Set(args.view_ids).size !== args.view_ids.length || args.view_ids.length !== selected.size ||
        args.view_ids.some((id) => !selected.has(id))) {
      throw new ToolError('VALIDATION_ERROR', 'همه تب‌های این محفظه باید دقیقاً یک بار مشخص شوند.');
    }
    for (const id of selected) await assertPageWritable(cloud, token, base, id);
    let index = 0;
    const target = current.allIds.map((id) => selected.has(id) ? args.view_ids[index++] : id);
    const confirmed = [];
    for (let i = 0; i < target.length; i++) {
      const id = target[i], previous = i ? target[i - 1] : null;
      if (!selected.has(id)) continue;
      const from = current.allIds.indexOf(id);
      if ((from ? current.allIds[from - 1] : null) === previous) continue;
      let attempted = false;
      try {
        const latest = await databaseViewOrder(cloud, token, base, workspaceId, args.database_id, args.parent_id);
        if (latest.revision !== current.revision) throw new ToolError('VERSION_CONFLICT', 'ترتیب تب‌ها هم‌زمان تغییر کرده است.');
        await assertPageWritable(cloud, token, base, id);
        const expected = [...current.allIds];
        expected.splice(from, 1); expected.splice(previous ? expected.indexOf(previous) + 1 : 0, 0, id);
        attempted = true;
        await request(safePagePath(base, id) + '/move', 'POST', { new_parent_view_id: args.parent_id, prev_view_id: previous });
        const observed = await databaseViewOrder(cloud, token, base, workspaceId, args.database_id, args.parent_id);
        if (digest(observed.allIds) !== digest(expected) || observed.viewIds.length !== selected.size ||
            observed.viewIds.some((viewId) => !selected.has(viewId))) {
          throw new ToolError('VERSION_CONFLICT', 'ترتیب جدید تب‌ها تأیید نشد.');
        }
        current = observed; confirmed.push(id);
      } catch (error) {
        if (!confirmed.length && !attempted) throw error;
        throw new ToolError('PARTIAL_FAILURE', 'همه جابه‌جایی‌ها تأیید نشدند. ترتیب فعلی تب‌ها را دوباره بخوانید.', false, { confirmed_moved: confirmed });
      }
    }
    if (digest(current.allIds) !== digest(target)) throw new ToolError('PARTIAL_FAILURE', 'ترتیب نهایی تب‌ها تأیید نشد.', false, { confirmed_moved: confirmed });
    return { view_ids: current.viewIds, revision: current.revision };
  }
  if (name === 'reorder_pages') {
    await assertPageWritable(cloud, token, base, args.parent_id);
    let current = await pageChildren(cloud, token, base, args.parent_id);
    const ids = current.children.map((v) => v.page_id);
    requireRevision(current.revision, args.expected_revision, 'ترتیب صفحات تغییر کرده است.');
    if (new Set(args.page_ids).size !== args.page_ids.length || ids.length !== args.page_ids.length || args.page_ids.some((id) => !ids.includes(id))) {
      throw new ToolError('VALIDATION_ERROR', 'ترتیب باید همه فرزندان مستقیم را دقیقاً یک بار داشته باشد.');
    }
    for (const id of ids) await assertPageWritable(cloud, token, base, id);
    const confirmed = [];
    for (let i = 0; i < args.page_ids.length; i++) {
      const id = args.page_ids[i], previous = i ? args.page_ids[i - 1] : null;
      if (ids[i] === id) continue;
      const from = ids.indexOf(id);
      ids.splice(from, 1); ids.splice(i, 0, id);
      let attempted = false;
      try {
        const latest = await pageChildren(cloud, token, base, args.parent_id);
        if (latest.revision !== current.revision) throw new ToolError('VERSION_CONFLICT', 'ترتیب صفحات هم‌زمان تغییر کرده است.');
        await assertPageWritable(cloud, token, base, id);
        attempted = true;
        await request(safePagePath(base, id) + '/move', 'POST', { new_parent_view_id: args.parent_id, prev_view_id: previous });
        const observed = await pageChildren(cloud, token, base, args.parent_id);
        if (digest(observed.children.map((v) => v.page_id)) !== digest(ids)) throw new ToolError('VERSION_CONFLICT', 'ترتیب نهایی تأیید نشد.');
        current = observed; confirmed.push(id);
      } catch (error) {
        if (!confirmed.length && !attempted) throw error;
        throw new ToolError('PARTIAL_FAILURE', 'همه جابه‌جایی‌ها تأیید نشدند. ترتیب فعلی را دوباره بخوانید.', false, { confirmed_moved: confirmed });
      }
    }
    return { page_ids: args.page_ids, revision: current.revision };
  }
  if (name === 'search_workspace') {
    const params = new URLSearchParams({ query: args.query, limit: String(args.limit ?? 20) });
    return cloud('/api/search/' + workspaceId + '?' + params, token);
  }
  if (name === 'semantic_search') {
    if (!args.query.trim()) throw new ToolError('VALIDATION_ERROR', 'عبارت جست‌وجو لازم است.');
    if (args.page_ids && new Set(args.page_ids).size !== args.page_ids.length) {
      throw new ToolError('VALIDATION_ERROR', 'شناسه‌های سند باید یکتا باشند.');
    }
    const tree = await cloud(base + '/folder?' + new URLSearchParams({ depth: '10' }), token);
    if (!tree || !isUuid(tree.view_id) || !Array.isArray(tree.children)) {
      throw new ToolError('UPSTREAM_ERROR', 'ساختار درخت فضای کاری معتبر نیست.', true);
    }
    const pages = [...new Map(flatten(tree).slice(1).filter((page) =>
      isUuid(page.view_id) && (page.layout === 0 || page.layout === 'Document'))
      .map((page) => [page.view_id, page])).values()].sort((a, b) => a.view_id.localeCompare(b.view_id));
    const visibleIds = new Set(pages.map((page) => page.view_id));
    if (args.page_ids && args.page_ids.some((id) => !visibleIds.has(id))) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'برخی سندها در درخت قابل مشاهده فضای کاری نیستند.');
    }
    const requestedIds = args.page_ids && new Set(args.page_ids);
    const selected = requestedIds ? pages.filter((page) => requestedIds.has(page.view_id)) : pages.slice(0, 50);
    const documents = (await readInBatches(selected, async (page) => {
      try {
        const state = await readNativeDocument({ cloud, token, workspaceId, pageId: page.view_id, includeRevision: false });
        try { return { page_id: page.view_id, title: typeof page.name === 'string' ? page.name.slice(0, 200) : '',
          ...documentSearchText(state) }; }
        finally { state.doc.destroy(); }
      } catch (error) {
        if (error.code === 'PERMISSION_DENIED' || error.status === 403 || error.status === 404) return null;
        throw error;
      }
    })).filter(Boolean);
    return { method: 'local_lsa', results: rankLocalSemantic(args.query, documents).slice(0, args.limit ?? 10),
      scanned: documents.length, skipped: selected.length - documents.length, corpus_truncated: !args.page_ids && pages.length > selected.length,
      tree_depth: 10, max_characters_per_document: 25000 };
  }
  if (name === 'get_backlinks') {
    await pageInfo(cloud, token, base, args.page_id);
    const tree = await cloud(base + '/folder?' + new URLSearchParams({ depth: '10' }), token);
    if (!tree || !isUuid(tree.view_id) || !Array.isArray(tree.children)) {
      throw new ToolError('UPSTREAM_ERROR', 'ساختار درخت فضای کاری معتبر نیست.', true);
    }
    const pages = [...new Map(flatten(tree).slice(1).filter((page) =>
      isUuid(page.view_id) && page.view_id !== args.page_id && (page.layout === 0 || page.layout === 'Document'))
      .map((page) => [page.view_id, page])).values()].sort((a, b) => a.view_id.localeCompare(b.view_id));
    const signature = digest([workspaceId, context.userId ?? '', args.page_id, pages.map((p) => p.view_id)]);
    let offset = 0;
    if (args.cursor) {
      let cursor;
      try { cursor = JSON.parse(Buffer.from(args.cursor, 'base64url').toString('utf8')); } catch { /* rejected below */ }
      if (cursor?.signature !== signature || !Number.isSafeInteger(cursor.offset) || cursor.offset < 0 || cursor.offset > pages.length) {
        throw new ToolError('VERSION_CONFLICT', 'فهرست سندها تغییر کرده است؛ جست‌وجو را از ابتدا آغاز کنید.');
      }
      offset = cursor.offset;
    }
    const end = Math.min(offset + (args.scan_limit ?? 10), pages.length);
    const matches = await readInBatches(pages.slice(offset, end), async (page) => {
      try {
        const state = await readNativeDocument({ cloud, token, workspaceId, pageId: page.view_id, includeRevision: false });
        try { return { page, match: findNativePageReferences(state, args.page_id) }; }
        finally { state.doc.destroy(); }
      } catch (error) {
        if (error.code === 'PERMISSION_DENIED' || error.status === 403 || error.status === 404) return null;
        throw error;
      }
    });
    const results = matches.filter((item) => item?.match.references.length).map(({ page, match }) => ({
      page_id: page.view_id, title: page.name, references: match.references, truncated: match.truncated,
    }));
    const skipped = matches.filter((item) => !item).length;
    const truncated = matches.some((item) => item?.match.truncated);
    return { results, scanned: end - offset, skipped, truncated, tree_depth: 10, reference_types: ['page_mention', 'sub_page'],
      has_more: end < pages.length, next_cursor: end < pages.length ? Buffer.from(JSON.stringify({ offset: end, signature })).toString('base64url') : null };
  }
  if (name === 'search_documents') {
    if (!args.query.trim()) throw new ToolError('VALIDATION_ERROR', 'عبارت جست‌وجو لازم است.');
    const offset = args.offset ?? 0;
    const params = new URLSearchParams({ query: args.query, limit: String(args.limit ?? 10), offset: String(offset),
      preview_size: '200', mode: 'keyword', score: '0.2' });
    const result = await cloud('/api/search/' + workspaceId + '/page?' + params, token);
    if (!Array.isArray(result?.items) || typeof result.has_more !== 'boolean' ||
        result.has_more && (!Number.isSafeInteger(result.next_offset) || result.next_offset <= offset)) {
      throw new ToolError('UPSTREAM_ERROR', 'صفحه جست‌وجو معتبر نیست.', true);
    }
    const candidates = result.items.filter((item) => item.workspace_id === workspaceId && isUuid(item.object_id) && !item.database_row_id && !item.database_id);
    const items = (await readInBatches(candidates, async (item) => {
      try {
        const page = await pageInfo(cloud, token, base, item.object_id);
        if (page?.view_id !== item.object_id || page.layout !== 0 && page.layout !== 'Document') return null;
        const permission = await cloud(`${base}/collab/${item.object_id}/permission?collab_type=0`, token);
        if (permission?.object_id !== item.object_id || permission.collab_type !== 0 || permission.can_read !== true) return null;
        return { page_id: item.object_id, title: typeof item.title === 'string' ? item.title.slice(0, 200) : null,
          preview: typeof item.preview === 'string' ? item.preview.slice(0, 1000) : null,
          score: Number.isFinite(item.score) ? item.score : null };
      } catch (error) {
        if (error.status === 403 || error.status === 404 || ['PERMISSION_DENIED', 'RESOURCE_NOT_FOUND'].includes(error.code)) return null;
        throw error;
      }
    })).filter(Boolean);
    return { items, has_more: result.has_more, next_offset: result.has_more ? result.next_offset : null };
  }
  if (name === 'search_pages' || name === 'search_databases') {
    const query = normalizeTitle(args.query);
    if (!query) throw new ToolError('VALIDATION_ERROR', 'عبارت جست‌وجو لازم است.');
    const tree = await cloud(base + '/folder?' + new URLSearchParams({ depth: '10' }), token);
    if (!tree || !isUuid(tree.view_id) || !Array.isArray(tree.children)) {
      throw new ToolError('UPSTREAM_ERROR', 'ساختار درخت فضای کاری معتبر نیست.', true);
    }
    const pages = flatten(tree).slice(1).filter((page) => isUuid(page.view_id) && typeof page.name === 'string');
    if (name === 'search_pages') {
      const matches = pages.filter((page) => normalizeTitle(page.name).includes(query))
        .map(({ view_id, parent_view_id, name, layout }) => ({ page_id: view_id, parent_page_id: parent_view_id, name, layout }))
        .sort((a, b) => a.page_id.localeCompare(b.page_id));
      return { ...paginateTitles(matches, args), tree_depth: 10 };
    }
    const visible = new Map(pages.filter((page) => normalizeTitle(page.name).includes(query)).map((page) => [page.view_id, page]));
    const matches = [];
    for (const db of await listDatabases(cloud, token, base)) {
      const views = (db.views ?? []).filter((v) => visible.has(v.view_id))
        .map((v) => ({ view_id: v.view_id, name: visible.get(v.view_id).name }));
      if (!views.length || !isUuid(db.id)) continue;
      try { await databaseAccess(cloud, token, base, db.id); }
      catch (error) { if (error.code === 'PERMISSION_DENIED') continue; throw error; }
      matches.push({ database_id: db.id, views: views.sort((a, b) => a.view_id.localeCompare(b.view_id)) });
    }
    matches.sort((a, b) => a.database_id.localeCompare(b.database_id));
    return { ...paginateTitles(matches, args), tree_depth: 10 };
  }
  if (name === 'search_rows') {
    if (!normalizeTitle(args.query)) throw new ToolError('VALIDATION_ERROR', 'عبارت جست‌وجو لازم است.');
    await databaseAccess(cloud, token, base, args.database_id);
    return queryRows({ cloud, base, token, args: { database_id: args.database_id, search: args.query,
      limit: args.limit, cursor: args.cursor } });
  }
  if (name === 'preview_project_plan') {
    const schema = await validateProjectPlan(context, args);
    const planId = randomUUID();
    await store.update((state) => {
      state.projectPlans ??= {};
      for (const [id, plan] of Object.entries(state.projectPlans)) {
        if (plan.expires < Date.now() && plan.status === 'preview') delete state.projectPlans[id];
      }
      state.projectPlans[planId] = { userId, workspaceId, plan: args, schema, status: 'preview', expires: Date.now() + 300000 };
    });
    return { plan_id: planId, project_title: args.project_title, task_titles: args.task_titles,
      expires_in: 300, requires_confirmation: true };
  }
  if (name === 'apply_project_plan') {
    if (args.confirm !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید صریح اجرای برنامه لازم است.');
    const saved = await readStoreEntry(store, 'projectPlans', args.plan_id);
    if (!saved || saved.userId !== userId || saved.workspaceId !== workspaceId || saved.status !== 'preview' || saved.expires < Date.now()) {
      throw new ToolError('VERSION_CONFLICT', 'پیش‌نمایش برنامه معتبر نیست یا قبلاً استفاده شده است.');
    }
    if (await validateProjectPlan(context, saved.plan) !== saved.schema) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار پایگاه‌های برنامه تغییر کرده است. پیش‌نمایش تازه بگیرید.');
    }
    await store.update((state) => {
      const current = state.projectPlans?.[args.plan_id];
      if (!current || current.status !== 'preview' || current.expires < Date.now()) {
        throw new ToolError('VERSION_CONFLICT', 'پیش‌نمایش برنامه قبلاً استفاده شده است.');
      }
      current.status = 'running'; current.task_ids = [];
    });
    const plan = saved.plan, taskIds = [];
    let projectId = null, step = 'project';
    const keyFor = (index) => 'plan-' + digest([args.plan_id, index]);
    try {
      const project = await executeExtended('create_project', { database_id: plan.project_database_id,
        title_field_id: plan.project_title_field_id, title: plan.project_title, idempotency_key: keyFor('project') }, context);
      if (!isUuid(project.row_id)) throw new Error('unconfirmed project');
      projectId = project.row_id;
      await store.update((state) => { state.projectPlans[args.plan_id].project_id = projectId; });
      for (let i = 0; i < plan.task_titles.length; i++) {
        step = 'task:' + i;
        await store.update((state) => { state.projectPlans[args.plan_id].step = step; });
        const task = await executeExtended('create_task', { database_id: plan.task_database_id,
          title_field_id: plan.task_title_field_id, title: plan.task_titles[i],
          project_database_id: plan.project_database_id, project_row_id: projectId,
          project_relation_field_id: plan.task_relation_field_id, idempotency_key: keyFor(i) }, context);
        if (!isUuid(task.row_id)) throw new Error('unconfirmed task');
        taskIds.push(task.row_id);
        await store.update((state) => { state.projectPlans[args.plan_id].task_ids = [...taskIds]; });
      }
      await store.update((state) => { state.projectPlans[args.plan_id].status = 'complete'; });
      return { plan_id: args.plan_id, project_database_id: plan.project_database_id, task_database_id: plan.task_database_id,
        project_row_id: projectId, task_row_ids: taskIds };
    } catch (error) {
      await store.update((state) => { state.projectPlans[args.plan_id].status = 'unknown'; });
      throw new ToolError('PARTIAL_FAILURE', 'اجرای همه مراحل تأیید نشد. ردیف‌های ثبت‌شده و مرحله نامعلوم را بررسی کنید.', false,
        { plan_id: args.plan_id, project_row_id: projectId, confirmed_task_ids: taskIds, uncertain_step: step,
          cause: error.code ?? 'UPSTREAM_ERROR' });
    }
  }
  if (name === 'create_goal') return executeExtended('create_project', args, context);
  if (name === 'duplicate_database_row') {
    const { database_id: db, row_id: rowId } = args;
    await databaseAccess(cloud, token, base, db, true);
    const native = { cloud, token, workspaceId, databaseId: db };
    const state = await readNativeDatabase(native);
    let fields;
    try {
      requireRevision(state.revision, args.expected_database_revision, 'ساختار پایگاه تغییر کرده است.');
      fields = describeNativeFields(state);
    } finally { state.doc.destroy(); }
    const detail = await cloud(`${base}/database/${db}/row/detail?` + new URLSearchParams({ ids: rowId, with_doc: 'false' }), token);
    if (!Array.isArray(detail) || detail.length !== 1 || detail[0].id !== rowId || detail[0].has_doc !== false) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'فقط ردیف بدون سند داخلی قابل کپی است.');
    }
    const row = await readNativeRow({ ...native, rowId });
    let cells;
    try {
      requireRevision(row.revision, args.expected_revision, 'نسخه ردیف تغییر کرده است.');
      const stored = row.row.get('cells');
      if ([...stored.keys()].some((id) => !fields.some((f) => f.id === id && f.type !== 2))) {
        throw new ToolError('UNSUPPORTED_CAPABILITY', 'فیلد تاریخ یا فیلد ناشناخته در کپی دقیق ردیف پشتیبانی نمی‌شود.');
      }
      const exported = exportNativeCells(row, fields);
      if (exported.omitted_field_ids.length) {
        throw new ToolError('UNSUPPORTED_CAPABILITY', 'ردیف دارای فیلد پیچیده یا ارتباط دوطرفه است.', false,
          { field_ids: exported.omitted_field_ids });
      }
      cells = exported.cells;
    } finally { row.doc.destroy(); }
    const current = await readNativeDatabase(native);
    try {
      requireRevision(current.revision, args.expected_database_revision, 'ساختار پایگاه تغییر کرده است.');
    } finally { current.doc.destroy(); }
    const latest = await readNativeRow({ ...native, rowId });
    try {
      requireRevision(latest.revision, args.expected_revision, 'ردیف هنگام کپی تغییر کرده است.');
    } finally { latest.doc.destroy(); }
    return executeExtended('create_database_row', { database_id: db, cells, idempotency_key: args.idempotency_key }, context);
  }
  if (name === 'preview_bulk_link_rows') {
    const prepared = await prepareBulkLinks(context, args);
    const previewId = randomUUID();
    await store.update((state) => {
      state.bulkLinkPreviews ??= {};
      for (const [id, p] of Object.entries(state.bulkLinkPreviews)) if (p.expires < Date.now()) delete state.bulkLinkPreviews[id];
      state.bulkLinkPreviews[previewId] = { userId, workspaceId, args, fieldRevision: prepared.field_revision,
        targetRevision: prepared.target_revision, expires: Date.now() + 300000 };
    });
    return { preview_id: previewId, two_way: prepared.two_way, rows: prepared.rows.map(({ row_id, added }) => ({ row_id, added })),
      requires_confirmation: true, expires_in: 300 };
  }
  if (name === 'bulk_link_rows') {
    if (args.confirm !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید صریح پیوند گروهی لازم است.');
    const preview = await readStoreEntry(store, 'bulkLinkPreviews', args.preview_id);
    if (!preview || preview.used || preview.userId !== userId || preview.workspaceId !== workspaceId || preview.expires < Date.now()) {
      throw new ToolError('VERSION_CONFLICT', 'پیش‌نمایش پیوند گروهی معتبر نیست.');
    }
    const prepared = await prepareBulkLinks(context, preview.args);
    if (prepared.field_revision !== preview.fieldRevision || prepared.target_revision !== preview.targetRevision) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار یا ردیف مقصد ارتباط پس از پیش‌نمایش تغییر کرده است.');
    }
    const operationId = digest([userId, workspaceId, args.idempotency_key]);
    const expires = Date.now() + 24 * 60 * 60 * 1000;
    const canRollback = await store.update((state) => {
      const current = state.bulkLinkPreviews?.[args.preview_id];
      if (!current || current.used || current.expires < Date.now()) throw new ToolError('VERSION_CONFLICT', 'پیش‌نمایش قبلاً استفاده شده است.');
      current.used = true;
      const operation = state.operations?.[operationId];
      if (!operation || operation.status !== 'pending') return false;
      operation.bulkLinkSnapshots = prepared.rows.filter((row) => row.added).map((row) => ({
        row_id: row.row_id, previous_ids: row.previous_ids,
      }));
      operation.bulkLinkExpiresAt = expires;
      return true;
    });
    const confirmed = [], revisions = [];
    for (const row of prepared.rows) {
      if (!row.added) continue;
      try {
        await executeExtended('set_row_relations', { database_id: preview.args.database_id, row_id: row.row_id,
          field_id: preview.args.field_id, row_ids: row.ids, expected_revision: row.revision,
          idempotency_key: 'bulk-' + digest([args.preview_id, row.row_id]) }, context);
        confirmed.push(row.row_id);
        const latest = await readNativeRow({ cloud, token, workspaceId, databaseId: preview.args.database_id, rowId: row.row_id });
        try {
          const ids = readNativeRelationIds(latest, preview.args.field_id);
          if (digest(ids) !== digest(row.ids)) throw new ToolError('VERSION_CONFLICT', 'نتیجه پیوند ردیف تغییر کرده است.');
          revisions.push({ row_id: row.row_id, revision: latest.revision });
        } finally { latest.doc.destroy(); }
      } catch (error) {
        const restored = [];
        for (const entry of [...revisions].reverse()) {
          const previous = prepared.rows.find((item) => item.row_id === entry.row_id);
          try {
            await executeExtended('set_row_relations', { database_id: preview.args.database_id, row_id: entry.row_id,
              field_id: preview.args.field_id, row_ids: previous.previous_ids, expected_revision: entry.revision,
              idempotency_key: 'compensate-link-' + digest([args.preview_id, entry.row_id]) }, context);
            restored.push(entry.row_id);
          } catch { /* Report the unconfirmed restoration for reconciliation. */ }
        }
        throw new ToolError('PARTIAL_FAILURE', 'نتیجه همه پیوندها تأیید نشد. ردیف‌های گزارش‌شده را بررسی کنید.', false,
          { confirmed_row_ids: confirmed, confirmed_restored: restored, uncertain_row_id: row.row_id, cause: error.code ?? 'UPSTREAM_ERROR' });
      }
    }
    return { database_id: preview.args.database_id, row_ids: confirmed,
      ...(canRollback && confirmed.length ? { inverse: { operation: 'restore_bulk_links', database_id: preview.args.database_id,
        field_id: preview.args.field_id, field_revision: prepared.field_revision, rows: revisions, expires_at: expires } } : {}) };
  }
  if (name === 'move_database_row') {
    const { database_id: db, view_id: viewId, row_id: rowId, after_row_id: afterId } = args;
    await databaseAccess(cloud, token, base, db, true);
    await assertPageWritable(cloud, token, base, viewId);
    const native = { cloud, token, workspaceId, databaseId: db };
    const row = await readNativeRow({ ...native, rowId, write: true });
    row.doc.destroy();
    if (afterId) {
      const after = await readNativeRow({ ...native, rowId: afterId });
      after.doc.destroy();
    }
    const revision = await mutateNativeDatabase(native, args.expected_revision,
      (state) => moveNativeViewRow(state, viewId, rowId, afterId ?? null));
    return { view_id: viewId, row_id: rowId, revision };
  }
  if (name === 'add_row_relation' || name === 'remove_row_relation') {
    const { database_id: db, row_id: rowId, field_id: fieldId, target_row_id: target } = args;
    await databaseAccess(cloud, token, base, db, true);
    const relation = await executeExtended('get_relation_schema', { database_id: db, field_id: fieldId }, context);
    const native = { cloud, token, workspaceId, databaseId: db };
    const row = await readNativeRow({ ...native, rowId, write: true });
    let ids;
    try {
      requireRevision(row.revision, args.expected_revision, 'نسخه ردیف تغییر کرده است.');
      ids = readNativeRelationIds(row, fieldId);
    } finally { row.doc.destroy(); }
    const adding = name === 'add_row_relation';
    if (ids.includes(target) === adding) return { row_id: rowId, unchanged: true };
    if (adding) {
      if (ids.length >= 100) throw new ToolError('LIMIT_EXCEEDED', 'سقف ارتباط‌های ردیف پر شده است.');
      const dest = await readNativeRow({ ...native, databaseId: relation.target_database_id, rowId: target });
      dest.doc.destroy();
    }
    const next = adding ? [...ids, target] : ids.filter((id) => id !== target);
    await executeExtended('set_row_relations', { database_id: db, row_id: rowId, field_id: fieldId,
      row_ids: next, expected_revision: args.expected_revision, idempotency_key: args.idempotency_key }, context);
    return { row_id: rowId, unchanged: false };
  }
  if (name === 'list_overdue_tasks' || name === 'list_my_tasks') {
    const overdue = name === 'list_overdue_tasks', db = args.database_id;
    await databaseAccess(cloud, token, base, db);
    const native = { cloud, token, workspaceId, databaseId: db };
    const state = await readNativeDatabase(native);
    let fields;
    try { fields = describeNativeFields(state); } finally { state.doc.destroy(); }
    const mainId = overdue ? args.due_field_id : args.person_field_id;
    if (fields.find((f) => f.id === mainId)?.type !== (overdue ? 2 : 15) ||
        args.completed_field_id && fields.find((f) => f.id === args.completed_field_id)?.type !== 5) {
      throw new ToolError('INVALID_FIELD_TYPE', 'فیلد تاریخ، مسئول یا تکمیل معتبر نیست.');
    }
    let day, personId;
    if (overdue) {
      const today = localDay(Date.now(), args.timezone);
      day = args.as_of ?? today;
      const parsed = new Date(day + 'T00:00:00Z');
      if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
        throw new ToolError('VALIDATION_ERROR', 'روز مبنا معتبر نیست.');
      }
    } else {
      const profile = await cloud('/api/user/profile', token);
      if (profile?.uuid !== userId) throw new ToolError('PERMISSION_DENIED', 'هویت حساب تأیید نشد.');
      const directory = await cloud(base + '/mentionable-person', token);
      const matches = directory?.persons?.filter((p) => p.invited === false && (p.uuid === userId || p.person_id === userId));
      if (matches?.length !== 1 || !isUuid(matches[0].person_id ?? matches[0].uuid)) {
        throw new ToolError('PERMISSION_DENIED', 'شناسه شخص حساب فعلی تأیید نشد.');
      }
      personId = matches[0].person_id ?? matches[0].uuid;
    }
    const binding = digest([name, userId, db, mainId, args.completed_field_id, args.timezone, day, personId]);
    let cursor;
    if (args.cursor) {
      let decoded;
      try { decoded = JSON.parse(Buffer.from(args.cursor, 'base64url').toString('utf8')); } catch { /* rejected below */ }
      if (decoded?.binding !== binding || typeof decoded?.cursor !== 'string') {
        throw new ToolError('VERSION_CONFLICT', 'نشانگر صفحه‌بندی تسک معتبر نیست؛ از ابتدا بخوانید.');
      }
      cursor = decoded.cursor;
    }
    const page = await queryRows({ cloud, base, token, args: { database_id: db, limit: args.limit ?? 50, cursor } });
    const matches = [];
    for (let i = 0; i < page.rows.length; i += 8) {
      const batch = await Promise.all(page.rows.slice(i, i + 8).map(async ({ id }) => {
        const row = await readNativeRow({ ...native, rowId: id });
        try {
          if (args.completed_field_id && readNativeGroupIds(row, { id: args.completed_field_id, type: 5 })[0] === 'Yes') return null;
          if (overdue) {
            const value = readNativeScalarValues(row, [{ id: mainId, type: 2 }])[mainId];
            if (!value) return null;
            const due = localDay(value.start, args.timezone);
            return due < day ? { row_id: id, due_date: due } : null;
          }
          const cell = row.row.get('cells').get(mainId);
          if (!cell) return null;
          if (Number(cell.get?.('field_type')) !== 15 || cell.has('source_field_type') && Number(cell.get('source_field_type')) !== 15) {
            throw new ToolError('VERSION_CONFLICT', 'نوع سلول مسئول تغییر کرده است.');
          }
          let people;
          try { people = JSON.parse(cell.get('data') ?? '[]'); } catch { /* rejected below */ }
          if (!Array.isArray(people) || people.some((id) => typeof id !== 'string')) {
            throw new ToolError('VERSION_CONFLICT', 'قالب سلول مسئول معتبر نیست.');
          }
          return people.includes(personId) ? { row_id: id } : null;
        } finally { row.doc.destroy(); }
      }));
      matches.push(...batch.filter(Boolean));
    }
    return { rows: matches, scanned: page.rows.length, has_more: page.has_more, ...(overdue ? { as_of: day, timezone: args.timezone } : {}),
      next_cursor: page.next_cursor ? Buffer.from(JSON.stringify({ binding, cursor: page.next_cursor })).toString('base64url') : null };
  }
  if (name === 'assign_task') {
    const { database_id: db, row_id: rowId, person_field_id: fieldId, person_ids: ids, expected_revision: expected } = args;
    if (new Set(ids).size !== ids.length) throw new ToolError('VALIDATION_ERROR', 'شناسه مسئولان تکراری است.');
    await databaseAccess(cloud, token, base, db, true);
    const native = { cloud, token, workspaceId, databaseId: db };
    const state = await readNativeDatabase(native);
    let field;
    try { field = describeNativeFields(state).find((f) => f.id === fieldId); } finally { state.doc.destroy(); }
    if (field?.type !== 15) throw new ToolError('INVALID_FIELD_TYPE', 'فیلد مسئول باید از نوع شخص باشد.');
    let options = field.options;
    if (typeof options.content === 'string') {
      try { options = { ...JSON.parse(options.content), ...options }; }
      catch { throw new ToolError('VERSION_CONFLICT', 'تنظیمات فیلد مسئول معتبر نیست.'); }
    }
    if (options.is_single_select === true && ids.length > 1) throw new ToolError('VALIDATION_ERROR', 'این فیلد فقط یک مسئول می‌پذیرد.');
    const directory = await cloud(base + '/mentionable-person', token);
    if (!Array.isArray(directory?.persons)) throw new ToolError('UPSTREAM_ERROR', 'فهرست افراد قابل انتخاب معتبر نیست.', true);
    const allowed = new Set(directory.persons.filter((p) => p.invited === false && isUuid(p.person_id ?? p.uuid))
      .map((p) => p.person_id ?? p.uuid));
    if (ids.some((id) => !allowed.has(id))) throw new ToolError('PERMISSION_DENIED', 'یکی از افراد در فضای کاری قابل انتخاب نیست.');
    const profile = await cloud('/api/user/profile', token);
    if (profile?.uuid !== userId || typeof profile.uid_string !== 'string' || !/^\d+$/.test(profile.uid_string)) {
      throw new ToolError('PERMISSION_DENIED', 'شناسه نویسنده تغییر تأیید نشد.');
    }
    const result = await updateNativeRow({ ...native, rowId }, [{ id: fieldId, field_type: 'Person' }],
      { [fieldId]: ids }, expected, profile.uid_string);
    return { ...result, person_ids: ids, notification_sent: false };
  }
  if (name === 'add_task_dependency' || name === 'remove_task_dependency') {
    const { database_id: db, task_row_id: source, depends_on_row_id: target,
      dependency_field_id: fieldId, expected_revision: expected, idempotency_key } = args;
    if (source === target && name === 'add_task_dependency') throw new ToolError('VALIDATION_ERROR', 'تسک نمی‌تواند به خودش وابسته باشد.');
    await databaseAccess(cloud, token, base, db, true);
    const native = { cloud, token, workspaceId, databaseId: db };
    const state = await readNativeDatabase(native);
    let field;
    try { field = describeNativeFields(state).find((f) => f.id === fieldId); }
    finally { state.doc.destroy(); }
    if (field?.type !== 10 || field.options.database_id !== db) {
      throw new ToolError('INVALID_FIELD_TYPE', 'وابستگی به فیلد ارتباطی با همین پایگاه نیاز دارد.');
    }
    const row = await readNativeRow({ ...native, rowId: source, write: true });
    let links;
    try {
      if (row.revision !== expected) throw new ToolError('VERSION_CONFLICT', 'نسخه تسک تغییر کرده است.');
      links = readNativeRelationIds(row, fieldId);
    } finally { row.doc.destroy(); }
    const adding = name === 'add_task_dependency';
    if (links.includes(target) === adding) return { row_id: source, row_ids: links, unchanged: true };
    if (adding) {
      if (links.length >= 100) throw new ToolError('LIMIT_EXCEEDED', 'سقف ارتباط‌های تسک پر شده است.');
      const seen = new Set(), queue = [target];
      while (queue.length) {
        const id = queue.shift();
        if (id === source) throw new ToolError('VALIDATION_ERROR', 'این وابستگی چرخه ایجاد می‌کند.');
        if (seen.has(id)) continue;
        if (seen.size >= 100) throw new ToolError('LIMIT_EXCEEDED', 'بررسی چرخه تا ۱۰۰ تسک پشتیبانی می‌شود.');
        seen.add(id);
        const next = await readNativeRow({ ...native, rowId: id });
        try { queue.push(...readNativeRelationIds(next, fieldId).filter((v) => !seen.has(v))); }
        finally { next.doc.destroy(); }
      }
    }
    const rowIds = adding ? [...links, target] : links.filter((id) => id !== target);
    await executeExtended('set_row_relations', { database_id: db, row_id: source, field_id: fieldId,
      row_ids: rowIds, expected_revision: expected, idempotency_key }, context);
    return { row_id: source, row_ids: rowIds, unchanged: false };
  }
  if (name === 'create_key_result' || name === 'create_milestone') {
    const goal = name === 'create_key_result';
    const { database_id, title_field_id, title, cells, idempotency_key } = args;
    return executeExtended('create_task', { database_id, title_field_id, title, ...(cells ? { cells } : {}), idempotency_key,
      project_database_id: goal ? args.goal_database_id : args.project_database_id,
      project_row_id: goal ? args.goal_row_id : args.project_row_id,
      project_relation_field_id: goal ? args.goal_relation_field_id : args.project_relation_field_id }, context);
  }
  if (name === 'update_key_result') {
    if (args.current_field_id === args.target_field_id) throw new ToolError('VALIDATION_ERROR', 'فیلدهای مقدار و هدف باید متفاوت باشند.');
    await databaseAccess(cloud, token, base, args.database_id, true);
    const fields = await cloud(`${base}/database/${args.database_id}/fields`, token);
    if (![args.current_field_id, args.target_field_id].every((id) =>
      String(fields.find((f) => f.id === id)?.field_type).toLowerCase() === 'number')) {
      throw new ToolError('INVALID_FIELD_TYPE', 'فیلدهای نتیجه کلیدی باید عددی باشند.');
    }
    return executeExtended('update_database_row', { database_id: args.database_id, row_id: args.row_id,
      cells: { [args.current_field_id]: args.current, [args.target_field_id]: args.target },
      expected_revision: args.expected_revision, idempotency_key: args.idempotency_key }, context);
  }
  if (name === 'get_goal_progress') {
    const { goal_database_id: goalDb, goal_row_id: goalRow, results_database_id: db,
      goal_relation_field_id: relationId, current_field_id: currentId, target_field_id: targetId, weight_field_id: weightId } = args;
    if (new Set([currentId, targetId, ...(weightId ? [weightId] : [])]).size !== (weightId ? 3 : 2)) {
      throw new ToolError('VALIDATION_ERROR', 'فیلدهای محاسبه باید متفاوت باشند.');
    }
    await databaseAccess(cloud, token, base, goalDb);
    const goal = await readNativeRow({ cloud, token, workspaceId, databaseId: goalDb, rowId: goalRow, includeRevision: false });
    goal.doc.destroy();
    await databaseAccess(cloud, token, base, db);
    const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId: db });
    let fields;
    try { fields = describeNativeFields(native); } finally { native.doc.destroy(); }
    const relation = fields.find((f) => f.id === relationId);
    const numeric = [currentId, targetId, ...(weightId ? [weightId] : [])].map((id) => fields.find((f) => f.id === id));
    if (relation?.type !== 10 || relation.options.database_id !== goalDb || numeric.some((f) => f?.type !== 1)) {
      throw new ToolError('INVALID_FIELD_TYPE', 'ارتباط هدف یا فیلدهای عددی نتیجه کلیدی معتبر نیستند.');
    }
    let cursor, scanned = 0;
    const results = [];
    do {
      const page = await executeExtended('search_by_relation', { database_id: db, field_id: relationId,
        target_row_id: goalRow, limit: 100, ...(cursor ? { cursor } : {}) }, context);
      scanned += page.scanned;
      if (results.length + page.rows.length > 200) throw new ToolError('LIMIT_EXCEEDED', 'پیشرفت تا ۲۰۰ نتیجه کلیدی پشتیبانی می‌شود.');
      for (let i = 0; i < page.rows.length; i += 8) {
        const batch = await Promise.all(page.rows.slice(i, i + 8).map(async ({ id }) => {
          const row = await readNativeRow({ cloud, token, workspaceId, databaseId: db, rowId: id, includeRevision: false });
          try {
            const values = readNativeScalarValues(row, numeric);
            if (weightId && values[weightId] === undefined) {
              throw new ToolError('VALIDATION_ERROR', 'وزن نتیجه کلیدی وارد نشده است.', false, { row_id: id });
            }
            return { id, current: values[currentId], target: values[targetId], ...(weightId ? { weight: values[weightId] } : {}) };
          } finally { row.doc.destroy(); }
        }));
        results.push(...batch);
      }
      cursor = page.next_cursor;
      if (cursor && scanned >= 2000) throw new ToolError('LIMIT_EXCEEDED', 'جست‌وجوی نتیجه کلیدی تا ۲۰۰۰ ردیف پشتیبانی می‌شود.');
    } while (cursor);
    return { goal_row_id: goalRow, ...calculateGoalProgress(results) };
  }
  if (['create_project', 'create_task', 'create_subtask'].includes(name)) {
    await databaseAccess(cloud, token, base, args.database_id, true);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    const rawFields = await cloud(`${base}/database/${args.database_id}/fields`, token);
    const supplied = { ...(args.cells ?? {}) };
    const relationId = name === 'create_task' ? args.project_relation_field_id
      : name === 'create_subtask' ? args.parent_relation_field_id : null;
    const targetDatabase = name === 'create_task' ? args.project_database_id : args.database_id;
    const targetRow = name === 'create_task' ? args.project_row_id : args.parent_row_id;
    if (Object.hasOwn(supplied, args.title_field_id) || relationId && (relationId === args.title_field_id || Object.hasOwn(supplied, relationId))) {
      throw new ToolError('VALIDATION_ERROR', 'فیلد عنوان و ارتباط را دوباره در سلول‌ها وارد نکنید.');
    }
    supplied[args.title_field_id] = args.title;
    if (relationId) supplied[relationId] = [targetRow];
    const fields = await hydrateRelationFields(native, rawFields, [supplied]);
    if (String(fields.find((f) => f.id === args.title_field_id)?.field_type).toLowerCase() !== 'richtext') {
      throw new ToolError('INVALID_FIELD_TYPE', 'فیلد عنوان باید از نوع متن باشد.');
    }
    if (relationId) {
      const relation = fields.find((f) => f.id === relationId);
      if (String(relation?.field_type).toLowerCase() !== 'relation' || relation.type_option?.database_id !== targetDatabase) {
        throw new ToolError('INVALID_FIELD_TYPE', 'فیلد ارتباط به پایگاه والد اشاره نمی‌کند.');
      }
    }
    const twoWay = fields.filter((f) => Object.hasOwn(supplied, f.id) && f.type_option?.is_two_way);
    if (twoWay.some((f) => f.id !== relationId)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'ارتباط دوطرفه اضافی در این عملیات پشتیبانی نمی‌شود.');
    return executeExtended('create_database_row', {
      database_id: args.database_id, cells: supplied, idempotency_key: args.idempotency_key,
    }, context);
  }
  if (['update_project', 'update_task', 'complete_task'].includes(name)) {
    let cells = args.cells;
    if (name === 'complete_task') {
      await databaseAccess(cloud, token, base, args.database_id, true);
      const fields = await cloud(`${base}/database/${args.database_id}/fields`, token);
      if (String(fields.find((f) => f.id === args.completed_field_id)?.field_type).toLowerCase() !== 'checkbox') {
        throw new ToolError('INVALID_FIELD_TYPE', 'فیلد تکمیل باید از نوع تیک باشد.');
      }
      cells = { [args.completed_field_id]: args.completed };
    }
    return executeExtended('update_database_row', { database_id: args.database_id, row_id: args.row_id, cells,
      expected_revision: args.expected_revision, idempotency_key: args.idempotency_key }, context);
  }
  if (name === 'get_project_summary' || name === 'get_project_progress') {
    await databaseAccess(cloud, token, base, args.project_database_id);
    await databaseAccess(cloud, token, base, args.task_database_id);
    const projectRows = await cloud(`${base}/database/${args.project_database_id}/row`, token);
    if (!Array.isArray(projectRows) || !projectRows.some((r) => r.id === args.project_row_id)) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف پروژه پیدا نشد.');
    }
    const rawFields = await cloud(`${base}/database/${args.task_database_id}/fields`, token);
    const fields = await hydrateRelationFields({ cloud, token, workspaceId, databaseId: args.task_database_id },
      rawFields, [{ [args.project_relation_field_id]: true }]);
    const relation = fields.find((f) => f.id === args.project_relation_field_id);
    const completed = fields.find((f) => f.id === args.completed_field_id);
    if (String(relation?.field_type).toLowerCase() !== 'relation' || relation.type_option?.database_id !== args.project_database_id ||
        String(completed?.field_type).toLowerCase() !== 'checkbox') {
      throw new ToolError('INVALID_FIELD_TYPE', 'فیلد ارتباط پروژه یا تیک تکمیل معتبر نیست.');
    }
    const completedKey = cellKeys(fields).get(completed.id);
    let cursor, scanned = 0, total = 0, done = 0;
    do {
      const page = await executeExtended('search_by_relation', { database_id: args.task_database_id,
        field_id: args.project_relation_field_id, target_row_id: args.project_row_id, limit: 100, ...(cursor ? { cursor } : {}) }, context);
      scanned += page.scanned;
      for (const row of page.rows) {
        const value = row.cells?.[completedKey];
        if (value === true || value === 1 || ['true', 'yes', '1', 'checked'].includes(String(value).toLowerCase())) done++;
        else if (!(value == null || value === false || value === 0 || ['false', 'no', '0', 'unchecked', ''].includes(String(value).toLowerCase()))) {
          throw new ToolError('UNSUPPORTED_CAPABILITY', 'قالب مقدار تیک تکمیل پشتیبانی نمی‌شود.');
        }
        total++;
      }
      cursor = page.next_cursor;
      if (cursor && scanned >= 2000) throw new ToolError('LIMIT_EXCEEDED', 'خلاصه پروژه تا ۲۰۰۰ ردیف تسک پشتیبانی می‌شود.');
    } while (cursor);
    return { project_row_id: args.project_row_id, total_tasks: total, completed_tasks: done,
      remaining_tasks: total - done, progress_percent: total ? Math.round(done * 10000 / total) / 100 : 0 };
  }
  if (name === 'get_page') {
    const page = await pageInfo(cloud, token, base, args.page_id);
    return args.include_revision ? { page, revision: pageRevision(page) } : page;
  }
  if (['list_page_versions', 'get_page_version', 'get_row_history'].includes(name)) {
    let objectId;
    if (name === 'get_row_history') {
      await databaseAccess(cloud, token, base, args.database_id);
      const rows = await cloud(`${base}/database/${args.database_id}/row`, token);
      if (!Array.isArray(rows) || !rows.some((row) => row.id === args.row_id)) {
        throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف به پایگاه داده تعلق ندارد.');
      }
      const row = await readNativeRow({ cloud, token, workspaceId, databaseId: args.database_id, rowId: args.row_id });
      row.doc.destroy();
      objectId = args.row_id;
    } else {
      const page = await pageInfo(cloud, token, base, args.page_id);
      if (page?.layout !== 0 && page?.layout !== 'Document') throw new ToolError('VALIDATION_ERROR', 'صفحه از نوع سند نیست.');
      const permission = await cloud(`${base}/collab/${args.page_id}/permission?collab_type=0`, token);
      if (permission?.object_id !== args.page_id || permission.collab_type !== 0 || permission.can_read !== true) {
        throw new ToolError('PERMISSION_DENIED', 'مجوز خواندن سند تأیید نشد.');
      }
      objectId = args.page_id;
    }
    const path = `${base}/collab/${objectId}/history`;
    if (name === 'get_page_version') {
      const bytes = await cloud(`${path}/${args.version_id}?collab_type=0`, token, { binary: true });
      return { page_id: objectId, version_id: args.version_id, ...readDocumentVersion(bytes) };
    }
    const since = args.since ? Date.parse(args.since) : null;
    if (args.since && !Number.isFinite(since)) throw new ToolError('VALIDATION_ERROR', 'زمان آغاز تاریخچه معتبر نیست.');
    const versions = await cloud(path + (since === null ? '' : '?' + new URLSearchParams({ since: String(since) })), token);
    if (!Array.isArray(versions)) throw new ToolError('UPSTREAM_ERROR', 'تاریخچه معتبر نیست.', true);
    const limit = args.limit ?? 50;
    return { versions: versions.slice(0, limit), has_more: versions.length > limit };
  }
  if (['convert_row_fields_to_blocks', 'bulk_convert_row_fields_to_blocks'].includes(name)) {
    if (args.workspace_id && args.workspace_id !== workspaceId) throw new ToolError('PERMISSION_DENIED', 'فضای کاری با اتصال فعلی مطابقت ندارد.');
    return convertRowFields(context, args, databaseAccess, listDatabases);
  }
  if (rowDocumentNames.has(name)) {
    if (args.workspace_id && args.workspace_id !== workspaceId) throw new ToolError('PERMISSION_DENIED', 'فضای کاری با اتصال فعلی مطابقت ندارد.');
    if (name === 'ensure_row_document') return ensureRowDocument(context, args, databaseAccess, listDatabases);
    if (['get_row_document', 'get_row_document_blocks'].includes(name)) {
      const info = await resolveRowDocument(context, args.database_id, args.row_id, databaseAccess, listDatabases);
      if (!info.exists) return { document_id: info.documentId, has_doc: false, blocks: [],
        ...(name === 'get_row_document' ? { markdown: '', markdown_complete: true } : { total: 0, next_offset: null }),
        ...(args.include_revision ? { revision: info.rowRevision, revision_type: 'row' } : {}) };
      const state = await readNativeDocument(info.native);
      try {
        const content = describeRowDocument(state, { allBlocks: name === 'get_row_document_blocks' });
        if (name === 'get_row_document_blocks') {
          delete content.markdown; delete content.markdown_complete;
          const total = content.blocks.length, offset = args.offset ?? 0, limit = args.limit ?? 100;
          if (offset > total) throw new ToolError('VALIDATION_ERROR', 'جایگاه صفحه‌بندی معتبر نیست.');
          content.blocks = content.blocks.slice(offset, offset + limit);
          content.total = total; content.next_offset = offset + limit < total ? offset + limit : null;
        }
        return { document_id: info.documentId, has_doc: true, ...content,
          ...(args.include_revision ? { revision: state.revision, revision_type: 'document' } : {}) };
      } finally { state.doc.destroy(); }
    }
    if (name === 'batch_update_row_documents') {
      if (new Set(args.rows.map((row) => row.row_id)).size !== args.rows.length) {
        throw new ToolError('VALIDATION_ERROR', 'شناسه ردیف‌ها باید یکتا باشد.');
      }
      for (const row of args.rows) for (const op of row.operations) validateRowAction(op);
      if (args.rows.some((row) => row.operations.some((op) => op.action === 'delete')) &&
          !String(context.scope ?? '').split(/\s+/).includes('delete')) {
        throw new ToolError('PERMISSION_DENIED', 'مجوز حذف برای عملیات گروهی لازم است.');
      }
      const results = [];
      for (const row of args.rows) {
        try {
          const result = await runRowDocumentOperations(context, { ...row, database_id: args.database_id, idempotency_key: args.idempotency_key },
            row.operations, databaseAccess, listDatabases, attachmentPrefix);
          results.push({ row_id: row.row_id, success: true, result });
        } catch (error) {
          const details = error.details ?? error.diagnostics ?? {}, code = error.code ?? 'UPSTREAM_ERROR';
          results.push({ row_id: row.row_id, success: false, error: {
            code, error_code: code, message: error instanceof ToolError ? error.message : 'عملیات ردیف تأیید نشد.',
            request_id: details.request_id ?? randomUUID(), upstream_status: details.upstream_status ?? null,
            cloud_code: details.cloud_code ?? null, stage: details.stage ?? 'tool_execution', resource_type: 'database_row_document',
            details, retryable: error.retryable === true,
          } });
        }
      }
      return { results, succeeded: results.filter((r) => r.success).length,
        failed: results.filter((r) => !r.success).length, partial_failure: results.some((r) => !r.success) };
    }
    if (['replace_row_blocks', 'replace_row_document_blocks'].includes(name)) {
      const info = await resolveRowDocument(context, args.database_id, args.row_id, databaseAccess, listDatabases, true);
      if (!info.exists) throw new ToolError('RESOURCE_NOT_FOUND', 'ابتدا سند ردیف را بسازید.');
      if (!args.confirm) {
        if (!args.blocks || args.preview_id) throw new ToolError('VALIDATION_ERROR', 'بلوک‌های جایگزین برای پیش‌نمایش لازم‌اند.');
        const state = await readNativeDocument({ ...info.native, write: true });
        let counts;
        try {
          if (state.revision !== args.expected_revision) throw new ToolError('VERSION_CONFLICT', 'سند تغییر کرده است.');
          const tree = await prepareRowTree(args.blocks, context, info.documentId, databaseAccess, attachmentPrefix);
          counts = inspectDocumentReplacement(state, tree.map(({ children, ...block }) => block));
        } finally { state.doc.destroy(); }
        const id = randomUUID();
        await store.update((s) => { s.previews ??= {}; s.previews[id] = { userId, workspaceId, operation: 'replace_row_blocks',
          databaseId: args.database_id, rowId: args.row_id, revision: args.expected_revision, blocks: args.blocks, expires: Date.now() + 300000 }; });
        return { preview_id: id, ...counts, requires_confirmation: true, expires_in: 300 };
      }
      if (!args.preview_id || args.blocks) throw new ToolError('VALIDATION_ERROR', 'شناسه پیش‌نمایش برای تأیید لازم است.');
      const preview = await store.update((s) => {
        const item = s.previews?.[args.preview_id];
        if (!item || item.userId !== userId || item.workspaceId !== workspaceId || item.operation !== 'replace_row_blocks' || item.used ||
            item.expires < Date.now() || item.databaseId !== args.database_id || item.rowId !== args.row_id || item.revision !== args.expected_revision) {
          throw new ToolError('VERSION_CONFLICT', 'پیش‌نمایش معتبر نیست یا منقضی شده است.');
        }
        item.used = true; return item;
      });
      const result = await runRowDocumentOperations(context, args, [{ action: 'replace', blocks: preview.blocks }], databaseAccess, listDatabases, attachmentPrefix);
      return { page_id: info.documentId, row_id: result.row_id, document_id: result.document_id,
        revision: result.revision, ...result.results[0] };
    }
    let op;
    if (['append_row_blocks', 'append_row_document_blocks', 'append_row_markdown'].includes(name)) {
      op = { action: 'append', blocks: name === 'append_row_markdown' ? parseRowMarkdown(args.markdown) : args.blocks };
    } else {
      const action = { update_row_document_block: 'update', move_row_document_block: 'move', delete_row_document_block: 'delete' }[name];
      const { workspace_id, database_id, row_id, expected_revision, idempotency_key, ...changes } = args;
      op = { action, ...changes };
    }
    validateRowAction(op);
    const result = await runRowDocumentOperations(context, args, [op], databaseAccess, listDatabases, attachmentPrefix);
    return { page_id: result.document_id, row_id: result.row_id, document_id: result.document_id,
      revision: result.revision, ...result.results[0] };
  }
  if (name === 'get_document') {
    const page = await pageInfo(cloud, token, base, args.page_id);
    if (page?.layout !== 0 && page?.layout !== 'Document') throw new ToolError('VALIDATION_ERROR', 'صفحه از نوع سند نیست.');
    // Read the permission-checked collab first. Cloud's JSON conversion can fail
    // for a valid new document even when its native state is already available.
    const state = await readNativeDocument({ cloud, token, workspaceId, pageId: args.page_id });
    try {
      let result;
      try {
        result = await cloud(`/api/workspace/v1/${workspaceId}/collab/${args.page_id}/json?collab_type=0`, token);
      } catch (error) {
        if (error?.code !== 'UPSTREAM_ERROR' && !(error?.status >= 500) && error?.upstreamStatus !== 404) throw error;
        result = { collab: state.doc.getMap('data').toJSON(), source: 'native_collab' };
      }
      return args.include_revision ? { document: result, revision: state.revision } : result;
    } finally { state.doc.destroy(); }
  }
  if (name === 'get_document_blocks' || name === 'get_block' || name === 'get_block_rich_text') {
    const state = await readNativeDocument({ cloud, token, workspaceId, pageId: args.page_id });
    try {
      if (name === 'get_block') return { page_id: args.page_id, block: describeNativeBlock(state, args.block_id), revision: state.revision };
      if (name === 'get_block_rich_text') return { page_id: args.page_id, block_id: args.block_id,
        runs: readNativeRichText(state, args.block_id), revision: state.revision };
      return { page_id: args.page_id, ...readNativeDocumentBlocks(state.doc), revision: state.revision };
    } finally { state.doc.destroy(); }
  }
  if (['list_inline_comments', 'reply_inline_comment', 'resolve_inline_comment'].includes(name)) {
    const page = await pageInfo(cloud, token, base, args.page_id);
    if (page?.layout !== 0 && page?.layout !== 'Document') throw new ToolError('VALIDATION_ERROR', 'صفحه از نوع سند نیست.');
    const permission = await cloud(base + '/collab/' + args.page_id + '/permission?collab_type=0', token);
    const writing = name !== 'list_inline_comments';
    if (permission?.object_id !== args.page_id || permission.collab_type !== 0 || permission.can_read !== true ||
        writing && (permission.can_comment !== true || page.is_locked === true)) {
      throw new ToolError('PERMISSION_DENIED', 'مجوز لازم برای نظرات سند تأیید نشد.');
    }
    const path = `${base}/document/${args.page_id}/inline-comment`;
    if (!writing) return cloud(path + '?' + new URLSearchParams({ limit: String(args.limit ?? 50), offset: String(args.offset ?? 0) }), token);
    if (name === 'reply_inline_comment') return request(path + '/v2', 'POST', {
      content: args.content, reply_comment_id: args.comment_id, mentioned_user_uuids: [],
    });
    await request(path + '/resolve', 'PUT', { comment_id: args.comment_id, is_resolved: args.resolved });
    return { comment_id: args.comment_id, resolved: args.resolved };
  }
  if (name === 'list_database_history') {
    await databaseAccess(cloud, token, base, args.database_id);
    if (Boolean(args.before_changed_at) !== Boolean(args.before_version) ||
        args.before_changed_at && !Number.isFinite(Date.parse(args.before_changed_at))) {
      throw new ToolError('VALIDATION_ERROR', 'نشانگر تاریخچه معتبر نیست.');
    }
    const params = new URLSearchParams({ limit: '30' });
    if (args.before_version) {
      params.set('before_changed_at', args.before_changed_at);
      params.set('before_version', args.before_version);
    }
    const versions = await cloud(`${base}/database/${args.database_id}/history?${params}`, token);
    if (!Array.isArray(versions)) throw new ToolError('UPSTREAM_ERROR', 'تاریخچه پایگاه داده معتبر نیست.', true);
    const last = versions.at(-1);
    return { versions, next: versions.length === 30 && last?.changed_at && isUuid(last.version)
      ? { before_changed_at: last.changed_at, before_version: last.version } : null };
  }
  if (name === 'get_database_restore_job') {
    await databaseAccess(cloud, token, base, args.database_id);
    const job = await cloud(`${base}/database/${args.database_id}/history/restore-jobs/${args.job_id}`, token);
    return checkedRestoreJob(job, workspaceId, args.database_id, null, args.job_id);
  }
  if (name === 'list_trashed_database_rows' || name === 'restore_database_rows') {
    const writing = name === 'restore_database_rows';
    await databaseAccess(cloud, token, base, args.database_id, writing);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    if (writing) {
      if (new Set(args.row_ids).size !== args.row_ids.length) throw new ToolError('VALIDATION_ERROR', 'شناسه ردیف‌ها باید یکتا باشد.');
      const revision = await updateRowOrders(native, args.row_ids, false, args.expected_revision);
      return { restored: true, row_ids: args.row_ids, revision };
    }
    const state = await readNativeDatabase(native);
    try {
      if (args.expected_revision && args.expected_revision !== state.revision) throw new ToolError('VERSION_CONFLICT', 'سطل زباله تغییر کرده است.');
      const ids = listDeletedRowIds(state);
      const offset = args.offset ?? 0;
      if (offset > ids.length) throw new ToolError('VALIDATION_ERROR', 'جایگاه صفحه‌بندی معتبر نیست.');
      const rowIds = ids.slice(offset, offset + (args.limit ?? 50));
      return { row_ids: rowIds, total: ids.length, revision: state.revision, next_offset: offset + rowIds.length < ids.length ? offset + rowIds.length : null };
    } finally { state.doc.destroy(); }
  }
  if (name === 'create_page' || name === 'create_database') {
    await assertPageWritable(cloud, token, base, args.parent_id);
    if (name === 'create_database') {
      const names = (args.fields ?? []).map((field) => field.name);
      if (new Set(names).size !== names.length || args.primary_field && names.includes(args.primary_field.name)) {
        throw new ToolError('VALIDATION_ERROR', 'نام فیلدهای اولیه باید یکتا باشد.');
      }
      for (const field of args.fields ?? []) {
        if (field.single_person !== undefined && field.type !== 'person') {
          throw new ToolError('VALIDATION_ERROR', 'انتخاب یک نفر فقط برای فیلد شخص معتبر است.');
        }
        if (field.type === 'relation') {
          if (!isUuid(field.target_database_id)) throw new ToolError('VALIDATION_ERROR', 'پایگاه مقصد ارتباط لازم است.');
          await databaseAccess(cloud, token, base, field.target_database_id);
        } else if (field.target_database_id) {
          throw new ToolError('VALIDATION_ERROR', 'پایگاه مقصد فقط برای فیلد ارتباط معتبر است.');
        }
      }
    }
    const result = await request(base + '/page-view', 'POST', {
      parent_view_id: args.parent_id, name: args.name, layout: name === 'create_page' ? 0 : 1,
      ...(args.page_data ? { page_data: args.page_data } : {}),
    });
    if (name === 'create_page') return result;
    const pageId = result?.view_id;
    if (!isUuid(pageId)) throw new ToolError('UPSTREAM_ERROR', 'شناسه صفحه ساخته‌شده دریافت نشد؛ وضعیت صفحه را بررسی کنید.');
    let viewId=pageId;
    let db;
    for (let attempt = 0; attempt < 8 && !db; attempt++) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, 300));
      const databases=await listDatabases(cloud,token,base);
      db=databases.find(d=>d.views?.some(v=>v.view_id===pageId));
      if (!db) {
        const page=await cloud(base+'/folder?'+new URLSearchParams({root_view_id:pageId,depth:'1'}),token);
        const extra=viewExtra(page);
        const candidate=extra.is_database_container===true && databases.find(d=>d.id===extra.database_id);
        const tabs=candidate && (candidate.views ?? []).filter(v=>
          (page.children ?? []).some(child=>child.view_id===v.view_id && child.parent_view_id===pageId));
        if (page?.view_id===pageId && tabs?.length===1 && isUuid(tabs[0].view_id)) {
          db=candidate; viewId=tabs[0].view_id;
        }
      }
    }
    if (!db) throw new ToolError('PARTIAL_FAILURE', 'صفحه ساخته شد اما شناسه پایگاه داده هنوز در دسترس نیست.', false, { view_id: pageId });
    const created = [];
    try {
      await databaseAccess(cloud, token, base, db.id, true);
      await configureCreatedDatabase({ cloud, token, workspaceId, databaseId: db.id }, viewId, args);
      for (const field of args.fields ?? []) {
        const id = await createField(cloud, token, base, `${base}/database/${db.id}`, field,
          { cloud, token, workspaceId, databaseId: db.id });
        created.push(id);
      }
    } catch {
      throw new ToolError('PARTIAL_FAILURE', 'پایگاه داده ساخته شد اما افزودن همه فیلدها موفق نبود.', false, { database_id: db.id, view_id: viewId, created_fields: created });
    }
    return { database_id: db.id, view_id: viewId, page_id:pageId, created_fields: created };
  }
  if (name === 'create_folder') {
    await assertPageWritable(cloud, token, base, args.parent_id);
    // The folder tree uses document views as parents of other pages.
    return request(base + '/page-view', 'POST', { parent_view_id: args.parent_id, name: args.name, layout: 0 });
  }
  if (name === 'update_relation_field') {
    await databaseAccess(cloud, token, base, args.database_id, true);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    const state = await readNativeDatabase(native);
    let field;
    try {
      requireRevision(state.revision, args.expected_revision, 'ساختار پایگاه داده تغییر کرده است.');
      field = describeNativeFields(state).find((item) => item.id === args.field_id);
    } finally { state.doc.destroy(); }
    if (field?.type !== 10 || !isUuid(field.options?.database_id)) throw new ToolError('INVALID_FIELD_TYPE', 'فیلد ارتباط معتبر نیست.');
    await databaseAccess(cloud, token, base, field.options.database_id);
    if (args.source_limit === 'one') {
      const readIds = async () => {
        const refs = await cloud(base + '/database/' + args.database_id + '/row', token);
        if (!Array.isArray(refs) || refs.some((r) => !isUuid(r.id)) || new Set(refs.map((r) => r.id)).size !== refs.length) {
          throw new ToolError('UPSTREAM_ERROR', 'فهرست ردیف‌های ارتباط معتبر نیست.', true);
        }
        if (refs.length > 100) throw new ToolError('LIMIT_EXCEEDED', 'بررسی محدودیت ارتباط تا ۱۰۰ ردیف پشتیبانی می‌شود.');
        return refs.map((r) => r.id).sort();
      };
      const ids = await readIds(), revisions = new Map();
      for (const id of ids) {
        const row = await readNativeRow({ ...native, rowId: id });
        try {
          if (readNativeRelationIds(row, args.field_id).length > 1) {
            throw new ToolError('VERSION_CONFLICT', 'ردیف دارای چند ارتباط است. پیش از محدود کردن آن را بررسی کنید.', false, { row_id: id });
          }
          revisions.set(id, row.revision);
        } finally { row.doc.destroy(); }
      }
      if (digest(ids) !== digest(await readIds())) throw new ToolError('VERSION_CONFLICT', 'ردیف‌های پایگاه تغییر کرده‌اند.');
      for (const id of ids) {
        const row = await readNativeRow({ ...native, rowId: id });
        try {
          if (row.revision !== revisions.get(id)) throw new ToolError('VERSION_CONFLICT', 'ردیف‌ها هنگام بررسی تغییر کردند.');
        } finally { row.doc.destroy(); }
      }
    }
    const revision = await mutateNativeDatabase(native, args.expected_revision,
      (current) => updateNativeFieldOptions(current, args.field_id, 10, { source_limit: args.source_limit === 'one' ? 1 : 0 }));
    return { field_id: args.field_id, source_limit: args.source_limit, revision };
  }
  if (name === 'set_database_select_options') {
    await databaseAccess(cloud, token, base, args.database_id, true);
    let options;
    const revision = await mutateNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id },
      args.expected_revision, (state) => { options = setNativeSelectOptions(state, args.field_id, args.options); });
    return { field_id: args.field_id, options, revision };
  }
  if (name === 'change_database_field_type') {
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    const type = fieldTypes[args.new_type];
    await checkEmptyDatabaseFieldType(native,args.field_id,args.new_type,args.expected_revision);
    const revision = await mutateNativeDatabase(native, args.expected_revision,
      (current) => switchNativeEmptyField(current, args.field_id, type));
    return { database_id: args.database_id, field_id: args.field_id, type: args.new_type, revision };
  }
  if (name === 'duplicate_database_field') {
    await databaseAccess(cloud, token, base, args.database_id, true);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    const newId = randomBytes(6).toString('base64url');
    let fieldName;
    const state = await readNativeDatabase(native);
    try {
      requireRevision(state.revision, args.expected_revision, 'ساختار پایگاه داده تغییر کرده است.');
      const fields = describeNativeFields(state), source = fields.find((f) => f.id === args.field_id);
      if (!source) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد مبدأ پیدا نشد.');
      fieldName = args.name ?? source.name + ' (کپی)';
      if (!fieldName.trim() || fieldName.length > 200) throw new ToolError('VALIDATION_ERROR', 'نام فیلد تازه معتبر نیست.');
      if (fields.some((f) => f.name === fieldName)) throw new ToolError('VALIDATION_ERROR', 'نام فیلد از قبل وجود دارد.');
      duplicateNativeField(state, args.field_id, newId, fieldName);
    } finally { state.doc.destroy(); }
    const rows = [];
    let actorUid;
    if (args.copy_values) {
      const refs = await cloud(base + '/database/' + args.database_id + '/row', token);
      if (!Array.isArray(refs) || refs.some((r) => !isUuid(r.id)) || new Set(refs.map((r) => r.id)).size !== refs.length) {
        throw new ToolError('UPSTREAM_ERROR', 'شناسه ردیف‌های پایگاه معتبر نیست.', true);
      }
      if (refs.length > 20) throw new ToolError('LIMIT_EXCEEDED', 'کپی مقدار فیلد تا ۲۰ ردیف پشتیبانی می‌شود.');
      const profile = await cloud('/api/user/profile', token);
      if (profile?.uuid !== userId || typeof profile.uid_string !== 'string' || !/^\d+$/.test(profile.uid_string)) {
        throw new ToolError('PERMISSION_DENIED', 'شناسه نویسنده تغییر تأیید نشد.');
      }
      actorUid = profile.uid_string;
      for (const ref of refs) {
        const rowContext = { ...native, rowId: ref.id };
        const row = await readNativeRow({ ...rowContext, write: true });
        try {
          if (cloneNativeFieldCell(row, args.field_id, newId, actorUid)) rows.push({ context: rowContext, revision: row.revision });
        } finally { row.doc.destroy(); }
      }
    }
    const revision = await mutateNativeDatabase(native, args.expected_revision,
      (current) => duplicateNativeField(current, args.field_id, newId, fieldName));
    const copied = [];
    try {
      for (const row of rows) {
        await copyNativeRowCell(row.context, args.field_id, newId, row.revision, actorUid);
        copied.push(row.context.rowId);
      }
    } catch (error) {
      throw new ToolError('PARTIAL_FAILURE', 'فیلد ساخته شد اما کپی همه سلول‌ها تأیید نشد.', false,
        { field_id: newId, confirmed_row_ids: copied, cause: error.code ?? 'UPSTREAM_ERROR' });
    }
    return { field_id: newId, name: fieldName, copied_row_ids: copied, revision };
  }
  if (name === 'repair_self_relation') {
    await databaseAccess(cloud, token, base, args.database_id, true);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    const state = await readNativeDatabase(native);
    let forward, fields;
    try {
      requireRevision(state.revision, args.expected_revision);
      fields = describeNativeFields(state);
      forward = fields.find((field) => field.id === args.field_id);
      if (forward?.type !== 10 || forward.options.database_id !== args.database_id) {
        throw new ToolError('VALIDATION_ERROR', 'ارتباط باید به همین پایگاه اشاره کند.');
      }
      const existing = fields.find((field) => field.id === forward.options.reciprocal_field_id);
      if (existing) {
        if (existing.type !== 10 || existing.options.database_id !== args.database_id ||
            existing.options.reciprocal_field_id !== forward.id || !existing.options.is_two_way || !forward.options.is_two_way) {
          throw new ToolError('VERSION_CONFLICT', 'فیلد معکوس موجود ناسازگار است؛ آن را بررسی کنید.');
        }
        throw new ToolError('VALIDATION_ERROR', 'ارتباط معکوس از قبل معتبر است.');
      }
      if (!args.reciprocal_name.trim() || fields.some((field) => field.name === args.reciprocal_name)) {
        throw new ToolError('VALIDATION_ERROR', 'نام فیلد معکوس باید تازه و غیرخالی باشد.');
      }
    } finally { state.doc.destroy(); }
    const refs = await cloud(base + '/database/' + args.database_id + '/row', token);
    if (!Array.isArray(refs) || refs.length > 50 || refs.some((r) => !isUuid(r.id)) ||
        new Set(refs.map((r) => r.id)).size !== refs.length) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'بازسازی ارتباط حداکثر برای ۵۰ ردیف معتبر پشتیبانی می‌شود.');
    }
    const revisions = new Map(), links = new Map(), reverseLinks = new Map(refs.map((r) => [r.id, []]));
    for (const ref of refs) {
      const row = await readNativeRow({ ...native, rowId: ref.id, write: true });
      try {
        revisions.set(ref.id, row.revision);
        const ids = readNativeRelationIds(row, forward.id);
        if (ids.some((id) => !reverseLinks.has(id)) || args.hierarchical && (ids.length > 1 || ids.includes(ref.id))) {
          throw new ToolError('VALIDATION_ERROR', 'ارتباط به ردیف نامعتبر یا چند والد اشاره می‌کند.');
        }
        links.set(ref.id, ids);
        for (const id of ids) reverseLinks.get(id).push(ref.id);
      } finally { row.doc.destroy(); }
    }
    if (args.hierarchical) {
      for (const id of links.keys()) {
        const seen = new Set(); let cursor = id;
        while (cursor) {
          if (seen.has(cursor)) throw new ToolError('VALIDATION_ERROR', 'سلسله‌مراتب دارای چرخه است.');
          seen.add(cursor); cursor = links.get(cursor)?.[0];
        }
      }
    }
    const profile = await cloud('/api/user/profile', token);
    if (profile?.uuid !== userId || !/^\d+$/.test(profile.uid_string ?? '')) {
      throw new ToolError('PERMISSION_DENIED', 'شناسه نویسنده تغییر تأیید نشد.');
    }
    // Recheck every source row before changing the schema. Cloud does not
    // provide a transaction spanning the database and row collabs.
    for (const [id, expected] of revisions) {
      const row = await readNativeRow({ ...native, rowId: id, write: true });
      try { requireRevision(row.revision, expected, 'ارتباط ردیف هنگام بررسی تغییر کرده است.'); }
      finally { row.doc.destroy(); }
    }
    const reciprocalId = randomBytes(6).toString('base64url');
    const options = { database_id: args.database_id, is_two_way: true, reciprocal_field_id: forward.id,
      reciprocal_field_name: forward.name, source_limit: 0, target_limit: 0,
      ...(args.hierarchical ? { hambaft_hierarchy_role: 'children' } : {}) };
    const revision = await mutateNativeDatabase(native, args.expected_revision, (current) => {
      addNativeField(current, { id: reciprocalId, name: args.reciprocal_name, type: 10, options });
      updateNativeFieldOptions(current, forward.id, 10, { is_two_way: true, reciprocal_field_id: reciprocalId,
        reciprocal_field_name: args.reciprocal_name, source_limit: args.hierarchical ? 1 : Number(forward.options.source_limit ?? 0),
        target_limit: 0, ...(args.hierarchical ? { hambaft_hierarchy_role: 'parent' } : {}) });
    });
    const confirmed = [];
    try {
      for (const [id, ids] of reverseLinks) {
        if (!ids.length) continue;
        await updateNativeRow({ ...native, rowId: id }, [{ id: reciprocalId, field_type: 'relation' }],
          { [reciprocalId]: { row_ids: ids } }, revisions.get(id), profile.uid_string);
        const row = await readNativeRow({ ...native, rowId: id });
        try {
          if (!isDeepStrictEqual(readNativeRelationIds(row, reciprocalId).sort(), [...ids].sort())) {
            throw new ToolError('PARTIAL_FAILURE', 'سلول معکوس تأیید نشد.');
          }
        } finally { row.doc.destroy(); }
        confirmed.push(id);
      }
      for (const [id, expected] of links) {
        const row = await readNativeRow({ ...native, rowId: id });
        try {
          if (!isDeepStrictEqual(readNativeRelationIds(row, forward.id).sort(), [...expected].sort())) {
            throw new ToolError('VERSION_CONFLICT', 'ارتباط اصلی هنگام بازسازی تغییر کرده است.');
          }
        } finally { row.doc.destroy(); }
      }
    } catch (error) {
      throw new ToolError('PARTIAL_FAILURE', 'فیلد ساخته شد اما تکمیل همه ارتباط‌های معکوس تأیید نشد.', false,
        { reciprocal_field_id: reciprocalId, confirmed_row_ids: confirmed, cause: error.code ?? 'UPSTREAM_ERROR' });
    }
    return { field_id: forward.id, reciprocal_field_id: reciprocalId, revision, confirmed_row_ids: confirmed };
  }
  if (['create_relation_field', 'create_rollup_field', 'create_formula_field'].includes(name)) {
    await databaseAccess(cloud, token, base, args.database_id, true);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    const state = await readNativeDatabase(native);
    let fields;
    try {
      requireRevision(state.revision, args.expected_revision, 'ساختار پایگاه داده تغییر کرده است.');
      fields = describeNativeFields(state);
    } finally { state.doc.destroy(); }
    if (fields.some((field) => field.name === args.name)) throw new ToolError('VALIDATION_ERROR', 'نام فیلد از قبل وجود دارد.');
    if (name === 'create_relation_field' && (args.reciprocal_name || args.reciprocal_limit) && !args.two_way) {
      throw new ToolError('VALIDATION_ERROR', 'نام یا محدودیت معکوس به ارتباط دوطرفه نیاز دارد.');
    }
    if (name === 'create_relation_field' && args.hierarchical &&
        (!args.two_way || args.database_id !== args.target_database_id ||
         args.source_limit === 'unlimited' || args.reciprocal_limit === 'one')) {
      throw new ToolError('VALIDATION_ERROR', 'سلسله‌مراتب به ارتباط دوطرفه همین پایگاه با یک والد نیاز دارد.');
    }
    if (name === 'create_relation_field' && args.two_way) {
      return createTwoWayRelation({ cloud, token, workspaceId, base }, args, randomBytes(6).toString('base64url'));
    }
    let type, options, resultType;
    const fieldId = randomBytes(6).toString('base64url');
    if (name === 'create_relation_field') {
      await databaseAccess(cloud, token, base, args.target_database_id);
      type = 10;
      options = { database_id: args.target_database_id, is_two_way: false,
        source_limit: args.source_limit === 'one' ? 1 : 0, target_limit: 0 };
    } else if (name === 'create_rollup_field') {
      type = 16;
      options = await prepareRollup({ cloud, token, workspaceId, base }, fields, args);
    } else {
      resultType = checkFormula(args.expression, fields);
      type = 19;
      options = { expression: args.expression, format: 0 };
    }
    if ([16, 19].includes(type)) {
      await validateNativeComputedGraph({ ...native }, [...fields, { id: fieldId, name: args.name, type, options }], fieldId, databaseAccess);
    }
    const revision = await mutateNativeDatabase(native, args.expected_revision, (current) =>
      addNativeField(current, { id: fieldId, name: args.name, type, options }));
    return { field_id: fieldId, ...(resultType ? { result_type: resultType } : {}), revision };
  }
  if (name === 'resume_mcp_operation') {
    const operation = await readStoreEntry(store, 'operations', args.operation_id);
    if (!operation || operation.userId !== userId || operation.workspaceId !== workspaceId ||
        operation.status !== 'unknown' || operation.error_code !== 'PARTIAL_FAILURE') {
      throw new ToolError('RESOURCE_NOT_FOUND', 'عملیات ناقص قابل ادامه پیدا نشد.');
    }
    const detail = operation.error_details ?? {};
    let result;
    if (operation.name === 'create_dashboard' && detail.stage === 'dashboard_configuration') {
      const databaseId = detail.database_id, viewId = detail.view_id;
      await databaseAccess(cloud, token, base, databaseId, true);
      await assertPageWritable(cloud, token, base, viewId);
      await validateDashboardSources({ cloud, token, workspaceId, base }, detail.widgets, viewId);
      const native = { cloud, token, workspaceId, databaseId };
      const state = await readNativeDatabase(native);
      let done = false;
      try {
        requireRevision(state.revision, args.expected_revision);
        const view = describeNativeView(state, viewId);
        if (Number(view.layout) === 9) {
          const dashboard = readNativeDashboard(state, viewId);
          const actual = dashboard.rows.flatMap((row) => row.widgets.map(({ database_id, view_id }) => ({ database_id, view_id })));
          if (digest(actual) !== digest(detail.widgets)) throw new ToolError('VERSION_CONFLICT', 'ویجت‌های داشبورد تغییر کرده‌اند.');
          done = true;
        } else if (Number(view.layout) !== 0 || view.name !== detail.name) {
          throw new ToolError('VERSION_CONFLICT', 'نمای ساخته‌شده تغییر کرده است.');
        }
      } finally { state.doc.destroy(); }
      if (!done) await mutateNativeDatabase(native, args.expected_revision,
        (current) => configureNativeDashboard(current, viewId, detail.widgets));
      const revision = await confirmNativeDatabase(native, (current) => hasDashboardSources(current, viewId, detail.widgets));
      result = { database_id: databaseId, view_id: viewId, revision };
    } else if (operation.name === 'create_relation_field' && detail.forward && detail.reverse) {
      if (!args.target_expected_revision) throw new ToolError('VALIDATION_ERROR', 'نسخه پایگاه مقصد لازم است.');
      const source = { cloud, token, workspaceId, databaseId: detail.source_database_id };
      const target = { cloud, token, workspaceId, databaseId: detail.target_database_id };
      await databaseAccess(cloud, token, base, source.databaseId, true);
      await databaseAccess(cloud, token, base, target.databaseId, true);
      async function inspect(native, definition, expected) {
        const state = await readNativeDatabase(native);
        try {
          requireRevision(state.revision, expected);
          const fields = describeNativeFields(state), existing = fields.find((field) => field.id === definition.id);
          if (existing && (existing.name !== definition.name || existing.type !== definition.type ||
              Object.entries(definition.options).some(([key, value]) => existing.options[key] !== value))) {
            throw new ToolError('VERSION_CONFLICT', 'فیلد ارتباط ساخته‌شده تغییر کرده است.');
          }
          if (!existing && fields.some((field) => field.name === definition.name)) {
            throw new ToolError('VALIDATION_ERROR', 'نام فیلد از قبل وجود دارد.');
          }
          return Boolean(existing);
        } finally { state.doc.destroy(); }
      }
      const hasForward = await inspect(source, detail.forward, args.expected_revision);
      const hasReverse = await inspect(target, detail.reverse, args.target_expected_revision);
      let revision = args.expected_revision;
      try {
        if (!hasReverse) await mutateNativeDatabase(target, args.target_expected_revision, (state) => addNativeField(state, detail.reverse));
        if (!hasForward) revision = await mutateNativeDatabase(source, args.expected_revision, (state) => addNativeField(state, detail.forward));
      } catch (error) {
        throw new ToolError('PARTIAL_FAILURE', 'ادامه ارتباط کامل تأیید نشد. نسخه هر دو پایگاه را دوباره بخوانید.', false,
          { operation_id: args.operation_id, cause: error.code ?? 'UPSTREAM_ERROR', stage: 'relation_resume' });
      }
      await confirmNativeDatabase(target, (state) => hasNativeRelation(state, detail.reverse));
      revision = await confirmNativeDatabase(source, (state) => hasNativeRelation(state, detail.forward));
      result = { database_id: source.databaseId, target_database_id: target.databaseId,
        field_id: detail.field_id, reciprocal_field_id: detail.reciprocal_field_id, revision };
    } else throw new ToolError('UNSUPPORTED_CAPABILITY', 'ادامه این عملیات پشتیبانی نمی‌شود.');
    await updateStoreOperation(store, args.operation_id, (current) => {
      if (!current || current.status !== 'unknown' || current.userId !== userId || current.workspaceId !== workspaceId) {
        throw new ToolError('VERSION_CONFLICT', 'وضعیت عملیات تغییر کرده است.');
      }
      Object.assign(current, { status: 'complete', result, finished: Date.now() });
      delete current.error_details; delete current.error_code;
    });
    return result;
  }
  if (name === 'create_dashboard') {
    if (args.widgets && args.widget_view_ids) throw new ToolError('VALIDATION_ERROR', 'فقط یک فهرست ویجت ارائه کنید.');
    await databaseAccess(cloud, token, base, args.database_id, true);
    await assertPageWritable(cloud, token, base, args.view_id);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    const before = await readNativeDatabase(native);
    const widgets = args.widgets ?? (args.widget_view_ids ?? [args.view_id])
      .map((view_id) => ({ database_id: args.database_id, view_id }));
    try {
      const source = describeNativeView(before, args.view_id);
      if (Number(source.layout) !== 0) {
        throw new ToolError('VALIDATION_ERROR', 'نمای مبدأ باید جدولی و ویجت‌ها یکتا باشند.');
      }
    } finally { before.doc.destroy(); }
    await validateDashboardSources({ cloud, token, workspaceId, base }, widgets);
    const created = await executeExtended('create_database_view', {
      view_id: args.view_id, name: args.name, layout: 'grid', idempotency_key: args.idempotency_key,
    }, context);
    try {
      const revision = await confirmNativeDatabase(native, (state) => Number(describeNativeView(state, created.view_id).layout) === 0);
      await mutateNativeDatabase(native, revision, (current) => configureNativeDashboard(current, created.view_id, widgets));
      const updated = await confirmNativeDatabase(native, (state) => hasDashboardSources(state, created.view_id, widgets));
      return { database_id: args.database_id, view_id: created.view_id, revision: updated };
    } catch (error) {
      throw new ToolError('PARTIAL_FAILURE', 'نمای پیوندی ساخته شد اما تنظیم داشبورد تأیید نشد.', false,
        { database_id: args.database_id, view_id: created.view_id, widgets, name: args.name,
          stage: 'dashboard_configuration', cause: error.code ?? 'UPSTREAM_ERROR' });
    }
  }
  if (name === 'get_chart_number_colors' || name === 'set_chart_number_colors') {
    const writing = name === 'set_chart_number_colors';
    await databaseAccess(cloud, token, base, args.database_id, writing);
    if (writing) await assertPageWritable(cloud, token, base, args.view_id);
    else await pageInfo(cloud, token, base, args.view_id);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    if (!writing) {
      const state = await readNativeDatabase(native);
      try { return readNativeChartNumberColors(state, args.view_id); } finally { state.doc.destroy(); }
    }
    const { color, enabled, rules, else_color } = args;
    let result;
    const revision = await mutateNativeDatabase(native, args.expected_revision, (state) => {
      result = setNativeChartNumberColors(state, args.view_id, { color, enabled, rules, else_color });
    });
    return { ...result, revision };
  }
  if (name === 'query_chart_data') return queryNativeChart({ cloud, token, workspaceId, base }, args.database_id, args.view_id);
  if (name === 'create_chart' || name === 'update_chart') {
    await databaseAccess(cloud, token, base, args.database_id, true);
    await assertPageWritable(cloud, token, base, args.view_id);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    if (name === 'update_chart') {
      const revision = await mutateNativeDatabase(native, args.expected_revision, (state) => {
        readNativeChart(state, args.view_id);
        configureNativeChart(state, args.view_id, args.chart);
      });
      return { view_id: args.view_id, revision };
    }
    const before = await readNativeDatabase(native);
    try {
      if (Number(describeNativeView(before, args.view_id).layout) !== 0) {
        throw new ToolError('VALIDATION_ERROR', 'نمای مبدأ باید جدولی باشد.');
      }
      validateNativeChartConfig(before, args.chart);
    } finally { before.doc.destroy(); }
    const created = await executeExtended('create_database_view', {
      view_id: args.view_id, name: args.name, layout: 'grid', idempotency_key: args.idempotency_key,
    }, context);
    try {
      const after = await readNativeDatabase(native);
      const revision = after.revision;
      after.doc.destroy();
      const updated = await mutateNativeDatabase(native, revision, (state) => configureNativeChart(state, created.view_id, args.chart, true));
      return { database_id: args.database_id, view_id: created.view_id, revision: updated };
    } catch (error) {
      throw new ToolError('PARTIAL_FAILURE', 'نمای پیوندی ساخته شد اما تنظیم نمودار تأیید نشد.', false,
        { view_id: created.view_id, cause: error.code ?? 'UPSTREAM_ERROR' });
    }
  }
  if (['get_dashboard', 'update_dashboard', 'add_dashboard_widget', 'update_dashboard_widget',
    'remove_dashboard_widget', 'set_dashboard_layout', 'set_dashboard_filters'].includes(name)) {
    const writing = name !== 'get_dashboard';
    await databaseAccess(cloud, token, base, args.database_id, writing);
    if (writing) await assertPageWritable(cloud, token, base, args.view_id);
    else await pageInfo(cloud, token, base, args.view_id);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    if (!writing) {
      const state = await readNativeDatabase(native);
      try {
        const { rows, filters, revision } = readNativeDashboard(state, args.view_id);
        return { view_id: args.view_id, database_id: args.database_id, rows, filters, revision };
      } finally { state.doc.destroy(); }
    }
    if (args.source) await validateDashboardSources({ cloud, token, workspaceId, base }, [args.source], args.view_id);
    if (name === 'update_dashboard') {
      const state = await readNativeDatabase(native);
      try { readNativeDashboard(state, args.view_id); } finally { state.doc.destroy(); }
      return executeExtended('update_database_view', args, context);
    }
    if (name === 'set_dashboard_filters') {
      const state = await readNativeDatabase(native);
      let dashboard;
      try {
        requireRevision(state.revision, args.expected_revision, 'داشبورد تغییر کرده است.');
        dashboard = readNativeDashboard(state, args.view_id);
      } finally { state.doc.destroy(); }
      const filters = await prepareDashboardFilters({ cloud, token, workspaceId, base }, dashboard.filters, args.filters, dashboard.rows);
      const revision = await mutateNativeDatabase(native, args.expected_revision, (current) =>
        writeNativeDashboardFilters(current, args.view_id, filters));
      return { view_id: args.view_id, filters, revision };
    }
    let widgetId = args.widget_id;
    const revision = await mutateNativeDatabase(native, args.expected_revision, (state) => {
      const { rows, filters } = readNativeDashboard(state, args.view_id);
      const all = rows.flatMap((row) => row.widgets);
      const found = all.find((widget) => widget.id === args.widget_id);
      if (['update_dashboard_widget', 'remove_dashboard_widget'].includes(name) && !found) {
        throw new ToolError('RESOURCE_NOT_FOUND', 'ویجت پیدا نشد.');
      }
      let next = rows;
      if (name === 'add_dashboard_widget' || name === 'update_dashboard_widget') {
        if (all.some((w) => w.view_id === args.source.view_id && w.id !== args.widget_id)) {
          throw new ToolError('VALIDATION_ERROR', 'این نما از قبل در داشبورد وجود دارد.');
        }
      }
      if (name === 'add_dashboard_widget') {
        if (all.length >= 12) throw new ToolError('VALIDATION_ERROR', 'تعداد ویجت‌ها از حد مجاز بیشتر است.');
        const row = newDashboardRow(args.source);
        widgetId = row.widgets[0].id;
        next = [...rows, row];
      } else if (name === 'update_dashboard_widget') {
        next = rows.map((row) => ({ ...row, widgets: row.widgets.map((w) => w.id === args.widget_id ? { ...w, ...args.source } : w) }));
      } else if (name === 'remove_dashboard_widget') {
        next = rows.map((row) => ({ ...row, widgets: row.widgets.filter((w) => w.id !== args.widget_id) }))
          .filter((row) => row.widgets.length);
        // Keep remaining widgets within the dashboard's twelve-column grid.
        next = next.map((row) => {
          const sum = row.widgets.reduce((n, w) => n + Number(w.width || 0), 0);
          if (sum === 12) return row;
          const width = Math.floor(12 / row.widgets.length);
          return { ...row, widgets: row.widgets.map((w, index) => ({ ...w, width: width + (index < 12 % row.widgets.length ? 1 : 0) })) };
        });
      } else if (name === 'set_dashboard_layout') next = arrangeDashboardRows(rows, args.rows);
      const remainingSources = new Set(next.flatMap((row) => row.widgets.map((widget) => widget.database_id)));
      if (filters.some((filter) => Object.keys(filter.targets ?? {}).some((id) => !remainingSources.has(id)))) {
        throw new ToolError('VALIDATION_ERROR', 'ابتدا نگاشت فیلترهای منبع حذف‌شده را تغییر دهید.');
      }
      writeNativeDashboardRows(state, args.view_id, next);
    });
    return { view_id: args.view_id, ...(widgetId ? { widget_id: widgetId } : {}), revision };
  }
  if (name === 'update_database') {
    return executeExtended('update_database_view', args, context);
  }
  if (name === 'set_view_layout') {
    await databaseAccess(cloud, token, base, args.database_id, true);
    await assertPageWritable(cloud, token, base, args.view_id);
    const page = await pageInfo(cloud, token, base, args.view_id);
    if (page?.extra?.dashboard_owner) throw new ToolError('UNSUPPORTED_CAPABILITY', 'چیدمان نمای متعلق به داشبورد از این مسیر تغییر نمی‌کند.');
    const revision = await mutateNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id },
      args.expected_revision, (state) => setNativeViewLayout(state, args.view_id, args.layout, args.field_id));
    return { view_id: args.view_id, revision };
  }
  if (name === 'update_database_view') {
    if (args.name === undefined && args.sorts === undefined) throw new ToolError('VALIDATION_ERROR', 'نام یا مرتب‌سازی لازم است.');
    await databaseAccess(cloud, token, base, args.database_id, true);
    await assertPageWritable(cloud, token, base, args.view_id);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    const revision = await mutateNativeDatabase(native, args.expected_revision, (state) => {
      if (args.name !== undefined) renameNativeView(state, args.view_id, args.name);
      if (args.sorts !== undefined) setNativeViewSorts(state, args.view_id, args.sorts);
    });
    if (args.name !== undefined) {
      try { await request(safePagePath(base, args.view_id) + '/update-name', 'POST', { name: args.name }); }
      catch { throw new ToolError('PARTIAL_FAILURE', 'نام نمای پایگاه تغییر کرد اما نام صفحه تأیید نشد.', false, { view_id: args.view_id, revision }); }
    }
    return { view_id: args.view_id, revision };
  }
  if (name === 'update_database_field' && (args.expression !== undefined || args.rollup !== undefined)) {
    if (args.expression !== undefined && args.rollup !== undefined) throw new ToolError('VALIDATION_ERROR', 'فقط یک نوع تنظیمات قابل تغییر است.');
    await databaseAccess(cloud, token, base, args.database_id, true);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    const state = await readNativeDatabase(native);
    let fields;
    try {
      requireRevision(state.revision, args.expected_revision, 'ساختار پایگاه داده تغییر کرده است.');
      fields = describeNativeFields(state);
    } finally { state.doc.destroy(); }
    const field = fields.find((f) => f.id === args.field_id);
    if (!field) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد پیدا نشد.');
    let type, options;
    if (args.expression !== undefined) {
      if (field.type !== 19) throw new ToolError('INVALID_FIELD_TYPE', 'فیلد از نوع فرمول نیست.');
      type = 19; options = { expression: args.expression };
      const updated = fields.map((f) => f.id === field.id ? { ...f, options: { ...f.options, ...options } } : f);
      checkFormula(args.expression, updated);
    } else {
      if (field.type !== 16) throw new ToolError('INVALID_FIELD_TYPE', 'فیلد از نوع Rollup نیست.');
      type = 16; options = await prepareRollup({ cloud, token, workspaceId, base }, fields, args.rollup);
    }
    const proposed = fields.map((item) => item.id === field.id ? { ...item, options: { ...item.options, ...options } } : item);
    await validateNativeComputedGraph(native, proposed, field.id, databaseAccess);
    const revision = await mutateNativeDatabase(native, args.expected_revision, (current) => {
      updateNativeFieldOptions(current, field.id, type, options);
      if (args.name !== undefined) renameNativeField(current, field.id, args.name);
    });
    return { database_id: args.database_id, revision };
  }
  if (name === 'update_database_field' && args.name === undefined) {
    throw new ToolError('VALIDATION_ERROR', 'نام یا تنظیمات فیلد لازم است.');
  }
  if (name === 'create_database_view') {
    await assertPageWritable(cloud, token, base, args.view_id);
    const db = (await listDatabases(cloud, token, base)).find((d) => d.views?.some((v) => v.view_id === args.view_id));
    if (!db) throw new ToolError('RESOURCE_NOT_FOUND', 'نمای پایگاه داده پیدا نشد.');
    await databaseAccess(cloud, token, base, db.id, true);
    const source = await pageInfo(cloud, token, base, args.view_id);
    const parentId = source?.parent_view_id;
    if (!isUuid(parentId)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'والد نمای پایگاه داده مشخص نیست.');
    await assertPageWritable(cloud, token, base, parentId);
    const needsNativeLayout = ['list', 'gallery', 'feed', 'timeline'].includes(args.layout) || args.field_id !== undefined;
    if (needsNativeLayout) {
      const initial = await readNativeDatabase({ cloud, token, workspaceId, databaseId: db.id });
      try { validateNativeViewLayout(initial, args.view_id, args.layout, args.field_id); }
      finally { initial.doc.destroy(); }
    }
    const previousIds = new Set((db.views ?? []).map((view) => view.view_id));
    const response = await request(safePagePath(base, args.view_id) + '/database-view', 'POST', {
      parent_view_id: parentId, database_id: db.id, embedded: source.extra?.embedded === true,
      layout: { grid: 1, board: 2, calendar: 3, list: 1, gallery: 1, feed: 8, timeline: 1 }[args.layout], name: args.name,
    });
    let created = response;
    // Older Cloud versions acknowledge creation without returning the new ID.
    // Discover the single new view and verify its parent and name before using it.
    if (!isUuid(created?.view_id) || created.database_id !== db.id) {
      for (let attempt = 0; attempt < 8; attempt++) {
        if (attempt) await new Promise((resolve) => setTimeout(resolve, 300));
        const latest = (await listDatabases(cloud, token, base)).find((item) => item.id === db.id);
        const candidates = (latest?.views ?? []).filter((view) => !previousIds.has(view.view_id));
        if (candidates.length > 1) break;
        if (candidates.length === 1 && isUuid(candidates[0].view_id)) {
          const page = await pageInfo(cloud, token, base, candidates[0].view_id);
          if (page.parent_view_id === parentId && page.name === args.name) {
            created = { database_id: db.id, view_id: candidates[0].view_id };
            break;
          }
        }
      }
    }
    if (!isUuid(created?.view_id) || created.database_id !== db.id) {
      throw new ToolError('PARTIAL_FAILURE', 'ساخت نما تأیید نشد؛ وضعیت پایگاه داده را بررسی کنید.', false, { database_id: db.id });
    }
    if (needsNativeLayout) {
      try {
        await assertPageWritable(cloud, token, base, created.view_id);
        const native = { cloud, token, workspaceId, databaseId: db.id };
        const current = await readNativeDatabase(native);
        let revision;
        try { revision = current.revision; } finally { current.doc.destroy(); }
        await mutateNativeDatabase(native, revision, (state) => setNativeViewLayout(state, created.view_id, args.layout, args.field_id, true));
      } catch (error) {
        throw new ToolError('PARTIAL_FAILURE', 'نما ساخته شد اما تغییر چیدمان تأیید نشد.', false,
          { database_id: db.id, view_id: created.view_id, cause: error instanceof ToolError ? error.code : 'UPSTREAM_ERROR' });
      }
    }
    return { database_id: db.id, view_id: created.view_id };
  }
  if (name === 'duplicate_database_view') {
    await databaseAccess(cloud, token, base, args.database_id, true);
    await assertPageWritable(cloud, token, base, args.view_id);
    const sourcePage = await pageInfo(cloud, token, base, args.view_id);
    if (sourcePage?.extra?.dashboard_owner) throw new ToolError('UNSUPPORTED_CAPABILITY', 'نمای متعلق به داشبورد را از خود داشبورد کپی کنید.');
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    const initial = await readNativeDatabase(native);
    let fingerprint, layout, fieldId;
    try {
      const source = describeNativeView(initial, args.view_id);
      requireRevision(initial.revision, args.expected_revision, 'نما پس از خواندن تغییر کرده است.');
      layout = { 0: 'grid', 1: 'board', 2: 'calendar', 4: 'list', 5: 'gallery', 6: 'feed', 8: 'timeline' }[Number(source.layout)];
      if (layout === 'timeline') fieldId = source.layout_settings?.['8']?.field_id;
      if (!layout) throw new ToolError('UNSUPPORTED_CAPABILITY', 'کپی این چیدمان پشتیبانی نمی‌شود.');
      fingerprint = nativeViewCopyFingerprint(initial, args.view_id);
    } finally { initial.doc.destroy(); }
    const created = await executeExtended('create_database_view', { view_id: args.view_id, name: args.name,
      layout, ...(fieldId ? { field_id: fieldId } : {}), idempotency_key: args.idempotency_key }, context);
    try {
      if (created.database_id !== args.database_id || created.view_id === args.view_id) throw new Error('invalid copy');
      await assertPageWritable(cloud, token, base, created.view_id);
      let expectedTargetFingerprint;
      for (let attempt = 0; attempt < 2; attempt++) {
        const current = await readNativeDatabase(native);
        let revision;
        try {
          if (nativeViewCopyFingerprint(current, args.view_id) !== fingerprint) {
            throw new ToolError('VERSION_CONFLICT', 'نمای مبدأ هنگام کپی تغییر کرده است.');
          }
          const targetFingerprint = nativeViewCopyFingerprint(current, created.view_id);
          if (expectedTargetFingerprint === undefined) expectedTargetFingerprint = targetFingerprint;
          else if (targetFingerprint !== expectedTargetFingerprint) {
            throw new ToolError('VERSION_CONFLICT', 'نمای مقصد پس از ساخته‌شدن تغییر کرده است.');
          }
          revision = current.revision;
        } finally { current.doc.destroy(); }
        try {
          const resultRevision = await mutateNativeDatabase(native, revision, (state) =>
            copyNativeViewConfiguration(state, args.view_id, created.view_id, fingerprint, expectedTargetFingerprint));
          return { ...created, revision: resultRevision };
        } catch (error) {
          if (!(error instanceof ToolError) || error.code !== 'VERSION_CONFLICT' || attempt === 1) throw error;
        }
      }
      throw new ToolError('VERSION_CONFLICT', 'نمای پایگاه هنگام کپی تغییر کرد.');
    } catch (error) {
      throw new ToolError('PARTIAL_FAILURE', 'نمای تازه ساخته شد اما کپی تنظیمات تأیید نشد. نمای مقصد را بررسی کنید.', false,
        { ...created, cause: error instanceof ToolError ? error.code : 'UPSTREAM_ERROR' });
    }
  }
  if (name === 'create_linked_database_view') {
    await assertPageWritable(cloud, token, base, args.parent_id);
    await databaseAccess(cloud, token, base, args.database_id, true);
    const db = (await listDatabases(cloud, token, base)).find((item) => item.id === args.database_id);
    if (!db?.views?.some((view) => view.view_id === args.view_id)) throw new ToolError('RESOURCE_NOT_FOUND', 'نمای مبدأ متعلق به پایگاه نیست.');
    const created = await executeExtended('create_database_view', {
      view_id: args.view_id, name: args.name, layout: args.layout, ...(args.field_id ? { field_id: args.field_id } : {}), idempotency_key: args.idempotency_key,
    }, context);
    const page = await pageInfo(cloud, token, base, created.view_id);
    if (page.parent_view_id !== args.parent_id) {
      try {
        await assertPageWritable(cloud, token, base, created.view_id);
        await request(safePagePath(base, created.view_id) + '/move', 'POST', { new_parent_view_id: args.parent_id, prev_view_id: null });
      } catch {
        throw new ToolError('PARTIAL_FAILURE', 'نما ساخته شد اما انتقال آن تأیید نشد.', false, created);
      }
    }
    return created;
  }
  if (['update_page', 'move_page', 'set_page_icon', 'set_page_icon_color', 'set_page_cover', 'append_blocks', 'create_column_layout', 'create_simple_table', 'append_markdown', 'update_document_block', 'set_block_rich_text',
    'insert_blocks', 'move_block', 'duplicate_block', 'set_block_equation', 'update_block'].includes(name)) {
    await assertPageWritable(cloud, token, base, args.page_id);
  }
  if (name === 'update_page') { await request(safePagePath(base, args.page_id) + '/update-name', 'POST', { name: args.name }); return { page_id: args.page_id }; }
  if (name === 'move_page') {
    await assertPageWritable(cloud, token, base, args.parent_id);
    await checkPageDestination(cloud, token, base, workspaceId, args.page_id, args.parent_id, args.previous_id);
    await request(safePagePath(base, args.page_id) + '/move', 'POST', { new_parent_view_id: args.parent_id, prev_view_id: args.previous_id ?? null });
    return { page_id: args.page_id };
  }
  if (name === 'move_database') {
    await databaseAccess(cloud, token, base, args.database_id, true);
    const permission = await cloud(`${base}/collab/${args.database_id}/permission?collab_type=1`, token);
    if (!isUuid(permission.governing_view_id)) throw new ToolError('PERMISSION_DENIED', 'نمای اصلی پایگاه مشخص نیست.');
    const result = await executeExtended('move_page', { page_id: permission.governing_view_id, parent_id: args.parent_id,
      ...(args.previous_id ? { previous_id: args.previous_id } : {}), idempotency_key: args.idempotency_key }, context);
    return { database_id: args.database_id, view_id: result.page_id };
  }
  if (name === 'duplicate_database') {
    await databaseAccess(cloud, token, base, args.database_id, true);
    const permission = await cloud(`${base}/collab/${args.database_id}/permission?collab_type=1`, token);
    if (!isUuid(permission.governing_view_id)) throw new ToolError('PERMISSION_DENIED', 'نمای اصلی پایگاه مشخص نیست.');
    const db = (await listDatabases(cloud, token, base)).find((item) => item.id === args.database_id);
    if (!db?.views?.some((view) => view.view_id === permission.governing_view_id)) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'نمای اصلی پایگاه پیدا نشد.');
    }
    const copy = await executeExtended('duplicate_page', { page_id: permission.governing_view_id,
      parent_id: args.parent_id, suffix: args.suffix ?? ' (کپی)', include_children: false,
      idempotency_key: args.idempotency_key }, context);
    const copied = (await listDatabases(cloud, token, base)).find((item) => item.views?.some((view) => view.view_id === copy.page_id));
    if (!copied || copied.id === args.database_id) {
      throw new ToolError('PARTIAL_FAILURE', 'نمای کپی ساخته شد اما پایگاه مستقل تأیید نشد.', false, copy);
    }
    return { database_id: copied.id, view_id: copy.page_id };
  }
  if (name === 'duplicate_page') {
    await assertPageWritable(cloud, token, base, args.page_id);
    const source = await pageInfo(cloud, token, base, args.page_id);
    const parentId = args.parent_id ?? source?.parent_view_id;
    if (source?.view_id !== args.page_id || !isUuid(parentId)) throw new ToolError('VALIDATION_ERROR', 'صفحه یا والد کپی معتبر نیست.');
    await assertPageWritable(cloud, token, base, parentId);
    const path = safePagePath(base, args.page_id) + '/duplicate';
    const response = await cloud(path, token, { method: 'POST', duplicateTask: true, body: {
      parent_view_id: parentId, suffix: args.suffix ?? ' (کپی)', include_children: args.include_children ?? true,
    } });
    let copyId = response?.data?.duplicated_view_id;
    if (!isUuid(copyId) && response?.taskId) {
      for (let attempt = 0; attempt < 12 && !isUuid(copyId); attempt++) {
        const task = await cloud(path + '/' + response.taskId, token);
        copyId = task?.result?.duplicated_view_id;
        if (!isUuid(copyId) && attempt < 11) await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    if (!isUuid(copyId) || copyId === args.page_id) {
      throw new ToolError('PARTIAL_FAILURE', 'درخواست کپی ارسال شد اما شناسه نسخه تأیید نشد. پیش از تلاش دوباره مقصد را بررسی کنید.', false,
        { source_page_id: args.page_id, parent_id: parentId, task_id: response?.taskId ?? null });
    }
    const copy = await pageInfo(cloud, token, base, copyId);
    if (copy?.view_id !== copyId || copy.parent_view_id !== parentId) {
      throw new ToolError('PARTIAL_FAILURE', 'نسخه ساخته شد اما مقصد آن تأیید نشد.', false, { page_id: copyId, parent_id: parentId });
    }
    return { page_id: copyId, parent_id: parentId };
  }
  if (name === 'set_page_icon' || name === 'set_page_icon_color') {
    const page = await pageInfo(cloud, token, base, args.page_id);
    if (page?.view_id !== args.page_id) throw new ToolError('RESOURCE_NOT_FOUND', 'صفحه پیدا نشد.');
    const icon = name === 'set_page_icon' ? encodePageIcon(args.icon) : recolorPageIcon(page.icon, args.color);
    return updatePageIcon(cloud, token, base, page, icon, args.expected_revision);
  }
  if (name === 'set_page_cover') {
    const page = await pageInfo(cloud, token, base, args.page_id);
    if (pageRevision(page) !== args.expected_revision) throw new ToolError('VERSION_CONFLICT', 'مشخصات صفحه تغییر کرده است.');
    let extra = page.extra ?? {};
    if (typeof extra === 'string') {
      try { extra = JSON.parse(extra); } catch { throw new ToolError('VERSION_CONFLICT', 'تنظیمات صفحه معتبر نیست.'); }
    }
    if (!extra || typeof extra !== 'object' || Array.isArray(extra)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات صفحه معتبر نیست.');
    if (args.cover.type === 'color' && !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(args.cover.value) ||
        args.cover.type === 'built_in' && !/^\d{1,4}$/.test(args.cover.value) ||
        args.cover.type === 'custom' && !/^https:\/\/[^\s]+$/i.test(args.cover.value)) {
      throw new ToolError('VALIDATION_ERROR', 'مقدار کاور معتبر نیست.');
    }
    // The deployed Cloud uses the same legacy metadata endpoint as the web
    // editor. The revision check is optimistic, without an atomic server lock.
    const latest = await pageInfo(cloud, token, base, args.page_id);
    if (pageRevision(latest) !== args.expected_revision) throw new ToolError('VERSION_CONFLICT', 'مشخصات صفحه هنگام ویرایش تغییر کرد.');
    await request(safePagePath(base, args.page_id) + '/update-extra', 'POST', { extra: JSON.stringify({ ...extra, cover: args.cover }) });
    return { page_id: args.page_id };
  }
  if (name === 'restore_page') { await request(safePagePath(base, args.page_id) + '/restore-from-trash', 'POST'); return { page_id: args.page_id }; }
  if (name === 'export_document_markdown') {
    const state = await readNativeDocument({ cloud, token, workspaceId, pageId: args.page_id });
    try { return { page_id: args.page_id, markdown: exportSimpleMarkdown(state), revision: state.revision }; }
    finally { state.doc.destroy(); }
  }
  if (name === 'append_markdown') {
    return appendDocumentBlocks({ cloud, token, workspaceId, pageId: args.page_id },
      parseSimpleMarkdown(args.markdown, { inline: true }), args.expected_revision);
  }
  if (name === 'append_blocks') {
    return appendDocumentBlocks({ cloud, token, workspaceId, pageId: args.page_id }, args.blocks, args.expected_revision);
  }
  if (name === 'create_simple_table') {
    return mutateDocumentBlocks({ cloud, token, workspaceId, pageId: args.page_id }, args.expected_revision,
      'table', args.rows, args.after_block_id, args.header_row ?? false, args.header_column ?? false);
  }
  if (name === 'create_column_layout') {
    return mutateDocumentBlocks({ cloud, token, workspaceId, pageId: args.page_id }, args.expected_revision,
      'columns', args.columns, args.after_block_id);
  }
  if (name === 'update_document_block') {
    await assertPageWritable(cloud, token, base, args.page_id);
    return updateDocumentBlock({ cloud, token, workspaceId, pageId: args.page_id }, args.block_id, args.text, args.expected_revision);
  }
  if (name === 'update_block') {
    const { block_id, text, level, checked } = args;
    const changes = Object.fromEntries(Object.entries({ text, level, checked }).filter(([, value]) => value !== undefined));
    return mutateDocumentBlocks({ cloud, token, workspaceId, pageId: args.page_id }, args.expected_revision, 'update', block_id, changes);
  }
  if (name === 'set_block_rich_text') {
    return setDocumentRichText({ cloud, token, workspaceId, pageId: args.page_id }, args.block_id, args.runs, args.expected_revision);
  }
  if (['insert_blocks', 'move_block', 'duplicate_block', 'set_block_equation'].includes(name)) {
    const context = { cloud, token, workspaceId, pageId: args.page_id };
    const action = name === 'insert_blocks' ? 'insert' : name === 'move_block' ? 'move' : name === 'set_block_equation' ? 'equation' : 'duplicate';
    const values = action === 'insert' ? [args.blocks, args.after_block_id ?? null, args.parent_block_id]
      : action === 'move' ? [args.block_id, args.after_block_id ?? null, args.parent_block_id, args.include_children ?? false]
        : action === 'equation' ? [args.block_id, args.formula]
        : [args.block_id, args.include_children ?? false];
    return mutateDocumentBlocks(context, args.expected_revision, action, ...values);
  }
  if (name === 'query_database_groups') {
    await databaseAccess(cloud, token, base, args.database_id);
    await pageInfo(cloud, token, base, args.view_id);
    return queryNativeGroups(context, args.database_id, args.view_id, args.time_zone);
  }
  if (['get_database_view', 'query_database_view', 'set_view_field_visibility', 'set_view_sorts', 'set_view_filters', 'set_view_filter_tree', 'set_view_groups'].includes(name)) {
    const writeView = !['get_database_view', 'query_database_view'].includes(name);
    await databaseAccess(cloud, token, base, args.database_id, writeView);
    if (writeView) await assertPageWritable(cloud, token, base, args.view_id);
    else await pageInfo(cloud, token, base, args.view_id);
    const native = { cloud, token, workspaceId, databaseId: args.database_id };
    if (writeView) {
      const revision = await mutateNativeDatabase(native, args.expected_revision, async (state) => {
        if (name === 'set_view_filters') setNativeViewFilters(state, args.view_id, args.operator, args.rules);
        else if (name === 'set_view_filter_tree') setNativeViewFilterTree(state, args.view_id, args.tree);
        else if (name === 'set_view_sorts') setNativeViewSorts(state, args.view_id, args.sorts);
        else if (name === 'set_view_groups') setNativeViewGroup(state, args.view_id, args.field_id ?? null);
        else setNativeViewVisibility(state, args.view_id, args.field_id, args.visibility);
        if (name === 'set_view_filters' || name === 'set_view_filter_tree') {
          await validateViewReferences(native, state, [name === 'set_view_filters' ? { rules: args.rules } : args.tree]);
        }
      });
      return { view_id: args.view_id, revision };
    }
    const state = await readNativeDatabase(native);
    try {
      if (name === 'query_database_view') return await queryGridView({ cloud, base, token, databaseId: args.database_id,
        view: readNativeGridQuery(state, args.view_id), nativeFields: describeNativeFields(state), args, authorizeDatabase: databaseAccess });
      return describeNativeView(state, args.view_id);
    } finally { state.doc.destroy(); }
  }
  if (name === 'get_relation_graph') {
    const root = args.database_id;
    await databaseAccess(cloud, token, base, root);
    const max = args.max_databases ?? 20;
    const depth = args.depth ?? 1;
    const seen = new Set([root]);
    const queue = [{ id: root, level: 0 }];
    const edges = [];
    let truncated = false;
    for (let i = 0; i < queue.length; i++) {
      const { id, level } = queue[i];
      if (level >= depth) continue;
      const rawFields = await cloud(`${base}/database/${id}/fields`, token);
      const fields = await hydrateRelationFields({ cloud, token, workspaceId, databaseId: id }, rawFields,
        [Object.fromEntries(rawFields.map((field) => [field.id, true]))]);
      if (!Array.isArray(fields)) throw new ToolError('UPSTREAM_ERROR', 'ساختار فیلدها معتبر نیست.', true);
      for (const field of fields) {
        if (String(field.field_type).toLowerCase() !== 'relation') continue;
        const target = field.type_option?.database_id;
        if (!isUuid(target)) continue;
        if (!seen.has(target)) {
          if (seen.size >= max) { truncated = true; continue; }
          try { await databaseAccess(cloud, token, base, target); }
          catch (error) {
            if (error.code === 'PERMISSION_DENIED' || error.status === 403) continue;
            throw error;
          }
          seen.add(target);
          queue.push({ id: target, level: level + 1 });
        }
        edges.push({ source_database_id: id, field_id: field.id, target_database_id: target,
          two_way: field.type_option?.is_two_way === true });
      }
    }
    return { root_database_id: root, database_ids: [...seen], edges, truncated };
  }
  if (name === 'search_by_relation') {
    await databaseAccess(cloud, token, base, args.database_id);
    const fields = await hydrateRelationFields({ cloud, token, workspaceId, databaseId: args.database_id },
      await cloud(`${base}/database/${args.database_id}/fields`, token), [{ [args.field_id]: true }]);
    const field = fields.find((f) => f.id === args.field_id);
    const target = field?.type_option?.database_id;
    if (String(field?.field_type).toLowerCase() !== 'relation' || !isUuid(target)) {
      throw new ToolError('VALIDATION_ERROR', 'فیلد ارتباط معتبر نیست.');
    }
    await databaseAccess(cloud, token, base, target);
    const targets = await cloud(`${base}/database/${target}/row`, token);
    if (!Array.isArray(targets) || !targets.some((row) => row.id === args.target_row_id)) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف مقصد پیدا نشد.');
    }
    const binding = digest([args.database_id, args.field_id, args.target_row_id]);
    let cursor;
    if (args.cursor) {
      let decoded;
      try { decoded = JSON.parse(Buffer.from(args.cursor, 'base64url').toString('utf8')); } catch { /* rejected below */ }
      if (decoded?.binding !== binding || typeof decoded?.cursor !== 'string') {
        throw new ToolError('VALIDATION_ERROR', 'نشانگر جست‌وجوی ارتباط معتبر نیست.');
      }
      cursor = decoded.cursor;
    }
    const page = await queryRows({ cloud, base, token, args: { database_id: args.database_id, limit: args.limit ?? 50, cursor } });
    const rows = await readRelationCells({ cloud, base, token, databaseId: args.database_id, fields: [field],
      rows: page.rows, authorizeDatabase: databaseAccess });
    return { rows: rows.filter((row) => row.relations[args.field_id].includes(args.target_row_id)),
      scanned: rows.length, has_more: page.has_more,
      next_cursor: page.next_cursor ? Buffer.from(JSON.stringify({ binding, cursor: page.next_cursor })).toString('base64url') : null };
  }
  if (['get_relation_schema', 'list_related_rows', 'set_row_relations'].includes(name)) {
    await databaseAccess(cloud, token, base, args.database_id, name === 'set_row_relations');
    const path = `${base}/database/${args.database_id}`;
    const fields = await hydrateRelationFields({ cloud, token, workspaceId, databaseId: args.database_id },
      await cloud(path + '/fields', token), [{ [args.field_id]: true }]);
    const field = fields.find((f) => f.id === args.field_id);
    const target = field?.type_option?.database_id;
    if (String(field?.field_type).toLowerCase() !== 'relation' || !isUuid(target)) {
      throw new ToolError('VALIDATION_ERROR', 'فیلد ارتباط معتبر نیست.');
    }
    await databaseAccess(cloud, token, base, target);
    if (name === 'get_relation_schema') return { field, target_database_id: target };
    if (name === 'set_row_relations') {
      return executeExtended('update_database_row', {
        database_id: args.database_id, row_id: args.row_id, cells: { [args.field_id]: args.row_ids },
        expected_revision: args.expected_revision, idempotency_key: args.idempotency_key,
      }, context);
    }
    const refs = await cloud(path + '/row', token);
    if (!Array.isArray(refs) || !refs.some((r) => r.id === args.row_id)) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف به پایگاه داده تعلق ندارد.');
    }
    const [row] = await readRelationCells({ cloud, base, token, databaseId: args.database_id,
      fields: [field], rows: [{ id: args.row_id }], authorizeDatabase: databaseAccess });
    const ids = row.relations[args.field_id];
    const offset = args.offset ?? 0;
    const limit = args.limit ?? 50;
    if (offset > ids.length) throw new ToolError('VALIDATION_ERROR', 'جایگاه صفحه‌بندی معتبر نیست.');
    const selected = ids.slice(offset, offset + limit);
    const targetPath = `${base}/database/${target}`;
    const targetRefs = await cloud(targetPath + '/row', token);
    const allowed = new Set(targetRefs.map((r) => r.id));
    if (selected.some((id) => !allowed.has(id))) throw new ToolError('RESOURCE_NOT_FOUND', 'برخی ردیف‌های مقصد پیدا نشدند.');
    const rows = selected.length ? await cloud(targetPath + '/row/detail?' + new URLSearchParams({ ids: selected.join(','), with_doc: 'false' }), token) : [];
    return { rows, total: ids.length, next_offset: offset + selected.length < ids.length ? offset + selected.length : null };
  }
  if (name === 'bulk_update_database_rows') {
    await databaseAccess(cloud, token, base, args.database_id, true);
    if (new Set(args.rows.map((r) => r.row_id)).size !== args.rows.length) throw new ToolError('VALIDATION_ERROR', 'شناسه ردیف‌ها باید یکتا باشد.');
    const path = `${base}/database/${args.database_id}`;
    const [rawFields, refs, profile] = await Promise.all([cloud(path + '/fields', token), cloud(path + '/row', token), cloud('/api/user/profile', token)]);
    const fields = await hydrateRelationFields({ cloud, token, workspaceId, databaseId: args.database_id }, rawFields,
      args.rows.map((row) => row.cells));
    if (profile?.uuid !== userId || typeof profile.uid_string !== 'string' || !/^\d+$/.test(profile.uid_string)) {
      throw new ToolError('PERMISSION_DENIED', 'شناسه نویسنده تغییر تأیید نشد.');
    }
    const prepared = [];
    const canRollback = Boolean(store) && args.rows.every((row) => Object.keys(row.cells).every((id) => {
      const field = fields.find((item) => item.id === id);
      return field && ['richtext', 'text', 'number', 'datetime', 'date', 'checkbox', 'url', 'singleselect', 'multiselect', 'person', 'checklist']
        .includes(String(field.field_type).toLowerCase());
    }));
    let schemaRevision;
    if (canRollback) {
      const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id });
      try { schemaRevision = digest(describeNativeFields(native)); } finally { native.doc.destroy(); }
    }
    for (const row of args.rows) {
      if (!refs.some((r) => r.id === row.row_id) || !Object.keys(row.cells).length) throw new ToolError('VALIDATION_ERROR', 'ردیف یا سلول‌ها معتبر نیستند.');
      const cells = await validateCells(cloud, token, base, fields, row.cells, true);
      const relations = fields.filter((field) => Object.hasOwn(cells, field.id) && field.type_option?.is_two_way);
      if (relations.length > 1) throw new ToolError('UNSUPPORTED_CAPABILITY', 'در هر ردیف فقط یک ارتباط دوطرفه قابل تغییر است.');
      if (relations.length) await databaseAccess(cloud, token, base, relations[0].type_option.database_id, true);
      const native = { cloud, token, workspaceId, databaseId: args.database_id, rowId: row.row_id };
      const state = await readNativeRow({ ...native, write: true });
      let snapshot;
      try {
        if (state.revision !== row.expected_revision) throw new ToolError('VERSION_CONFLICT', 'یکی از ردیف‌ها تغییر کرده است.');
        if (canRollback) snapshot = snapshotNativeCells(state, Object.keys(cells));
      } finally { state.doc.destroy(); }
      prepared.push({ native, cells, revision: row.expected_revision, snapshot });
    }
    if (canRollback && prepared.reduce((size, item) => size + item.snapshot.length, 0) > 1024 * 1024) {
      throw new ToolError('LIMIT_EXCEEDED', 'نسخه پشتیبان گروه از سقف مجاز بزرگ‌تر است.');
    }
    const operationId = digest([userId, workspaceId, args.idempotency_key]);
    const snapshotExpiresAt = Date.now() + 24 * 60 * 60 * 1000;
    if (canRollback) {
      await updateStoreOperation(store, operationId, (op) => {
        if (!op || op.status !== 'pending') throw new ToolError('VERSION_CONFLICT', 'ثبت عملیات گروهی تأیید نشد.');
        op.bulkSnapshots = prepared.map((item) => ({ row_id: item.native.rowId, field_ids: Object.keys(item.cells), snapshot: item.snapshot }));
        op.bulkSnapshotExpiresAt = snapshotExpiresAt;
      });
    }
    const updated = [];
    let attemptedRow;
    try {
      for (const item of prepared) {
        attemptedRow = item.native.rowId;
        const result = await updateRowWithReciprocal(item.native, fields, item.cells, item.revision, profile.uid_string);
        updated.push({ row_id: item.native.rowId, revision: result.revision, item });
      }
    } catch (error) {
      const restored = [];
      if (canRollback && updated.length) {
        const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id }).catch(() => null);
        let unchanged = false;
        if (native) {
          try { unchanged = digest(describeNativeFields(native)) === schemaRevision; } finally { native.doc.destroy(); }
        }
        if (unchanged) {
          for (const entry of [...updated].reverse()) {
            try {
              await restoreNativeCells(entry.item.native, Object.keys(entry.item.cells), entry.item.snapshot, entry.revision, profile.uid_string);
              restored.push(entry.row_id);
            } catch { /* Leave conflicting or uncertain rows for review. */ }
          }
        }
      }
      throw new ToolError('PARTIAL_FAILURE', 'نتیجه همه ویرایش‌ها تأیید نشد. وضعیت ردیف‌های باقی‌مانده را بررسی کنید.', false,
        { confirmed_updated: updated.map((entry) => entry.row_id), confirmed_restored: restored, uncertain_row_id: attemptedRow,
          cause: error.code ?? 'UPSTREAM_ERROR', ...(error instanceof ToolError ? { failure_details: error.details } : {}) });
    }
    const inverse = canRollback ? { operation: 'restore_bulk_rows', database_id: args.database_id, schema_revision: schemaRevision,
      expires_at: snapshotExpiresAt, rows: updated.map(({ row_id, revision }) => ({ row_id, revision })) } : undefined;
    return { row_ids: updated.map((entry) => entry.row_id), ...(inverse ? { inverse } : { rollback_available: false }) };
  }
  if (['get_database', 'get_database_schema', 'list_database_views', 'get_database_field', 'create_database_field', 'update_database_field', 'reorder_database_fields', 'create_database_row', 'bulk_create_database_rows', 'get_database_row', 'update_database_row', 'query_database'].includes(name)) {
    const check = () => databaseAccess(cloud, token, base, args.database_id, ['create_database_field', 'update_database_field', 'reorder_database_fields', 'create_database_row', 'bulk_create_database_rows', 'update_database_row'].includes(name));
    await (['create_database_row', 'bulk_create_database_rows'].includes(name) ? rowPreflight(check) : check());
    const path = `${base}/database/${args.database_id}`;
    const nativeDatabase = { cloud, token, workspaceId, databaseId: args.database_id };
    if (name === 'update_database_field' || name === 'reorder_database_fields') {
      const revision = await mutateNativeDatabase(nativeDatabase, args.expected_revision, (state) => {
        if (name === 'update_database_field') renameNativeField(state, args.field_id, args.name);
        else reorderNativeFields(state, args.field_ids);
      });
      return { database_id: args.database_id, revision };
    }
    if (name === 'query_database') return queryRows({ cloud, base, token, args, authorizeDatabase: databaseAccess });
    if (name === 'create_database_field' && args.type === 'subtable') {
      if (!args.expected_revision) throw new ToolError('VALIDATION_ERROR', 'نسخه ساختار برای زیرجدول لازم است.');
      const result = await executeExtended('create_subtable_field', {
        database_id: args.database_id, name: args.name, expected_revision: args.expected_revision,
        idempotency_key: args.idempotency_key, ...(args.relation_field_id ? { relation_field_id: args.relation_field_id } : {}),
        ...(args.target_database_id ? { target_database_id: args.target_database_id } : {}),
      }, context);
      return result;
    }
    if (name === 'create_database_field' && args.relation_field_id) throw new ToolError('VALIDATION_ERROR', 'شناسه ارتباط فقط برای زیرجدول معتبر است.');
    if (name === 'create_database_field') return { field_id: await createField(cloud, token, base, path, args, nativeDatabase) };
    if (name === 'create_database_row') {
      const { plans, schemaRevision } = await rowPreflight(() => prepareRowCreations(context, args.database_id, [args.cells]));
      return { row_id: await createPreparedRow(context, args.database_id, plans[0], schemaRevision, args.idempotency_key,
        rowCreationProgress(context, args, 1), 0) };
    }
    if (name === 'bulk_create_database_rows') {
      const { plans, schemaRevision } = await rowPreflight(() => prepareRowCreations(context, args.database_id, args.rows.map((row) => row.cells)));
      const created = [];
      const progress = rowCreationProgress(context, args, plans.length);
      try {
        for (const [index, plan] of plans.entries()) {
          created.push(await createPreparedRow(context, args.database_id, plan, schemaRevision,
            'create-row-' + digest([args.idempotency_key, index]), progress, index));
        }
      } catch (error) {
        throw new ToolError('PARTIAL_FAILURE', 'ساخت همه ردیف‌ها تأیید نشد. ردیف‌های ثبت‌شده را بررسی کنید.', false,
          { confirmed_row_ids: created, ...(error.details?.created_row_id ? { created_row_id: error.details.created_row_id } : {}),
            cause: error.code ?? (error.status === 403 ? 'PERMISSION_DENIED' : 'UPSTREAM_ERROR'),
            ...(error.diagnostics ? { cloud: error.diagnostics } : {}) });
      }
      return { row_ids: created };
    }
    if (name === 'get_database_field') {
      const native = await readNativeDatabase(nativeDatabase);
      let nativeField;
      try { nativeField = describeNativeFields(native).find((f) => f.id === args.field_id); }
      finally { native.doc.destroy(); }
      const field = [3, 4, 10, 16, 17, 18, 19].includes(nativeField?.type)
        ? { id: nativeField.id, name: nativeField.name, field_type: ({ 3: 'SingleSelect', 4: 'MultiSelect', 10: 'Relation', 16: 'Rollup', 17: 'CreatedBy', 18: 'LastEditedBy', 19: 'Formula' })[nativeField.type],
          type_option: nativeField.options, is_primary: nativeField.is_primary }
        : (await cloud(path + '/fields', token)).find((f) => f.id === args.field_id);
      if (!field) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد پیدا نشد.');
      return field;
    }
    if (name === 'get_database_row' || name === 'update_database_row') {
      const rows = await cloud(path + '/row', token);
      if (!rows.some((r) => r.id === args.row_id)) throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف متعلق به این پایگاه داده نیست.');
      const nativeContext = { cloud, token, workspaceId, databaseId: args.database_id, rowId: args.row_id };
      if (name === 'update_database_row') {
        if (!Object.keys(args.cells).length) throw new ToolError('VALIDATION_ERROR', 'حداقل یک سلول لازم است.');
        const fields = await hydrateRelationFields(nativeDatabase, await cloud(path + '/fields', token), [args.cells]);
        const cells = await validateCells(cloud, token, base, fields, args.cells, true);
        const profile = await cloud('/api/user/profile', token);
        if (profile?.uuid !== userId || typeof profile.uid_string !== 'string' || !/^\d+$/.test(profile.uid_string)) {
          throw new ToolError('PERMISSION_DENIED', 'شناسه نویسنده تغییر تأیید نشد.');
        }
        return updateRowWithReciprocal(nativeContext, fields, cells, args.expected_revision, profile.uid_string);
      }
      const detail = await cloud(path + '/row/detail?' + new URLSearchParams({ ids: args.row_id, with_doc: 'true' }), token);
      if (!detail.length) throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف پیدا نشد.');
      const status = await rowDocumentStatus(context, args.database_id, args.row_id, databaseAccess, listDatabases);
      Object.assign(detail[0], status);
      if (args.include_revision) detail[0].revision = status.row_revision;
      if (args.include_relations) {
        const fields = await cloud(path + '/fields', token);
        return (await readRelationCells({ cloud, base, token, databaseId: args.database_id, fields, rows: detail, authorizeDatabase: databaseAccess }))[0];
      }
      return detail[0];
    }
    const db = (await listDatabases(cloud, token, base)).find((d) => d.id === args.database_id);
    if (!db) throw new ToolError('RESOURCE_NOT_FOUND', 'پایگاه داده پیدا نشد.');
    if (name === 'list_database_views') return db.views ?? [];
    const result = { ...db, fields: await cloud(path + '/fields', token) };
    if (name === 'get_database_schema' || name === 'get_database') {
      const native = await readNativeDatabase(nativeDatabase);
      try {
        result.fields = mergeNativeFieldDescriptors(result.fields, native);
        if (name === 'get_database_schema' && args.include_revision) result.revision = native.revision;
      } finally { native.doc.destroy(); }
    }
    return result;
  }
  if (name === 'preview_changes') {
    if (args.blocks !== undefined && args.operation !== 'replace_document_content') throw new ToolError('VALIDATION_ERROR', 'بلاک‌ها فقط برای جایگزینی سند معتبرند.');
    if (args.include_children !== undefined && args.operation !== 'delete_block') throw new ToolError('VALIDATION_ERROR', 'گزینه فرزندان فقط برای حذف بلاک معتبر است.');
    if (args.view_id && args.operation !== 'delete_database_view') throw new ToolError('VALIDATION_ERROR', 'شناسه نما فقط برای حذف نما معتبر است.');
    if (args.block_id && args.operation !== 'delete_block') throw new ToolError('VALIDATION_ERROR', 'شناسه بلاک فقط برای حذف بلاک معتبر است.');
    if (args.file_id && args.operation !== 'delete_attachment') throw new ToolError('VALIDATION_ERROR', 'شناسه فایل فقط برای حذف پیوست معتبر است.');
    if (args.operation === 'restore_page_version') {
      if (!args.page_id || !args.version_id || Object.keys(args).some((key) => !['operation', 'page_id', 'version_id'].includes(key))) {
        throw new ToolError('VALIDATION_ERROR', 'شناسه صفحه و نسخه برای بازیابی لازم است.');
      }
      await assertPageWritable(cloud, token, base, args.page_id);
      const state = await readNativeDocument({ cloud, token, workspaceId, pageId: args.page_id, write: true });
      let revision, blocks, counts;
      try {
        const bytes = await cloud(`${base}/collab/${args.page_id}/history/${args.version_id}?collab_type=0`, token, { binary: true });
        blocks = readSimpleDocumentVersion(bytes);
        counts = inspectDocumentReplacement(state, blocks); revision = state.revision;
      } finally { state.doc.destroy(); }
      const previewId = randomUUID();
      await store.update((storeState) => {
        storeState.previews ??= {};
        for (const [id, item] of Object.entries(storeState.previews)) if (item.expires < Date.now()) delete storeState.previews[id];
        storeState.previews[previewId] = { userId, workspaceId, operation: args.operation, pageId: args.page_id,
          versionId: args.version_id, revision, blocksDigest: digest(blocks), expires: Date.now() + 300000 };
      });
      return { preview_id: previewId, operation: args.operation, version_id: args.version_id, ...counts,
        expires_in: 300, requires_confirmation: true, irreversible: true,
        warning: 'محتوای فعلی جایگزین می‌شود و شناسه بلاک‌ها تغییر می‌کند.' };
    }
    if (args.operation === 'replace_document_content') {
      if (!args.page_id || !args.blocks || args.view_id || args.block_id || args.file_id || args.page_ids ||
          args.database_id || args.row_ids || args.field_id || args.option_id || args.version_id) {
        throw new ToolError('VALIDATION_ERROR', 'صفحه و بلاک‌های جایگزین لازم‌اند.');
      }
      await assertPageWritable(cloud, token, base, args.page_id);
      const state = await readNativeDocument({ cloud, token, workspaceId, pageId: args.page_id, write: true });
      let counts, revision;
      try { counts = inspectDocumentReplacement(state, args.blocks); revision = state.revision; } finally { state.doc.destroy(); }
      const previewId = randomUUID();
      await store.update((storeState) => {
        storeState.previews ??= {};
        for (const [id, item] of Object.entries(storeState.previews)) if (item.expires < Date.now()) delete storeState.previews[id];
        storeState.previews[previewId] = { userId, workspaceId, operation: args.operation, pageId: args.page_id,
          blocks: args.blocks, revision, expires: Date.now() + 300000 };
      });
      return { preview_id: previewId, operation: args.operation, ...counts, expires_in: 300, requires_confirmation: true, irreversible: true };
    }
    if (args.operation === 'delete_attachment') {
      if (!args.page_id || !args.file_id || args.block_id || args.page_ids || args.database_id || args.row_ids || args.field_id || args.option_id || args.version_id) {
        throw new ToolError('VALIDATION_ERROR', 'شناسه‌های پیش‌نمایش فایل معتبر نیستند.');
      }
      await assertPageWritable(cloud, token, base, args.page_id);
      const snapshot = await attachmentDeleteSnapshot(context, args.page_id, args.file_id), previewId = randomUUID();
      await store.update((state) => {
        state.previews ??= {};
        for (const [id, item] of Object.entries(state.previews)) if (item.expires < Date.now()) delete state.previews[id];
        state.previews[previewId] = { userId, workspaceId, operation: args.operation, pageId: args.page_id,
          fileId: args.file_id, snapshot, expires: Date.now() + 300000 };
      });
      return { preview_id: previewId, operation: args.operation, file_id: args.file_id, ...snapshot,
        expires_in: 300, requires_confirmation: true, irreversible: true,
        warning: 'فایل برای همیشه حذف می‌شود. ارجاع‌های احتمالی در اسناد دیگر بررسی نشده‌اند.' };
    }
    if (args.operation === 'delete_block') {
      if (!args.page_id || !args.block_id || args.page_ids || args.database_id || args.row_ids || args.field_id || args.option_id || args.version_id) {
        throw new ToolError('VALIDATION_ERROR', 'شناسه‌های پیش‌نمایش بلاک معتبر نیستند.');
      }
      await assertPageWritable(cloud, token, base, args.page_id);
      const state = await readNativeDocument({ cloud, token, workspaceId, pageId: args.page_id, write: true });
      let block, revision;
      try { block = deletableNativeBlock(state, args.block_id, args.include_children === true); revision = state.revision; } finally { state.doc.destroy(); }
      const previewId = randomUUID();
      await store.update((storeState) => {
        storeState.previews ??= {};
        for (const [id, item] of Object.entries(storeState.previews)) if (item.expires < Date.now()) delete storeState.previews[id];
        storeState.previews[previewId] = { userId, workspaceId, operation: args.operation, pageId: args.page_id,
          blockId: args.block_id, includeChildren: args.include_children === true, revision, expires: Date.now() + 300000 };
      });
      return { preview_id: previewId, operation: args.operation, block, expires_in: 300, requires_confirmation: true, irreversible: true };
    }
    if (args.operation === 'delete_database_view') {
      if (!args.database_id || !args.view_id || args.page_id || args.page_ids || args.row_ids || args.field_id || args.option_id || args.version_id) {
        throw new ToolError('VALIDATION_ERROR', 'شناسه‌های پیش‌نمایش حذف نما معتبر نیستند.');
      }
      await databaseAccess(cloud, token, base, args.database_id, true);
      const page = await assertPageWritable(cloud, token, base, args.view_id);
      if (page.extra?.dashboard_owner || page.extra?.embedded || page.has_children || page.children?.length) {
        throw new ToolError('UNSUPPORTED_CAPABILITY', 'نمای وابسته به داشبورد یا سند یا دارای زیرصفحه از این مسیر حذف نمی‌شود.');
      }
      const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id });
      let revision;
      try { snapshotNativeLinkedView(native, args.view_id); revision = native.revision; } finally { native.doc.destroy(); }
      const previewId = randomUUID();
      await store.update((state) => {
        state.previews ??= {};
        for (const [id, item] of Object.entries(state.previews)) if (item.expires < Date.now()) delete state.previews[id];
        state.previews[previewId] = { userId, workspaceId, operation: args.operation, databaseId: args.database_id,
          viewId: args.view_id, revision, pageRevision: pageRevision(page), expires: Date.now() + 300000 };
      });
      return { preview_id: previewId, operation: args.operation, view_id: args.view_id, name: page.name,
        expires_in: 300, requires_confirmation: true };
    }
    if (args.operation === 'delete_database') {
      if (!args.database_id || args.page_id || args.page_ids || args.row_ids || args.field_id || args.option_id || args.version_id) {
        throw new ToolError('VALIDATION_ERROR', 'برای پیش‌نمایش حذف پایگاه فقط شناسه پایگاه لازم است.');
      }
      const page = await databaseTrashPage(cloud, token, base, args.database_id);
      const previewId = randomUUID();
      await store.update((state) => {
        state.previews ??= {};
        for (const [id, item] of Object.entries(state.previews)) if (item.expires < Date.now()) delete state.previews[id];
        state.previews[previewId] = { userId, workspaceId, operation: args.operation, databaseId: args.database_id,
          pages: [{ id: page.view_id, revision: pageRevision(page) }], expires: Date.now() + 300000 };
      });
      return { preview_id: previewId, operation: args.operation, database_id: args.database_id,
        page_id: page.view_id, name: page.name, expires_in: 300, requires_confirmation: true };
    }
    if (args.operation === 'restore_database_version') {
      if (!args.database_id || !args.version_id || args.page_id || args.page_ids || args.row_ids || args.field_id || args.option_id) {
        throw new ToolError('VALIDATION_ERROR', 'شناسه‌های پیش‌نمایش بازیابی معتبر نیستند.');
      }
      await databaseAccess(cloud, token, base, args.database_id, true);
      let version, cursor;
      for (let i = 0; i < 20; i++) {
        const page = await executeExtended('list_database_history', { database_id: args.database_id, ...(cursor ?? {}) }, context);
        version = page.versions.find((item) => item.version === args.version_id);
        if (version || !page.next) break;
        cursor = page.next;
      }
      if (!version) throw new ToolError('RESOURCE_NOT_FOUND', 'نسخه در ۶۰۰ مورد نخست تاریخچه پیدا نشد.');
      const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id });
      const revision = state.revision; state.doc.destroy();
      const previewId = randomUUID();
      await store.update((storeState) => {
        storeState.previews ??= {};
        for (const [id, item] of Object.entries(storeState.previews)) if (item.expires < Date.now()) delete storeState.previews[id];
        storeState.previews[previewId] = { userId, workspaceId, operation: args.operation, databaseId: args.database_id,
          versionId: args.version_id, revision, expires: Date.now() + 300000 };
      });
      return { preview_id: previewId, operation: args.operation, version, expires_in: 300, requires_confirmation: true,
        warning: 'ساختار و ردیف‌های پایگاه با نسخه انتخابی جایگزین می‌شوند. سرور پیش از بازیابی نقطه بازگشت می‌سازد.' };
    }
    if (args.version_id) throw new ToolError('VALIDATION_ERROR', 'شناسه نسخه فقط برای بازیابی پایگاه معتبر است.');
    if (args.operation === 'delete_database_field') {
      if (!args.database_id || !args.field_id || args.option_id || args.page_id || args.page_ids || args.row_ids) {
        throw new ToolError('VALIDATION_ERROR', 'شناسه‌های پیش‌نمایش فیلد معتبر نیستند.');
      }
      await databaseAccess(cloud, token, base, args.database_id, true);
      const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id });
      let revision, field, reciprocalId, pair;
      try {
        revision = state.revision;
        field = describeNativeFields(state).find((f) => f.id === args.field_id);
        if (field?.type === 10 && field.options.is_two_way === true && field.options.database_id === args.database_id) {
          reciprocalId = field.options.reciprocal_field_id;
          deleteNativeSelfRelation(state, args.field_id, reciprocalId);
        } else if (field?.type !== 10 || field.options.is_two_way !== true) deleteNativeSimpleField(state, args.field_id);
      } finally { state.doc.destroy(); }
      if (!field) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد پیدا نشد.');
      const targetId = field.type === 10 ? field.options.database_id : null;
      if (field.type === 10) {
        if (!isUuid(targetId)) throw new ToolError('VALIDATION_ERROR', 'پایگاه مقصد ارتباط معتبر نیست.');
        if (field.options.is_two_way === true && targetId !== args.database_id) {
          const prepared = await prepareCrossRelationDelete(context, args.database_id, args.field_id);
          if (prepared.sourceRevision !== revision) throw new ToolError('VERSION_CONFLICT', 'ساختار پایگاه تغییر کرده است.');
          const { sourceRevision, targetRevision } = prepared;
          pair = { targetId: prepared.targetId, reciprocalId: prepared.reciprocalId, sourceRevision, targetRevision };
        } else await databaseAccess(cloud, token, base, targetId);
      }
      const previewId = randomUUID();
      await store.update((storeState) => {
        storeState.previews ??= {};
        for (const [id, item] of Object.entries(storeState.previews)) if (item.expires < Date.now()) delete storeState.previews[id];
        storeState.previews[previewId] = { userId, workspaceId, operation: args.operation, databaseId: args.database_id,
          fieldId: args.field_id, targetId, reciprocalId, pair, revision, expires: Date.now() + 300000 };
      });
      return { preview_id: previewId, operation: args.operation, field: { id: field.id, name: field.name },
        ...(reciprocalId || pair ? { reciprocal_field_id: reciprocalId ?? pair.reciprocalId } : {}),
        ...(pair ? { target_database_id: pair.targetId, warning: 'هر دو فیلد در دو پایگاه حذف می‌شوند.' } : {}),
        expires_in: 300, requires_confirmation: true };
    }
    if (args.operation === 'delete_select_option') {
      if (!args.database_id || !args.field_id || !args.option_id || args.page_id || args.page_ids || args.row_ids) {
        throw new ToolError('VALIDATION_ERROR', 'شناسه‌های پیش‌نمایش گزینه معتبر نیستند.');
      }
      await databaseAccess(cloud, token, base, args.database_id, true);
      const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id });
      let revision, option;
      try { revision = state.revision; option = deleteNativeSelectOption(state, args.field_id, args.option_id); }
      finally { state.doc.destroy(); }
      const previewId = randomUUID();
      await store.update((storeState) => {
        storeState.previews ??= {};
        for (const [id, item] of Object.entries(storeState.previews)) if (item.expires < Date.now()) delete storeState.previews[id];
        storeState.previews[previewId] = { userId, workspaceId, operation: args.operation, databaseId: args.database_id,
          fieldId: args.field_id, optionId: args.option_id, revision, expires: Date.now() + 300000 };
      });
      return { preview_id: previewId, operation: args.operation, option: { id: option.id, name: option.name },
        expires_in: 300, requires_confirmation: true, irreversible: true };
    }
    if (args.field_id || args.option_id) throw new ToolError('VALIDATION_ERROR', 'پارامترهای پیش‌نمایش معتبر نیستند.');
    if (args.operation === 'delete_database_rows') {
      if (!args.database_id || !args.row_ids || args.page_id || args.page_ids || new Set(args.row_ids).size !== args.row_ids.length) {
        throw new ToolError('VALIDATION_ERROR', 'شناسه‌های پیش‌نمایش ردیف معتبر نیستند.');
      }
      await databaseAccess(cloud, token, base, args.database_id, true);
      const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId: args.database_id });
      let revision;
      try { revision = state.revision; changeRowOrders(state, args.row_ids, true); } finally { state.doc.destroy(); }
      const previewId = randomUUID();
      await store.update((storeState) => {
        storeState.previews ??= {};
        for (const [id, item] of Object.entries(storeState.previews)) if (item.expires < Date.now()) delete storeState.previews[id];
        storeState.previews[previewId] = { userId, workspaceId, operation: args.operation, databaseId: args.database_id,
          rowIds: args.row_ids, revision, expires: Date.now() + 300000 };
      });
      return { preview_id: previewId, operation: args.operation, row_ids: args.row_ids, expires_in: 300, requires_confirmation: true };
    }
    if (args.database_id || args.row_ids) throw new ToolError('VALIDATION_ERROR', 'پارامترهای پیش‌نمایش معتبر نیستند.');
    const ids = args.operation === 'delete_page' && args.page_id && !args.page_ids ? [args.page_id]
      : args.operation === 'delete_pages' && args.page_ids && !args.page_id ? args.page_ids : null;
    if (!ids || new Set(ids).size !== ids.length) throw new ToolError('VALIDATION_ERROR', 'شناسه‌های پیش‌نمایش معتبر نیستند.');
    const pages = [];
    for (const id of ids) {
      const view = await assertPageWritable(cloud, token, base, id);
      pages.push({ id, name: view.name ?? null, revision: pageRevision(view) });
    }
    const previewId = randomUUID();
    await store.update((state) => {
      state.previews ??= {};
      for (const [id, item] of Object.entries(state.previews)) if (item.expires < Date.now()) delete state.previews[id];
      state.previews[previewId] = { userId, workspaceId, operation: args.operation, pages, expires: Date.now() + 300000 };
    });
    return { preview_id: previewId, operation: args.operation, pages: pages.map(({ id, name }) => ({ id, name })), expires_in: 300, requires_confirmation: true };
  }
  if (['apply_changes', 'delete_page', 'delete_block', 'replace_document_content', 'restore_page_version', 'delete_attachment', 'delete_database_rows', 'delete_database_row', 'delete_database', 'delete_database_view',
    'delete_select_option', 'delete_database_field', 'restore_database_version'].includes(name)) {
    if (args.confirm !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید صریح عملیات لازم است.');
    const preview = await store.update((state) => {
      const item = state.previews?.[args.preview_id];
      if (!item || item.userId !== userId || item.workspaceId !== workspaceId || item.expires < Date.now() || item.used) {
        throw new ToolError('VERSION_CONFLICT', 'پیش‌نمایش معتبر نیست، مصرف شده یا منقضی شده است.');
      }
      item.used = true;
      return item;
    });
    if (preview.operation === 'restore_page_version' && ['apply_changes', 'restore_page_version'].includes(name)) {
      const scopes = String(context.scope ?? '').split(/\s+/);
      if (!scopes.includes('write') || !scopes.includes('delete')) throw new ToolError('PERMISSION_DENIED', 'مجوز نوشتن و حذف برای بازیابی سند لازم است.');
      await assertPageWritable(cloud, token, base, preview.pageId);
      const bytes = await cloud(`${base}/collab/${preview.pageId}/history/${preview.versionId}?collab_type=0`, token, { binary: true });
      const blocks = readSimpleDocumentVersion(bytes);
      if (digest(blocks) !== preview.blocksDigest) throw new ToolError('VERSION_CONFLICT', 'نسخه تاریخی پس از پیش‌نمایش تغییر کرده است.');
      const result = await mutateDocumentBlocks({ cloud, token, workspaceId, pageId: preview.pageId }, preview.revision, 'replace', blocks);
      return { ...result, version_id: preview.versionId, restored: true };
    }
    if (name === 'restore_page_version') throw new ToolError('VALIDATION_ERROR', 'پیش‌نمایش بازیابی سند لازم است.');
    if (preview.operation === 'replace_document_content' && ['apply_changes', 'replace_document_content'].includes(name)) {
      if (!String(context.scope ?? '').split(/\s+/).includes('write') || !String(context.scope ?? '').split(/\s+/).includes('delete')) {
        throw new ToolError('PERMISSION_DENIED', 'مجوز نوشتن و حذف برای جایگزینی سند لازم است.');
      }
      await assertPageWritable(cloud, token, base, preview.pageId);
      return mutateDocumentBlocks({ cloud, token, workspaceId, pageId: preview.pageId }, preview.revision, 'replace', preview.blocks);
    }
    if (name === 'replace_document_content') throw new ToolError('VALIDATION_ERROR', 'پیش‌نمایش جایگزینی سند لازم است.');
    if (preview.operation === 'delete_attachment' && ['apply_changes', 'delete_attachment'].includes(name)) {
      await assertPageWritable(cloud, token, base, preview.pageId);
      const snapshot = await attachmentDeleteSnapshot(context, preview.pageId, preview.fileId);
      if (digest(snapshot) !== digest(preview.snapshot)) throw new ToolError('VERSION_CONFLICT', 'فایل یا سند پس از پیش‌نمایش تغییر کرده است.');
      await request(`/api/file_storage/${workspaceId}/v1/blob/${preview.pageId}/${preview.fileId}`, 'DELETE');
      return { page_id: preview.pageId, file_id: preview.fileId, deleted: true };
    }
    if (name === 'delete_attachment') throw new ToolError('VALIDATION_ERROR', 'پیش‌نمایش حذف فایل لازم است.');
    if (preview.operation === 'delete_block' && ['apply_changes', 'delete_block'].includes(name)) {
      await assertPageWritable(cloud, token, base, preview.pageId);
      return mutateDocumentBlocks({ cloud, token, workspaceId, pageId: preview.pageId }, preview.revision, 'delete', preview.blockId, preview.includeChildren === true);
    }
    if (name === 'delete_block') throw new ToolError('VALIDATION_ERROR', 'پیش‌نمایش حذف بلاک لازم است.');
    if (preview.operation === 'delete_database_view' && ['apply_changes', 'delete_database_view'].includes(name)) {
      await databaseAccess(cloud, token, base, preview.databaseId, true);
      const page = await assertPageWritable(cloud, token, base, preview.viewId);
      if (pageRevision(page) !== preview.pageRevision || page.extra?.dashboard_owner || page.extra?.embedded ||
          page.has_children || page.children?.length) throw new ToolError('VERSION_CONFLICT', 'صفحه نما پس از پیش‌نمایش تغییر کرده است.');
      const native = { cloud, token, workspaceId, databaseId: preview.databaseId };
      const current = await readNativeDatabase(native);
      let snapshot;
      try {
        if (current.revision !== preview.revision) throw new ToolError('VERSION_CONFLICT', 'پایگاه پس از پیش‌نمایش تغییر کرده است.');
        snapshot = snapshotNativeLinkedView(current, preview.viewId);
      } finally { current.doc.destroy(); }
      const operationId = digest([userId, workspaceId, args.idempotency_key]);
      await updateStoreOperation(store, operationId, (operation) => {
        if (!operation || operation.status !== 'pending') throw new ToolError('VERSION_CONFLICT', 'ثبت نسخه پشتیبان نما تأیید نشد.');
        operation.viewSnapshot = snapshot;
      });
      await request(safePagePath(base, preview.viewId) + '/move-to-trash', 'POST');
      try {
        const revision = await mutateNativeDatabase({ ...native, allowedRemovedViewId: preview.viewId }, preview.revision, (state) => removeNativeLinkedView(state, preview.viewId));
        return { deleted: true, view_id: preview.viewId,
          inverse: { operation: 'restore_view', database_id: preview.databaseId, view_id: preview.viewId, revision } };
      } catch (error) {
        if (error.code === 'VERSION_CONFLICT') {
          try { await request(safePagePath(base, preview.viewId) + '/restore-from-trash', 'POST'); }
          catch { throw new ToolError('PARTIAL_FAILURE', 'صفحه نما به سطل زباله رفت و بازیابی آن تأیید نشد.', false, { view_id: preview.viewId }); }
          throw error;
        }
        throw new ToolError('PARTIAL_FAILURE', 'نتیجه حذف نمای پایگاه نامعلوم است. وضعیت نما و سطل زباله را بررسی کنید.', false, { view_id: preview.viewId });
      }
    }
    if (name === 'delete_database_view') throw new ToolError('VALIDATION_ERROR', 'پیش‌نمایش حذف نما لازم است.');
    if (preview.operation === 'restore_database_version' && ['apply_changes', 'restore_database_version'].includes(name)) {
      await databaseAccess(cloud, token, base, preview.databaseId, true);
      const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId: preview.databaseId });
      try {
        if (state.revision !== preview.revision) throw new ToolError('VERSION_CONFLICT', 'ساختار پایگاه پس از پیش‌نمایش تغییر کرده است.');
      } finally { state.doc.destroy(); }
      const job = await cloud(`${base}/database/${preview.databaseId}/history/${preview.versionId}/restore-jobs`, token, {
        method: 'POST', body: { require_checkpoint: true }, idempotencyKey: digest([userId, workspaceId, args.idempotency_key]),
      });
      return { database_id: preview.databaseId, job: checkedRestoreJob(job, workspaceId, preview.databaseId, preview.versionId) };
    }
    if (name === 'restore_database_version') throw new ToolError('VALIDATION_ERROR', 'پیش‌نمایش بازیابی پایگاه لازم است.');
    if (preview.operation === 'delete_database_field' && ['apply_changes', 'delete_database_field'].includes(name)) {
      if (preview.pair) return deleteCrossRelation(context, preview, args.idempotency_key);
      await databaseAccess(cloud, token, base, preview.databaseId, true);
      if (preview.targetId) await databaseAccess(cloud, token, base, preview.targetId);
      let snapshot;
      const revision = await mutateNativeDatabase({ cloud, token, workspaceId, databaseId: preview.databaseId },
        preview.revision, (state) => { snapshot = preview.reciprocalId
          ? deleteNativeSelfRelation(state, preview.fieldId, preview.reciprocalId)
          : deleteNativeSimpleField(state, preview.fieldId); });
      return { deleted: true, database_id: preview.databaseId, field_id: preview.fieldId,
        inverse: { operation: preview.reciprocalId ? 'restore_fields' : 'restore_field', database_id: preview.databaseId, field_id: preview.fieldId,
          ...(preview.targetId ? { target_database_id: preview.targetId } : {}), snapshot, revision } };
    }
    if (name === 'delete_database_field') throw new ToolError('VALIDATION_ERROR', 'پیش‌نمایش حذف فیلد لازم است.');
    if (preview.operation === 'delete_select_option' && ['apply_changes', 'delete_select_option'].includes(name)) {
      await databaseAccess(cloud, token, base, preview.databaseId, true);
      const revision = await mutateNativeDatabase({ cloud, token, workspaceId, databaseId: preview.databaseId },
        preview.revision, (state) => deleteNativeSelectOption(state, preview.fieldId, preview.optionId));
      return { deleted: true, database_id: preview.databaseId, field_id: preview.fieldId, option_id: preview.optionId, revision };
    }
    if (name === 'delete_select_option') throw new ToolError('VALIDATION_ERROR', 'پیش‌نمایش حذف گزینه لازم است.');
    if (preview.operation === 'delete_database' && ['apply_changes', 'delete_database'].includes(name)) {
      const page = await databaseTrashPage(cloud, token, base, preview.databaseId);
      if (page.view_id !== preview.pages[0].id || pageRevision(page) !== preview.pages[0].revision) {
        throw new ToolError('VERSION_CONFLICT', 'پایگاه پس از پیش‌نمایش تغییر کرده است.');
      }
      await request(safePagePath(base, page.view_id) + '/move-to-trash', 'POST');
      return { trashed: true, database_id: preview.databaseId, inverse: { operation: 'restore_pages', page_ids: [page.view_id] } };
    }
    if (name === 'delete_database') throw new ToolError('VALIDATION_ERROR', 'پیش‌نمایش حذف پایگاه لازم است.');
    if (preview.operation === 'delete_database_rows' && ['apply_changes', 'delete_database_rows', 'delete_database_row'].includes(name)) {
      if (name === 'delete_database_row' && preview.rowIds.length !== 1) throw new ToolError('VALIDATION_ERROR', 'پیش‌نمایش یک ردیف لازم است.');
      await databaseAccess(cloud, token, base, preview.databaseId, true);
      const revision = await updateRowOrders({ cloud, token, workspaceId, databaseId: preview.databaseId }, preview.rowIds, true, preview.revision);
      return { trashed: true, row_ids: preview.rowIds,
        inverse: { operation: 'restore_rows', database_id: preview.databaseId, row_ids: preview.rowIds, revision } };
    }
    if (!['delete_page', 'delete_pages'].includes(preview.operation) || name === 'delete_page' && preview.operation !== 'delete_page' ||
        ['delete_database_rows', 'delete_database_row'].includes(name)) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'عملیات پشتیبانی نمی‌شود.');
    }
    for (const item of preview.pages) {
      const view = await assertPageWritable(cloud, token, base, item.id);
      if (pageRevision(view) !== item.revision) throw new ToolError('VERSION_CONFLICT', 'صفحه پس از پیش‌نمایش تغییر کرده است.');
    }
    const trashed = [];
    try {
      for (const item of preview.pages) {
        await request(safePagePath(base, item.id) + '/move-to-trash', 'POST');
        trashed.push(item.id);
      }
    } catch {
      throw new ToolError('PARTIAL_FAILURE', 'نتیجه همه انتقال‌ها تأیید نشد. وضعیت صفحات را بررسی کنید.', false, { confirmed_trashed: trashed });
    }
    return { trashed: true, page_ids: trashed, inverse: { operation: 'restore_pages', page_ids: trashed } };
  }
  if (name === 'rollback_changes') {
    if (args.confirm !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید بازیابی لازم است.');
    const op = await updateStoreOperation(store, args.operation_id, (item) => {
      if (!item || item.userId !== userId || item.workspaceId !== workspaceId || item.status !== 'complete' || !item.result?.inverse || item.rolledBack) {
        throw new ToolError('VERSION_CONFLICT', 'عملیات قابل بازگردانی نیست.');
      }
      item.rolledBack = 'pending';
      return item;
    });
    if (op.result.inverse.operation === 'restore_view') {
      const inverse = op.result.inverse;
      if (typeof op.viewSnapshot !== 'string') throw new ToolError('VERSION_CONFLICT', 'نسخه پشتیبان نما موجود نیست.');
      await databaseAccess(cloud, token, base, inverse.database_id, true);
      const revision = await mutateNativeDatabase({ cloud, token, workspaceId, databaseId: inverse.database_id },
        inverse.revision, (state) => restoreNativeLinkedView(state, inverse.view_id, op.viewSnapshot));
      try { await request(safePagePath(base, inverse.view_id) + '/restore-from-trash', 'POST'); }
      catch {
        throw new ToolError('PARTIAL_FAILURE', 'نمای پایگاه بازیابی شد اما بازیابی صفحه تأیید نشد.', false,
          { view_id: inverse.view_id, revision });
      }
      await updateStoreOperation(store, args.operation_id, (item) => { item.rolledBack = true; delete item.viewSnapshot; });
      return { restored: true, view_id: inverse.view_id, revision };
    }
    if (op.result.inverse.operation === 'restore_bulk_rows') {
      const inverse = op.result.inverse, restored = [];
      let attempted = false;
      try {
        if (!Number.isFinite(op.bulkSnapshotExpiresAt) || op.bulkSnapshotExpiresAt <= Date.now()) {
          throw new ToolError('VERSION_CONFLICT', 'مهلت نسخه پشتیبان گروه پایان یافته است.');
        }
        await databaseAccess(cloud, token, base, inverse.database_id, true);
        const native = await readNativeDatabase({ cloud, token, workspaceId, databaseId: inverse.database_id });
        try {
          if (digest(describeNativeFields(native)) !== inverse.schema_revision) {
            throw new ToolError('VERSION_CONFLICT', 'ساختار فیلدهای پایگاه تغییر کرده است.');
          }
        } finally { native.doc.destroy(); }
        const refs = await cloud(base + '/database/' + inverse.database_id + '/row', token);
        const profile = await cloud('/api/user/profile', token);
        if (!Array.isArray(refs) || profile?.uuid !== userId || !/^\d+$/.test(profile.uid_string ?? '')) {
          throw new ToolError('PERMISSION_DENIED', 'مجوز بازیابی ردیف‌ها تأیید نشد.');
        }
        if (!Array.isArray(op.bulkSnapshots) || inverse.rows.length !== op.bulkSnapshots.length) {
          throw new ToolError('VERSION_CONFLICT', 'نسخه پشتیبان گروه موجود نیست.');
        }
        const prepared = [];
        for (const entry of inverse.rows) {
          const saved = op.bulkSnapshots.find((item) => item.row_id === entry.row_id);
          if (!saved || !refs.some((ref) => ref.id === entry.row_id)) {
            throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف یا نسخه پشتیبان آن پیدا نشد.');
          }
          const context = { cloud, token, workspaceId, databaseId: inverse.database_id, rowId: entry.row_id };
          const row = await readNativeRow({ ...context, write: true });
          try {
            if (row.revision !== entry.revision) throw new ToolError('VERSION_CONFLICT', 'یکی از ردیف‌ها پس از ویرایش تغییر کرده است.');
          } finally { row.doc.destroy(); }
          prepared.push({ context, entry, saved });
        }
        for (const { context, entry, saved } of prepared) {
          attempted = true;
          await restoreNativeCells(context, saved.field_ids, saved.snapshot, entry.revision, profile.uid_string);
          restored.push(entry.row_id);
        }
        await updateStoreOperation(store, args.operation_id, (item) => {
          item.rolledBack = true;
          delete item.bulkSnapshots;
        });
        return { restored: true, row_ids: restored };
      } catch (error) {
        if (!attempted) {
          await updateStoreOperation(store, args.operation_id, (storedOperation) => { storedOperation.rolledBack = false; });
          throw error;
        }
        throw new ToolError('PARTIAL_FAILURE', 'نتیجه همه بازیابی‌ها تأیید نشد. ردیف‌ها را بررسی کنید.', false,
          { confirmed_restored: restored });
      }
    }
    if (op.result.inverse.operation === 'restore_bulk_links') {
      const inverse = op.result.inverse, restored = [];
      let attempted = false;
      try {
        if (!Number.isFinite(op.bulkLinkExpiresAt) || op.bulkLinkExpiresAt <= Date.now() ||
            !Array.isArray(op.bulkLinkSnapshots) || inverse.rows.length !== op.bulkLinkSnapshots.length) {
          throw new ToolError('VERSION_CONFLICT', 'نسخه پشتیبان پیوندهای گروهی موجود نیست یا منقضی شده است.');
        }
        const prepared = await prepareBulkLinks(context, { database_id: inverse.database_id, field_id: inverse.field_id,
          rows: inverse.rows.map((row) => ({ row_id: row.row_id, expected_revision: row.revision, target_row_ids: [] })) });
        if (prepared.field_revision !== inverse.field_revision) {
          throw new ToolError('VERSION_CONFLICT', 'ساختار فیلد ارتباط تغییر کرده است.');
        }
        const entries = inverse.rows.map((row) => {
          const saved = op.bulkLinkSnapshots.find((item) => item.row_id === row.row_id);
          if (!saved) throw new ToolError('VERSION_CONFLICT', 'نسخه پشتیبان پیوند ردیف پیدا نشد.');
          return { row, saved };
        });
        for (const { row, saved } of entries) {
          attempted = true;
          await executeExtended('set_row_relations', { database_id: inverse.database_id, row_id: row.row_id,
            field_id: inverse.field_id, row_ids: saved.previous_ids, expected_revision: row.revision,
            idempotency_key: 'restore-link-' + digest([args.operation_id, row.row_id]) }, context);
          restored.push(row.row_id);
        }
        await updateStoreOperation(store, args.operation_id, (item) => {
          item.rolledBack = true;
          delete item.bulkLinkSnapshots;
        });
        return { restored: true, row_ids: restored };
      } catch (error) {
        if (!attempted) {
          await updateStoreOperation(store, args.operation_id, (storedOperation) => { storedOperation.rolledBack = false; });
          throw error;
        }
        throw new ToolError('PARTIAL_FAILURE', 'نتیجه همه بازیابی پیوندها تأیید نشد. ردیف‌ها را بررسی کنید.', false,
          { confirmed_restored: restored });
      }
    }
    if (op.result.inverse.operation === 'restore_rows') {
      const inverse = op.result.inverse;
      await databaseAccess(cloud, token, base, inverse.database_id, true);
      await updateRowOrders({ cloud, token, workspaceId, databaseId: inverse.database_id }, inverse.row_ids, false, inverse.revision);
      await updateStoreOperation(store, args.operation_id, (storedOperation) => { storedOperation.rolledBack = true; });
      return { restored: true, row_ids: inverse.row_ids };
    }
    if (op.result.inverse.operation === 'restore_cross_fields') {
      const inverse = op.result.inverse, restored = [];
      let attempted = false;
      try {
        const entries = inverse.entries;
        if (!Array.isArray(entries) || entries.length !== 2 || !isUuid(inverse.database_id) ||
            !isUuid(inverse.target_database_id) || inverse.database_id === inverse.target_database_id ||
            entries[0]?.database_id !== inverse.database_id || entries[1]?.database_id !== inverse.target_database_id ||
            entries.some((entry) => typeof entry.field_id !== 'string' || typeof entry.snapshot !== 'string' || typeof entry.revision !== 'string')) {
          throw new ToolError('VERSION_CONFLICT', 'نسخه پشتیبان ارتباط معتبر نیست.');
        }
        for (const entry of entries) {
          await databaseAccess(cloud, token, base, entry.database_id, true);
          const state = await readNativeDatabase({ cloud, token, workspaceId, databaseId: entry.database_id });
          try {
            if (state.revision !== entry.revision) throw new ToolError('VERSION_CONFLICT', 'ساختار یکی از پایگاه‌ها تغییر کرده است.');
            restoreNativeSimpleField(state, entry.field_id, entry.snapshot);
          } finally { state.doc.destroy(); }
        }
        for (const entry of entries) {
          attempted = true;
          await mutateNativeDatabase({ cloud, token, workspaceId, databaseId: entry.database_id }, entry.revision,
            (state) => restoreNativeSimpleField(state, entry.field_id, entry.snapshot));
          restored.push(entry.database_id);
        }
        await updateStoreOperation(store, args.operation_id, (storedOperation) => { storedOperation.rolledBack = true; });
        return { restored: true, database_ids: restored };
      } catch (error) {
        if (!attempted) {
          await updateStoreOperation(store, args.operation_id, (storedOperation) => { storedOperation.rolledBack = false; });
          throw error;
        }
        throw new ToolError('PARTIAL_FAILURE', 'بازیابی هر دو پایگاه تأیید نشد. ساختار پایگاه‌ها را بررسی کنید.', false,
          { operation_id: args.operation_id, confirmed_restored: restored, database_ids: [inverse.database_id, inverse.target_database_id] });
      }
    }
    if (['restore_field', 'restore_fields'].includes(op.result.inverse.operation)) {
      const inverse = op.result.inverse;
      try {
        await databaseAccess(cloud, token, base, inverse.database_id, true);
        if (inverse.target_database_id) await databaseAccess(cloud, token, base, inverse.target_database_id);
      } catch (error) {
        await updateStoreOperation(store, args.operation_id, (storedOperation) => { storedOperation.rolledBack = false; });
        throw error;
      }
      const revision = await mutateNativeDatabase({ cloud, token, workspaceId, databaseId: inverse.database_id },
        inverse.revision, (state) => {
          if (inverse.operation === 'restore_fields') {
            for (const entry of [...inverse.snapshot].reverse()) restoreNativeSimpleField(state, entry.field_id, entry.snapshot);
          } else restoreNativeSimpleField(state, inverse.field_id, inverse.snapshot);
        });
      await updateStoreOperation(store, args.operation_id, (storedOperation) => { storedOperation.rolledBack = true; });
      return { restored: true, database_id: inverse.database_id, field_id: inverse.field_id, revision };
    }
    const ids = op.result.inverse.page_ids ?? [op.result.inverse.page_id];
    const restored = [];
    try {
      for (const id of ids) {
        if (!isUuid(id)) throw new Error('Invalid stored page');
        await request(safePagePath(base, id) + '/restore-from-trash', 'POST');
        restored.push(id);
      }
    } catch {
      throw new ToolError('PARTIAL_FAILURE', 'نتیجه همه بازیابی‌ها تأیید نشد. وضعیت صفحات را بررسی کنید.', false, { confirmed_restored: restored });
    }
    await updateStoreOperation(store, args.operation_id, (storedOperation) => { storedOperation.rolledBack = true; });
    return { restored: true, page_ids: restored };
  }
  if (name === 'list_activity_logs') {
    const entries = await readStoreEntries(store, 'operations', { userId, workspaceId }, ['name', 'status', 'started', 'finished'],
      { orderBy: 'started', limit: args.limit ?? 50 });
    return entries.map(([id, op]) => ({ operation_id: id, operation: op.name, status: op.status, started: op.started, finished: op.finished ?? null }));
  }
  throw new ToolError('UNSUPPORTED_CAPABILITY', 'ابزار پشتیبانی نمی‌شود.');
}

// Reserve before calling Cloud. A crash or uncertain network result remains
// pending/unknown and must be reconciled before another attempt.
export async function runAudited(name, args, context, execute) {
  const spec = byName.get(name);
  if (!spec || spec.requiredScope === 'read') return { data: await execute(), operationId: null };
  validateSchema(spec.inputSchema, args);
  if ((rowDocumentNames.has(name) || rowTemplateNames.has(name)) && args.workspace_id && args.workspace_id !== context.workspaceId) {
    throw new ToolError('PERMISSION_DENIED', 'فضای کاری با اتصال فعلی مطابقت ندارد.');
  }
  const { store, userId, workspaceId } = context;
  const operationId = digest([userId, workspaceId, args.idempotency_key]);
  const fingerprint = digest([name, args]);
  const previous = await reserveStoreOperation(store, operationId, (existing) => {
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw new ToolError('VERSION_CONFLICT', 'کلید تکراری با درخواست دیگری استفاده شده است.');
      if (existing.status === 'complete') return { result: { result: existing.result } };
      if (!(['create_database_row', 'bulk_create_database_rows'].includes(name) &&
          existing.status === 'failed' && existing.error_details?.write_not_started === true)) {
        throw new ToolError('VERSION_CONFLICT', 'نتیجه عملیات قبلی نامشخص است؛ تاریخچه را بررسی کنید.', false,
          { operation_id: operationId, status: existing.status });
      }
    }
    const resourceRefs = Object.fromEntries(['database_id', 'target_database_id', 'page_id', 'view_id', 'row_id', 'parent_id']
      .filter((key) => isUuid(args[key])).map((key) => [key, args[key]]));
    return {
      operation: { userId, workspaceId, name, fingerprint, resourceRefs, status: 'pending', started: Date.now() },
      ...(existing ? { replace: true } : {}),
      result: null,
    };
  });
  if (previous) {
    // A prior success does not grant continued access after permissions change.
    const base = '/api/workspace/' + workspaceId;
    const { cloud, token } = context;
    const workspace = await workspaceInfo(cloud, token, workspaceId);
    if (['search_console_configure_sync', 'search_console_sync_now', 'search_console_set_sync_enabled'].includes(name)) {
      const jobs = await executeExtended('search_console_list_syncs', {}, context);
      const current = jobs.find((job) => job.id === previous.result?.id);
      if (!current) throw new ToolError('RESOURCE_NOT_FOUND', 'همگام‌سازی دیگر در دسترس نیست.');
      return { data: current, operationId, replayed: true };
    }
    if (['update_workspace_settings', 'invite_member', 'promote_guest_to_member', 'remove_workspace_member', 'update_member_role'].includes(name) &&
        !['Owner', 'owner', 1].includes(workspace.role)) {
      throw new ToolError('PERMISSION_DENIED', 'مجوز فعلی برای بازخوانی عملیات کافی نیست.');
    }
    if (['remove_workspace_member', 'delete_template', 'update_member_role'].includes(name) && !String(context.scope ?? '').split(/\s+/).includes('delete')) {
      throw new ToolError('PERMISSION_DENIED', 'مجوز حذف برای بازخوانی عملیات کافی نیست.');
    }
    if (['update_template', 'delete_template'].includes(name)) await assertPageWritable(cloud, token, base, args.template_id);
    if (name === 'resume_mcp_operation' || name === 'resume_operation') {
      const original = await readStoreEntry(store, 'operations', args.operation_id);
      if (!original || original.userId !== userId || original.workspaceId !== workspaceId) throw new ToolError('RESOURCE_NOT_FOUND', 'عملیات پیدا نشد.');
      if (previous.result.database_id) await databaseAccess(cloud, token, base, previous.result.database_id, true);
      if (previous.result.view_id) await assertPageWritable(cloud, token, base, previous.result.view_id);
      if (previous.result.target_database_id) await databaseAccess(cloud, token, base, previous.result.target_database_id, true);
    }
    if (['create_space', 'update_space'].includes(name)) await assertPageWritable(cloud, token, base, previous.result.space.view_id);
    if (name === 'set_space_permissions') {
      const current = await cloud(base + '/spaces/' + args.space_id + '/permission', token);
      if (current?.can_manage_space !== true) throw new ToolError('PERMISSION_DENIED', 'مجوز مدیریت فضا تأیید نشد.');
    }
    if (name === 'duplicate_page') await assertPageWritable(cloud, token, base, args.page_id);
    if (name === 'reorder_pages') for (const id of args.page_ids) await assertPageWritable(cloud, token, base, id);
    if (name === 'reorder_database_views') {
      await assertPageWritable(cloud, token, base, args.parent_id);
      for (const id of args.view_ids) await assertPageWritable(cloud, token, base, id);
    }
    if (args.database_id) await databaseAccess(cloud, token, base, args.database_id, !isPrintTemplateTool(name));
    if (['set_database_icon', 'set_database_icon_color'].includes(name)) {
      const current = await databaseIconPage(cloud, token, base, args.database_id, true);
      if (current.view_id !== previous.result.page_id) throw new ToolError('VERSION_CONFLICT', 'صفحه اصلی پایگاه تغییر کرده است.');
    }
    if (rowDocumentNames.has(name) || ['apply_database_row_template', 'convert_row_fields_to_blocks', 'bulk_convert_row_fields_to_blocks'].includes(name)) {
      const rowIds = name === 'batch_update_row_documents' ? previous.result.results.filter((r) => r.success).map((r) => r.row_id)
        : name === 'bulk_convert_row_fields_to_blocks' ? previous.result.rows.map((r) => r.row_id ?? r.rowId)
        : args.row_ids ?? [args.row_id];
      for (const rowId of rowIds) {
        const info = await resolveRowDocument(context, args.database_id, rowId, databaseAccess, listDatabases, true);
        if (info.exists) {
          const state = await readNativeDocument({ ...info.native, write: true });
          state.doc.destroy();
        }
      }
    }
    if (['add_row_relation', 'remove_row_relation'].includes(name)) {
      await executeExtended('get_relation_schema', { database_id: args.database_id, field_id: args.field_id }, context);
    }
    if (['add_row_relation', 'remove_row_relation', 'move_database_row', 'assign_task'].includes(name)) {
      const row = await readNativeRow({ cloud, token, workspaceId, databaseId: args.database_id, rowId: args.row_id, write: true });
      row.doc.destroy();
    }
    if (name === 'duplicate_database_row') {
      for (const id of [args.row_id, previous.result.row_id]) {
        const row = await readNativeRow({ cloud, token, workspaceId, databaseId: args.database_id, rowId: id });
        row.doc.destroy();
      }
    }
    if (['create_task', 'create_milestone'].includes(name)) await databaseAccess(cloud, token, base, args.project_database_id);
    if (name === 'create_key_result') await databaseAccess(cloud, token, base, args.goal_database_id);
    if (name === 'apply_project_plan') {
      await databaseAccess(cloud, token, base, previous.result.project_database_id, true);
      await databaseAccess(cloud, token, base, previous.result.task_database_id, true);
    }
    if (name === 'bulk_link_rows') {
      await databaseAccess(cloud, token, base, previous.result.database_id, true);
      for (const id of previous.result.row_ids) {
        const row = await readNativeRow({ cloud, token, workspaceId, databaseId: previous.result.database_id, rowId: id, write: true });
        row.doc.destroy();
      }
    }
    if (name === 'create_relation_field' && args.two_way) await databaseAccess(cloud, token, base, args.target_database_id, true);
    if (args.automation_id) {
      const rule = await automationFromStore(context, args.automation_id, true);
      await databaseAccess(cloud, token, base, rule.database_id, true);
      if (name === 'delete_automation' && !String(context.scope ?? '').split(/\s+/).includes('delete')) {
        throw new ToolError('PERMISSION_DENIED', 'مجوز حذف لازم است.');
      }
    }
    if (args.button_id) {
      const rule = await automationFromStore(context, args.button_id, true);
      if (rule.kind !== 'button') throw new ToolError('RESOURCE_NOT_FOUND', 'دکمه پیدا نشد.');
      await databaseAccess(cloud, token, base, rule.database_id, true);
      if (name === 'delete_button' && !String(context.scope ?? '').split(/\s+/).includes('delete')) {
        throw new ToolError('PERMISSION_DENIED', 'مجوز حذف لازم است.');
      }
    }
    const sharing = ['share_page', 'revoke_page_access', 'share_page_with_group', 'revoke_page_group_access'].includes(name);
    const commenting = ['create_inline_comment', 'reply_inline_comment', 'resolve_inline_comment', 'delete_inline_comment'].includes(name);
    if (sharing) await pageAccessDetails(context, args.page_id, true);
    if (commenting) await commentAccess(context, args.page_id, true);
    const page = sharing || commenting ? null : args.parent_id ?? args.page_id ?? args.view_id;
    if (page) await assertPageWritable(cloud, token, base, page);
    const inverse = previous.result?.inverse;
    if (previous.result?.database_id && ['apply_changes', 'delete_select_option', 'restore_database_version'].includes(name)) {
      await databaseAccess(cloud, token, base, previous.result.database_id, true);
    }
    if (inverse?.database_id) await databaseAccess(cloud, token, base, inverse.database_id, true);
    if (inverse?.operation === 'restore_cross_fields') await databaseAccess(cloud, token, base, inverse.target_database_id, true);
    if (previous.result?.page_id && ['apply_changes', 'delete_block', 'replace_document_content', 'restore_page_version', 'delete_attachment'].includes(name)) {
      await assertPageWritable(cloud, token, base, previous.result.page_id);
    }
    // Deleted pages cannot be checked with the normal page permission endpoint.
    // Keep their stored metadata private until they are restored.
    if (inverse?.page_ids || name === 'rollback_changes') {
      throw new ToolError('VERSION_CONFLICT', 'عملیات قبلاً انجام شده است؛ وضعیت را در تاریخچه بررسی کنید.', false, { operation_id: operationId });
    }
    return { data: previous.result, operationId, replayed: true };
  }
  try {
    const result = await execute();
    await updateStoreOperation(store, operationId, (operation) => {
      Object.assign(operation, { status: 'complete', result, finished: Date.now() });
      delete operation.pairedFieldRecovery;
    });
    return { data: result, operationId };
  } catch (error) {
    const rowCreation = ['create_database_row', 'bulk_create_database_rows'].includes(name);
    const permissionDenied = error instanceof ToolError ? error.code === 'PERMISSION_DENIED' : error?.status === 403;
    const safeDenial = rowCreation && rowPreflightErrors.has(error) && permissionDenied;
    const knownFailure = error instanceof ToolError &&
      ['VALIDATION_ERROR', 'PERMISSION_DENIED', 'RESOURCE_NOT_FOUND', 'UNSUPPORTED_CAPABILITY'].includes(error.code);
    const code = error instanceof ToolError ? error.code : safeDenial ? 'PERMISSION_DENIED' : undefined;
    const details = error instanceof ToolError ? error.details : error?.diagnostics;
    await updateStoreOperation(store, operationId, (operation) => Object.assign(operation, {
      status: safeDenial || knownFailure && (!rowCreation || rowPreflightErrors.has(error)) ? 'failed' : 'unknown',
      ...(code ? { error_code: code } : {}),
      ...(details || safeDenial ? { error_details: { ...details, ...(safeDenial ? { write_not_started: true } : {}) } } : {}),
      finished: Date.now(),
    }));
    if (error instanceof ToolError) {
      error.details = { ...error.details, operation_id: operationId };
    } else if (error?.diagnostics) {
      error.diagnostics = { ...error.diagnostics, operation_id: operationId };
    }
    throw error;
  }
}

export function extendedSpec(name) { return byName.get(name); }
