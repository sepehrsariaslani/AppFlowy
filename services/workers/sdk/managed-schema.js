// Managed declarations describe the fields controlled by a sync. AppFlowy's
// primary field is a text field with an additional primary flag.
export const managedFieldTypes = Object.freeze({
  title:'text', text:'text', number:'number', date:'date', checkbox:'checkbox', url:'url',
  select:'SingleSelect', multi_select:'MultiSelect', person:'person', relation:'Relation',
});
// Populated conversions require explicit, reversible rules in the native writer.
export const supportsManagedDataConversion = (from,to) => from!==to &&
  (from==='text' && ['url','number','checkbox','date','select','multi_select'].includes(to) ||
   to==='text' && ['url','number','checkbox','date','select','multi_select'].includes(from) ||
   ['url','number','checkbox'].includes(from) && ['select','multi_select'].includes(to) ||
   ['select','multi_select'].includes(from) && ['url','number','checkbox'].includes(to) ||
   from==='select' && to==='multi_select' || from==='multi_select' && to==='select');
export const managedOptionColors = Object.freeze([
  'Purple','Pink','LightPink','Orange','Yellow','Lime','Green','Aqua','Blue','Cream',
  'Mint','Sky','Lilac','Pearl','Sunset','Coral','Sapphire','Moss','Sand','Charcoal',
]);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const name = value => typeof value === 'string' && value === value.trim() && value.length > 0 &&
  value.length <= 100 && !/[\u0000-\u001f\u007f]/.test(value) &&
  !['__proto__','prototype','constructor'].includes(value);
const key = value => typeof value === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(value) &&
  !['prototype','constructor','__proto__'].includes(value);
const fail = () => { throw new TypeError('invalid_worker'); };
const only = (value,keys) => record(value) && Object.keys(value).every(k=>keys.includes(k));

export function validateManagedDatabases(value, databases, kind) {
  if (!record(value) || Object.keys(value).length > 20 ||
      Object.keys(value).length && !['database','sync'].includes(kind)) fail();
  const result = {};
  for (const [binding, declaration] of Object.entries(value)) {
    if (!key(binding) || databases[binding] !== 'write' ||
        !only(declaration,['type','initialTitle','primaryKeyProperty','schema']) ||
        !['managed','attached'].includes(declaration.type) || !name(declaration.initialTitle) ||
        !name(declaration.primaryKeyProperty) || !only(declaration.schema,['properties']) ||
        !record(declaration.schema.properties)) fail();
    const entries = Object.entries(declaration.schema.properties);
    if (!entries.length || entries.length > 20) fail();
    const properties = {};
    for (const [property, field] of entries) {
      if (!name(property) || !only(field,['type','options','target','twoWay','relatedPropertyName','singlePerson']) ||
          typeof field.type !== 'string' || !Object.hasOwn(managedFieldTypes,field.type)) fail();
      const normalized = {type:field.type};
      if (['select','multi_select'].includes(field.type)) {
        if (!Array.isArray(field.options) || field.options.length > 100 ||
            field.options.some(option=>!only(option,['name','color']) || !name(option.name) ||
              option.color !== undefined && !managedOptionColors.includes(option.color)) ||
            new Set(field.options.map(option=>option.name)).size !== field.options.length) fail();
        normalized.options = field.options.map(option=>({...option}));
      } else if (field.options !== undefined) fail();
      if (field.type === 'relation') {
        if (!key(field.target) || !Object.hasOwn(value,field.target) ||
            field.twoWay !== undefined && typeof field.twoWay !== 'boolean' ||
            field.twoWay === true && !name(field.relatedPropertyName) ||
            field.twoWay !== true && field.relatedPropertyName !== undefined) fail();
        normalized.target = field.target;
        if (field.twoWay) { normalized.twoWay = true; normalized.relatedPropertyName = field.relatedPropertyName; }
      } else if (field.target !== undefined || field.twoWay !== undefined || field.relatedPropertyName !== undefined) fail();
      if (field.singlePerson !== undefined) {
        if (field.type !== 'person' || typeof field.singlePerson !== 'boolean') fail();
        normalized.singlePerson = field.singlePerson;
      }
      properties[property] = normalized;
    }
    const titles = entries.filter(([,field])=>field.type === 'title');
    if (titles.length !== 1 || !Object.hasOwn(properties,declaration.primaryKeyProperty) ||
        !['title','text'].includes(properties[declaration.primaryKeyProperty].type)) fail();
    result[binding] = {type:declaration.type,initialTitle:declaration.initialTitle,
      primaryKeyProperty:declaration.primaryKeyProperty,schema:{properties}};
  }
  return result;
}

