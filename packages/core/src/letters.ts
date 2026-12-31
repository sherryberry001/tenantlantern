/** Every text that Lantern writes for someone to send, in the languages it knows. The person who gets it may never have seen Lantern. */
export type Lang = 'en' | 'sv';
export const LANGUAGES: Record<Lang, string> = { en: 'English', sv: 'Svenska' };
export const isLang = (x: unknown): x is Lang => typeof x === 'string' && Object.hasOwn(LANGUAGES, x);

export type MfaKey = 'register' | 'allowed' | 'phone' | 'admins';
export type QuestionKey = MfaKey | 'role' | 'open' | 'tidy' | 'secrets' | 'outside' | 'owners';
export interface OutsidePart { name: string; kind: 'Company' | 'Private mail' | 'Other'; state: string; people: string[]; teams: string[] }

const PAGE = 'https://aka.ms/mysecurityinfo';
const list = (xs: string[], max: number, lang: Lang) => `${xs.slice(0, max).join(', ')}${xs.length > max ? (lang === 'sv' ? ` och ${xs.length - max} till` : ` and ${xs.length - max} more`) : ''}`;
const or = (xs: string[], word: string) => xs.join(', ').replace(/, ([^,]*)$/, (_, last: string) => ` ${word} ${last}`);
const greet = (lang: Lang, name: string) => [`${lang === 'sv' ? 'Hej' : 'Hi'}${name ? ` ${name}` : ''},`, ''];
const day = (x: Date | string, lang: Lang, year = false) => new Date(x).toLocaleDateString(lang === 'sv' ? 'sv-SE' : 'en-GB', { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });

/** To the only active owner of one or more teams. */
export function ownerLetter(lang: Lang, name: string, rows: { name: string; suggested: string[] }[]): string {
  const one = rows.length === 1, line = (r: (typeof rows)[number]) => `- ${r.name}${r.suggested.length ? (lang === 'sv' ? `. Kanske ${or(r.suggested, 'eller')}` : `. Perhaps ${or(r.suggested, 'or')}`) : ''}`;
  return [...greet(lang, name), ...(lang === 'sv'
    ? [`Du är den enda aktiva ägaren av ${one ? 'det här teamet eller den här gruppen' : 'de här teamen och grupperna'} i Microsoft 365. Om du är borta eller byter jobb kan ingen släppa in eller ta bort folk.`, '', ...rows.map(line), '', `Be en person till ${one ? '' : 'i varje '}att bli ägare och lägg till personen i teamets inställningar, eller tala om för mig vem det ska vara. Behövs något inte längre kan du säga det i stället.`]
    : [`You are the only active owner of ${one ? 'this team or group' : 'these teams and groups'} in Microsoft 365. If you are away or change jobs, nobody can let people in or remove them.`, '', ...rows.map(line), '', 'Please ask one more person in each to be an owner, and add them under Manage team, or tell me who it should be. If something is no longer needed, tell me that instead.']), ''].join('\n');
}

/** To the owner of public teams. */
export function openLetter(lang: Lang, name: string, teams: string[]): string {
  const one = teams.length === 1;
  return [...greet(lang, name), ...(lang === 'sv'
    ? [`Du äger ${one ? 'ett team eller en grupp som är offentlig' : 'team eller grupper som är offentliga'} i Microsoft 365. Det betyder att alla i organisationen kan öppna filerna där, och att Copilot kan använda dem i svar till vem som helst här.`, '', ...teams.map((t) => `- ${t}`), '', `Ska det vara så? ${one ? 'Svara med något av det här' : 'Svara för varje rad'}: låt det vara offentligt, gör det privat, eller ta bort det om ingen behöver det.`, '', 'Om det blir privat kan bara medlemmarna öppna det. Andra kan be om att få vara med. Du kan ändra det själv i Teams, i teamets inställningar.']
    : [`You own ${one ? 'a team or group that is' : 'teams or groups that are'} public in Microsoft 365. That means everyone in the organisation can open the files there, and Copilot can use them in answers to anyone here.`, '', ...teams.map((t) => `- ${t}`), '', 'Is that how it should be? Please answer for each one: keep it public, make it private, or delete it because nobody needs it.', '', 'If it becomes private, only the members can open it. Others can ask to join. You can change it yourself in Teams, under Edit team.']), ''].join('\n');
}

