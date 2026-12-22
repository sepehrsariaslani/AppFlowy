import { deleteNativeSimpleField, describeNativeFields, mutateNativeDatabase, readNativeDatabase, restoreNativeSimpleField } from '../local-mcp/native-database.js';
import { databaseAccess, prepareEmptyDatabaseFieldRemoval } from '../local-mcp/workspace-tools.js';
import { Problem } from './security.js';
import {
  applyManagedFieldConversion, prepareManagedFieldConversion,
  prepareManagedFieldConversionRestore, restoreManagedFieldConversion,
  inspectManagedFieldDataRestore, prepareManagedFieldDataRemoval, prepareManagedFieldDataRestore,
  removeManagedFieldData, restoreManagedFieldData,
} from '../local-mcp/native-managed-field-data.js';

const conflict=()=>{throw new Problem(409,'worker_managed_conflict');};

export const managedFieldOperations={
  prepareRemove:prepareEmptyDatabaseFieldRemoval,
  prepareRemoveWithData:prepareManagedFieldDataRemoval,
  removeWithData:removeManagedFieldData,
  prepareRestoreWithData:prepareManagedFieldDataRestore,
  restoreWithData:restoreManagedFieldData,
  inspectRestoredData:inspectManagedFieldDataRestore,
  prepareConversion:prepareManagedFieldConversion,
  applyConversion:applyManagedFieldConversion,
  prepareConversionRestore:prepareManagedFieldConversionRestore,
  restoreConversion:restoreManagedFieldConversion,
  async remove(native,fieldId,revision) {
    await prepareEmptyDatabaseFieldRemoval(native,fieldId,revision);
    return mutateNativeDatabase(native,revision,state=>deleteNativeSimpleField(state,fieldId));
  },
  async prepareRestore(native,backup) {
    await databaseAccess(native.cloud,native.token,'/api/workspace/'+native.workspaceId,native.databaseId,true);
    const state=await readNativeDatabase(native);
    try {
      const fields=describeNativeFields(state);
      if (fields.some(field=>field.id===backup.field_id || field.name===backup.property)) conflict();
      restoreNativeSimpleField(state,backup.field_id,backup.snapshot);
      return state.revision;
    } finally {state.doc.destroy();}
  },
  async restore(native,backup,revision) {
    const current=await this.prepareRestore(native,backup);
    if (current!==revision) conflict();
    return mutateNativeDatabase(native,revision,state=>restoreNativeSimpleField(state,backup.field_id,backup.snapshot));
  },
};
