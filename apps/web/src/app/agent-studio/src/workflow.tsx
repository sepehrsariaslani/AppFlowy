import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Selector } from '@astryxdesign/core/Selector';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Labels } from './labels';
import { rpc } from './rpc';
import type { Agent, Run } from './types';
import { ApprovalFields } from './upstream/action-card';

type Kind = 'start'|'agent'|'condition'|'transform'|'wait'|'output';
type Port = 'next'|'yes'|'no';
type Node = {id:string; kind:Kind; x:number; y:number; label:string; agentId?:string; prompt?:string; contains?:string; minutes?:number};
type Edge = {from:string; to:string; port:Port};
type Graph = {name:string; interval:number; scheduleInput:string; nodes:Node[]; edges:Edge[]};
type Workflow = {id:string; version:number; data:Graph; nextRunAt?:string; scheduleError?:string; hookEnabled?:boolean};
type Step = {status:'done'|'skipped'|'waiting'|'sleeping'; value?:string; runId?:string; until?:string; childStatus?:string; pending?:Run['pending']};
type WorkflowRun = {id:string; workflowId:string; status:string; input:string; result?:string; states?:Record<string,Step>};
const uid=()=>crypto.randomUUID();
const clamp=(n:number)=>Math.max(0,Math.min(3000,Math.round(n)));
const kindLabel=(kind:Kind,l:Labels)=>({start:l.startNode,agent:l.agents,condition:l.condition,transform:l.transform,wait:l.waitNode,output:l.output})[kind];
const nodeName=(n:Node,l:Labels,agents:Agent[])=>n.label || (n.kind==='agent' ? agents.find(a=>a.id===n.agentId)?.data.name : '') || kindLabel(n.kind,l);
function makeNode(kind:Kind,x:number,y:number,agents:Agent[]):Node {
  return {id:uid(),kind,x:clamp(x),y:clamp(y),label:'',
    ...(kind==='agent' ? {agentId:agents[0]?.id ?? '',prompt:'{previous}'} : {}),
    ...(kind==='condition' ? {contains:''} : {}),...(kind==='transform' ? {prompt:'{previous}'} : {}),
    ...(kind==='wait' ? {minutes:1} : {})};
}
function blank(agents:Agent[]):Graph {
  const nodes=[makeNode('start',24,100,agents),makeNode('agent',280,100,agents),makeNode('output',536,100,agents)];
  return {name:'',interval:0,scheduleInput:'',nodes,edges:[
    {from:nodes[0].id,to:nodes[1].id,port:'next'},{from:nodes[1].id,to:nodes[2].id,port:'next'}]};
}
function valid(g:Graph):boolean {
  const {nodes,edges}=g;
  if (!g.name.trim() || nodes.length<2 || nodes.length>16 || edges.length>32 ||
      nodes.filter(n=>n.kind==='start').length!==1 || !nodes.some(n=>n.kind==='output') ||
      (g.interval!==0 && !g.scheduleInput.trim())) return false;
  const byId=new Map(nodes.map(n=>[n.id,n]));
  if (byId.size!==nodes.length || new Set(edges.map(e=>[e.from,e.to,e.port].join(':'))).size!==edges.length) return false;
  if (edges.some(e=>!byId.has(e.from) || !byId.has(e.to) || e.from===e.to || byId.get(e.to)?.kind==='start' ||
      (byId.get(e.from)?.kind==='condition' ? !['yes','no'].includes(e.port) : e.port!=='next') || byId.get(e.from)?.kind==='output')) return false;
  for (const n of nodes) {
    const out=edges.filter(e=>e.from===n.id);
    if (n.kind!=='start' && !edges.some(e=>e.to===n.id)) return false;
    if (n.kind==='condition' && (!n.contains?.trim() || out.filter(e=>e.port==='yes').length!==1 || out.filter(e=>e.port==='no').length!==1)) return false;
    if (n.kind!=='condition' && n.kind!=='output' && !out.length) return false;
    if (n.kind==='agent' && (!n.agentId || !n.prompt?.trim())) return false;
    if (n.kind==='transform' && !n.prompt?.trim()) return false;
    if (n.kind==='wait' && (!Number.isInteger(n.minutes) || (n.minutes ?? 0)<1 || (n.minutes ?? 0)>60)) return false;
  }
  const remaining=new Set(nodes.map(n=>n.id));
  while (remaining.size) {
    const ready=nodes.filter(n=>remaining.has(n.id) && !edges.some(e=>e.to===n.id && remaining.has(e.from)));
    if (!ready.length) return false;
    ready.forEach(n=>remaining.delete(n.id));
  }
  return true;
}