/** To the owner of teams with people from other companies. */
export function outsideLetter(lang: Lang, name: string, parts: OutsidePart[], days: number): string {
  const sv = lang === 'sv', who = (p: OutsidePart) => (p.kind === 'Private mail' ? `${sv ? 'Privata adresser hos' : 'Private addresses at'} ${p.name}` : p.kind === 'Other' ? (sv ? 'Okänt företag' : 'Unknown company') : p.name);
  const note = (p: OutsidePart) => (p.state === 'Nobody signs in' ? [sv ? `- Ingen där har loggat in på ${days} dagar` : `- Nobody there has signed in for ${days} days`] : p.state === 'Waiting' ? [sv ? '- Ingen där har tackat ja till inbjudan' : '- Nobody there has accepted the invitation'] : []);
  return [...greet(lang, name), sv ? 'Personer utanför företaget kan öppna team i Microsoft 365. Du äger teamen här nedanför, så du kanske vet om de fortfarande behöver det.' : 'People from outside our company can open teams in Microsoft 365. You own the teams below, so you may know if these people still need them.', '',
    ...parts.flatMap((p) => [who(p), `- ${sv ? 'Personer' : 'People'}: ${list(p.people, 10, lang)}`, `- ${sv ? 'Team' : 'Teams'}: ${list(p.teams, 10, lang)}`, ...note(p), '']),
    sv ? 'Svara för varje företag: behåll, ta bort, eller behåll bara några av personerna. Inget ändras förrän du har svarat.' : 'Please answer for each one: keep, remove, or keep only some of the people. Nothing changes until you have answered.', ''].join('\n');
}

const MFA: Record<Lang, Record<MfaKey, [subject: string, lines: string[]]>> = {
  en: {
    register: ['Add a second step to your work account', ['Your work account is only protected by a password. Please add a second step. It takes a few minutes, and you need your phone.', '', `1. Go to ${PAGE} and sign in.`, '2. Choose Add sign-in method, and then Microsoft Authenticator.', '3. Follow the steps on the screen.', '', 'If you are asked to approve a sign-in that you did not start, say no and tell me.']],
    allowed: ['Your second step needs an update', ['The second step on your work account is of a kind that we no longer allow. Please add a new one before you are stopped at sign-in.', '', `1. Go to ${PAGE} and sign in.`, '2. Choose Add sign-in method, and then Microsoft Authenticator.', '3. Follow the steps on the screen. If you cannot get in, tell me.']],
    admins: ['Add a passkey to your admin account', ['Your account has an admin role, so it needs a second step that cannot be tricked out of you on a fake page. Please add a passkey or a security key.', '', `1. Go to ${PAGE} and sign in.`, '2. Choose Add sign-in method, and then Passkey or Security key.', '3. Follow the steps on the screen.', '', 'If the choice is not there, tell me. It then has to be turned on first.']],
    phone: ['Change to a safer second step', ['You get a text message or a call when you sign in. An app is safer, and easier to use. Please change to it.', '', `1. Go to ${PAGE} and sign in.`, '2. Choose Add sign-in method, and then Microsoft Authenticator.', '3. When it works, make it your default method.']],
  },
  sv: {
    register: ['Lägg till ett andra steg på ditt jobbkonto', ['Ditt jobbkonto skyddas bara av ett lösenord. Lägg till ett andra steg. Det tar några minuter och du behöver din telefon.', '', `1. Gå till ${PAGE} och logga in.`, '2. Välj att lägga till en inloggningsmetod och sedan Microsoft Authenticator.', '3. Följ stegen på skärmen.', '', 'Om du får en fråga om att godkänna en inloggning som du inte har startat, säg nej och hör av dig till mig.']],
    allowed: ['Ditt andra steg behöver bytas', ['Det andra steget på ditt jobbkonto är av en sort som vi inte längre tillåter. Lägg till ett nytt innan du blir stoppad vid inloggningen.', '', `1. Gå till ${PAGE} och logga in.`, '2. Välj att lägga till en inloggningsmetod och sedan Microsoft Authenticator.', '3. Följ stegen på skärmen. Om du inte kommer in, hör av dig till mig.']],
    admins: ['Lägg till en nyckel på ditt adminkonto', ['Ditt konto har en administratörsroll. Därför behöver det ett andra steg som ingen kan lura av dig på en falsk sida. Lägg till en nyckel (passkey) eller en säkerhetsnyckel.', '', `1. Gå till ${PAGE} och logga in.`, '2. Välj att lägga till en inloggningsmetod och sedan nyckel (passkey) eller säkerhetsnyckel.', '3. Följ stegen på skärmen.', '', 'Om valet inte finns, hör av dig till mig. Då måste det slås på först.']],
    phone: ['Byt till ett säkrare andra steg', ['Du får ett sms eller ett samtal när du loggar in. En app är säkrare och enklare att använda. Byt till den.', '', `1. Gå till ${PAGE} och logga in.`, '2. Välj att lägga till en inloggningsmetod och sedan Microsoft Authenticator.', '3. När det fungerar, gör den till din standardmetod.']],
  },
};
/** The same text to many. Bcc, so that nobody sees who else is missing MFA. */
export function mfaMail(lang: Lang, key: MfaKey, to: string[]): string {
  const [subject, lines] = MFA[lang][key]; return [`Bcc: ${to.join('; ')}`, `Subject: ${subject}`, '', ...greet(lang, ''), ...lines, ''].join('\n');
}
export const mfaText = (lang: Lang, key: MfaKey) => MFA[lang][key][1].join('\n');

