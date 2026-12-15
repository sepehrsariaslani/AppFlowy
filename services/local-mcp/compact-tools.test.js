import assert from 'node:assert/strict';
import test from 'node:test';
import { extendedDefinitions } from './workspace-tools.js';
import { compactToolDefinitions, resolveCompactOperation } from './compact-tools.js';

test('groups each operation once with its original schema and permission scopes', () => {
  const compact = compactToolDefinitions(extendedDefinitions);
  assert.ok(compact.tools.length < 30);
  assert.equal(compact.operations.size, extendedDefinitions.length);
  for (const spec of extendedDefinitions) {
    const group = compact.tools.find(t => t.name === compact.operations.get(spec.name));
    assert.ok(group.inputSchema.properties.operation.enum.includes(spec.name));
    assert.ok(group.inputSchema.properties.arguments.anyOf.includes(spec.inputSchema));
    assert.ok(group.requiredScopes.includes(spec.requiredScope));
    if (['remove_workspace_member', 'delete_template', 'update_member_role'].includes(spec.name)) {
      assert.ok(group.requiredScopes.includes('delete'));
    }
  }
  assert.equal(resolveCompactOperation(compact, 'workspace_read', { operation: 'create_database', arguments: {} }), null);
  assert.equal(resolveCompactOperation(compact, 'database_write', { operation: 'create_database', arguments: {}, extra: true }), null);
});
