import { workerFrameDocument } from '../worker-frame';

function runFrame(error: Error) {
  const script=workerFrameDocument('').match(/<script>([\s\S]*?)<\/script>/)?.[1];
  expect(script).toBeTruthy();
  const handlers:Record<string,(event:unknown)=>void>={};
  const add=(name:string,handler:(event:unknown)=>void)=>{handlers[name]=handler;};
  const parent={}, port={postMessage:jest.fn(),start:jest.fn()};
  const document={documentElement:{style:{setProperty:jest.fn()}},getElementById:()=>({})};
  const global={HambaftExtension:{default:()=>{throw error;}}};
  class Observer { observe() {} }
  const execute=new Function('addEventListener','removeEventListener','parent','document','globalThis','ResizeObserver',script!);
  execute(add,()=>{},parent,document,global,Observer);
  handlers.message({source:parent,data:{type:'hambaft:init',theme:{}},ports:[port]});
  return {port,handlers,global};
}

test('reports actionable runtime errors once without leaking arbitrary messages',()=>{
  const {port,handlers}=runFrame(new TypeError('rows2.map is not a function'));
  expect(port.postMessage).toHaveBeenCalledWith({type:'runtimeError',diagnostic:'TypeError: rows2.map is not a function'});
  handlers.unhandledrejection({reason:new Error('private customer data')});
  expect(port.postMessage).toHaveBeenCalledTimes(1);
  expect(runFrame(new Error('private customer data')).port.postMessage)
    .toHaveBeenCalledWith({type:'runtimeError',diagnostic:'Error: Component failed'});
});

test('bridge errors preserve safe operation and binding while distinguishing unavailable services from denial',async()=>{
  const {port,global}=runFrame(new Error('ignored'));
  const bridge=(global as unknown as {__hambaftWorkerBridge:(method:string,args:unknown)=>Promise<unknown>}).__hambaftWorkerBridge;
  const receive=port as unknown as {onmessage:(event:{data:unknown})=>void};
  const pending=bridge('database.query',{binding:'tasks'});
  receive.onmessage({data:{id:1,error:true,code:'worker_denied'}});
  await expect(pending).rejects.toMatchObject({message:'worker_denied',code:'worker_denied',
    operation:'database.query',binding:'tasks',stage:'runtime'});
  const unavailable=bridge('database.query',{binding:'private value with spaces'});
  receive.onmessage({data:{id:2,error:true,code:'private server message'}});
  await expect(unavailable).rejects.toMatchObject({message:'worker_unavailable',code:'worker_unavailable',
    operation:'database.query',stage:'runtime'});
});
