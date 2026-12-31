# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com), and versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

## [0.62.0] - 2026-12-31

### Added

- If you delete it, for every team and Microsoft 365 group: which sign-in policies and admin roles depend on it, if it is in use, how many files go with it, which guests have nothing left, and what to do in which order
- A message to the members in English or Swedish, and a script that archives the team first. There is no script that deletes

### Changed

- A team under Unused teams opens on what stops if you delete it

## [0.61.0] - 2026-12-31

### Added

- Not what it seems, under Threat signals: guests from a domain that looks like yours or a partner's, guests with the name of an administrator, a colleague or a function, and apps that are named like Microsoft without a verified publisher
- Programs that attackers are known to use after taking over an account, such as rclone, found by application ID
- What to do for each kind, and a job under Ready to do for the most urgent ones

## [0.60.0] - 2026-12-31

### Added

- When you stop working with a company: open a company under Intelligence graph, Outside, to see its accounts, admin roles, teams, apps, mail records and exceptions from sign-in policies, with the order to close them in
- A script that turns off the accounts of one company and can turn them on again. Accounts with an admin role are left alone
- A message to the company in English or Swedish, about files, passwords and your data

### Changed

- A company under Outside opens its own page instead of the list of guests

## [0.59.0] - 2026-12-31

### Added

- Ways around, under Identity: the groups that your Conditional Access policies use, who can put people in them, and what to do about it. A public team that lets people out of a policy comes first
- Who can change the rules: every person and app that can change the policies or those groups, through which role or permission, and which of them to look at first
- A job under Ready to do when anyone can join a group that lets people out

### Changed

- Assessments also read the kind and the owners of the groups that a policy uses. No new permission is needed

## [0.58.0] - 2026-12-31

### Added

- Security questions, under Compliance: 12 questions that insurance companies and customers often ask, answered yes, partly or no from the evidence, with numbers to paste in the form
- Nine questions that Lantern cannot answer, such as backup and training, with where to look
- Questions and answers in English or Swedish, following the language for messages
- A new report, Answers to security questions, as Word, PDF, CSV and JSON, with what to do to answer yes

## [0.57.0] - 2026-12-31

### Added

- Key people, in the Intelligence graph: who is the only one that can look after teams, apps and admin roles, what happens if that person is away, and who could step in
- A handover note for each person to fill in, in English or Swedish
- How many teams would have no active owner if the people with the most teams were away at once
- A ready job when only one person is Global Administrator, looks after an app that soon stops, or is alone with a lot

## [0.56.0] - 2026-12-31

### Added

- Look alike, on the SharePoint page: teams and groups that have nearly the same name or the same people, side by side with activity, files, members and owners
- Easy to mix up: a warning when both are in use, and only one of them is open to everyone or has guests
- Which one to keep, when the activity is known, and a message to one owner for each set, in English or Swedish
- A ready job on Remediation for the owners to ask

## [0.55.0] - 2026-12-31

### Added

- Before you turn it on, under Policies in Identity: for every Conditional Access policy that is off or only reports, who would be stopped, who has to do something first, and what another policy already does
- A warning when no Global Administrator is sure to get in after the change. There is no script until an emergency account is left out
- What to do in which order, as a checklist, with a message to the people who have to register MFA
- A script to review that moves the policy one step, from off to report-only or from report-only to on. `-Undo` puts it back, and it stops if someone has changed the policy
- A query for Azure Monitor that lists the sign-ins a report-only policy would have stopped

## [0.54.0] - 2026-12-31

### Added

- If it leaks, for every application under Access: what someone could do with a leaked secret, what stops when the app is turned off, and what to do in which order. With a checklist, a script to review and what the audit log says about the app
- The script turns off the app and lists every secret, certificate and federated credential that is left. It removes secrets only when you start it with `-RemoveSecrets`
- A query for Azure Monitor that shows which secret was used, and from where
- Apps to protect first, on the start page of Access: apps that reach far without anyone signing in, and have a known weakness

