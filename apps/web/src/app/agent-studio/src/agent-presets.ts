import type { Labels } from './labels';
import type { AgentData } from './types';

export function agentPresets(l:Labels): Partial<AgentData>[] {
  return [
    {name:l.researchPreset,instructions:l.researchInstructions},
    {name:l.writingPreset,instructions:l.writingInstructions},
    {name:l.reviewPreset,instructions:l.reviewInstructions},
    {name:l.planningPreset,instructions:l.planningInstructions},
  ].map(preset => ({...preset, workspaceAccess:false, allTools:false, approvalMode:'ask'}));
}