/** Asks a Global Administrator if the other roles are enough. */
export function roleText(lang: Lang, others: string[]): string {
  const one = others.length === 1, all = others.join(', ');
  return lang === 'sv' ? `Du är Global administratör, och du har också ${one ? 'en mindre roll' : `${others.length} mindre roller`}: ${all}. Behöver du fortfarande vara Global administratör, eller räcker ${one ? 'den mindre' : 'de mindre'}? Om du behöver den, berätta vad du använder den till.`
    : `You are Global Administrator, and you also have ${one ? '1 smaller role' : `${others.length} smaller roles`}: ${all}. Do you still need to be Global Administrator, or ${one ? 'is the smaller one' : 'are the smaller ones'} enough? If you need it, tell me what for.`;
}

const HEAD: Record<Lang, Record<QuestionKey, string>> = {
  en: { register: 'Add a second step to your account', allowed: 'Change your second step', admins: 'Add a passkey', phone: 'Move from text messages to an app', role: 'Your admin role', open: 'Teams that everyone can open', tidy: 'Teams that nobody uses', secrets: 'Apps with a secret that runs out', outside: 'People from outside', owners: 'Share the ownership' },
  sv: { register: 'Lägg till ett andra steg på kontot', allowed: 'Byt ditt andra steg', admins: 'Lägg till en nyckel (passkey)', phone: 'Byt från sms till en app', role: 'Din administratörsroll', open: 'Team som alla kan öppna', tidy: 'Team som ingen använder', secrets: 'Appar med en hemlighet som går ut', outside: 'Personer utanför företaget', owners: 'Dela på ägarskapet' },
};
/** One message with everything there is to ask one person. */
export function questionsLetter(lang: Lang, to: { name: string; email: string }, parts: { key: QuestionKey; body: string }[], /** When they were asked before, for a reminder. */ asked?: string): string {
  const sv = lang === 'sv', many = parts.length > 1, c = parts.length;
  return [`To: ${to.email}`, `Subject: ${asked ? (sv ? 'Påminnelse: ' : 'Reminder: ') : ''}${sv ? `${many ? `${c} frågor` : 'En fråga'} om Microsoft 365` : `${many ? `${c} questions` : 'A question'} about Microsoft 365`}`, '', ...greet(lang, to.name),
    asked ? (sv ? `Den ${day(asked, lang)} skickade jag ${many ? 'några frågor' : 'en fråga'} till dig om Microsoft 365. Jag behöver fortfarande ditt svar, så här kommer ${many ? 'de' : 'den'} igen.` : `On ${day(asked, lang)} I sent you ${many ? 'some questions' : 'a question'} about Microsoft 365. I still need your answer, so here ${many ? 'they are' : 'it is'} again.`)
    : sv ? `Jag går igenom vårt Microsoft 365 och behöver din hjälp med ${many ? `${c} saker` : 'en sak'}.` : `I am going through our Microsoft 365, and I need your help with ${many ? `${c} things` : 'one thing'}.`, '',
    ...parts.flatMap((p, i) => [`${many ? `${i + 1}. ` : ''}${HEAD[lang][p.key].toLocaleUpperCase(sv ? 'sv-SE' : 'en-GB')}`, '', p.body, '']), sv ? 'Tack' : 'Thank you', ''].join('\n');
}
/** The text of a letter without its greeting. */
export const letterBody = (letter: string) => letter.slice(letter.indexOf(',\n\n') + 3).trim();

