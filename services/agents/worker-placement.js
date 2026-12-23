import { createHash } from 'node:crypto';
import { placementsFor, validateBindings, validateConfiguration } from '../workers/sdk/contract.js';

const ordered = value => Array.isArray(value) ? value.map(ordered) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key,ordered(value[key])])) : value;

const fieldTypeAliases = { text:'richtext', date:'datetime', select:'singleselect' };
export function sameWorkerFieldType(a,b) {
  const normalize = value => {
    const type = String(value ?? '').toLowerCase().replace(/[_\s]/g,'');
    return fieldTypeAliases[type] ?? type;
  };
  return Boolean(normalize(a)) && normalize(a) === normalize(b);
}

export function placementFor(manifest, requested) {
  const placements = placementsFor(manifest);
  const placement = requested ?? placements[0];
  if (!placements.includes(placement)) throw new TypeError('invalid_worker');
  return placement;
}

export function placementConfiguration(manifest, bindings, configuration) {
  return { bindings:validateBindings(manifest,bindings), configuration:validateConfiguration(manifest,configuration) };
}

// Code updates may follow automatically only while the saved bindings remain valid.
export function compatiblePlacement(manifest, placement, bindings, configuration, previous) {
  try {
    placementFor(manifest,placement);
    placementConfiguration(manifest,bindings,configuration);
    if (previous) for (const [binding,fields] of Object.entries(manifest.properties ?? {})) {
      for (const [key,field] of Object.entries(fields))
        if (previous.properties?.[binding]?.[key]?.type.toLowerCase() !== field.type.toLowerCase()) return false;
    }
    return true;
  } catch { return false; }
}

// Consent covers the actual resources and access levels. Code versions can change independently.
export function placementScope(manifest, placement, bindings, configuration) {
  const scope = { placement, databases:manifest.databases ?? {}, pages:manifest.pages ?? {},
    bindings, configuration, properties:manifest.properties ?? {},
    ...(Object.keys(manifest.pageActions ?? {}).length ? {pageActions:manifest.pageActions} : {}),
    ...(Object.keys(manifest.databasePages ?? {}).length ? {databasePages:manifest.databasePages} : {}),
    ...(manifest.users ? {users:manifest.users} : {}),
    ...(manifest.navigationOrigins?.length ? {navigationOrigins:manifest.navigationOrigins} : {}),
    rowAccess:placement === 'row' ? manifest.rowAccess ?? 'read' : null };
  return createHash('sha256').update(JSON.stringify(ordered(scope))).digest('hex');
}