## [0.53.0] - 2026-12-31

### Added

- Before you buy more, on the Licences page: say how many you need of a product, and see how many are free, can be taken back now, or can be taken back when a mailbox is saved. Then how many you have to buy
- Licences that may not be needed: one piece of advice for each licence on accounts that are turned off, are not used or have a larger licence with the same content. Knows which licences hold a mailbox, files or a phone number
- A script that takes back the licences where nothing is lost. It checks each account again when it runs, and leaves licences that come from a group
- Take back licences is in Ready to do

### Changed

- The list Accounts to review on the Licences page is replaced by the new one, with one line for each licence

### Fixed

- Business Apps (free) was counted as a paid licence

## [0.52.0] - 2026-12-31

### Added

- Secrets, under Identity, takes the place of Credentials: one piece of advice for every app secret and certificate. Says which to renew before something stops, which ran out and may have stopped something already, which are left from a renewal and which nobody seems to use. With a message to one owner of each app in English or Swedish
- A script that removes secrets that have run out. It checks each date again when it runs, and skips any that still work
- The question to owners is in Who to ask, and both jobs are in Ready to do
- Lantern now keeps the ids of who owns an app registration. It uses a permission that Lantern already has

### Changed

- Secrets and certificates in Coming up open the new page
- A long row of tabs moves so that the chosen one can be seen

## [0.51.0] - 2026-12-31

### Added

- Not used, on the SharePoint page: teams and groups with no mail, files, chat or meetings for 180 days, or the limit you have set. Says which can be archived, which are probably empty and which to leave alone since a policy, a role or Viva Engage uses them. With a message to each owner in English or Swedish, and a script that archives the teams
- The same question is in Who to ask, and in Ready to do
- `tools/review.mjs` can look at another demo tenant, with `TENANT`
- New data source: activity in teams and groups, from two Microsoft reports. It uses a permission that Lantern already has, `Reports.Read.All`

## [0.50.0] - 2026-12-31

### Added

- New colleague: open somebody with the same job and see what a new person needs. Compares with similar colleagues and says which teams to add, which to ask the owner about, and what not to copy, such as admin roles and exceptions from sign-in policies. With a checklist, a message to each owner in English or Swedish, and a script that asks for the address of the new account

## [0.49.0] - 2026-12-31

### Added

- Several accounts, on the Identity page: people who seem to have more than one account, worked out from names and addresses. Shows who has an account left open when the ordinary one is turned off, a role on a guest account or on both accounts, a guest with a private address, and accounts that were probably replaced
- If they leave lists the person's other accounts that still work, also in the checklist to copy
- Ready to do tells when somebody has an account left open

## [0.48.0] - 2026-12-31

### Added

- Access reviews that come back: choose every 3, 6 or 12 months, and an owner is due again when the last answer is that old. The next list marks people who were not on the last one and people the owner said no to. Coming up and the briefing say when it is time
- Earlier rounds for each owner, with what has happened since

### Changed

- A new round no longer forgets the earlier answers. A no that is not confirmed as gone goes with it
- When answers are saved, Lantern also keeps the ids of who was on the list, to compare the next one with

## [0.47.0] - 2026-12-31

### Added

- Change report: what changed in the last 30 days, 90 days or year, who did it, what was said about it and what nobody has answered for. As a page, PDF, Word, CSV and JSON. Changes that were marked as put right but are still there come first

## [0.46.0] - 2026-12-31

### Added

- Who is behind the account: administrators whose name is not a person, such as "IT Admin", and those marked as shared. Shows what the audit log says they were used for in the last 29 days, the smallest role for each kind of work, and how to replace the account
- Messages about changes warn when the account may be shared, since the answer can come from the wrong person

### Changed

- Admin accounts whose name is not a person, and that are in use, get the advice **Ask first**

## [0.45.0] - 2026-12-31

### Added