/** The words in the Excel list. A new language needs no change where the answers are read, since every language is tried. */
export const REVIEW_SHEET = {
  en: { title: 'Access review', space: 'Team or group', name: 'Name', account: 'Account', type: 'Type', access: 'Access', check: 'Worth a question', keep: 'Keep (yes or no)', comment: 'Comment', reference: 'Reference', yes: 'yes', no: 'no', error: ['Not a valid answer', 'Choose yes or no.'], unknown: 'Account not in the user list', words: {} },
  sv: { title: 'Åtkomstgranskning', space: 'Team eller grupp', name: 'Namn', account: 'Konto', type: 'Typ', access: 'Åtkomst', check: 'Värt en fråga', keep: 'Behåll (ja eller nej)', comment: 'Kommentar', reference: 'Referens', yes: 'ja', no: 'nej', error: ['Svaret går inte att använda', 'Välj ja eller nej.'], unknown: 'Kontot finns inte i användarlistan', words: { Person: 'Person', Guest: 'Gäst', Unknown: 'Okänt', Owner: 'Ägare', Member: 'Medlem', 'Account turned off': 'Kontot är avstängt', 'Guest who never accepted the invitation': 'Gäst som aldrig har tackat ja till inbjudan', 'Guest from outside': 'Gäst utifrån', 'No recorded sign-in': 'Ingen inloggning registrerad', 'Lantern could not read this account': 'Kontot kunde inte läsas', 'The answer was no last time': 'Svaret var nej förra gången', 'Not on the last list': 'Fanns inte på förra listan' } },
} satisfies Record<Lang, { error: [string, string]; words: Record<string, string> } & Record<string, unknown>>;
/** A type, an access or a reason in the language of the list. */
export function reviewWord(lang: Lang, s: string): string {
  if (lang === 'en') return s;
  const days = /^Not signed in for (\d+) days$/.exec(s)?.[1]; return days ? `Inte inloggad på ${days} dagar` : ((REVIEW_SHEET[lang].words as Record<string, string>)[s] ?? s);
}

/** To the owner of teams where nothing happens. */
export function tidyLetter(lang: Lang, name: string, teams: { name: string; last: string | null }[]): string {
  const one = teams.length === 1, line = (t: (typeof teams)[number]) => `- ${t.name}${t.last ? (lang === 'sv' ? `, senast använt ${day(t.last, lang, true)}` : `, last used ${day(t.last, lang, true)}`) : lang === 'sv' ? ', ingen aktivitet registrerad' : ', no activity recorded'}`;
  return [...greet(lang, name), ...(lang === 'sv'
    ? [`Du äger ${one ? 'ett team eller en grupp' : 'team eller grupper'} i Microsoft 365 som ingen verkar använda längre:`, '', ...teams.map(line), '', `${one ? 'Vad vill du göra med det?' : 'Svara för varje rad.'} Behåll det, arkivera det så att allt kan läsas men inte ändras, eller ta bort det.`, '', 'Titta först om det finns något som behöver sparas, till exempel avtal. Inget händer förrän du har svarat.']
    : [`You own ${one ? 'a team or group' : 'teams or groups'} in Microsoft 365 that nobody seems to use any more:`, '', ...teams.map(line), '', `${one ? 'What should happen to it?' : 'Please answer for each one.'} Keep it, archive it so that everything can be read but not changed, or delete it.`, '', 'Please look for anything that must be saved first, such as contracts. Nothing happens until we have your answer.']), ''].join('\n');
}

