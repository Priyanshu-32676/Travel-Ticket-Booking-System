// The policy texts are plain files next to this one. How they are written: ../parsePolicies.js.
import agreements from './agreements.md?raw';
import travel from './travel.md?raw';
import money from './money.md?raw';
import safety from './safety.md?raw';
import responsibility from './responsibility.md?raw';
import accounts from './accounts.md?raw';
import data from './data.md?raw';
import { parsePolicies } from '../parsePolicies';
import { NOT_SERVICES, SERVICES } from './limits';

const LISTS = { '{{services}}': SERVICES, '{{not_services}}': NOT_SERVICES };

export const POLICY_GROUPS = [
  ['Agreements', agreements], ['Travelling together', travel], ['Money', money], ['Safety', safety], ['Responsibility', responsibility], ['Complaints and accounts', accounts], ['Your data', data],
].map(([title, text]) => ({ title, policies: parsePolicies(text, LISTS) }));
export const POLICIES = POLICY_GROUPS.flatMap((g) => g.policies);