- How to put it back, for every change with high priority: the steps in the admin center, what to think of first, and a script to review when that is safe. Scripts for roles, permissions, secrets, policies that were turned off, groups that were opened and tenant settings. They check how things are now before they change anything
- Whether a change is still in place in the latest assessment. One that is gone says **Already put back**, and one that was answered as put right but is not says **Still in place**

## [0.44.0] - 2026-12-31

### Added

- Ask the person who did it: a ready message to each person that the audit log names for changes without an answer, in English or Swedish. Marked as sent, the changes count as being looked into. The message asks the person to call if they do not recognise the change, since somebody else may be using the account

## [0.43.0] - 2026-12-31

### Added

- Changes are saved, so they can be looked up after the evidence is gone: what changed, who did it and when it was found. Kept for a year, or for the retention time. At most 2,000 per assessment, the most important first
- Answer changes with high priority: expected, being looked into or put right, with a note. Every answer is in the audit log and can be undone
- All saved changes as a table and a CSV file

### Changed

- The briefing leaves out changes that someone has said were meant, and counts those from earlier assessments without an answer
- **Delete assessments** and the retention time cover saved changes too

## [0.42.0] - 2026-12-30

### Added

- Changes say who made them and when, from the audit log in Entra ID. The log is read with a permission that Lantern already has. What was done, by whom, when and the IDs of the objects are kept, and never the values
- Changes in tenant settings: who can invite guests, what guests can see, app registration and consent, security defaults, and sharing in SharePoint and OneDrive
- A changed Conditional Access policy is explained: what it asked for, whom and where before, and now. A policy that got weaker while it is on has high priority
- An exception that was removed from a policy is shown

### Changed

- The briefing names who made the changes to check

## [0.41.0] - 2026-12-30

### Added

- Tenant handbook, under Reports: how the tenant is set up, for a handover or an audit. Administrators, sign-in rules and their exceptions, apps, secrets, domains, licences, teams and outside companies, and a page to fill in by hand. What could not be read is said in its chapter
- Every report can be downloaded as a Word file
- Names instead of codes for six more licences

## [0.40.0] - 2026-12-30

### Added

- Ask everyone at once, under Reviews: one file with an Excel list and a message for each owner who has not been asked, and one button to mark them all as sent. Guests who own a team are left out
- The Excel list for access reviews can be in Swedish. It follows the language of the messages. Answers are read whatever language the list was made in

## [0.39.0] - 2026-12-30

### Added

- Follow up on questions, under Who to ask: mark a message as sent and as answered. After 14 days without an answer the text becomes a reminder. Someone who has answered comes back only when there is something new to ask

## [0.38.0] - 2026-12-30

### Added

- Messages in Swedish. Choose the language under Who to ask, and every message Lantern prepares for the tenant follows: questions, MFA, owners, open teams, outside companies, access reviews and reminders. The app itself is still in English

## [0.37.0] - 2026-12-30

### Added

- Who to ask: every question to owners and administrators, about open teams, people from outside, ownership, roles and MFA, put together in one message for each person. People with a message of their own are left out of the group messages

## [0.36.0] - 2026-12-30

### Added

- Open to everyone, under SharePoint: which public teams and groups to close first, which are probably meant for all, a message to one owner of each, and a script for the sensitive ones. The subject is read from the name in English, Swedish, Norwegian, Danish and German

## [0.35.0] - 2026-12-30

### Added

- Admin role review, under Identity, Privileged: one piece of advice for each administrator, such as an invitation that was never accepted, a smaller role that may be enough, or an account that is also used for mail. With a script that takes the roles from accounts that cannot sign in, and checks each account again first

## [0.34.0] - 2026-12-30

### Added

- Outside companies, in the intelligence graph: which companies guests come from, whether anyone there still signs in, what they reach, and a message to the person who can say if you still work with them. Also a list of domains in use

## [0.33.0] - 2026-12-30

### Added

- Ready to do, on the dashboard: jobs where Lantern has already found who and what, with a message, a script, a DNS text or a list prepared. The most urgent first, and each opens the page where it is

## [0.32.0] - 2026-12-30