/** To an owner of teams that look like the same thing twice. */
export function lookAlikeLetter(lang: Lang, name: string, sets: { name: string; type: 'Team' | 'Group'; last: string | null | undefined; files: number | null }[][]): string {
  const sv = lang === 'sv', one = sets.length === 1;
  const line = (t: (typeof sets)[number][number]) => `- ${t.name} (${[sv ? (t.type === 'Team' ? 'team' : 'grupp') : t.type.toLowerCase(), ...(t.last === undefined ? [] : [t.last ? `${sv ? 'senast använt' : 'last used'} ${day(t.last, lang, true)}` : sv ? 'ingen aktivitet registrerad' : 'no activity recorded']), ...(t.files === null ? [] : [sv ? `${t.files} ${t.files === 1 ? 'fil' : 'filer'}` : `${t.files} ${t.files === 1 ? 'file' : 'files'}`])].join(', ')})`;
  return [...greet(lang, name), ...(sv
    ? ['Vi har team eller grupper i Microsoft 365 som liknar varandra, och du äger minst en i varje lista:', '', ...sets.flatMap((s) => [...s.map(line), '']), `Behövs ${one ? 'alla' : 'alla i varje lista'}? Om inte, vilken ska vi behålla? Om de är till för olika saker, föreslå gärna tydligare namn.`, '', 'Inget händer förrän du har svarat. Filer som behövs flyttar vi först.']
    : ['We have teams or groups in Microsoft 365 that look alike, and you own at least one in each list:', '', ...sets.flatMap((s) => [...s.map(line), '']), `Are they all needed${one ? '' : ', in each list'}? If not, which one should we keep? If they are for different things, please suggest clearer names.`, '', 'Nothing happens until we have your answer. Files that are needed are moved first.']), ''].join('\n');
}

/** For someone who is alone with something. The empty lines are for the answers. */
export function handoverLetter(lang: Lang, name: string, x: { teams: string[]; apps: { name: string; ends: string }[]; roles: string[] }): string {
  const sv = lang === 'sv', part = (title: string, items: string[], ask: string[]) => (items.length ? [title, '', ...items.flatMap((i) => [`- ${i}`, ...ask.map((a) => `  ${a}:`), '']), ''].slice(0, -1) : []), who = sv ? 'Vem kan ta över' : 'Who can take over';
  return [...greet(lang, name), ...(sv
    ? ['Om du är sjuk eller ledig finns det saker i Microsoft 365 som ingen annan kan ta hand om i dag. Fyll i raderna nedan, så att någon annan kan rycka in.', '',
      ...part('APPAR SOM BARA DU ÄGER', x.apps.map((a) => `${a.name}, slutar fungera ${day(a.ends, lang, true)} om ingen förnyar`), ['Vad används den till', 'Var körs den', who]), ...part('TEAM OCH GRUPPER SOM BARA DU ÄGER', x.teams, [who]), ...part('ROLLER SOM BARA DU HAR', x.roles, ['Vad använder du den till', who]), 'Skriv aldrig lösenord eller hemligheter i svaret.']
    : ['If you are ill or on holiday, there are things in Microsoft 365 that nobody else can look after today. Please fill in the lines below, so that someone else can step in.', '',
      ...part('APPS THAT ONLY YOU OWN', x.apps.map((a) => `${a.name}, stops on ${day(a.ends, lang, true)} if nobody renews it`), ['What is it used for', 'Where does it run', who]), ...part('TEAMS AND GROUPS THAT ONLY YOU OWN', x.teams, [who]), ...part('ROLES THAT ONLY YOU HAVE', x.roles, ['What do you use it for', who]), 'Never write passwords or secrets in the answer.']), ''].join('\n');
}

/** To everyone in a team or group that is closed. The day is filled in by hand. */
export function closingLetter(lang: Lang, name: string, type: 'team' | 'group'): string {
  const sv = lang === 'sv', it = sv ? (type === 'team' ? 'Teamet' : 'Gruppen') : `The ${type}`, neuter = type === 'team';
  return [...greet(lang, ''), ...(sv
    ? [`${it} ${name} stängs den [datum].`, '', 'Innan dess:', '', '- spara eller flytta filer som behövs', '- säg till om något annat använder dem, till exempel ett formulär, ett flöde eller en länk på en webbsida', `- säg till om du tycker att ${neuter ? 'det' : 'den'} ska vara kvar`, '', `Efter den dagen kan ingen öppna ${neuter ? 'det' : 'den'}. Upptäcker du att något saknas, hör av dig inom 30 dagar.`]
    : [`${it} ${name} closes on [date].`, '', 'Before that:', '', '- save or move the files you need', '- tell me if something else uses them, such as a form, a flow or a link on a web page', '- tell me if you think it should stay', '', 'After that day nobody can open it. If you find that something is missing, tell me within 30 days.']), ''].join('\n');
}

