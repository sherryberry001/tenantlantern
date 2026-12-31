# Assessments and remediation

## Run an assessment

Choose **Run assessment** on the dashboard, or set a schedule under **Automation**. A background job collects the data, evaluates the controls and stores the result. If it fails it tries again up to three times, and then you get a notification.

## What the results mean

| Result | Meaning |
|---|---|
| Pass | The data was complete and no problem was found |
| Warning | A smaller problem, or something to review |
| Fail | A problem that needs attention |
| Unknown | The data could not be read, or was incomplete. Not a pass |
| Not applicable | The control does not apply, for example because a licence is missing |
| Error | The data source failed |

## Work on a finding

| Step | Who |
|---|---|
| Set an owner and a due date, start work, write notes | Analyst |
| Request approval | Analyst |
| Approve the change | Admin, but never the person who asked |
| Accept the risk until a date, with a reason | Admin |
| Mark as false positive, with a reason | Admin |

Nobody can set a finding to resolved. That happens when a later assessment passes. If the problem returns, the finding opens again. Accepted risks open again after their date.

Accepted risks and false positives still count in the score, because the setting in the tenant is unchanged.

## My tasks

Make someone the owner of a finding, or of several at once with **What if** and **Several together**. **My tasks** then shows each person their own work in every tenant they have access to. Admins and owners also see what waits for their approval. Lantern sends no e-mail, so tell people when they get a task.

## Notifications

After an assessment, Lantern tells you about new or worse findings, access changes to look at first, access that an owner said no to, and credentials that run out with nothing to replace them. What you have accepted gives no notification. A credential is brought up when it comes inside your warning time, with 14 and 7 days left, and when it has run out. Turn each kind on or off under **Automation**.

## Briefing for all tenants

With more than one tenant, open **All tenants** and choose **Briefing for all**. It compares each tenant with about a week, a month or a quarter earlier, and starts with the one that needs someone most. It covers only the tenants you have access to. Check the text before you send it, since it names every one of them.

## Coming up

**Coming up** lists what has an end date in the next month, quarter or year. Choose **Calendar file** to put it in Outlook or another calendar. The file is a copy: download a new one after changes.

If an application has a credential that lasts longer, Lantern says so. It cannot see which one is in use.

## Access reviews

Open **Intelligence graph**, then **Reviews**.

1. Choose an owner. Download the list and send it with the message. Lantern sends nothing. With many owners, choose **Download lists** under **Ask everyone at once**. You get one file with a list and a message for each. Owners who are guests are left out, so open those yourself.
2. Choose a date and **Mark as sent**. After that date the owner is shown as late, with a reminder to copy.
3. Open the answered list and choose **Save the answers**. The file and the comments stay in your browser. Lantern keeps the counts, the ids of who was on the list, and who to remove.
4. Read the script and run it yourself, with `-WhatIf` first.
5. Run an assessment. The review is done when the access is gone from the collected data. Data that could not be read never counts as gone.

### Ask again

Choose how often under **Ask again** in **Reviews**: every 3, 6 or 12 months, or never. A finished review is then due again when the last answer is that old. It is included in **Ask everyone at once**, **Coming up** and the briefing. A review with access still there is not due again until that is settled.

The next list marks two things: people who were **not on the last list**, and people where **the answer was no last time**. Someone can be missing from the last list because the team could not be read then, so it does not prove that they are new. Answers from before version 0.48, and lists with more than 10,000 rows, have nothing to compare with.

Earlier rounds are kept until you delete the assessments or the retention time passes. If the retention time is shorter than the time between reviews, the owner is shown as not sent instead. **Clear status** on a round without an answer brings back the round before it.

## Generated scripts

**PowerShell studio** has scripts for some controls. Lantern never runs them. Read the script, run it with `-WhatIf`, and only then for real. The generated Conditional Access policies start in report-only mode.

## Compare

**Assessment history** shows what changed between any two assessments. Raw evidence is kept for the latest two. Results are kept until you delete them or set a retention time.

## Clean up teams that nobody uses

**Not used** on the SharePoint page lists teams and groups where nothing has happened for 180 days. Change the limit under **Inactive sites** in the tenant settings. Lantern reads two reports from Microsoft, one for mail and files and one for chat and meetings. Both have to be quiet. New teams, and teams that are missing in the reports, are not judged.

Send the message to the owner first. An archived team can be read but not changed, and can be opened again. A Microsoft 365 group without a team cannot be archived. A deleted team or group can be restored for 30 days. Lantern does not see if a team is already archived, and never deletes anything.

## Before you turn on a policy

**Policies** on the Identity page lists the Conditional Access policies that are off or only report. Open one to see what happens to each account:

- **Stopped**: the account cannot do what the policy asks for, or is blocked.
- **Has to act**: the person has to register MFA first, or several people share the account.
- **Not known**: only the sign-in log can tell. This is always so for demands about devices, and for policies that apply under some conditions.
- **Can pass** and **Nothing new**: the person has a method that works, or another policy already asks for the same.