### Added

- MFA methods, under Identity: what each person has registered, from nothing to phishing-resistant, and the next step for each. Also finds people whose only method is turned off in your settings, and says how many would lose MFA if you turned off text messages and calls
- A ready message for each group: register MFA, move from text messages to the app, add a method that is allowed, and give administrators a passkey. The addresses are on the Bcc line, so nobody sees who else is missing MFA

### Changed

- Under Identity, Conditional Access is now called Policies, Applications is called Apps, and Risky users is called Risky

### Fixed

- What if and If taken over missed that someone only has a phone number for MFA, when an email address for password reset was registered too

## [0.31.0] - 2026-12-30

### Added

- Signing in, on every person under Access: what happens when the person signs in from a browser, from Office apps, to the admin portals, from an old mail program, or with a code typed on another device. Blocked, asked for more, or let in with only a password
- For each Conditional Access policy, whether it applies to the person and why not. An exception by name, through a group or through a role is shown first
- A warning when a policy asks for MFA that the person has not registered, or for a phishing-resistant method that Lantern cannot find

### Changed

- The names under Not protected now open Signing in, which explains the reason

## [0.30.0] - 2026-12-30

### Added

- Conditional Access, under Identity, now says in words what each policy does, how many accounts it reaches and how many are exceptions
- Policies to look at: on but reaches nobody, only reports since long ago, asks for nothing, has no exception at all, names accounts or groups that are gone, or repeats another policy
- A text file that describes every policy, with the names of everyone who is left out, for an audit or a handover
- Lantern now also reads session limits and when a policy was last changed. It uses permissions it already has

## [0.29.0] - 2026-12-30

### Added

- Changes, under Intelligence graph, now covers your email domains. It tells when mail goes to another server, when a new service may send mail as you, when SPF, DKIM or DMARC gets weaker or stops working, when DMARC reports go to another address, and when a domain is added or removed
- The most serious of these are also in Briefing and in notifications

## [0.28.0] - 2026-12-30

### Added

- Say what an account is for. Open a person under Access and choose emergency account, used by a system, shared by several people, or test account. It is saved in Lantern, not in Microsoft 365, and each change is in the audit log
- The answers follow it. A marked account no longer counts as an active owner and is never suggested as one. An emergency account is planned as an exception from MFA policies and never called unused. An account that a system or several people use stays out of the script that removes unused access. The suggested Copilot pilot only has people in it
- When you have marked your emergency accounts, Privileged lists those and stops guessing
- Used as, a column and filter under Users and Guests when something is marked

The score and the controls do not change when you mark an account.

## [0.27.0] - 2026-12-30

### Added

- Owners, under Intelligence graph: teams and groups that depend on one person, or on nobody. An owner who has left, is turned off or has stopped signing in does not count, so it also finds teams that look fine on paper
- Suggested new owners with a reason for each, a message to every person who is alone, and a script that adds the owners you keep

## [0.26.0] - 2026-12-30

### Added

- Email domains: whether someone else can send mail that looks like it comes from you. Reads SPF, DKIM and DMARC for each of your domains, says what it means, and gives the records to publish, as a text for whoever runs your DNS
- Three controls for this, in a new area called Email: EM-001 for SPF, EM-002 for DKIM and EM-003 for DMARC. They count in the score, so it can change without anything having changed in the tenant
- New data source: public DNS. Lantern looks up the names of your verified domains through the DNS server it runs with

### Fixed

- An assessment that is older than a kind of data now says that it was not collected, instead of failing

## [0.25.0] - 2026-12-30

### Added

- Emergency accounts, on Privileged under Identity: which accounts get you back in if a policy, your own domain or your local Active Directory locks everyone else out, and what is missing on each. Follows the guidance from Microsoft: two accounts, only in the cloud, outside the policies, with a passkey, tested every 90 days
- A ready query for Azure Monitor that finds every sign-in with those accounts
- If taken over now says when no policy asks the account for more than a password

## [0.24.0] - 2026-12-30

