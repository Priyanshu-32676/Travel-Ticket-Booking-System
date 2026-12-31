// The policy texts are plain files next to this one: "# slug | title | summary", "## heading", "- item", and one paragraph per line.
import agreements from './agreements.md?raw';
import travel from './travel.md?raw';
import money from './money.md?raw';
import safety from './safety.md?raw';
import responsibility from './responsibility.md?raw';
import accounts from './accounts.md?raw';
import data from './data.md?raw';
import { NOT_SERVICES, SERVICES } from './limits';

const LISTS = { '{{services}}': SERVICES, '{{not_services}}': NOT_SERVICES };

export function parsePolicies(text) {
  const out = [];
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const policy = out.at(-1);
    const section = policy?.sections.at(-1);
    if (line.startsWith('# ')) { const [slug, title, summary] = line.slice(2).split(' | '); out.push({ slug, title, summary, sections: [] }); }
    else if (line.startsWith('## ')) policy.sections.push({ heading: line.slice(3), blocks: [] });
    else if (LISTS[line]) section.blocks.push({ list: [...LISTS[line]] });
    else if (line.startsWith('- ')) { const last = section.blocks.at(-1); if (last?.list) last.list.push(line.slice(2)); else section.blocks.push({ list: [line.slice(2)] }); }
    else section.blocks.push({ text: line });
  }
  return out;
}

export const POLICY_GROUPS = [
  ['Agreements', agreements], ['Travelling together', travel], ['Money', money], ['Safety', safety], ['Responsibility', responsibility], ['Complaints and accounts', accounts], ['Your data', data],
].map(([title, text]) => ({ title, policies: parsePolicies(text) }));
export const POLICIES = POLICY_GROUPS.flatMap((g) => g.policies);
