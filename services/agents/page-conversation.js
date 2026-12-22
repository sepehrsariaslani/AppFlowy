import { Problem } from './security.js';
import { parseWorkerDraft, workerDraftInstructions } from './worker-generation.js';

export function pageConversationInstructions(kind = 'customPage', placement = 'page') {
  const packageInstructions=workerDraftInstructions(kind,placement)
    .replace('Return only a JSON object containing manifest and files.','The package contains manifest and files.');
  return `${packageInstructions}
Return a JSON object with a short "message" in the user's language and an optional "package" containing the component manifest and files.
If clarification is needed, ask a question in message and omit package. Otherwise include the complete revised package.
Describe the result in ordinary language. Never include code or implementation details in message.`;
}

export function parsePageConversation(output, expected = {kind:'customPage',placement:'page'}) {
  try {
    const value=JSON.parse(output.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
    if (!value || typeof value.message!=='string' || !value.message.trim() || value.message.length>4000 ||
        /```|<script\b|(?:^|\n)\s*(?:import\s|export\s|function\s+\w+\s*\()/i.test(value.message)) throw new Error();
    const result={message:value.message.trim()};
    if (value.package != null) result.package=parseWorkerDraft(JSON.stringify(value.package),expected);
    return result;
  } catch { throw new Problem(502,'invalid_output'); }
}
