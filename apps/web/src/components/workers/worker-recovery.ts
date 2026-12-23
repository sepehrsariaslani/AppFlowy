import { AgentError, agentApi } from '@/components/app/agents/api';

export const MAX_WORKER_REPAIRS = 2;

export function isWorkerBuildError(error: unknown): boolean {
  return error instanceof AgentError && error.code === 'worker_build_failed';
}

export function workerBuildDiagnostic(error: unknown): string {
  return error instanceof AgentError && error.diagnostic ? error.diagnostic : 'The package could not be compiled';
}

export function repairWorker(workspace: string, model: string, kind: string, placement: string,
  pkg: unknown, diagnostic: string, databaseId?: string): Promise<unknown> {
  return agentApi(workspace,'worker-generation','POST',{
    model,kind,placement,package:pkg,...(databaseId ? {databaseId} : {}),
    prompt:'Fix the component failure: ' + diagnostic.slice(0,200) + '. ' +
      'Preserve the requested behavior, database bindings and property names and types. ' +
      'Check the SDK return shapes, loading and error states. Return the complete corrected package.',
  });
}