**Could lock you out** means that no Global Administrator is sure to get in. Leave out an emergency account, run a new assessment and look again.

Let the policy only report for a week, and read the sign-in log before you turn it on. The script moves the policy one step at a time, and `-Undo` puts it back. Mark accounts that a system uses under **Access**, so that Lantern knows that they cannot answer an MFA question.

## Before you delete a team

Open a team under **Intelligence graph**, **Access**, and choose **If you delete it**. Teams under **SharePoint**, **Unused** open there at once.

- **Stop first** means that a sign-in policy or an admin role depends on it.
- **Still in use** means that someone has used it lately.
- **Ask first** means that files or shared links go with it.
- **Not known** means that something could not be read. It is never shown as safe.
- **Looks safe** means that Lantern found nothing that needs it. Ask the owner anyway.

A deleted team can be brought back for 30 days. Archive it first, and wait a month.

## Guests and apps that are not what they seem

**Not what it seems** under Threat signals lists what could be taken for something else:

- A guest from a domain that is one character from yours, or from a partner's.
- A guest with the same name as an administrator or a colleague, or with a name like IT Support.
- An app that is named like a Microsoft product, but has no verified publisher. Your own apps are left out.
- A program that attackers have used after taking over an account. It is found by its application ID. Many people use these programs in good faith.

Every row is a question. Ask the person by phone or face to face, never through the account you wonder about. If nobody knows an app or an account, turn it off and look at it as a possible break-in.

## When you stop working with a company

Open **Intelligence graph**, then **Outside**, and choose a company. The page shows everything it still has here, and the order to close it in:

1. Take away admin roles.
2. Give teams that only they own an owner of your own.
3. Turn off the accounts. The script does it, and `-Undo` turns them on again. It leaves accounts with an admin role alone.
4. Decide about apps, mail records and exceptions from sign-in policies.
5. Check what Lantern cannot see, such as shared links, passwords and other systems.

The message to the company has a place for the date. A company with several domains has one page for each. An app that is found through its name may belong to someone else, so check it first.

## Ways around the sign-in policies

A policy often leaves out a group, such as people who wait for a new phone. Whoever can change the members of that group decides who needs MFA. **Ways around** under Identity shows every group that your policies use.

- **High** means that anyone can join, or that a guest owns the group.
- **Medium** means that an owner without an admin role can let people out, that a rule decides who is in it, or that the policy only covers people who can leave the group.
- **Not known** means that Lantern could not see who can change it. Look at the group yourself.
- **Low** means that only administrators can change it.

**Who can change the rules** lists the people and apps that can change the policies or the groups. Administrators for Teams, Exchange, SharePoint and Intune can change the members of some groups, but not of a role-assignable group.

## Answer security questions

**Security questions** under Compliance answers what insurance companies and customers often ask. Copy an answer, or download them all as Word.

- **Yes** needs complete data and nothing left to do. Marked emergency accounts can be left out, and the answer says so.
- **Partly** means that it is done for some, with the numbers.
- **Not known** means that the data could not be read. It is never counted as a yes.

You are responsible for the form. Read the exact words in it, and check every answer. Some questions, such as backup, updates and training, have nothing to do with what Lantern reads. Those come with a hint about where to look. Under **Tenant settings** you choose if messages, and these answers, are in English or Swedish.

## When one person is away

**Key people** in the Intelligence graph lists everyone who is alone with something: the only active owner of a team or an app, or the only one with an admin role. Owners who are turned off, do not sign in or are marked as a system do not count.

- **High**: the only Global Administrator, an app that stops within 90 days if nobody renews the secret, or at least eight things.
- **Medium**: an app, or at least three things.
- **Low**: the rest.

Send the handover note before the holidays, or when someone is about to change jobs. The person fills in what each app is for and who can take over. Then add a second owner under **Owners**. Do not give away an admin role only to have two of them. For the smaller roles a Global Administrator can step in.

## Teams that look alike

**Look alike** on the SharePoint page shows teams and groups that seem to be the same thing twice. Lantern compares names without words such as team, group, project and old, and then the members:

- **Same name** or **Similar name**: the names are about the same thing. When one name is only a part of the other, half of the smaller team also has to be the same people.
- **Same people**: at least four people, and nearly the same ones, under different names. Teams with nearly everyone in the organisation are left out.

**Easy to mix up** comes first: both are in use, and only one is open to everyone or has guests. Rename one the same day. For the others, ask the owner, move the files and then archive the one that nobody uses. Numbers count as different, so teams for two years are not listed.

## If the secret of an app leaks

Open an application under **Access** and choose **If it leaks**. A secret needs no password and no MFA, so do this in order:

1. Turn off sign-in for the app. That stops every secret, also one you do not know about.
2. Remove all its secrets and certificates, not only the one that leaked.
3. Look at where it signed in from. The query shows which secret was used, if service principal sign-ins are sent to a Log Analytics workspace.
4. Work out what was read or changed, and look for ways back in.
5. Find where the secret was kept, give the app a new certificate and turn it on again.