// Renames require an explicit old-to-new mapping and preserve field IDs.
export function projectManagedRenames(declaration, fields, previous, renames = {}) {
  if (!record(renames) || new Set(Object.values(renames)).size !== Object.keys(renames).length) fail();
  const projected=fields.map(field=>({...field})), prior=previous ? structuredClone(previous) : null, operations=[];
  for (const [from,to] of Object.entries(renames)) {
    const old=previous?.declaration?.schema?.properties?.[from], next=declaration.schema.properties[to];
    const id=previous?.properties?.[from], field=projected.find(item=>item.id===id);
    if (!name(from) || !name(to) || from===to || !old || !next || old.type!==next.type ||
        old.type==='relation' || Object.hasOwn(declaration.schema.properties,from) ||
        Object.hasOwn(previous.properties,to) || !id || !field || ![from,to].includes(field.name) ||
        projected.some(item=>item.id!==id && item.name===to)) fail();
    operations.push({from,to,fieldId:id,alreadyApplied:field.name===to});
    field.name=to;
    delete prior.properties[from]; prior.properties[to]=id;
    if (prior.primaryKeyProperty===from) prior.primaryKeyProperty=to;
    if (prior.declaration) {
      delete prior.declaration.schema.properties[from];
      prior.declaration.schema.properties[to]=old;
      if (prior.declaration.primaryKeyProperty===from) prior.declaration.primaryKeyProperty=to;
    }
  }
  return {fields:projected,previous:prior,operations};
}

// Only explicit conversions of tracked, non-key fields can be planned. The
// writer separately checks every row and all view dependencies before switching.
export function projectManagedTypeChanges(declaration, fields, previous, changes = {}) {
  if (!record(changes) || Object.keys(changes).length > 20) fail();
  const projected=fields.map(field=>({...field})), prior=previous ? structuredClone(previous) : null, operations=[];
  for (const [property,requested] of Object.entries(changes)) {
    const old=previous?.declaration?.schema?.properties?.[property], next=declaration.schema.properties[property];
    const id=previous?.properties?.[property], field=projected.find(item=>item.id===id);
    const supported=['text','number','date','select','multi_select','checkbox','url'];
    if (requested!==true || !name(property) || !old || !next || !id || !field || field.name!==property ||
        field.is_primary || property===declaration.primaryKeyProperty || property===previous.primaryKeyProperty ||
        !supported.includes(old.type) ||
        !['text','checkbox','url','number'].includes(next.type) && !supportsManagedDataConversion(old.type,next.type) ||
        old.type===next.type) fail();
    const actual=String(field.field_type).toLowerCase();
    if (![managedFieldTypes[old.type].toLowerCase(),managedFieldTypes[next.type].toLowerCase()].includes(actual)) fail();
    operations.push({property,fieldId:id,from:old.type,to:next.type,
      alreadyApplied:actual===managedFieldTypes[next.type].toLowerCase()});
    field.field_type=managedFieldTypes[next.type];
    if (['select','multi_select'].includes(next.type) && actual!==managedFieldTypes[next.type].toLowerCase()) {
      // This projection is used only for planning. Native option IDs are assigned by the conversion journal.
      field.type_option={content:JSON.stringify({options:next.options.map((option,index)=>({id:'planned_'+index,...option}))})};
    }
    prior.declaration.schema.properties[property]=structuredClone(next);
  }
  return {fields:projected,previous:prior,operations};
}

// Removing a published field requires explicit consent and a durable snapshot.
// Relations and the primary key require separate migration support.
export function projectManagedRemovals(declaration, fields, previous, removals = {}) {
  if (!record(removals) || Object.keys(removals).length > 20) fail();
  const projected=fields.map(field=>({...field})), prior=previous ? structuredClone(previous) : null, operations=[];
  for (const [property,requested] of Object.entries(removals)) {
    const old=previous?.declaration?.schema?.properties?.[property], id=previous?.properties?.[property];
    const index=projected.findIndex(item=>item.id===id), field=projected[index];
    if (requested!==true || !name(property) || !old || !id || !field || field.name!==property || field.is_primary ||
        Object.hasOwn(declaration.schema.properties,property) || property===previous.primaryKeyProperty ||
        !['text','number','date','select','multi_select','checkbox','url'].includes(old.type) ||
        String(field.field_type).toLowerCase()!==managedFieldTypes[old.type].toLowerCase()) fail();
    operations.push({property,fieldId:id,type:old.type});
    projected.splice(index,1);
    delete prior.properties[property]; delete prior.declaration.schema.properties[property];
  }
  return {fields:projected,previous:prior,operations};
}

