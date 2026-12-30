import type { IndustryContent, Item } from "./types";
type Seed = { slug: string; imageUrl: string; title: string; summary: string; needs: string[]; solutionSlugs: string[]; content: IndustryContent };
const i = (s: string): Item[] => s.trim().split("\n").map((l) => { const [title, text] = l.split(" | "); return { title: title.trim(), text: text.trim() }; });

export const industries: Seed[] = [
  { slug: "it-technology", imageUrl: "/photos/industry-it.webp", title: "IT & Technology", summary: "Technical teams want solid foundations and fewer interruptions.",
    needs: ["Separate test and live environments", "Cloud costs under control", "Access that follows the role"], solutionSlugs: ["cloud", "ai-automation", "crm"],
    content: { intro: "Technology companies build for other people and often leave their own systems until last. Hosting grows without an owner, access is shared, and leads sit in a founder's inbox. We help put the internal side on the same footing as the product.",
      challenges: i(`Environments that drift | Test and live differ, so releases surprise everyone.
Bills nobody can explain | Cloud spending rises with no link to a customer or project.
Access that outlives the role | Former staff and old contractors still hold keys.`),
      helps: i(`Cloud set-up and cost review | Environments, budgets and alerts with a named owner.
Joiner and leaver process | Access given and removed by role, with a record.
Sales pipeline | Enquiries, trials and renewals followed in one place.`) } },
  { slug: "healthcare", imageUrl: "/photos/industry-healthcare.webp", title: "Healthcare", summary: "Records are sensitive and downtime affects care.",
    needs: ["Restricted access to records", "Dependable, tested backups", "Rosters for round-the-clock teams"], solutionSlugs: ["hrms", "cloud", "digital-transformation"],
    content: { intro: "Clinics, diagnostic centres and hospitals run on accurate records and people who are where they should be. Technology has to protect patient information and keep working through the night shift.",
      challenges: i(`Sensitive information | Patient details are shared over chat and open folders.
Rosters across shifts | Doctors, nurses and support staff change over all day and night.
Systems that cannot stop | An outage at the front desk delays everyone behind it.`),
      helps: i(`Role-based access | People see the records their work requires, and no more.
Shift and attendance management | Rosters, leave and swaps recorded in one system.
Backup with restore tests | Copies kept apart and proven to work.`) } },
  { slug: "education", imageUrl: "/photos/industry-education.webp", title: "Education", summary: "Admissions, classes and communication peak at the same time.",
    needs: ["Admission enquiries tracked to closure", "Campus networks that carry the load", "Systems that scale for the term"], solutionSlugs: ["crm", "cloud", "hrms"],
    content: { intro: "Schools, colleges and coaching centres have a calendar that does not move. Admissions, fees, timetables and results each bring a rush, and the systems behind them have to be ready before it starts.",
      challenges: i(`Enquiries lost in season | Calls, walk-ins and web forms arrive together and some are never answered.
Peaks in demand | Portals slow down on the day everyone needs them.
Staff records in files | Faculty contracts, leave and attendance are kept on paper.`),
      helps: i(`Admissions pipeline | Every enquiry has an owner, a status and a next step.
Cloud capacity | Hosting planned around admission and result days.
Faculty and staff records | Attendance, leave and documents in one place.`) } },
  { slug: "retail", imageUrl: "/photos/industry-retail.webp", title: "Retail & Distribution", summary: "Billing, stock and staff have to agree at the end of every day.",
    needs: ["Billing and inventory in step", "Shift rosters across stores", "Customer follow-up after purchase"], solutionSlugs: ["crm", "hrms", "ai-automation"],
    content: { intro: "Retailers and distributors make hundreds of small decisions a day. When stores, warehouse and accounts work from different figures, the mistakes show up as empty shelves and late payments.",
      challenges: i(`Stock that never matches | Billing, warehouse and store counts disagree.
Orders over phone and chat | Dealer orders are retyped, and some are missed.
Staff across locations | Shifts and attendance are hard to see from head office.`),
      helps: i(`Dealer and customer records | Orders, follow-ups and history for each account.
Automated order entry | Repeated typing removed, with exceptions sent to a person.
Multi-store attendance | One view of who is working where.`) } },
  { slug: "hospitality", imageUrl: "/photos/industry-hospitality.webp", title: "Hospitality", summary: "Guests notice every delay, and teams work around the clock.",
    needs: ["Reliable networks on every floor", "Shift and attendance management", "Requests that reach the right person"], solutionSlugs: ["hrms", "ai-automation", "cloud"],
    content: { intro: "Hotels, guest houses and restaurants are judged by how quickly a request is handled. That depends on staff who know the shift plan and systems that pass a message on without losing it.",
      challenges: i(`Requests that go missing | A guest tells one person, and the next shift never hears.
High staff turnover | New people join often and need access and training quickly.
Separate systems | Reservations, billing and housekeeping do not share information.`),
      helps: i(`Shift and leave management | Rosters that supervisors can change and staff can see.
Request routing | Each request goes to the right team, with a status.
Connected systems | Links between supported booking, billing and reporting tools.`) } },
  { slug: "professional-services", imageUrl: "/photos/industry-professional.webp", title: "Professional Services", summary: "Time, documents and client trust are the product.",
    needs: ["Client history in one place", "Approvals and documents automated", "Confidential files protected"], solutionSlugs: ["crm", "ai-automation", "cloud"],
    content: { intro: "Law firms, accountants, consultants and agencies sell judgement and time. Hours spent searching for a file or preparing the same letter again are hours that cannot be billed.",
      challenges: i(`Knowledge in private inboxes | Client history leaves when a colleague does.
Repeated documents | Proposals, engagement letters and reports start from scratch.
Confidential files | Client documents travel by email with no control.`),
      helps: i(`Client records | Conversations, documents and next steps in one timeline.
Document automation | Standard letters and reports prepared from approved templates.
Controlled storage | Access by client and role, with backups.`) } },
  { slug: "manufacturing", imageUrl: "/photos/industry-manufacturing.webp", title: "Manufacturing", summary: "The shop floor, stores and office need the same picture of the day.",
    needs: ["Shift attendance that feeds payroll", "Approvals that do not stop production", "Older systems replaced in stages"], solutionSlugs: ["digital-transformation", "hrms", "ai-automation"],
    content: { intro: "A factory generates information all day, much of it on paper. By the time production, stores and dispatch figures reach the office, the chance to act on them has often passed.",
      challenges: i(`Paper on the shop floor | Production and quality records are typed up a day later.
Complex shifts and overtime | Attendance, contract labour and overtime are reconciled by hand.
Purchase approvals that wait | A small delay in the office stops a line.`),
      helps: i(`Phased digitisation | One line or one record type at a time, tested before the next.
Shift and overtime records | Clean monthly inputs for payroll.
Approval workflows | Purchase requests routed by value, with reminders.`) } },
  { slug: "financial-business-services", imageUrl: "/photos/industry-finance.webp", title: "Financial & Business Services", summary: "Every request needs a record, an owner and controlled access.",
    needs: ["A clear trail for each decision", "Customer details kept private", "Follow-ups that happen on time"], solutionSlugs: ["crm", "cloud", "ai-automation"],
    content: { intro: "Brokers, advisers, outsourcing firms and back-office teams handle other people's money and information. Customers expect quick answers, and auditors expect to see how each decision was made.",
      challenges: i(`Decisions without a trail | Approvals given by phone cannot be shown later.
Personal data in spreadsheets | Customer lists are copied and shared too widely.
Missed renewals | Follow-up dates depend on someone remembering.`),
      helps: i(`Case and customer records | Each request has an owner, a status and a history.
Approval workflows | A record of who approved what, and when.
Protected hosting | Access controls, encryption and tested backups. Sector rules are confirmed with your compliance team.`) } },
];
