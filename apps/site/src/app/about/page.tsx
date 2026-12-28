import { Markdown, Wrap } from '@/components/parts';

export const metadata = { title: 'About' };
const TEXT = `# About

Microsoft 365 has hundreds of settings, and most of them look harmless one at a time. The trouble starts when a few of them meet: an old administrator account without MFA, a site shared with everyone, an app that nobody remembers.

Guardian is an attempt to show those meetings, with evidence, in a way that both an administrator and a manager can follow.

## Principles

- **Say what you do not know.** A missing permission is not good news.
- **Show the calculation.** A score without a reason is only a number.
- **Read, never write.** People change tenants. Guardian gives them a reason and a script.
- **Collect little.** The less Guardian knows, the less can leak.

## Who makes it

Guardian was started by Shehryar Hassan. It is developed with help from AI coding tools. A person decides what goes in, and the test suite checks it.

It is an independent project with no connection to Microsoft.
`;
export default function Page() { return <Wrap className="py-14 sm:py-20"><Markdown text={TEXT} /></Wrap>; }
