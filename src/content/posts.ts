export type PostSeed = { type: "blog" | "insight" | "news" | "guide"; slug: string; title: string; excerpt: string; category: string; related: string; body: string };
export const posts: PostSeed[] = [
  { type: "blog", slug: "signs-you-have-outgrown-spreadsheets", title: "Five signs your business has outgrown spreadsheets", category: "Business Technology", related: "digital-transformation",
    excerpt: "Spreadsheets are a fine place to start. These signs suggest it is time for something sturdier.", body: `
Spreadsheets are flexible, familiar and already paid for. Many good businesses run on them for years. The trouble is that they fail quietly, so it helps to know what to look for.

## 1. Nobody is sure which file is current

If your folder contains "final", "final 2" and "final latest", people are making decisions from different numbers.

## 2. One person understands the formulas

When a key sheet can only be repaired by one colleague, their holiday becomes a business risk.

## 3. The same data is typed more than once

A customer name entered in the enquiry sheet, the quote and the invoice will eventually be spelled three ways. Each copy is a chance for error and a waste of time.

## 4. You cannot limit who sees what

Salary details and supplier rates often sit one tab away from information everyone needs.

## 5. Reports take days

If a monthly report needs two days of copying, it describes the past. You need to know while there is still time to act.

## What to do next

Do not replace everything at once. Choose the sheet that causes the most trouble and write down who uses it, what goes in and what comes out. That one page will tell you more about the software you need than any product brochure.` },
  { type: "blog", slug: "choosing-an-hrms", title: "How to choose an HRMS without regretting it", category: "HRMS", related: "hrms",
    excerpt: "A practical order of questions, starting with your own policies rather than a feature list.", body: `
Most HRMS demos look good. The differences appear in the third month, when an unusual leave request meets a rigid rule.

## Start with your policies

Write down your leave types, shifts, holidays and approval levels. If managers currently interpret a rule differently, settle it now. Software will not settle it for you.

## Test the awkward cases

Ask the vendor to show you:

- An employee who joins in the middle of the month
- A night shift that crosses midnight
- A leave request that is cancelled after approval
- A correction to last month's attendance

## Ask about leaving

How do you export employee records if you change systems? In what format? Ask before you sign.

## Check access carefully

Managers usually need attendance, but not salary. Confirm that roles can be separated in the way your company works.

## Run one month in parallel

Keep the old method for one payroll cycle and compare the results. Differences are much easier to explain before people have been paid.` },
  { type: "blog", slug: "backup-restore-test", title: "Your backup is not finished until you have restored it", category: "Cloud Computing", related: "cloud",
    excerpt: "A simple restore test that a small team can run this month.", body: `
A successful backup message means that a file was written. It does not mean that you can get your business back.

## The 3-2-1 rule

Keep three copies of important data, on two kinds of storage, with one copy away from the office. For protection from ransomware, make sure at least one copy cannot be changed using everyday passwords.

## A small test you can run

1. Pick one important folder or database.
2. Restore it to a different location, never over the live copy.
3. Open it and check that recent records are there.
4. Write down how long it took.
5. Note anything you had to look up or ask for.

## What the result tells you

The time in step four is your real recovery time. If it is longer than the business can wait, you have found the problem on a calm day.

Repeat the test every quarter, and after any major change to your systems.` },
  { type: "blog", slug: "what-to-automate-first", title: "What to automate first", category: "Business Automation", related: "ai-automation",
    excerpt: "Look for work that is frequent, follows rules and that nobody would miss.", body: `
Automation projects disappoint when they begin with the most complicated process. Begin with the most boring one.

## Three questions

- **Does it happen often?** A task done every day repays the effort faster than one done each quarter.
- **Does it follow clear rules?** If two people would do it differently, agree on the method first.
- **What happens when it goes wrong?** Choose something where a mistake is visible and easy to correct.

## Good first candidates

Leave approvals, payment reminders, daily sales summaries and new-joiner checklists usually pass all three.

## Simplify before you automate

Remove steps that exist only out of habit. Automating an unnecessary step makes it permanent.

## Keep a person in the loop

Every workflow needs somewhere for exceptions to go, with a name attached. A failure that nobody sees is worse than the manual process you replaced.` },
  { type: "blog", slug: "cost-of-saas-subscriptions", title: "How to review your software subscriptions in one afternoon", category: "SaaS", related: "digital-transformation",
    excerpt: "Find unused seats, overlapping tools and renewals before they find you.", body: `
Software subscriptions are easy to start and easy to forget. An annual review usually takes one afternoon.

## Make the list

Go through card and bank statements for the last twelve months. Record each tool, its owner, its price, the number of seats and the renewal date.

## Ask three things about each tool

- Who signed in during the last month?
- Does another tool we pay for already do this?
- What would happen if it disappeared tomorrow?

## Act on it

Remove seats that belong to people who have left. Set a reminder 45 days before each renewal, since many contracts need notice. Give every tool a named owner.

## Keep the accounts safe

When you cancel, export your data first and ask how it will be deleted. When someone leaves, remove their access the same day.` },
  { type: "insight", slug: "small-stages-beat-big-launches", title: "Why small stages beat big launches in digital transformation", category: "Digital Transformation", related: "digital-transformation",
    excerpt: "Large programmes learn too late. A staged plan makes learning part of the schedule.", body: `
Every transformation plan contains assumptions. The question is when you find out which of them are wrong.

In a single large launch, you find out at the end, when the budget has been spent and the team is tired. In a staged programme, you find out after the first stage, while there is still room to adjust.

## What makes a good first stage

It should be small enough to finish within a few months, visible enough that people notice, and connected to something the business already cares about. A quieter back-office improvement can be excellent, but it rarely builds support for the next step.

## Measure before you begin

Record how long the process takes today and how often it goes wrong. Without that, success becomes a matter of opinion.

## Let each stage earn the next

Decide in advance what result would justify continuing. It is easier to agree on this before anyone has become attached to the answer.` },
  { type: "insight", slug: "data-protection-as-a-business-habit", title: "Data protection is a business habit, not a document", category: "Industry Trends", related: "cloud",
    excerpt: "India's data protection rules are arriving in phases. The useful preparation is practical.", body: `
India's Digital Personal Data Protection Rules were notified in November 2025, with most operating duties due to apply from May 2027. That leaves time to prepare properly, and preparing is mostly about habits.

## Know what you hold

List the personal data you collect, where it is kept and who can open it. Most organisations are surprised by at least one spreadsheet.

## Collect less

For every field on every form, ask what you would do without it. Data you never collected cannot leak.

## Delete on purpose

Give each kind of record a time limit and a person who checks it. Old job applications and dormant customer lists are common places to start.

## Practise the request

Imagine that a customer asks for a copy of their data, or asks you to erase it. Walk through what you would do. The gaps will be obvious.

This article is general information, not legal advice. Please confirm your obligations with a qualified professional.` },
  { type: "insight", slug: "first-technology-hire-or-partner", title: "First technology hire, or a technology partner?", category: "Entrepreneurship", related: "cloud",
    excerpt: "The choice depends on how often you need help and what kind of help it is.", body: `
Many founders reach a point where they can no longer look after technology themselves. The next step is less obvious than it seems.

## When a hire makes sense

Technology is your product, or the need is daily and specific to your business. You want knowledge to build up inside the company.

## When a partner makes sense

The need varies: a network one month, a migration the next. No single person covers all of it, and you would rather not pay for a full-time role that is idle half the time.

## A sensible middle path

Keep ownership inside the company even if the work is done outside. One person should hold the list of systems, contracts and access. They do not have to be technical. They have to be organised.

Whichever you choose, insist on documentation. It is what lets you change your mind later.` },
  { type: "news", slug: "welcome-to-the-new-velora-website", title: "Welcome to the new Velora website", category: "Business Technology", related: "",
    excerpt: "One place for our solutions, insights, partner program and careers.", body: `
Our website now brings together everything we do: the Velora One solutions, our insights, the partner program and careers.

You can request a demo or a quote, apply to become a partner, and send a job application online. Each submission receives a reference number, so it is easy to follow up.

If something is missing or unclear, [tell us](/contact-us). We will keep improving it.` },
  { type: "guide", slug: "software-requirements-worksheet", title: "Software requirements worksheet", category: "SaaS", related: "digital-transformation",
    excerpt: "Questions to answer before you speak with any software vendor.", body: `
Fill this in with the people who will use the software. One page of honest answers is enough.

## The problem

- What takes too long or goes wrong today?
- How often does it happen?
- Who is affected?

## The people

- How many people will use the system, and in which roles?
- Who needs to see everything, and who should not?
- Do people work from phones, computers or both?

## The data

- Where is the information kept today?
- What must be moved to the new system, and what can be archived?
- Which other systems need the same information?

## The limits

- What is the monthly or yearly budget, including set-up and training?
- When must it be running?
- Are there rules about where data is stored?

## The decision

- What are the three things it must do?
- What would make you reject a product?
- Who makes the final decision?` },
  { type: "guide", slug: "security-basics-checklist", title: "Security basics checklist for small teams", category: "Business Technology", related: "cloud",
    excerpt: "Fifteen checks that close the most common gaps.", body: `
Work through this list once, then repeat it every six months.

## Accounts

- Multi-factor sign-in is on for email, banking and admin accounts
- Everyone has their own login
- Accounts of people who left have been removed
- Passwords are kept in a password manager

## Devices

- Automatic updates are on
- Laptops are encrypted and lock themselves
- Company data can be removed from a lost phone

## Data

- Important data is backed up automatically
- One copy is kept in a different place
- A restore has been tested in the last three months

## Money

- Changes to supplier bank details are confirmed by phone, using a number you already have
- Large payments need two people

## People

- Everyone knows how to report something suspicious
- Reporting a mistake is met with help, not blame
- There is a short list of whom to call in an incident` },
];
