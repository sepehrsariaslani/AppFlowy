export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Cells = Record<string, Json>;
/** One item in the input array for each managed webhook invocation. */
export interface WebhookEvent {
  deliveryId: string;
  method: 'GET' | 'HEAD' | 'POST';
  headers: Record<string, string>;
  body: { [key: string]: Json };
  rawBody: string;
}
export interface WebhookVerificationRequest {
  method: 'GET' | 'HEAD' | 'POST';
  url: string;
  query: Record<string,string>;
  headers: Record<string,string>;
  rawBody: string;
}
export interface WebhookVerificationContext { secrets: Record<string,string> }
export interface WebhookVerificationResponse {
  status: number;
  body?: string;
  contentType?: 'application/json' | 'text/plain';
  deliver?: boolean;
}
export interface Query { limit?: number; cursor?: string; search?: string;
  filters?: { operator: 'and' | 'or'; conditions: { field_id: string; operator: string; value?: Json }[] };
  sorts?: { field_id: string; direction: 'asc' | 'desc' }[]; include_relations?: boolean }
export interface WorkerContext {
  placement: 'block' | 'view' | 'page' | 'row';
  target: { type: 'page' | 'database'; id: string };
  viewer: { id: string };
  readOnly?: boolean;
}
export interface WorkerTheme { bg?: string; text?: string; border?: string; dark: boolean; contrast?:'standard'|'high' }
export function getContext(): WorkerContext | null;
export function getTheme(): WorkerTheme | null;
export interface DatabaseRow { id: string; cells: Cells; revision?: string; relations?: Record<string,string[]> }
export interface DatabaseQueryResult { rows: DatabaseRow[]; has_more: boolean; total: number; next_cursor: string | null }
export interface KeyedDatabase {
  query(options?: Query): Promise<DatabaseQueryResult>;
  queryAll(options?: Query, maxPages?: number): Promise<DatabaseQueryResult>;
  get(rowId: string, options?: { include_relations?: boolean }): Promise<DatabaseRow>;
  create(cells: Cells, requestId?: string): Promise<{ row_id: string }>;
  update(rowId: string, cells: Cells, revision: string): Promise<unknown>;
  subscribe(options: Query, listener: (result: DatabaseQueryResult) => void,
    onError?: (error: Error) => void): () => void;
}
export interface DatabasePage {
  get(options?: { include_relations?: boolean }): Promise<DatabaseRow>;
  content(): Promise<PageContent>;
  subscribeContent(listener:(content:PageContent)=>void,onError?:(error:Error)=>void):()=>void;
  appendText(text:string,revision:string,requestId:string): Promise<{document_id:string;revision:string}>;
  updateBlock(blockId:string,text:string,revision:string): Promise<{document_id:string;revision:string}>;
}
export const databases: {
  schema(binding: string): Promise<{ id: string; fields: { id: string; name: string; field_type: string }[]; properties: Record<string,string> }>;
  byKey(binding: string): Promise<KeyedDatabase>;
  subscribe(binding: string, options: Query, listener: (result: DatabaseQueryResult) => void, onError?: (error: Error) => void): () => void;
  query(binding: string, options?: Query): Promise<DatabaseQueryResult>;
  queryAll(binding: string, options?: Query, maxPages?: number): Promise<DatabaseQueryResult>;
  get(binding: string, rowId: string, options?: { include_relations?: boolean }): Promise<DatabaseRow>;
  page(binding:string,rowId:string): DatabasePage;
  create(binding: string, cells: Cells, requestId?: string): Promise<{ row_id: string }>;
  update(binding: string, rowId: string, cells: Cells, revision: string): Promise<unknown>;
};
export type PageSnapshot = { id: string; name: string; icon: Json };
export type PageDetails = PageSnapshot & { cover: Json; revision: string };
export type PageMetadataChanges = {
  icon?: {type:'emoji';value:string} | {type:'image';url:string} | {type:'icon';value:string;color?:string} | null;
  cover?: {type:'image';url:string;position?:number} | null;
};
export type PageContent = { blocks: { id: string; parent_id: string; type: string; text: string; data: Json }[];
  revision: string; truncated: boolean };
export type PageBlockType = 'paragraph'|'heading'|'quote'|'todo_list'|'bulleted_list'|'numbered_list'|'code'|'divider'|'toggle_list'|'callout'|'math_equation'|'table';
export type PageTextRun = { text:string; attributes?:{bold?:true;italic?:true;underline?:true;strikethrough?:true;code?:true;href?:string;font_color?:string} };
export type PageBlockInput = { type:PageBlockType; text?:string; level?:1|2|3; checked?:boolean; formula?:string;
  runs?:PageTextRun[]; rows?:string[][]; header_row?:boolean; header_column?:boolean };