/** To a company that you stop working with. The day is filled in by hand. */
export function exitLetter(lang: Lang, people: string[], apps: string[]): string {
  const sv = lang === 'sv', part = (title: string, xs: string[]) => (xs.length ? [title, '', ...xs.map((x) => `- ${x}`), ''] : []);
  return [...greet(lang, ''), ...(sv
    ? ['Vårt samarbete tar slut. Den [datum] stänger vi er åtkomst till vårt Microsoft 365.', '', ...part('De här kontona stängs:', people), ...part('De här apparna går vi igenom, och stänger de vi inte behöver:', apps), 'Innan dess ber vi er att:', '', '- lämna över filer och dokumentation som är våra', '- säga till om något hos oss slutar fungera när kontona stängs', '- berätta vilka lösenord, nycklar och certifikat ni har till våra system, utan att skicka själva lösenorden', '- ta bort våra uppgifter hos er enligt avtalet, och bekräfta när det är gjort']
    : ['Our work together is ending. On [date] we close your access to our Microsoft 365.', '', ...part('These accounts will be closed:', people), ...part('We will go through these apps, and close the ones we do not need:', apps), 'Before then, please:', '', '- hand over files and documentation that belong to us', '- tell us if something here stops working when the accounts are closed', '- tell us which passwords, keys and certificates you have for our systems, without sending the passwords', '- delete our data on your side as the contract says, and confirm when it is done']), ''].join('\n');
}

export interface SecretLine { app: string; type: 'Secret' | 'Certificate'; ends: string; /** Nothing replaces it, it has run out, or there is a newer one. */ state: 'renew' | 'check' | 'switch' }
/** To the owner of apps where a secret or certificate runs out. */
export function secretsLetter(lang: Lang, name: string, rows: SecretLine[]): string {
  const sv = lang === 'sv', one = new Set(rows.map((r) => r.app)).size === 1;
  const line = (r: SecretLine) => { const what = sv ? (r.type === 'Secret' ? 'hemligheten' : 'certifikatet') : r.type === 'Secret' ? 'the secret' : 'the certificate', on = day(r.ends, lang, true);
    return `- ${r.app}: ${r.state === 'renew' ? (sv ? `${what} går ut den ${on}, och det finns inget som ersätter` : `${what} runs out on ${on}, and nothing replaces it`) : r.state === 'switch' ? (sv ? `${what} går ut den ${on}. Det finns en nyare. Är det den som används?` : `${what} runs out on ${on}. There is a newer one. Is that the one in use?`) : sv ? `${what} gick ut den ${on}, och inget har ersatt. Fungerar appen fortfarande?` : `${what} ran out on ${on}, and nothing replaced it. Does the app still work?`}`; };
  return [...greet(lang, name), ...(sv
    ? [`Du äger ${one ? 'en app' : 'appar'} i Microsoft 365 som loggar in med en hemlighet (client secret) eller ett certifikat. När den tiden är slut stannar det som använder appen:`, '', ...rows.map(line), '', `Används ${one ? 'appen' : 'apparna'} fortfarande? Skapa i så fall en ny hemlighet eller ett nytt certifikat i god tid, lägg in det där appen körs och testa. Säg till om ${one ? 'den inte behövs' : 'någon inte behövs'} längre.`, '', 'Skicka aldrig en hemlighet i mejl eller chatt.']
    : [`You own ${one ? 'an app' : 'apps'} in Microsoft 365 that ${one ? 'signs' : 'sign'} in with a secret or a certificate. When it runs out, whatever uses the app stops:`, '', ...rows.map(line), '', `Is ${one ? 'the app' : 'each app'} still used? If so, make a new secret or certificate in good time, put it where the app runs, and test it. If not, please tell me.`, '', 'Never send a secret by mail or chat.']), ''].join('\n');
}