### Added

- Not protected, under Identity: person by person, whether an enforced policy always asks for more than a password, and if not, exactly why. An exception by name, through a group or through a role, a policy that only reports, or one that only covers some apps. The reasons are counted, so you see which one to close first
- New data source for this: the members of the groups that Conditional Access policies include or exclude. It uses permissions Lantern already has
- Access changes tells when someone joins a group that is an exception in a policy

### Changed

- What if now knows the people in excluded groups, also when they are security groups

## [0.23.0] - 2026-12-30

### Added

- App review, under Identity: every app from others than Microsoft that can reach a lot, in plain words, when it last signed in and what to do about it. The safest to remove come first, with a script that turns off sign-in and deletes nothing
- New data source for this: the sign-in dates of apps. It uses a permission Lantern already has. Microsoft only offers it as a beta, and no score depends on it

## [0.22.0] - 2026-12-30

### Added

- Monthly report for management: what is now in place, what is not any more, the three most important things, who does what, and the risks you have accepted. As a page, PDF, CSV and JSON

## [0.21.0] - 2026-12-30

### Added

- My tasks: what you own and what waits for your approval, in every tenant you have access to. Late tasks come before the rest, and tasks with a date but no owner are listed too

## [0.20.0] - 2026-12-30

### Added

- Give each step of a change plan an owner and a date. They become tasks in Remediation, and the task says which step it is

### Changed

- Several together in What if starts without the changes you have accepted or marked as not relevant. You can still choose them
- Saving a plan that says the same as before leaves no extra line in the activity and the audit log

## [0.19.0] - 2026-12-30

### Added

- What if, several together: choose changes and get one plan. The order to do them in, what each step is worth after the ones before, who is affected by which step, and a text for a ticket

### Changed

- The total for all changes in What if now cleans up accounts and guests first, in the same order as the plan

## [0.18.0] - 2026-12-29

### Changed

- Notifications say what is wrong. Before, they named the check, which reads as if all is well
- A credential that runs out gives a notification when it comes inside your warning time, with 14 and 7 days left, and when it has run out. Before, it gave one at every assessment, also when a newer credential was in place
- A finding in something that could not be read before is no longer called new or worse
- What you have accepted or marked as not relevant gives no notification

## [0.17.0] - 2026-12-29

### Added

- Briefing for all tenants: one page with where to go first, how each score moved, what is now in place, the next thing to do and the problems they share. Copy it, save it or print it
- Start here on All tenants brings up credentials that run out within 30 days with nothing to replace them

### Changed

- The most serious reason decides which tenant comes first on All tenants, so many small things no longer outweigh a serious one
- All shared problems can be opened, not only the first six

## [0.16.0] - 2026-12-29

### Added

- Copilot readiness, person by person: who is ready, what is in the way for the rest, and who already has Copilot with something to fix. Missing data gives not known, never ready
- A suggested pilot group of 10, 25 or 50 people who are ready and come from as many teams as possible

## [0.15.0] - 2026-12-29

### Added

- Coming up: everything with an end date in one list. Application secrets and certificates, accepted risks, tasks and access reviews. Save it as a calendar file. A secret with nothing to replace it is marked, since an integration that uses it stops that day
- Briefing brings up integrations that can stop soon, access that is still there after an owner said no, and owners who are late with an answer

## [0.14.0] - 2026-12-29

### Added

- All tenants has a Start here list: which tenant needs someone first, and why. A failed or old assessment, something that got worse, critical findings, late tasks and late access reviews
- All tenants shows the same problem in several tenants, so that one fix can be used in each of them. What you have accepted is left out

## [0.13.0] - 2026-12-29

### Added

- Access reviews remember where every owner stands: not sent, waiting, late, answered or done. Save the answers, and the next assessments check that the access is really gone. If it is not, you see who still has it, get a notification and a new script. Late owners get a reminder to copy
- Lantern stores who the owner said no to and the counts, never the file or the comments. **Delete assessments**, removing the tenant and the retention time delete this too