// Import only the graph format; schedules and credentials are never imported.
function imported(value:unknown):Graph {
  if (!value || typeof value!=='object') throw new Error();
  const file=value as {format?:unknown;version?:unknown;data?:Partial<Graph>};
  if (file.format!=='hambaft-agent-workflow' || file.version!==1 || !file.data) throw new Error();
  const d=file.data, id=(v:unknown)=>typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
  const str=(v:unknown,max:number)=>{ if (typeof v!=='string' || v.length>max) throw new Error(); return v; };
  if (!Array.isArray(d.nodes) || d.nodes.length>16 || !Array.isArray(d.edges) || d.edges.length>32) throw new Error();
  const nodes=d.nodes.map(n=>{
    if (!n || !id(n.id) || !['start','agent','condition','transform','wait','output'].includes(n.kind) ||
        !Number.isInteger(n.x) || !Number.isInteger(n.y) || n.x<0 || n.y<0 || n.x>3000 || n.y>3000) throw new Error();
    if (n.kind==='agent' && !id(n.agentId)) throw new Error();
    return {id:n.id,kind:n.kind,x:n.x,y:n.y,label:str(n.label ?? '',100),
      ...(n.kind==='agent' ? {agentId:n.agentId,prompt:str(n.prompt,4000)} : {}),
      ...(n.kind==='condition' ? {contains:str(n.contains,500)} : {}),
      ...(n.kind==='transform' ? {prompt:str(n.prompt,4000)} : {}),...(n.kind==='wait' ? {minutes:n.minutes} : {})};
  });
  const edges=d.edges.map(e=>{
    if (!e || !id(e.from) || !id(e.to) || !['next','yes','no'].includes(e.port)) throw new Error();
    return {from:e.from,to:e.to,port:e.port};
  });
  const graph={name:str(d.name,160),interval:0,scheduleInput:'',nodes,edges};
  if (!valid(graph)) throw new Error();
  return graph;
}
function download(data:Graph) {
  const blob=new Blob([JSON.stringify({format:'hambaft-agent-workflow',version:1,data},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob), a=document.createElement('a');
  a.href=url; a.download=(data.name.replace(/[^\p{L}\p{N}_-]+/gu,'-').slice(0,80) || 'workflow')+'.json';
  a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function Workflows({agents,l}:{agents:Agent[];l:Labels}) {
  const [items,setItems]=useState<Workflow[]>([]);
  const [selected,setSelected]=useState<Workflow|'new'|null>(null);
  const [revision,setRevision]=useState(0);
  const [error,setError]=useState('');
  const file=useRef<HTMLInputElement>(null);
  const [importedDraft,setImportedDraft]=useState<Graph>();
  useEffect(()=>{
    let live=true;
    void rpc<Workflow[]>('workflowList').then(v=>{if(live)setItems(v);}).catch(()=>{if(live)setError(l.error);});
    return ()=>{live=false;};
  },[revision,l.error]);
  const reload=()=>setRevision(n=>n+1);
  const select=(v:Workflow|'new'|null)=>{setSelected(v);setError('');if(v!=='new')setImportedDraft(undefined);};
  if (selected) return <WorkflowEditor key={selected==='new' ? 'new' : selected.id+':'+selected.version}
    item={selected==='new' ? undefined : selected} initial={importedDraft} agents={agents} l={l}
    onBack={()=>{select(null);reload();}} onSaved={item=>{select(item);reload();}}
    onDuplicate={data=>{setImportedDraft({...structuredClone(data),interval:0,scheduleInput:''});setSelected('new');}} />;
  return <div className="studio-stack">
    <div className="studio-row"><Heading level={2}>{l.workflows}</Heading>
      <Button label={l.newWorkflow} variant="primary" onClick={()=>select('new')} />
      <Button label={l.importWorkflow} variant="secondary" onClick={()=>file.current?.click()} />
      <input ref={file} type="file" accept="application/json,.json" hidden aria-label={l.importWorkflow} onChange={event=>{
        const f=event.target.files?.[0]; event.target.value=''; if (!f) return;
        if (f.size>65536) {setError(l.workflowImportError);return;}
        void f.text().then(text=>{setImportedDraft(imported(JSON.parse(text)));select('new');}).catch(()=>setError(l.workflowImportError));
      }} />
    </div>
    {error && <Banner title={error} status="error" />}
    {!items.length && <p className="empty">{l.empty}</p>}
    {items.map(item=><Card key={item.id}><div className="studio-row"><strong dir="auto">{item.data.name}</strong>
      <Button label={l.edit} variant="secondary" onClick={()=>select(item)} /></div></Card>)}
  </div>;
}

function WorkflowEditor({item,initial,agents,l,onBack,onSaved,onDuplicate}:{item?:Workflow;initial?:Graph;agents:Agent[];l:Labels;
  onBack:()=>void;onSaved:(v:Workflow)=>void;onDuplicate:(v:Graph)=>void}) {
  const [draft,setDraft]=useState<Graph>(()=>structuredClone(item?.data ?? initial ?? blank(agents)));
  const [selected,setSelected]=useState(draft.nodes[0]?.id ?? '');
  const [target,setTarget]=useState('');
  const [port,setPort]=useState<Port>('next');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [hookEnabled,setHookEnabled]=useState(Boolean(item?.hookEnabled));
  const [hookToken,setHookToken]=useState('');
  const node=draft.nodes.find(n=>n.id===selected);
  const dirty=!item || JSON.stringify(draft)!==JSON.stringify(item.data);
  const drag=useRef<{id:string;px:number;py:number;x:number;y:number}|null>(null);
  const changeNode=(id:string,patch:Partial<Node>)=>setDraft(d=>({...d,nodes:d.nodes.map(n=>n.id===id ? {...n,...patch} : n)}));
  const choose=(id:string)=>{setSelected(id);setTarget('');setPort(draft.nodes.find(n=>n.id===id)?.kind==='condition' ? 'yes' : 'next');};
  const add=(kind:Kind)=>{
    if (draft.nodes.length>=16) return;
    const n=makeNode(kind,(node?.x ?? 0)+220,(node?.y ?? 0)+100,agents);
    setDraft(d=>({...d,nodes:[...d.nodes,n]}));setSelected(n.id);setTarget('');setPort(kind==='condition' ? 'yes' : 'next');
  };
  const remove=()=>{
    if (!node || node.kind==='start') return;
    setDraft(d=>({...d,nodes:d.nodes.filter(n=>n.id!==node.id),edges:d.edges.filter(e=>e.from!==node.id && e.to!==node.id)}));
    choose(draft.nodes.find(n=>n.kind==='start')?.id ?? '');
  };
  const save=()=>{
    if (!valid(draft)) {setError(l.workflowInvalid);return;}
    setBusy(true);setError('');
    void rpc<Workflow>('workflowSave',{id:item?.id,version:item?.version,data:draft}).then(onSaved)
      .catch(()=>setError(l.error)).finally(()=>setBusy(false));
  };
  const width=Math.max(760,...draft.nodes.map(n=>n.x+220)), height=Math.max(340,...draft.nodes.map(n=>n.y+110));
  const keyMove=(event:KeyboardEvent<HTMLButtonElement>,n:Node)=>{
    const delta=event.shiftKey ? 20 : 5;
    const moves:Record<string,[number,number]>={ArrowLeft:[-delta,0],ArrowRight:[delta,0],ArrowUp:[0,-delta],ArrowDown:[0,delta]};
    const move=moves[event.key]; if (!move) return;
    event.preventDefault();choose(n.id);changeNode(n.id,{x:clamp(n.x+move[0]),y:clamp(n.y+move[1])});
  };
  const pointerDown=(event:PointerEvent<HTMLButtonElement>,n:Node)=>{
    if (event.button!==0) return;
    choose(n.id);drag.current={id:n.id,px:event.clientX,py:event.clientY,x:n.x,y:n.y};
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const pointerMove=(event:PointerEvent<HTMLButtonElement>)=>{
    const d=drag.current;if (!d) return;
    changeNode(d.id,{x:clamp(d.x+event.clientX-d.px),y:clamp(d.y+event.clientY-d.py)});
  };
  const outgoing=draft.edges.filter(e=>e.from===selected);
  return <div className="studio-stack">
    <div className="studio-row"><Button label={l.back} variant="ghost" onClick={onBack} />
      <Button label={l.save} variant="primary" isDisabled={busy} onClick={save} />
      <Button label={l.exportWorkflow} variant="secondary" onClick={()=>download(draft)} />
      {item && <><Button label={l.duplicateWorkflow} variant="ghost" onClick={()=>onDuplicate(draft)} />
        <Button label={l.remove} variant="destructive" isDisabled={busy} onClick={()=>{
          if (!window.confirm(l.confirmRemove)) return;
          setBusy(true);void rpc('workflowDelete',{id:item.id}).then(onBack).catch(()=>setError(l.error)).finally(()=>setBusy(false));
        }} /></>}
    </div>
    {error && <Banner title={error} status="error" />}
    <TextInput label={l.name} value={draft.name} onChange={name=>setDraft(d=>({...d,name}))} />
    <Heading level={2}>{l.workflowCanvas}</Heading><p className="muted">{l.canvasHelp}</p>
    <div className="studio-row">
      <Button label={l.addAgent} variant="secondary" isDisabled={draft.nodes.length>=16} onClick={()=>add('agent')} />
      <Button label={l.addCondition} variant="secondary" isDisabled={draft.nodes.length>=16} onClick={()=>add('condition')} />
      <Button label={l.addTransform} variant="secondary" isDisabled={draft.nodes.length>=16} onClick={()=>add('transform')} />
      <Button label={l.addWait} variant="secondary" isDisabled={draft.nodes.length>=16} onClick={()=>add('wait')} />
      <Button label={l.addOutput} variant="secondary" isDisabled={draft.nodes.length>=16} onClick={()=>add('output')} />
    </div>
    <div className="workflow-viewport" dir="ltr" aria-label={l.workflowCanvas}>
      <div className="workflow-plane" style={{width,height}}>
        <svg width={width} height={height} aria-hidden="true" className="workflow-lines">
          <defs><marker id="workflow-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0 0 L8 4 L0 8 Z" fill="var(--color-text-secondary)" /></marker></defs>
          {draft.edges.map((e,i)=>{
            const a=draft.nodes.find(n=>n.id===e.from), b=draft.nodes.find(n=>n.id===e.to); if (!a || !b) return null;
            const x1=a.x+180,y1=a.y+36,x2=b.x,y2=b.y+36, bend=Math.max(42,Math.abs(x2-x1)/2);
            return <g key={i}><path d={`M${x1} ${y1} C${x1+bend} ${y1},${x2-bend} ${y2},${x2} ${y2}`}
              fill="none" stroke="var(--color-text-secondary)" strokeWidth="1.5" markerEnd="url(#workflow-arrow)" />
              {e.port!=='next' && <text x={(x1+x2)/2} y={(y1+y2)/2-5} fill="var(--color-text-secondary)">{l[e.port]}</text>}</g>;
          })}
        </svg>
        {draft.nodes.map(n=><button key={n.id} type="button" className="workflow-node" style={{left:n.x,top:n.y}}
          aria-pressed={selected===n.id} onClick={()=>choose(n.id)} onPointerDown={e=>pointerDown(e,n)} onPointerMove={pointerMove}
          onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onKeyDown={e=>keyMove(e,n)}>
          <small>{kindLabel(n.kind,l)}</small><strong dir="auto">{nodeName(n,l,agents)}</strong>
        </button>)}
      </div>
    </div>
    {node && <Card><div className="studio-stack">
      <Heading level={3}>{nodeName(node,l,agents)}</Heading>
      <TextInput label={l.nodeLabel} value={node.label} onChange={label=>changeNode(node.id,{label})} />
      {node.kind==='agent' && <><Selector label={l.selectAgent} value={node.agentId ?? ''} placeholder={l.selectAgent}
        emptyText={l.empty} emptySearchText={l.empty} options={agents.map(a=>({value:a.id,label:a.data.name}))}
        onChange={agentId=>changeNode(node.id,{agentId:agentId ?? ''})} />
        <TextArea label={l.nodePrompt} value={node.prompt ?? ''} onChange={prompt=>changeNode(node.id,{prompt})} />
        <p className="muted">{l.templateHelp}</p></>}
      {node.kind==='condition' && <TextInput label={l.contains} value={node.contains ?? ''} onChange={contains=>changeNode(node.id,{contains})} />}
      {node.kind==='transform' && <><TextArea label={l.textTemplate} value={node.prompt ?? ''} onChange={prompt=>changeNode(node.id,{prompt})} />
        <p className="muted">{l.templateHelp}</p></>}
      {node.kind==='wait' && <><NumberInput label={l.waitMinutes} value={node.minutes ?? 1} min={1} max={60} isIntegerOnly
        onChange={minutes=>changeNode(node.id,{minutes})} /><p className="muted">{l.waitHelp}</p></>}
      {node.kind!=='output' && <><strong>{l.outgoing}</strong>
        {outgoing.map(e=><div className="studio-row" key={[e.from,e.to,e.port].join(':')}>
          <span dir="auto">{l[e.port]} · {nodeName(draft.nodes.find(n=>n.id===e.to)!,l,agents)}</span>
          <Button label={l.deleteEdge} variant="ghost" onClick={()=>setDraft(d=>({...d,edges:d.edges.filter(x=>x!==e)}))} />
        </div>)}
        {node.kind==='condition' && <Selector label={l.next} value={port} onChange={v=>{if(v==='yes'||v==='no')setPort(v);}}
          options={[{value:'yes',label:l.yes},{value:'no',label:l.no}]} />}
        <Selector label={l.connectTo} value={target} placeholder={l.select} emptyText={l.empty} emptySearchText={l.empty}
          onChange={v=>setTarget(v ?? '')} options={draft.nodes.filter(n=>n.id!==node.id && n.kind!=='start')
            .map(n=>({value:n.id,label:nodeName(n,l,agents)}))} />
        <Button label={l.connect} variant="secondary" isDisabled={!target || draft.edges.length>=32} onClick={()=>{
          const p=node.kind==='condition' ? port : 'next';
          if (draft.edges.some(e=>e.from===node.id && (e.to===target && e.port===p || node.kind==='condition' && e.port===p))) {
            setError(l.workflowInvalid);return;
          }
          setDraft(d=>({...d,edges:[...d.edges,{from:node.id,to:target,port:p}]}));setTarget('');setError('');
        }} />
      </>}
      {node.kind!=='start' && <Button label={l.deleteNode} variant="destructive" onClick={remove} />}
    </div></Card>}
    <Card><div className="studio-stack">
      <Selector label={l.schedule} value={String(draft.interval)} onChange={v=>setDraft(d=>({...d,interval:Number(v ?? 0)}))}
        options={[{value:'0',label:l.scheduleOff},{value:'15',label:l.every15},{value:'60',label:l.every60},{value:'1440',label:l.everyDay}]} />
      {!!draft.interval && <><TextArea label={l.scheduleInput} value={draft.scheduleInput} onChange={scheduleInput=>setDraft(d=>({...d,scheduleInput}))} />
        <p className="muted">{l.scheduleHelp}</p></>}
      {item?.nextRunAt && <p>{l.nextRun} · {new Intl.DateTimeFormat(document.documentElement.lang || 'fa',
        {dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(item.nextRunAt))}</p>}
      {item?.scheduleError && <Banner title={l.scheduleWarning} status="warning" />}
    </div></Card>
    {item && <Card><div className="studio-stack">
      <Heading level={2}>{l.webhook}</Heading><p className="muted">{l.hookHelp}</p>
      {hookEnabled && <TextInput label={l.hookEndpoint} value={location.origin+'/agent-api/workflow-hooks/'+item.id} isReadOnly />}
      {hookToken && <TextInput label={l.hookToken} value={hookToken} isReadOnly />}
      <div className="studio-row">
        <Button label={hookEnabled ? l.rotateHook : l.createHook} variant="secondary" isDisabled={busy || dirty} onClick={()=>{
          if (hookEnabled && !window.confirm(l.hookRotateWarning)) return;
          setBusy(true);void rpc<{token:string}>('workflowHookRotate',{id:item.id}).then(r=>{setHookToken(r.token);setHookEnabled(true);})
            .catch(()=>setError(l.error)).finally(()=>setBusy(false));
        }} />
        {hookEnabled && <Button label={l.revokeHook} variant="destructive" isDisabled={busy} onClick={()=>{
          if (!window.confirm(l.confirmRemove)) return;
          setBusy(true);void rpc('workflowHookRevoke',{id:item.id}).then(()=>{setHookToken('');setHookEnabled(false);})
            .catch(()=>setError(l.error)).finally(()=>setBusy(false));
        }} />}
      </div>
    </div></Card>}
    {item && <WorkflowRuns item={item} agents={agents} l={l} disabled={dirty} />}
  </div>;
}

function WorkflowRuns({item,agents,l,disabled}:{item:Workflow;agents:Agent[];l:Labels;disabled:boolean}) {
  const [runs,setRuns]=useState<WorkflowRun[]>([]), [current,setCurrent]=useState<WorkflowRun>();
  const [input,setInput]=useState(''), [error,setError]=useState(false), [revision,setRevision]=useState(0);
  const requestId=useRef<string|undefined>(undefined);
  const currentId=current?.id;
  const refresh=useCallback(()=>setRevision(n=>n+1),[]);
  useEffect(()=>{
    let live=true;
    const load=()=>{
      void rpc<WorkflowRun[]>('workflowRunList').then(r=>{if(live)setRuns(r.filter(x=>x.workflowId===item.id));}).catch(()=>{if(live)setError(true);});
      if (currentId) void rpc<WorkflowRun>('workflowRunGet',{id:currentId}).then(r=>{if(live)setCurrent(r);}).catch(()=>{if(live)setError(true);});
    };
    load();const timer=setInterval(()=>{if(!document.hidden)load();},4000);
    return ()=>{live=false;clearInterval(timer);};
  },[item.id,currentId,revision]);
  const status=(s:string)=>({running:l.running,completed:l.completed,failed:l.failed,cancelled:l.cancelled,uncertain:l.uncertain,
    queued:l.queued,approval:l.approvalStatus,done:l.completed,skipped:l.cancelled,waiting:l.running,sleeping:l.waitNode}[s] ?? l.unknown);
  const decide=(step:Step,approved:boolean)=>{
    if (!step.pending || !step.runId) return;
    void rpc('runApproval',{id:step.runId,digest:step.pending.digest,approved}).then(refresh).catch(()=>setError(true));
  };
  return <div className="studio-stack"><Heading level={2}>{l.workflowRuns}</Heading>
    {error && <Banner title={l.error} status="error" />}
    {disabled && <p className="muted">{l.unsavedWorkflow}</p>}
    <TextArea label={l.workflowInput} value={input} onChange={v=>{setInput(v);requestId.current=undefined;}} />
    <Button label={l.run} variant="primary" isDisabled={disabled || !input.trim()} onClick={()=>{
      requestId.current ??= uid();
      void rpc<{id:string}>('workflowRunStart',{workflowId:item.id,input,requestId:requestId.current}).then(r=>{
        requestId.current=undefined;setInput('');setCurrent({id:r.id,workflowId:item.id,status:'running',input});refresh();
      }).catch(()=>setError(true));
    }} />
    {runs.map(r=><Card key={r.id}><div className="studio-row"><span dir="auto">{r.input} · {status(r.status)}</span>
      <Button label={l.detailsRun} variant="ghost" onClick={()=>setCurrent(r)} /></div></Card>)}
    {current && <Card><div className="studio-stack"><div className="studio-row"><strong>{status(current.status)}</strong>
      <Button label={l.close} variant="ghost" onClick={()=>setCurrent(undefined)} /></div>
      {current.result && <pre dir="auto">{current.result}</pre>}
      {Object.entries(current.states ?? {}).map(([id,s])=>{
        const n=item.data.nodes.find(x=>x.id===id);
        return <details key={id}><summary>{n ? nodeName(n,l,agents) : l.details} · {status(s.childStatus ?? s.status)}</summary>
          {s.value && <pre dir="auto">{s.value}</pre>}
          {s.until && <p>{l.nextRun} · {new Intl.DateTimeFormat(document.documentElement.lang || 'fa',
            {dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(s.until))}</p>}
          {s.pending && <div className="studio-stack"><strong>{l.action} · {s.pending.name}</strong>
            <ApprovalFields fields={Object.entries(s.pending.args).map(([label,value])=>({label,value:JSON.stringify(value)}))} />
            <div className="studio-row"><Button label={l.approve} variant="primary" onClick={()=>decide(s,true)} />
              <Button label={l.reject} variant="secondary" onClick={()=>decide(s,false)} /></div></div>}
        </details>;
      })}
      {current.status==='running' && <Button label={l.stop} variant="secondary" onClick={()=>{
        void rpc('workflowRunCancel',{id:current.id}).then(refresh).catch(()=>setError(true));
      }} />}
    </div></Card>}
  </div>;
}