/** To the owner of teams that a new colleague may need. The name is filled in by whoever sends it. */
export function newColleagueLetter(lang: Lang, name: string, like: string | null, teams: string[]): string {
  const one = teams.length === 1;
  return [...greet(lang, name), ...(lang === 'sv'
    ? [`[Namn] börjar hos oss och ska ha samma arbetsuppgifter som ${like ?? 'du'}. Du äger ${one ? 'det här teamet eller den här gruppen' : 'de här teamen och grupperna'} i Microsoft 365:`, '', ...teams.map((t) => `- ${t}`), '', `Behöver [Namn] vara med${one ? '' : ' i dem'} för att göra sitt jobb? ${one ? 'Svara ja eller nej' : 'Svara ja eller nej för varje rad'}. Inget läggs till förrän du har svarat.`]
    : [`[Name] is starting here and will do the same work as ${like ?? 'you'}. You own ${one ? 'this team or group' : 'these teams and groups'} in Microsoft 365:`, '', ...teams.map((t) => `- ${t}`), '', `Does [Name] need to be a member to do the job? Please answer yes or no${one ? '' : ' for each one'}. Nothing is added until we have your answer.`]), ''].join('\n');
}

/** Goes with the Excel list, and uses the same words. */
export function reviewLetter(lang: Lang, name: string, spaces: string[], date: Date | string, again = false): string {
  const what = spaces.length === 1 ? `"${spaces[0]}"` : null, on = day(date, lang, true);
  return [...greet(lang, name), ...(lang === 'sv'
    ? [`Du äger ${what ?? `${spaces.length} team och grupper`} i Microsoft 365. Kontrollera vilka som har åtkomst.`, '', 'Öppna den bifogade listan. Välj ja under "Behåll" för varje person som fortfarande behöver åtkomst, och nej för dem som inte gör det. Kolumnen "Värt en fråga" visar var du bör titta först.' + (again ? ' Där står också vilka som inte fanns på förra listan, och vilka du svarade nej för förra gången.' : ''), '', `Listan visar åtkomsten den ${on}. Inget ändras förrän vi har fått ditt svar. Skicka tillbaka listan till mig.`]
    : [`You own ${what ?? `${spaces.length} teams and groups`} in Microsoft 365. Please check who has access.`, '', 'Open the attached list. For each person, choose yes under "Keep" if they still need access, and no if they do not. The column "Worth a question" shows where to look first.' + (again ? ' It also shows who was not on the last list, and who you said no to last time.' : ''), '', `The list shows the access on ${on}. Nothing changes until we have your answer. Please send the list back to me.`]), ''].join('\n');
}
export const reviewSubject = (lang: Lang) => (lang === 'sv' ? 'Vilka ska ha åtkomst till dina team?' : 'Who should have access to your teams?');
export function reviewReminder(r: { ownerName: string; dueDate: string | null; sentAt: string | null }, lang: Lang = 'en'): string {
  return [...greet(lang, r.ownerName), ...(lang === 'sv'
    ? [`${r.sentAt ? `Den ${day(r.sentAt, lang)} skickade jag` : 'Jag har skickat'} en lista över vilka som har åtkomst till dina team och grupper i Microsoft 365.${r.dueDate ? ` Svaret skulle ha kommit den ${day(r.dueDate, lang)}.` : ''}`, '', 'Svara för varje person i listan och skicka tillbaka listan. Om du inte längre äger teamen, berätta vem som gör det.']
    : [`${r.sentAt ? `On ${day(r.sentAt, lang)} I sent you a list` : 'I sent you a list'} of the people who have access to your teams and groups in Microsoft 365.${r.dueDate ? ` The answer was due on ${day(r.dueDate, lang)}.` : ''}`, '', 'Please choose yes or no for each person and send the list back. If you no longer own these teams, tell me who does.']), ''].join('\n');
}