export type PageBlockChanges = { text?:string; level?:1|2|3; checked?:boolean; runs?:PageTextRun[] };
export type PageBlockInsertOptions = { revision:string; requestId:string; afterBlockId?:string; parentBlockId?:string };
export interface PageReference {
  get(): Promise<PageDetails>;
  content(): Promise<PageContent>;
  subscribe(listener: (page: PageDetails) => void, onError?: (error: Error) => void): () => void;
  subscribeContent(listener: (content: PageContent) => void, onError?: (error: Error) => void): () => void;
  rename(title: string): Promise<unknown>;
  updateBlock(blockId: string, changes: string|PageBlockChanges, revision: string): Promise<unknown>;
  appendBlocks(blocks:PageBlockInput[],revision:string,requestId:string):Promise<{block_ids:string[]}>;
  insertBlocks(blocks:PageBlockInput[],options:PageBlockInsertOptions):Promise<{block_ids:string[]}>;
  createChild(title: string, requestId: string): Promise<PageSnapshot>;
  updateMetadata(changes: PageMetadataChanges, revision: string): Promise<PageDetails>;
  archive(): Promise<{ id: string; archived: true }>;
  restore(): Promise<{ id: string; archived: false }>;
}
export const pages: {
  byId(binding: string, pageId: string): PageReference;
  get(binding: string): Promise<PageDetails>;
  content(binding: string): Promise<PageContent>;
  subscribe(binding: string, listener: (page: PageDetails) => void, onError?: (error: Error) => void): () => void;
  subscribeContent(binding: string, listener: (content: PageContent) => void, onError?: (error: Error) => void): () => void;
  createChild(binding: string, title: string, requestId: string): Promise<PageSnapshot>;
  updateMetadata(binding: string, changes: PageMetadataChanges, revision: string): Promise<PageDetails>;
  archive(binding: string): Promise<{ id: string; archived: true }>;
  restore(binding: string): Promise<{ id: string; archived: false }>;
  rename(binding: string, title: string): Promise<unknown>;
  updateBlock(binding: string, blockId: string, changes: string|PageBlockChanges, revision: string): Promise<unknown>;
  appendBlocks(binding:string,blocks:PageBlockInput[],revision:string,requestId:string):Promise<{block_ids:string[]}>;
  insertBlocks(binding:string,blocks:PageBlockInput[],options:PageBlockInsertOptions):Promise<{block_ids:string[]}>;
};
export const rows: {
  current(): Promise<DatabaseRow>;
  update(cells: Cells, revision: string): Promise<unknown>;
};
export const navigation: {
  openPage(binding: string): Promise<void>;
  openDatabase(binding: string): Promise<void>;
  openRow(binding: string, rowId: string): Promise<void>;
  openExternalUrl(url:string): Promise<{status:'success'} | {status:'error';error:{code:string}}>;
};
export interface WorkerUser { id:string; name:string|null; avatarUrl:string|null; email?:string|null }
export const users: {
  viewer(options?:{includeEmail?:boolean}): Promise<WorkerUser>;
  get(userId:string,options?:{includeEmail?:boolean}): Promise<WorkerUser>;
  avatar(userId:string): Promise<string|null>;
  list(options?:{limit?:number;cursor?:string;includeEmail?:boolean}): Promise<{
    users:WorkerUser[];nextCursor:string|null;hasMore:boolean;
  }>;
};
export const state: {
  get(key: string): Promise<{ value: Json; revision: number } | null>;
  set(key: string, value: Json, revision: number): Promise<{ revision: number }>;
};
export const secrets: { get(name: string): Promise<string> };
export const http: { fetch(url: string, options?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<{ status: number; body: string }> };
export const pacer: { status(name: string): Promise<{ retryAfterMs: number }>; wait(name: string): Promise<void> };
export function log(...values: Json[]): Promise<void>;
export type SyncMetadata = {
  icon?: ReturnType<typeof Builder.emojiIcon> | ReturnType<typeof Builder.imageIcon> | ReturnType<typeof Builder.catalogIcon> | null;
  cover?: ReturnType<typeof Builder.imageCover> | null;
};
export type SyncChange =
  | ({ type:'upsert'; key:string; properties:Cells; pageContentMarkdown?:string; upstreamUpdatedAt?:string } & SyncMetadata)
  | { type:'delete'; key:string; upstreamUpdatedAt?:string };
export type SyncPage = { changes:SyncChange[]; hasMore:boolean; nextState?:Json };
export const sync: {
  state: typeof state; databases: typeof databases;
  reconcile(binding: string, records: ({ key: string; cells: Cells } & SyncMetadata)[], mode?: 'incremental' | 'replace'): Promise<{ created: number; updated: number; removed: number }>;
};
export const Builder: {
  title(value:string):string; richText(value:string):string; text(value:string):string;
  url(value:string):string; email(value:string):string; phoneNumber(value:string):string;
  select(value:string):string; status(value:string):string; multiSelect(...values:string[]):string[];
  number(value:number):number; checkbox(value:boolean):boolean; date(value:string):string; dateTime(value:string):string;
  dateRange(start:string,end:string):{start:string;end:string;include_time:false};
  dateTimeRange(start:string,end:string):{start:string;end:string;include_time:true};
  people(...emails:string[]):{type:'people';emails:string[]}; relation(primaryKey:string):string;
  emojiIcon(value: string): { type: 'emoji'; value: string };
  imageIcon(url: string): { type:'image'; url:string };
  catalogIcon(value: string, color?: string): { type:'icon'; value:string; color?:string };
  imageCover(url: string, position?: number): { type: 'image'; url: string; position?: number };
};

export const oauth: { fetch(provider: string, url: string, options?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<{ status: number; body: string }> };