The script does the first step and lists what is left. Start it with `-RemoveSecrets` to remove the secrets too. If the app is not registered in your tenant, the supplier has the secret and has to change it.

Look at **Apps to protect first** on the start page of Access before anything happens.

## Reuse licences before you buy

On the **Licences** page, say how many you need and of which product. Lantern counts the ones that are not assigned, then those that can be taken back now, and then those where something has to be saved first. The rest is what you have to buy.

- **Free now**: the account is turned off, and the licence holds nothing in the account, or a larger one still holds it.
- **Paid twice**: the account has a larger licence with the same content.
- **Save first**: the account is turned off, and the licence holds a mailbox, files in OneDrive or a phone number.
- **Ask first**: the account is on, but nobody has signed in for 90 days, or the limit you have set.
- **Leave alone**: you have marked the account as used by a system, shared or an emergency account.

The script takes the first two. A shared mailbox can need a licence if it is large, has an archive or is on hold, and Lantern does not read that. Taking a licence back does not lower the bill. Change the number in the subscription, often at the renewal.

## Renew secrets before something stops

**Secrets** under Identity has one piece of advice for every secret and certificate in your app registrations. It compares the end date with the last sign-in of the app.

- **Renew**: runs out soon, and nothing replaces it.
- **Check now**: has run out, and the app was in use until then or is still trying.
- **Switch over**: runs out soon, and there is a newer one. Check that the app uses it.
- **Ask which is used**: the app has several that work. Remove those that are not used.
- **Looks unused** and **Let it run out**: no sign-in by the app is recorded for 90 days, or the limit you have set.
- **Remove**: has run out, so nothing can sign in with it. There is a script for the secrets.

Lantern can never read a secret, and Microsoft does not say which one an app signed in with. Some apps only run once a year, so ask before you remove one that works. Certificates for single sign-on are not in the list.

## When someone starts

Open **Intelligence graph**, then **Access**, choose a colleague with the same job, and then **New colleague**. "The same access as Anna" often copies what Anna has collected over many years. Lantern compares her with up to five colleagues who are in nearly the same teams, and sorts the list:

- **Add to these:** at least 60 percent of the similar colleagues are in the team, or at least half of the organisation.
- **Ask the owner first:** few of them are in it, or the name or label points to something sensitive. There is a message to each owner.
- **Do not copy:** admin roles, groups that give a role, and exceptions from sign-in policies.

The script asks for the address of the new account and adds it as a member. Groups to ask about are turned off in the script until you remove the `#`. Run it with `-WhatIf` first. There is no script when roles or policies could not be read, since a group could then give more than it seems.

## Find people with several accounts

**Several accounts** on the Identity page lists people who seem to have more than one account: an ordinary one, one for administration, or a guest account. The most important case comes first: the ordinary account is turned off, and another one still works.

It is a guess. Lantern compares names, whatever the order of first and last name, and the first part of the address. Words such as "admin" and "external", and the name of your organisation, are left out. Two people with the same name are shown as one, and a person whose accounts have different names is missed. Ask before you close anything. Accounts that someone has marked, for example as shared or for emergencies, are not compared.

## Find shared admin accounts

**Privileged** on the Identity page has the list **Who is behind the account?** when an administrator has a name like "IT Admin" or "support", or is marked as shared. It shows what the audit log says the account was used for, and the smallest role for each kind of work. The log only has the changes that Lantern looks for, so ask before you take a role away.

The name is a guess. It says nothing about how many people know the password, and an account with a person's name can be shared too. Accounts that nobody has used for 90 days are left out, since the other advice covers them. If the account is for emergencies or used by a system, open it and mark it.

## Answer changes

The **Changes** tab in the intelligence graph asks about every change with high priority: did someone mean to do this? Choose **Expected**, or **Look into it** and later **Put right**. A note can hold a case number. The briefing does not bring up a change again when it is expected or put right.

Under **Ask the person who did it** there is a message for each person that the audit log names. Copy it, send it yourself, and choose **Mark as sent**. If a change looks wrong, call instead of writing, since whoever has taken over an account can also answer its mail.

**How to put it back** has the steps, what to think of first and often a script. Read the script and run it with `-WhatIf` first, since Lantern never runs it. There is no script for policies that were deleted or edited, for certificates or for DNS, because those are safer by hand. When the latest assessment no longer has the change, it says **Already put back**. If someone chose **Put right** and the change is still there, it says **Still in place**. Changes saved before 0.45 have no steps.

**Change report** puts it together for a manager or an auditor: the changes in the last 30 days, 90 days or year, who did them, the answers and what nobody has answered for. It is also under **Reports**, as PDF, Word, CSV and JSON.

**All saved changes** lists what every assessment has found, with who did it and who answered. Choose **CSV** to give it to an auditor. Changes are kept for a year, or for the retention time you have set. A change that was made and undone between two assessments is never seen.
