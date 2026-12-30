import type { Item, SolutionContent } from "./types";
type Seed = { slug: string; title: string; navTitle: string; summary: string; glyph: string; content: SolutionContent };
const i = (s: string): Item[] => s.trim().split("\n").map((l) => { const [title, text] = l.split(" | "); return { title: title.trim(), text: text.trim() }; });
const f = (s: string) => s.trim().split("\n").map((l) => { const [q, a] = l.split(" | "); return { q: q.trim(), a: a.trim() }; });

export const solutions: Seed[] = [
  { slug: "crm", title: "CRM solutions for businesses", navTitle: "CRM Solutions", glyph: "funnel",
    summary: "Customer records, lead management and sales automation, so no follow-up depends on memory.",
    content: {
      overview: "A CRM is only useful if the sales team keeps it up to date. We design short, sensible pipelines that record enough to help the next conversation, and automate the reminders people forget.",
      challenges: i(`Leads that go cold | Enquiries arrive from the website, phone and WhatsApp, and some are never answered.
Knowledge that leaves with people | When a salesperson moves on, their customer history goes too.
Guesswork forecasts | Nobody can say which deals are likely to close this month.`),
      approach: i(`Define your stages | We agree on what moves a deal forward, in your own words.
Connect your sources | Website forms and other supported channels feed one list.
Automate follow-up | Reminders and assignments happen on time without extra effort.
Report simply | One view for the salesperson, one for the manager.`),
      features: i(`Lead capture | Enquiries recorded with their source and owner.
Pipeline management | Stages, values and next steps for each deal.
Follow-up reminders | Tasks and alerts tied to a real conversation.
Customer history | Calls, notes and quotes in one timeline.
Sales reports | Conversion by source, stage and person.`),
      benefits: ["Faster first response", "A clear owner for every enquiry", "Customer history stays with the business", "Forecasts based on recorded activity"],
      industries: ["professional-services", "education", "retail", "financial-business-services"],
      faqs: f(`Our team is small. Do we need a CRM? | If one person can remember every open enquiry, probably not yet. Once follow-ups start slipping, a light CRM pays for the effort.
Can you import our existing contacts? | Yes. We clean duplicates and agree on fields before importing.
Will it work with WhatsApp? | WhatsApp has official business options with their own rules and costs. We explain which one suits your volume.`) } },
  { slug: "hrms", title: "HRMS solutions", navTitle: "HRMS Solutions", glyph: "stops",
    summary: "Attendance, leave, payroll and employee records in one dependable place.",
    content: {
      overview: "People data touches salaries, compliance and trust. An HRMS brings attendance, leave, documents and payroll inputs together, so HR spends less time reconciling registers and more time with people.",
      challenges: i(`Month-end reconciliation | Attendance, leave and overtime sit in different files and have to be matched by hand.
Scattered employee records | Offer letters, ID proofs and appraisals are spread across email and cupboards.
Slow approvals | Leave requests get lost in chat, and nobody is sure what was approved.`),
      approach: i(`Document your policies | Leave types, shifts, holidays and approval levels are written down first.
Configure and test | We run one payroll cycle in parallel, so differences show up before they matter.
Open self-service | Employees apply for leave and download documents themselves.
Hand over to HR | Your HR team learns to change policies without outside help.`),
      features: i(`Attendance and shifts | Rosters, late marks and regularisation requests.
Leave management | Balances, holiday calendars and approval chains.
Payroll inputs | Clean monthly inputs for your payroll process or provider.
Employee records | Documents and history with access limited by role.
Hiring and onboarding | Checklists that take a candidate through to the first day.`),
      benefits: ["Fewer payroll corrections", "Clear leave and attendance records", "Restricted access to sensitive employee data", "Less paperwork for managers"],
      industries: ["manufacturing", "retail", "healthcare", "hospitality"],
      faqs: f(`Can it handle multiple locations and shifts? | Yes, multi-location and shift needs are part of the initial mapping. We confirm the exact rules during the consultation.
Does it calculate statutory deductions? | That depends on the platform chosen and your payroll set-up. We verify this with you and your accountant before go-live.
Can we use our existing biometric devices? | Often, but it depends on the device model and how it exports data. Share the model with us and we will check.`) } },
  { slug: "cloud", title: "Cloud infrastructure solutions", navTitle: "Cloud Infrastructure", glyph: "rise",
    summary: "Cloud hosting, migration and backup, planned around your workload and who will look after it.",
    content: {
      overview: "Moving to the cloud should make systems easier to run, not harder to understand. We plan the move application by application, keep costs visible and document everything for whoever manages it next.",
      challenges: i(`Ageing servers | Hardware is out of warranty and one failure would stop work.
Unpredictable bills | Cloud costs grow and nobody can explain which system caused it.
No clear owner | Access and passwords sit with one person or a former vendor.`),
      approach: i(`Take inventory | Applications, data, dependencies and access are listed.
Choose what moves | Some systems move as they are, some change and some should stay.
Migrate in stages | Each stage has a test and a way back.
Operate with visibility | Monitoring, budgets and access reviews are set from the start.`),
      features: i(`Migration planning | A staged plan with risks, downtime windows and rollback steps.
Environment set-up | Networks, access and separate test and live environments.
Cost controls | Budgets, alerts and regular right-sizing.
Monitoring | Alerts that reach a person who can act on them.
Backup and recovery | Scheduled copies kept apart from the main system, and restore tests on a calendar.
Security basics | Multi-factor sign-in, access by role, updates and encryption.
Networks and devices | Office networks, servers and branch links documented as one system.
Documentation | Diagrams and runbooks your team keeps.`),
      benefits: ["Capacity that follows demand", "Costs you can explain", "Less dependence on office hardware", "Documented access and ownership"],
      industries: ["it-technology", "healthcare", "education", "financial-business-services"],
      faqs: f(`Which cloud provider do you use? | We recommend one based on your applications, data location needs and in-house skills.
Will there be downtime? | Most moves need a short planned window. We agree on it in advance and rehearse where the system allows.
Do backups come with it? | Backup is planned with every cloud project, including where copies are kept and how often a restore is tested.
Is the cloud always cheaper? | No. Steady, predictable workloads sometimes cost less elsewhere. We compare before recommending a move.`) } },
  { slug: "digital-transformation", title: "Digital transformation services", navTitle: "Digital Transformation", glyph: "bend",
    summary: "A phased plan to modernise how the business runs, without stopping the business.",
    content: {
      overview: "Transformation fails when it arrives all at once. We break it into stages that each deliver something useful, so people see progress and leadership can change direction with evidence.",
      challenges: i(`Big plans, little movement | A strategy document exists, but daily work looks the same.
Old systems at the core | A critical application is hard to change and harder to replace.
Change fatigue | Teams have seen several initiatives come and go.`),
      approach: i(`Agree on outcomes | We define what should be better, and how you will tell.
Find the first stage | Small enough to finish, important enough to matter.
Build with the users | The people doing the work shape the solution.
Repeat with evidence | Each stage informs the budget and scope of the next.`),
      features: i(`Digital assessment | Processes, systems and skills reviewed together.
Phased roadmap | Stages with owners, budgets and dependencies.
System modernisation | Gradual replacement of older applications.
Change support | Communication, training and feedback for affected teams.
Progress reviews | Regular checks against the outcomes you agreed.`),
      benefits: ["Useful results at every stage", "Spending tied to evidence", "Less disruption to daily work", "Teams involved from the start"],
      industries: ["manufacturing", "healthcare", "education", "hospitality"],
      faqs: f(`How long does it take? | It depends on scope. We plan in stages, and define the first one so that it can finish within a few months.
Is this only for large companies? | No. A small business moving from paper to connected systems is transforming too, usually faster.
How do we measure success? | We agree on a few measures before starting, such as turnaround time or error rate, and record where they stand today.`) } },
  { slug: "ai-automation", title: "AI and automation solutions", navTitle: "AI & Automation", glyph: "relay",
    summary: "Software takes the repetitive steps. People keep the decisions.",
    content: {
      overview: "Good automation starts with a process that already makes sense. We find the steps that are frequent, rule-based and tedious, simplify them, and then automate. AI is added where it helps, such as reading documents, sorting requests or handling routine calls, with a person in charge of the result.",
      challenges: i(`Repeated data entry | The same details are typed into three systems.
Calls nobody has time to make | Reminders and first responses wait until someone is free.
Approvals that stall | A request waits because one person is travelling.
AI without a purpose | A tool was bought, tried for a week and forgotten.`),
      approach: i(`Pick one process | We start where the time saved is easy to see.
Simplify it | Unnecessary steps are removed before anything is automated.
Automate with checks | Exceptions go to a person, never into silence.
Measure and extend | The result decides what comes next.`),
      features: i(`Business workflows | Approvals and requests routed by amount, team or location.
Intelligent calling | Assisted reminders and enquiry calls that hand over to a person when needed.
Document processing | Details read from forms and invoices, then checked before use.
Drafting and summaries | First drafts of replies, notes and reports for your team to review.
System integration | Data passed between supported applications.
Audit trail | A record of what ran, what was approved and by whom.`),
      benefits: ["Hours returned to the team", "Fewer copying mistakes", "Approvals that keep moving", "A clear record of decisions"],
      industries: ["retail","hospitality","professional-services","financial-business-services"],
      faqs: f(`What should we automate first? | Something that happens often, follows clear rules and annoys people. Approvals and recurring reports are common starting points.
Will AI replace our staff? | Our aim is to remove tedious steps. How you use the time saved is your decision.
Can automated calls be used for marketing? | Commercial calls in India need consent and must follow telecom rules. We check what applies to you before any calling is set up.
Is our data used to train AI models? | It depends on the provider and plan. We tell you what each one does with your data before you choose.`) } },
];