## [0.12.0] - 2026-12-29

### Added

- Briefing points out which change in What if gives most points, with a link to who it affects. It leaves out what you have accepted

## [0.11.0] - 2026-12-29

### Added

- What if puts the change that is worth most first, and shows what all of them give together

## [0.10.0] - 2026-12-29

### Added

- What if: choose a change, such as MFA for everyone or turning off unused accounts, and see who it affects, what to do first, and the new score. Lantern makes the change in a copy of the collected data and runs every check again. Findings link to it

### Fixed

- The script that disables inactive members could turn off an unused emergency account or the account that syncs your local Active Directory. It now skips both

## [0.9.0] - 2026-12-29

### Added

- Briefing: one page for someone who does not read findings. It says if the tenant is better or worse protected than a week, a month or a quarter ago, what changed, and the three things to do next. Print it or paste it in a mail. A check that could not be read is never shown as an improvement

## [0.8.0] - 2026-12-29

### Added

- If they leave and If taken over: a checklist to print or paste in a ticket, and a script to review that closes the account, ends its sessions and removes roles and memberships. There is no script when it could remove the only Global Administrator

## [0.7.0] - 2026-12-29

### Added

- Unused access: accounts that are turned off, never accepted or no longer sign in but keep teams and roles, what to settle before the access goes, teams where nobody signs in, and a script to review for the simplest ones

## [0.6.0] - 2026-12-29

### Added

- Access view in the intelligence graph: choose a person, guest, team, role or application and see who reaches what, and why. Run a new assessment to fill it, since earlier ones hold no member lists
- Changes view: roles, team members, guests, application access, credentials, policies and MFA that changed between the two latest assessments, with a notification for the ones to look at first
- If they leave: what to hand over and remove when a person leaves
- If taken over: what someone could do with an account, what makes it easier to take, and what to close first. The Access start page lists the accounts to protect first
- Compare: what two people reach, side by side
- Access reviews: every owner gets a ready list of who is in their teams, with the people worth a question first. Download it as Excel, print it, and copy a message to send along. Open the answered list and you get a summary and a script to review. Teams with nobody to ask are listed
- Two guides: small problems that meet, and unknown is not a pass

### Fixed

- The build failed on Windows, and in folders with a space or a letter like å in the path
- `npm start` failed on Windows
- Long PDF reports took much longer than they should
- Getting started did not say how to download the code
- The graph said "1 weaknesses"
- Objects at the edge of the graph were cut off
- After a refused sign-in you could not choose another account, and the log did not say which roles Microsoft sent

## [0.5.0] - 2026-12-28

First public preview.

### Added

- Assessment engine with 48 controls, transparent scoring and coverage
- Intelligence graph with four rules for combined risks
- Dashboard, scanner, identity, SharePoint, Copilot, licence, threat and compliance pages
- Remediation with approval, risk acceptance and verification by a new assessment
- PowerShell studio with 18 script templates
- Seven reports as PDF, CSV, JSON and print
- Report design with score, summary in plain words, charts, and symbols that work in black and white
- Schedules, job history, notifications and audit log
- Several tenants, with isolation in the application and in PostgreSQL
- Lantern AI with local rules, Azure OpenAI and OpenAI-compatible endpoints
- Live mode with Entra sign-in and read-only collectors. Verified in one small tenant with the core permissions
- Demo mode with three fictional tenants
- Container image, Compose file and Azure template
- Website and documentation
- The name TenantLantern, which replaces the working title
- Apache License 2.0

### Fixed

- Sign-in with Entra failed because the nonce was not passed to the Microsoft library
- Sign-in failed when the session was saved
- An assessment right after consent ran without permissions. It now starts with a new token, and waits if consent has not taken effect
- Site usage was reported as hidden when Microsoft had only left out the addresses
- Hidden chart text was visible in Firefox
- Values from a failed database query are no longer written to the log

Version 0.5.0 is a rebuild from the ground up. It shares no code with earlier prototypes.
