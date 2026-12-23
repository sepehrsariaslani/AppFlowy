import { confirmWorkerProfilePreview, validWorkerCall, workerFrameDocument } from '../worker-frame';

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
