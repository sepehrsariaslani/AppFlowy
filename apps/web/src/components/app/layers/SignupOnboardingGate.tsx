import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { UserService, WorkspaceService } from '@/application/services/domains';
import { getTokenParsed } from '@/application/session/token';
import { Role, User, UserWorkspaceInfo } from '@/application/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type SignupDetails = { name: string; workspaceName: string };

export function readSignupDetails(metadata: Record<string, unknown> | undefined): SignupDetails | null {
  const onboarding = metadata?.hambaft_onboarding;
  if (!onboarding || typeof onboarding !== 'object' || Array.isArray(onboarding)) return null;
  const value = onboarding as Record<string, unknown>;
  if (value.version !== 1 || typeof value.workspace_name !== 'string' || typeof metadata?.name !== 'string') return null;
  const name = metadata.name.trim();
  const workspaceName = value.workspace_name.trim();
  return name && workspaceName && name.length <= 100 && workspaceName.length <= 100 ? { name, workspaceName } : null;
}

export function SignupOnboardingGate({ isAuthenticated, workspaceInfo }: {
  isAuthenticated: boolean;
  workspaceInfo?: UserWorkspaceInfo;
}) {
  const { t } = useTranslation();
  const token = isAuthenticated ? getTokenParsed() : null;
  const details = readSignupDetails(token?.user.user_metadata);
  const signupName = details?.name;
  const signupWorkspaceName = details?.workspaceName;
  const [user, setUser] = useState<User>();
  const [name, setName] = useState(details?.name || '');
  const [workspaceName, setWorkspaceName] = useState(details?.workspaceName || '');
  const [status, setStatus] = useState<'checking' | 'ready' | 'done' | 'error'>(details ? 'checking' : 'done');
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!signupName || !signupWorkspaceName || !token?.user.id) {
      setStatus('done');
      return;
    }
    let active = true;
    setUser(undefined);
    setName(signupName);
    setWorkspaceName(signupWorkspaceName);
    setStatus('checking');
    void UserService.getCurrentRaw().then((profile) => {
      if (!active) return;
      if (profile.uuid !== token.user.id || getTokenParsed()?.user.id !== token.user.id) {
        setStatus('error');
        return;
      }
      setUser(profile);
      setStatus(profile.metadata?.hambaft_onboarding_complete === true ? 'done' : 'ready');
    }).catch(() => {
      if (active) setStatus('error');
    });
    return () => { active = false; };
  }, [signupName, signupWorkspaceName, token?.user.id, retry]);

  // Signup details can remain in the token after setup is complete.
  if (!details || status === 'checking' || status === 'done' ||
      (status === 'ready' && user?.uuid !== token?.user.id)) return null;

  const submit = async () => {
    if (saving || !user || !workspaceInfo || !name.trim() || !workspaceName.trim()) return;
    const owned = workspaceInfo.workspaces.filter((workspace) =>
      workspace.role === Role.Owner || (workspace.owner && String(workspace.owner.uid) === user.uid)
    );
    if (owned.length !== 1 || workspaceInfo.userId !== user.uuid || getTokenParsed()?.user.id !== user.uuid) {
      setStatus('error');
      return;
    }
    setSaving(true);
    try {
      await UserService.updateUserName(name.trim());
      if (getTokenParsed()?.user.id !== user.uuid) throw new Error('Session changed');
      await WorkspaceService.update(owned[0].id, { workspace_name: workspaceName.trim() });
      if (getTokenParsed()?.user.id !== user.uuid) throw new Error('Session changed');
      await UserService.updateProfile({ hambaft_onboarding_complete: true });
      window.location.assign(`/app/${owned[0].id}`);
    } catch {
      setStatus('error');
      setSaving(false);
    }
  };

  return (
    <div className='fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4' role='dialog' aria-modal='true' aria-labelledby='signup-onboarding-title'>
      <div className='flex w-full max-w-md flex-col gap-4 rounded-xl bg-bg-body p-6 text-text-primary shadow-xl'>
        <h1 id='signup-onboarding-title' className='text-xl font-semibold'>{t('signUp.onboardingTitle')}</h1>
        <p>{t('signUp.onboardingDescription')}</p>
        <div className='flex flex-col gap-1'><Label htmlFor='onboarding-name'>{t('signUp.personalName')}</Label><Input id='onboarding-name' value={name} onChange={(event) => setName(event.target.value)} maxLength={100} disabled={saving} /></div>
        <div className='flex flex-col gap-1'><Label htmlFor='onboarding-workspace'>{t('signUp.workspaceName')}</Label><Input id='onboarding-workspace' value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} maxLength={100} disabled={saving} /></div>
        {status === 'error' && <p role='alert' className='text-text-error'>{t('signUp.onboardingError')}</p>}
        {status === 'error' ? <Button onClick={() => setRetry((value) => value + 1)}>{t('button.retry')}</Button> :
          <Button onClick={() => void submit()} loading={saving} disabled={saving || status !== 'ready' || !workspaceInfo || !name.trim() || !workspaceName.trim()}>{t('signUp.onboardingContinue')}</Button>}
      </div>
    </div>
  );
}
