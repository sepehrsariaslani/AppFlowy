import test from 'node:test';
import assert from 'node:assert/strict';
import { getTheme, getContrastMode, subscribeToTheme, subscribeToContrastMode } from './preferences.js';

test('preferences follow host changes and unsubscribe without duplicate notifications',()=>{
  const events=new EventTarget();
  const names=['addEventListener','removeEventListener','__hambaftWorkerTheme'];
  const original=names.map(name=>Object.getOwnPropertyDescriptor(globalThis,name));
  try {
    globalThis.addEventListener=events.addEventListener.bind(events);
    globalThis.removeEventListener=events.removeEventListener.bind(events);
    delete globalThis.__hambaftWorkerTheme;
    assert.throws(getTheme,/worker_not_initialized/);
    globalThis.__hambaftWorkerTheme={dark:false,contrast:'standard'};
    const themes=[],contrast=[];
    const stopTheme=subscribeToTheme(v=>themes.push(v)),stopContrast=subscribeToContrastMode(v=>contrast.push(v));
    globalThis.__hambaftWorkerTheme={dark:true,contrast:'high'};
    events.dispatchEvent(new Event('hambaft:theme'));events.dispatchEvent(new Event('hambaft:theme'));
    assert.equal(getTheme(),'dark');assert.equal(getContrastMode(),'high');
    stopTheme();stopContrast();
    globalThis.__hambaftWorkerTheme={dark:false,contrast:'standard'};
    events.dispatchEvent(new Event('hambaft:theme'));
    assert.deepEqual(themes,['light','dark']);assert.deepEqual(contrast,['standard','high']);
  } finally { names.forEach((name,index)=>original[index] ? Object.defineProperty(globalThis,name,original[index]) : delete globalThis[name]); }
});
