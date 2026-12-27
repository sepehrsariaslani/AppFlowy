import { confirmWorkerProfilePreview, validWorkerCall, workerFrameDocument, workerPreviewCall } from '../worker-frame';

it('asks for profile scope and email before a preview', () => {
  const confirm=jest.spyOn(window,'confirm').mockReturnValue(false);
  expect(confirmWorkerProfilePreview(undefined,key=>key)).toBe(true);
  expect(confirm).not.toHaveBeenCalled();
  expect(confirmWorkerProfilePreview({scope:'workspace',email:true},key=>key)).toBe(false);
  expect(confirm).toHaveBeenCalledWith('workerPlatform.previewUsersNotice\nworkerPlatform.users_workspace\nworkerPlatform.userEmail');
  confirm.mockRestore();
});

it('accepts profile and navigation calls only over the worker bridge', () => {
  for (const method of ['user.get','user.list','navigation.open'])
    expect(validWorkerCall({type:'call',id:1,method,args:{}})).toBe(true);
  expect(validWorkerCall({type:'call',id:1,method:'http.fetch',args:{}})).toBe(false);
  expect(validWorkerCall({type:'call',id:1,method:'user.get',args:[]})).toBe(false);
  expect(workerFrameDocument('x</script>y')).toContain('x<\\/script>y');
});

it('reports preview data results without sending row contents',()=>{
  expect(workerPreviewCall('database.query',{binding:'tasks'},7,{rows:[{cells:{secret:'private'}}],total:319,has_more:true}))
    .toEqual({method:'database.query',binding:'tasks',requestId:7,status:'success',rows:1,total:319,hasMore:true});
  expect(workerPreviewCall('database.query',{binding:'tasks'},8,undefined,'worker_denied'))
    .toMatchObject({binding:'tasks',status:'error',code:'worker_denied',requiredAccess:'read'});
  expect(workerPreviewCall('database.query',{binding:'source'},9,undefined,'worker_operation_denied'))
    .toMatchObject({binding:'source',status:'error',code:'worker_denied',requiredAccess:'read'});
  expect(workerPreviewCall('database.update',{binding:'tasks'},10,undefined,'worker_denied'))
    .toMatchObject({status:'error',requiredAccess:'write'});
  expect(workerPreviewCall('page.content',{binding:'guide'},11,{})).toBeUndefined();
});
