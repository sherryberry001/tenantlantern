import { Markdown, Wrap } from '@/components/parts';

export const metadata = { title: 'Terms' };
const TEXT = `# Terms

> This is a draft. It has not been reviewed by a lawyer, and will be before the project is published.

## Use of this website

The information is given as it is. It can be wrong or out of date. Check Microsoft's own documentation before you change a tenant.

## Use of the software

The licence will set the terms for the software. It is [not decided yet](/licence).

- Only assess tenants that you are allowed to assess.
- Results are advice. They are not a guarantee that a tenant is secure, and not legal advice or certification.
- Read and test every script before you run it. You are responsible for changes in your tenant.

## Names

Microsoft 365, Entra, SharePoint and Copilot are trademarks of Microsoft. The project is not affiliated with, endorsed by or certified by Microsoft.
`;
export default function Page() { return <Wrap className="py-14 sm:py-20"><Markdown text={TEXT} /></Wrap>; }
