const { ReadableStream, WritableStream, TransformStream } = require('node:stream/web');
const { TextEncoder, TextDecoder } = require('node:util');
const nodeGlobals = require('node:vm').runInThisContext('globalThis');

Object.assign(globalThis, { ReadableStream, WritableStream, TransformStream, TextEncoder, TextDecoder });
for (const key of ['fetch', 'Request', 'Response', 'Headers', 'Blob', 'FormData']) {
  if (!globalThis[key]) globalThis[key] = nodeGlobals[key];
}
