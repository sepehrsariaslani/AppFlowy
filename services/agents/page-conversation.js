import { Problem } from './security.js';
import { parseWorkerDraft, workerDraftInstructions } from './worker-generation.js';

export function pageConversationInstructions(kind = 'customPage', placement = 'page') {
  const packageInstructions=workerDraftInstructions(kind,placement)
    .replace('Return only a JSON object containing manifest and files.','The package contains manifest and files.');
  return packageInstructions + `
Return a JSON object with a short "message" in the user's language and an optional "package" containing the component manifest and files.
Inspect the available context before asking. Make reasonable choices when possible. If clarification is necessary, omit package and return "questions": [{"question":"...", "options":["...", "..."]}]. Ask at most three questions with two to six short distinct options each. The user can also type a different answer. Otherwise include the complete revised package.
Describe the result in ordinary language. Never include code or implementation details in message or questions.`;
}

const plainText = (value, limit) => typeof value==='string' && value.trim().length>0 && value.trim().length<=limit &&
  !/```|<script\b|(?:^|\n)\s*(?:import\s|export\s|function\s+\w+\s*\()/i.test(value);

export function parsePageConversation(output, expected = {kind:'customPage',placement:'page'}) {
  try {
    const value=JSON.parse(output.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
    if (!value || !plainText(value.message,4000)) throw new Error();
    const result={message:value.message.trim()};
    if (value.questions != null) {
      if (value.package != null || !Array.isArray(value.questions) || !value.questions.length || value.questions.length>3)
        throw new Error();
      result.questions=value.questions.map(item=>{
        if (!plainText(item?.question,300) || !Array.isArray(item.options) || item.options.length<2 || item.options.length>6 ||
            !item.options.every(option=>plainText(option,160))) throw new Error();
        const options=item.options.map(option=>option.trim());
        if (new Set(options).size!==options.length) throw new Error();
        return {question:item.question.trim(),options};
      });
    }
    if (value.package != null) result.package=parseWorkerDraft(JSON.stringify(value.package),expected);
    return result;
  } catch { throw new Problem(502,'invalid_output'); }
}
