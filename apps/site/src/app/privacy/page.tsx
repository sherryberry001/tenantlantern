import { Markdown, Wrap } from '@/components/parts';

export const metadata = { title: 'Privacy' };
const TEXT = `# Privacy

## This website

The website has no analytics, no cookies and no third-party scripts. If you change the theme, the choice is saved in your browser. The company that hosts the site may keep ordinary server logs.

## The software

You run Guardian yourself, so you are in control of the data. Nothing is sent to the project.

When you connect a tenant, Guardian stores personal data about the people in it: names, addresses, roles, sign-in dates and how they use MFA. Raw evidence is kept for the two latest assessments, and results until you delete them or your retention time has passed.

If you set up an AI provider, questions and results without names go to that provider under your agreement with it.

You are responsible for having a legal basis, telling people where the law requires it, and handling requests from them. Threat signals and sign-in dates about employees can be sensitive.
`;
export default function Page() { return <Wrap className="py-14 sm:py-20"><Markdown text={TEXT} /></Wrap>; }
