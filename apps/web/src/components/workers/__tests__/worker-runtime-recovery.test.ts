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
  return {port,handlers};
}

test('reports actionable runtime errors once without leaking arbitrary messages',()=>{
  const {port,handlers}=runFrame(new TypeError('rows2.map is not a function'));
  expect(port.postMessage).toHaveBeenCalledWith({type:'runtimeError',diagnostic:'TypeError: rows2.map is not a function'});
  handlers.unhandledrejection({reason:new Error('private customer data')});
  expect(port.postMessage).toHaveBeenCalledTimes(1);
  expect(runFrame(new Error('private customer data')).port.postMessage)
    .toHaveBeenCalledWith({type:'runtimeError',diagnostic:'Error: Component failed'});
});