export interface ChangePart { what: string; who: string; detail: string; at: Date | string | null; /** The log names more than one, so this person may not be the one. */ several: boolean }
const SETTING_SV: Record<string, string> = {
  'Who can invite guests': 'Vem som kan bjuda in gäster', 'What guests can see': 'Vad gäster kan se', 'Users can register apps': 'Användare kan registrera appar', 'Users can approve apps': 'Användare kan godkänna appar', 'Security defaults': 'Säkerhetsstandarder (security defaults)',
  'Sharing outside the organisation': 'Delning utanför organisationen', 'Which domains': 'Vilka domäner man kan dela med', 'Guests can share further': 'Gäster kan dela vidare', 'Old sign-in methods allowed': 'Gamla inloggningsmetoder tillåts', 'Signs out idle browsers': 'Utloggning av webbläsare som inte används',
};
/** A change in one sentence, without its ending. In Swedish, details that are English sentences are left out. */
export function changeLine(lang: Lang, c: Pick<ChangePart, 'what' | 'who' | 'detail'>): string {
  const sv = lang === 'sv', { who } = c, detail = sv ? c.detail.replace(/ and (\d+) more\b/g, ' och $1 till').replace(', for a part of the tenant', ', för en del av organisationen').replace(/, through /, ', genom ') : c.detail, after = detail.slice(detail.indexOf(': ') + 2);
  switch (c.what) {
    case 'Role given': return sv ? `${who} fick rollen ${detail}` : `${who} got the role ${detail}`;
    case 'Opened to everyone': return sv ? `${who} öppnades för alla i organisationen` : `${who} was opened to everyone in the organisation`;
    case 'New application with access': case 'Application got more access': { const all = c.detail.startsWith('For all users'); return sv ? `Appen ${who} fick de här behörigheterna${all ? ' för alla användare' : ', utan att någon är inloggad'}: ${after}` : `The app ${who} got these permissions${all ? ' for all users' : ', without anyone signed in'}: ${after}`; }
    case 'New application credential': return sv ? `Appen ${who} fick en ny hemlighet eller ett nytt certifikat` : `The app ${who} got a new secret or certificate`;
    case 'Policy no longer enforced': return sv ? `Policyn ${who} gäller inte längre` : `The policy ${who} is no longer enforced`;
    case 'Policy removed': return sv ? `Policyn ${who} togs bort` : `The policy ${who} was removed`;
    case 'New exception in a policy': return sv ? `Policyn ${who} fick ett nytt undantag: ${detail.replace(/an account without a known name/g, 'ett konto utan känt namn').replace(/a group without a known name/g, 'en grupp utan känt namn')}` : `The policy ${who} got a new exception: ${detail}`;
    case 'Policy settings changed': return sv ? `Inställningarna i policyn ${who} ändrades` : `The settings of the policy ${who} were changed. ${detail.replace(/\.$/, '')}`;
    case 'No longer has MFA': return sv ? `${who} har inte längre MFA` : `${who} no longer has MFA`;
    case 'Tenant setting changed': return sv ? `Inställningen "${SETTING_SV[who] ?? who}" ändrades` : `The setting "${who}" was changed. ${detail.replace(/\.$/, '')}`;
    default: return sv ? who : `${c.what}: ${who}, ${detail.replace(/\.$/, '')}`;
  }
}
/** To the person that the audit log names. It also has to work when somebody else uses the account. */
export function changeLetter(lang: Lang, to: { name: string; email: string | null }, changes: ChangePart[]): string {
  const sv = lang === 'sv', one = changes.length === 1, unsure = changes.some((c) => c.several);
  const line = (c: ChangePart) => `- ${c.at ? `${day(c.at, lang)}: ` : ''}${changeLine(lang, c)}${c.several && !changes.every((x) => x.several) ? (sv ? ' (loggen nämner flera personer)' : ' (the log names several people)') : ''}`;
  return [...(to.email ? [`To: ${to.email}`] : []), `Subject: ${sv ? `Var det du som gjorde ${one ? 'den här ändringen' : 'de här ändringarna'}?` : `Did you make ${one ? 'this change' : 'these changes'}?`}`, '', ...greet(lang, to.name),
    sv ? `Enligt loggen i Microsoft 365 har ${unsure ? 'du kanske' : 'du'} gjort ${one ? 'den här ändringen' : 'de här ändringarna'}:` : `The log in Microsoft 365 says that you ${unsure ? 'may have ' : ''}made ${one ? 'this change' : 'these changes'}:`, '', ...changes.map(line), '',
    sv ? `Var ${one ? 'den' : 'de'} planerad${one ? '' : 'e'}? Berätta kort varför, gärna med ett ärendenummer.` : `Was ${one ? 'it' : 'each of them'} planned? Tell me briefly why, with a case number if there is one.`, '',
    sv ? 'Om du inte känner igen det här, ring mig direkt. Då kan någon annan använda ditt konto.' : 'If you do not recognise this, call me right away. Somebody else may then be using your account.', '', sv ? 'Tack' : 'Thank you', ''].join('\n');
}
