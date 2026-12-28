import { Markdown, Wrap } from '@/components/parts';

export const metadata = { title: 'About' };
const TEXT = `# About

Microsoft 365 has hundreds of settings, and most of them look harmless one at a time. The trouble starts when a few of them meet: an old administrator account without MFA, a site shared with everyone, an app that nobody remembers.

TenantLantern shows where they meet, with evidence, so that both an administrator and a manager can follow it.

## The name

A tenant is an organisation's own space in Microsoft 365. A lantern lets you see what is in the room. It does not move the furniture, and Lantern does not change your tenant.

## Principles

- **Say what you do not know.** A missing permission is not good news.
- **Show the calculation.** A score without a reason is only a number.
- **Read, never write.** People change tenants. Lantern gives them a reason and a script.
- **Collect little.** The less Lantern knows, the less can leak.

## Who makes it

TenantLantern was started by Shehryar Hassan, who works with Microsoft 365. Shehryar decides what it should do and what is released.

## How AI is used

Most of the code and text is written with AI coding tools, and you should know that when you judge the project. Every control says which data it reads and how it decides, so you can check it yourself. Automated tests run on every change, and the [security page](/security) lists what has not been verified.

Found something wrong? [Tell us](/community).

## Independent

The project has no connection to Microsoft.
`;
export default function Page() { return <Wrap className="py-14 sm:py-20"><Markdown text={TEXT} /></Wrap>; }