// Applying a plan requires a fresh schema revision and explicit consent.
// Unrequested changes and untracked columns remain conflicts.
export function planManagedSchema(declaration, fields, previous = null, targets = {}, adopted = {}) {
  if (!record(declaration) || !Array.isArray(fields) ||
      fields.some(field=>!record(field) || typeof field.id !== 'string' || typeof field.name !== 'string'))
    throw new TypeError('invalid_worker');
  const properties = declaration.schema.properties;
  const additions = [], matches = {}, conflicts = [], optionUpdates = [];
  if (previous?.declaration && previous.declaration.type !== declaration.type)
    conflicts.push({reason:'binding_type_changed'});
  if (previous && previous.primaryKeyProperty !== declaration.primaryKeyProperty)
    conflicts.push({reason:'primary_key_changed'});
  for (const [property, spec] of Object.entries(properties)) {
    const named = fields.filter(field=>field.name === property);
    const tracked = previous?.properties?.[property] ?? adopted[property];
    if (named.length > 1 || tracked && (!named.length || named[0].id !== tracked)) {
      conflicts.push({property,reason:'field_changed'}); continue;
    }
    if (!named.length) {
      if (spec.type === 'relation' && !targets[spec.target]) {
        conflicts.push({property,reason:'target_unavailable'}); continue;
      }
      if (spec.type === 'title') conflicts.push({property,reason:'primary_field_missing'});
      else additions.push({property,...spec});
      continue;
    }
    if (previous && !tracked) {
      conflicts.push({property,reason:'unmanaged_field'}); continue;
    }
    const field = named[0], actual = String(field.field_type).toLowerCase();
    if (actual !== managedFieldTypes[spec.type].toLowerCase() || Boolean(field.is_primary) !== (spec.type === 'title')) {
      conflicts.push({property,reason:'field_type_changed'}); continue;
    }
    if (spec.type === 'relation') {
      if (!targets[spec.target]) { conflicts.push({property,reason:'target_unavailable'}); continue; }
      if (field.type_option?.database_id !== targets[spec.target] ||
          Boolean(field.type_option?.is_two_way) !== Boolean(spec.twoWay) ||
          spec.twoWay && field.type_option?.reciprocal_field_name !== spec.relatedPropertyName) {
        conflicts.push({property,reason:'relation_target_changed'}); continue;
      }
    }
    if (spec.type === 'person' && spec.singlePerson !== undefined &&
        Boolean(field.type_option?.is_single_select) !== spec.singlePerson) {
      conflicts.push({property,reason:'person_setting_changed'}); continue;
    }
    if (['select','multi_select'].includes(spec.type)) {
      let content = field.type_option?.content ?? field.type_option;
      if (typeof content === 'string') {
        try { content = JSON.parse(content); } catch { content = null; }
      }
      const options = content?.options;
      if (!Array.isArray(options) || options.some(o=>!o || typeof o.id !== 'string' || typeof o.name !== 'string') ||
          new Set(options.map(o=>o.name)).size !== options.length) {
        conflicts.push({property,reason:'options_invalid'}); continue;
      }
      const old = previous?.declaration?.schema?.properties?.[property]?.options ?? [];
      if (old.some(option=>!spec.options.some(next=>next.name === option.name))) {
        conflicts.push({property,reason:'option_removed'}); continue;
      }
      if (spec.options.some(option=>option.color &&
          options.some(current=>current.name === option.name && current.color !== option.color))) {
        conflicts.push({property,reason:'option_changed'}); continue;
      }
      const missing = spec.options.filter(option=>!options.some(current=>current.name === option.name));
      if (missing.length) optionUpdates.push({property,fieldId:field.id,
        options:[...options.map(({id,name,color})=>({id,name,color})),...missing]});
    }
    matches[property] = field.id;
  }
  for (const property of Object.keys(previous?.properties ?? {}))
    if (!Object.hasOwn(properties,property)) conflicts.push({property,reason:'field_removed'});
  return {additions,matches,conflicts,optionUpdates};
}
