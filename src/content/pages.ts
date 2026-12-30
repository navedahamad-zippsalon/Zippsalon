import type { Block, Item } from "./types";
export type PageSeed = { path: string; title: string; description: string; blocks: Block[] };
const i = (s: string): Item[] => s.trim().split("\n").map((l) => { const [title, text, href] = l.split(" | "); return { title: title.trim(), text: (text ?? "").trim(), ...(href ? { href: href.trim() } : {}) }; });
const text = (title: string, body: string): Block => ({ type: "text", title, body: body.trim() });
const points = (title: string, intro: string, s: string): Block => ({ type: "points", title, intro, items: i(s) });
const steps = (title: string, intro: string, s: string): Block => ({ type: "steps", title, intro, items: i(s) });
const links = (title: string, s: string): Block => ({ type: "links", title, items: i(s) });
const statement = (t: string, note = ""): Block => ({ type: "statement", text: t, note });
const cta = (title: string, t: string, href: string, label: string): Block => ({ type: "cta", title, text: t, href, cta: label });
const notice = (title: string, t: string, href: string, label: string): Block => ({ type: "notice", title, text: t, href, cta: label });
const dyn = (name: Extract<Block, { type: "dynamic" }>["name"], title = "", t = ""): Block => ({ type: "dynamic", name, title, text: t });

const VALUES = `Velocity | Move fast, with a clear reason behind every move.
Empathy | Understand the person on the other side.
Learning | Something new, every week.
Ownership | See it broken? It is yours.
Respect | Disagree openly, never personally.
Accountability | Do what we say. Own the result.`;
const ABOUT = `Our story | Why Velora exists | /about-us/our-story
Vision and mission | What we are working towards | /about-us/vision-mission
Leadership | How the company is led | /about-us/leadership
Our ventures | ZippSalon, StayBuddy and TutorConnect | /about-us/ventures
India and the Middle East | Where we work and how | /about-us/our-presence
Why Velora | What to expect from us | /why-velora`;

export const pages: PageSeed[] = [
  { path: "/about-us", title: "The company behind the technology", description: "Velora Nexus brings business solutions and new ventures together under one roof, for companies in India and the Middle East.", blocks: [
    text("Who we are", `Velora Nexus is a technology company based in Noida, India. We help businesses choose, build and run the software and systems they depend on, and we develop ventures of our own for problems we see again and again.

The starting point is always the same: understand the work before choosing the technology.`),
    points("How the group is organised", "One parent company, one solutions portfolio and separate ventures.", `Velora Nexus | The parent company, responsible for people, standards and direction.
Velora One | The solutions portfolio: CRM, HRMS, cloud infrastructure, digital transformation and AI automation.
Ventures | ZippSalon, StayBuddy and TutorConnect, each with its own identity and customers.
Future ventures | New ideas we are studying before we announce them.`),
    points("Our business philosophy", "Four ideas guide our decisions.", `Business first | Technology is justified by the problem it solves.
Simple beats impressive | A tool that people use is worth more than one they admire.
Plan for the next step | Today's choice should not block tomorrow's growth.
Stay accountable | Clear scope, clear ownership and honest updates.`),
    statement("We bring together technology, innovation and business expertise to help organizations operate smarter, transform faster and grow with confidence."),
    points("Velora at a glance", "", `Brand | {brand}
Registered name | {legal}
Office | {address}
Business | Technology solutions, SaaS, cloud and digital transformation
Markets | India and the Middle East`),
    links("More about Velora", ABOUT),
    cta("Have something to discuss?", "Tell us what you are working on and what is getting in the way.", "/contact-us", "Contact our team") ] },
  { path: "/about-us/our-story", title: "Our story", description: "Why Velora exists, and the problem that shaped how we work.", blocks: [
    text("A familiar problem", `Walk into almost any growing business and you will find good software being used in isolation. Sales has one system, accounts another, and attendance lives in a spreadsheet. Each works. Together, they create extra work.

Velora was formed to close those gaps: to bring software, infrastructure and support under one roof, with one team accountable for how they fit together.`),
    text("From services to ventures", `Working on these problems reveals patterns. The needs that every business shares became Velora One, our solutions portfolio.

Other needs belong to one kind of business. Salons struggle with appointments and repeat clients. Accommodation operators struggle with occupancy and dues. Families struggle to find the right tutor. Those became ZippSalon, StayBuddy and TutorConnect.`),
    steps("Four stages, one direction", "We describe our journey by what each stage makes possible.", `Foundation | Establishing the company, its values and its core technology services.
Solutions and ventures | Bringing services together as Velora One, and developing ventures for specific industries.
Partners | Working with resellers, consultants and technology companies to reach more businesses.
Expansion | Preparing to serve more customers in India and the Middle East.`),
    text("A note on dates", `We publish milestones here once they have happened and been confirmed. Company announcements appear in [News](/news).`),
    statement("Technology should do more than support businesses. It should empower them to think bigger, operate smarter and grow further."),
    cta("Become part of the story", "Work with us as a customer, a partner or a colleague.", "/contact-us", "Talk to our team") ] },
  { path: "/about-us/vision-mission", title: "Vision and mission", description: "The future Velora is working towards and what we do each day to reach it.", blocks: [
    statement("To build a globally connected technology ecosystem that empowers businesses through innovation, accessibility and intelligent digital solutions.", "Our vision"),
    statement("To simplify business operations by delivering reliable technology, scalable software and meaningful digital experiences.", "Our mission"),
    points("What this means in practice", "A mission matters only if it changes decisions.", `Accessible | Useful for a five-person business as well as a large one.
Connected | Built to share information with the systems around it.
Reliable | Tested, backed up and supported before it is called finished.
Meaningful | Measured by the work it makes easier.`),
    dyn("values", "The values behind it"),
    cta("See how we apply it", "Explore the solutions in Velora One.", "/solutions/velora-one", "Explore Velora One") ] },
  { path: "/about-us/leadership", title: "Leadership", description: "How Velora is led, and the responsibilities its leaders carry.", blocks: [
    dyn("leadership", "The people responsible", "Leaders at Velora stay close to customers and to the work."),
    points("What we expect of our leaders", "", `Be reachable | Customers and colleagues can raise a concern and get an answer.
Explain decisions | People are told the reason along with the result.
Take responsibility | Credit is shared and mistakes are owned.
Develop others | Every leader is expected to help someone else grow.`),
    links("Related pages", `Our values | What guides us | /culture/values
About Velora Nexus | The company at a glance | /about-us`),
    cta("Want to speak with leadership?", "For strategic or enterprise conversations, start here.", "/enterprise-enquiry", "Make an enterprise enquiry") ] },
  { path: "/about-us/ventures", title: "Building technology for different industries", description: "The ventures of Velora Nexus: ZippSalon, StayBuddy, TutorConnect and the ideas that come next.", blocks: [
    dyn("products"),
    text("Why they stand apart", `A salon, a guest house and a tutor have very different days. Each venture has its own name, customers and roadmap, so it can stay close to the people it serves. What they share is behind the scenes: the same engineering standards, the same care with data and the same company standing behind them.`),
    points("How an idea becomes a venture", "We would rather study a problem for longer than announce it too early.", `A repeated problem | The same difficulty appears in many businesses of one kind.
A small first version | We build enough to learn whether it helps.
Its own identity | A name, a team and a customer group come only after that.`),
    cta("Interested in one of our ventures?", "Tell us which one, and we will confirm what is available today.", "/request-demo", "Request a demo") ] },
  { path: "/about-us/our-presence", title: "Connecting businesses across markets", description: "Velora Nexus works from Noida for businesses in India and the Middle East.", blocks: [
    text("India", `Our office is in Noida, in the National Capital Region. Meetings, workshops and project work are planned from here, with visits agreed for each project.

We work in English and Hindi, and we plan around Indian requirements such as GST, statutory payroll and the data protection law. Tax and legal decisions stay with your own advisers.`),
    text("The Middle East", `We work with businesses in the Middle East remotely from Noida, and working hours overlap for most of the day.

Local rules on data location, tax and employment differ from country to country. We confirm what applies, and which local partners are needed, before a project begins.`),
    points("How we deliver across borders", "", `One accountable contact | The same person from first call to handover, wherever you are.
Remote first, on site when it matters | Travel is planned and agreed in the proposal.
Clear working hours | Response times and time zones are written into each agreement.
Data location | Where your information is stored is decided with you.`),
    text("What we publish", `We name an office, a city or a country as a location only once we actually operate there. If you need work in a particular place, ask us and we will tell you plainly what we can cover.`),
    cta("Where is your business?", "Tell us your locations and what you need. We will confirm how we can help.", "/contact-us", "Contact our team") ] },
  { path: "/why-velora", title: "Why businesses choose to work with Velora", description: "A business-first approach, an integrated set of solutions and people who stay responsible for the result.", blocks: [
    points("What you can expect", "", `Business-first technology approach | We begin with the process and the people, then choose the technology.
Integrated technology ecosystem | Solutions in Velora One are planned to share information with each other.
Strategic technology partnerships | We work with other specialists when they are better placed to help.
Scalable solutions | Start with one team or one branch and extend when it proves useful.
Dedicated business support | You know who is responsible, what happens next and when.
Innovation and continuous improvement | We review what we delivered and suggest what to improve.`),
    steps("How an engagement runs", "", `Listen | We learn how the work is done today and what is going wrong.
Propose | You receive a written scope, a first stage and an estimate.
Deliver | We build, test and train with the people who will use it.
Support | We review the result and agree on what follows.`),
    text("When we are not the right fit", `We will tell you if a problem does not need new technology, if an existing tool can already solve it, or if another specialist would serve you better. That honesty costs us some projects. It also makes the others work.`),
    cta("Test us with a real problem", "Describe one process that wastes time. We will tell you how we would approach it.", "/contact-us", "Contact our team") ] },
  { path: "/solutions/velora-one", title: "One ecosystem. Multiple technology solutions.", description: "Velora One brings CRM, HRMS, cloud infrastructure, digital transformation and AI automation together in one service portfolio.", blocks: [
    dyn("solutions"),
    points("What holds them together", "You can begin with any one of them. The value grows when they share information.", `One conversation | A single team understands your business, so you explain it once.
Shared records | Customers, employees and approvals are planned to connect, not to be copied.
One set of access rules | People see what their role needs across every system.
One plan | Each stage prepares the ground for the next.`),
    steps("Not sure where to begin?", "Describe the problem and we will work it out together.", `Tell us what is slow or risky | A short message is enough.
Talk it through | We ask about your team, tools and constraints.
Receive a first step | A written suggestion with scope and estimate.`),
    links("See it from your side", `Industries we serve | Common problems and where to start | /industries
Why Velora | How an engagement runs | /why-velora`),
    cta("Start with a conversation", "Tell us about one process you would like to improve.", "/request-quote", "Request a quote") ] },
  { path: "/industries", title: "Technology that knows your working day", description: "See common problems and sensible first steps for technology, healthcare, education, retail, hospitality, manufacturing and services.", blocks: [
    dyn("industries"),
    text("Your industry is not listed?", `Many problems cross industries: approvals that wait, records that disagree, follow-ups that are forgotten. Tell us about your business and we will say honestly whether we can help.`),
    cta("Tell us about your business", "A short description is enough to begin.", "/contact-us", "Contact our team") ] },
  { path: "/careers", title: "Small team. Real problems. Your name on the work.", description: "Join a young technology company in Noida where you learn fast, own what you build and see it being used.", blocks: [] },
  { path: "/partners/technology-partners", title: "Technology partners", description: "The technology providers Velora works with, and how platforms and vendors can work with us.", blocks: [
    dyn("technology-partners", "Powered by leading technology partnerships", "We collaborate with technology providers to deliver reliable, scalable and business-ready solutions."),
    points("What a partnership can involve", "It should remove work for customers, not only add a logo to a page.", `Integration | Connecting products so that data moves safely.
Joint solutions | Combining strengths for a particular industry.
Implementation | Bringing your platform to businesses that need it.
Shared knowledge | Technical exchange between teams.`),
    text("How we name partners", `A company appears on this page only after the partnership is current and both sides have agreed to the use of the name and logo.`),
    cta("Propose a partnership", "Tell us about your platform and the customers it serves.", "/partners/contact", "Send a partner enquiry") ] },
  { path: "/culture", title: "People. Purpose. Progress.", description: "At Velora, we believe meaningful innovation begins with people, collaboration and a shared commitment to creating value.", blocks: [
    text("Life at Velora", `Our office is in Noida, and most of our work happens in small groups: someone who understands the customer, someone who can build it, and someone who will support it afterwards. Questions are welcome at every level.`),
    text("Our philosophy", `Understand first, then act. We would rather spend an extra day on the right problem than a month on the wrong solution. Disagreement is useful when it is about the work and spoken with respect.`),
    dyn("values", "Our core values"),
    points("What that looks like at work", "", `People first | Respect and inclusion are basic expectations. Opportunity depends on contribution, not background.
Innovation culture | Anyone can propose an experiment. We keep it small, set a question and share the answer.
Ownership and accountability | Each piece of work has a named owner with the authority to finish it.
Learning and development | We make room for knowledge sharing and practise new skills on real work.`),
    dyn("stories", "Team stories", "Experiences and achievements, in our colleagues' own words."),
    text("Life beyond work", `Celebrations, volunteering and team events will appear here with photographs from the day, once they have taken place and everyone pictured has agreed.`),
    links("Explore our culture", `Life at Velora | How a working week feels | /culture/life-at-velora
Our values | What guides our decisions | /culture/values
People and teams | Who does what | /culture/people
Learning and development | How we grow | /culture/learning`),
    cta("Join our team", "See open positions, or send us your details for future roles.", "/careers", "Explore careers") ] },
  { path: "/culture/life-at-velora", title: "Life at Velora", description: "What working at Velora is like, from daily routines to how we support each other.", blocks: [
    text("Small groups, real problems", `Work is organised around customer problems rather than job titles. You will speak with the people who use what you build, and hear directly whether it helped.`),
    points("How we work together", "", `Clear priorities | You know what matters this week and why.
Open discussion | Ideas are weighed on merit, whoever raises them.
Written decisions | We record what was agreed so nobody has to guess.
Time to focus | Meetings need a purpose, and we end them when it is met.`),
    dyn("stories", "In our colleagues' words"),
    cta("Could you see yourself here?", "Browse current openings and see how we hire.", "/careers/jobs", "View open positions") ] },
  { path: "/culture/values", title: "Our values", description: "Velocity, empathy, learning, ownership, respect and accountability: the six values that spell VELORA.", blocks: [
    { type: "values", title: "Six values that spell our name", intro: "They matter most when a decision is difficult.", items: i(VALUES) },
    points("When it is hard", "Situations where our values decide.", `A deadline is at risk | We say so early, with options, instead of hoping.
A customer asks for the wrong thing | We explain our concern and let them decide with full information.
Something breaks | We fix it, tell those affected and write down what we learned.
Two teams disagree | We test the smallest version of each idea.`),
    links("Related pages", `Life at Velora | How a working week feels | /culture/life-at-velora
Vision and mission | What we are working towards | /about-us/vision-mission`),
    cta("Share these values?", "We would like to hear from you.", "/careers", "Explore careers") ] },
  { path: "/culture/people", title: "People and teams", description: "The teams at Velora and what each one is responsible for.", blocks: [
    points("Our teams", "Areas of work at Velora and what each one looks after.", `Solutions | Understands customer needs and designs the right approach.
Engineering | Builds, tests and maintains our products and integrations.
Customer support | Helps people use what we deliver and brings back what we should improve.
Sales and partnerships | Starts conversations and looks after long-term relationships.
Marketing | Explains our work clearly and honestly.
People and operations | Hires, supports colleagues and keeps the company running.`),
    text("One standard for everyone", `We want people from different backgrounds to do their best work here. Harassment and discrimination have no place at Velora, and concerns can be raised in confidence.`),
    links("Meet us", `Leadership | How the company is led | /about-us/leadership
Employee stories | Experiences from the team | /careers/employee-stories`),
    cta("Find your team", "See which teams are hiring.", "/careers/jobs", "View open positions") ] },
  { path: "/culture/learning", title: "Learning and development", description: "How Velora colleagues build skills through real work, feedback and shared knowledge.", blocks: [
    text("Learning is part of the job", `Technology changes, and so do the businesses we serve. We learn mostly by doing: taking on slightly harder work with someone nearby who can help.`),
    points("How we learn", "", `Working alongside others | New colleagues pair with someone experienced on real tasks.
Knowledge sharing | We explain what we learned, in short sessions and in writing.
Regular feedback | Conversations through the year, not one annual surprise.
Growth paths | Discussions about where you want to go and what would help.`),
    links("Start here", `Internship program | For students and recent graduates | /careers/internships
Guides and downloads | Our practical resources | /resources/guides`),
    cta("Learn with us", "Explore roles and internships.", "/careers", "Explore careers") ] },
  { path: "/careers/internships", title: "Internship program", description: "Learn on real projects at Velora. Internships for students and recent graduates.", blocks: [
    text("Learn by contributing", `Interns work on real tasks with a named mentor. The aim is for you to leave with something you built or improved, and a clearer idea of the career you want.`),
    points("What to expect", "", `A named mentor | One person to guide your work and answer questions.
Real tasks | Small at first, then larger as you settle in.
Regular feedback | A short weekly conversation about progress.
Clear terms | Duration, hours and stipend are stated in writing before you accept.`),
    points("Areas where interns can contribute", "", `Engineering | Web development and testing
Marketing | Writing, research and social media
Sales | Market research and customer conversations
Operations | Process and documentation support`),
    dyn("openings", "Open internships and roles", "New internships are listed here when they open."),
    cta("Know how we select", "The process is short and explained in advance.", "/careers/recruitment-process", "See the recruitment process") ] },
  { path: "/careers/recruitment-process", title: "Our recruitment process", description: "What happens after you apply to Velora, step by step.", blocks: [
    steps("From application to decision", "", `Apply | Send your details and resume through the job page. You receive a reference number.
Screening | HR reviews your application against the role.
Interview | You meet the people you would work with. Some roles include a short practical task.
Decision | You are told whether you have been selected.`),
    points("How to prepare", "", `Keep your resume specific | Tell us what you did, not only what the team did.
Bring examples | One or two pieces of work you can explain in detail.
Ask questions | You are choosing us as well.
Tell us what you need | If an adjustment would help you take part fully, let us know.`),
    notice("We never charge candidates", "If anyone asks for money in Velora's name, do not pay. Report it to us through the contact page.", "/contact-us", "Report a concern"),
    cta("Ready to apply?", "See the roles open right now.", "/careers/jobs", "View open positions") ] },
  { path: "/careers/employee-stories", title: "Employee stories", description: "Experiences from people who work at Velora.", blocks: [
    dyn("stories", "In their own words", "We publish stories only with the person's name, consent and approval."),
    links("Learn more about working here", `Life at Velora | How a working week feels | /culture/life-at-velora
Learning and development | How we grow | /culture/learning
Our values | What guides us | /culture/values`),
    cta("Write the next one", "See open positions at Velora.", "/careers/jobs", "View open positions") ] },
  { path: "/partners", title: "Grow with Velora", description: "Join Velora's partner ecosystem as a channel partner, consultant or technology company.", blocks: [
    text("A partnership with a clear purpose", `You know your customers. We bring solutions, products and technical support. Together we can take on work that neither would do as well alone.`),
    points("Ways to work together", "", `Channel partners | Introduce and sell Velora solutions to your customers.
Consultants | Bring us in where your clients need implementation support.
System integrators | Combine our products with your own services.
Technology companies | Connect platforms and build joint solutions.`),
    steps("How to join", "", `Apply | Complete the registration form. It takes about five minutes.
Review | Our partner team reads your application and may call you.
Decision | You are notified by email.
Begin | We agree on terms and plan your first opportunity.`),
    links("Before you apply", `Partner benefits | What you can expect | /partners/benefits
Partner program | How it is structured | /partners/program
Technology partners | For platforms and vendors | /partners/technology-partners
Partner FAQs | Common questions | /partners/faq
Partner enquiry | Ask before applying | /partners/contact`),
    cta("Ready to apply?", "Tell us about your business and the customers you serve.", "/partners/become-a-partner", "Become a partner") ] },
  { path: "/partners/become-a-partner", title: "Become a partner", description: "Apply to join the Velora partner program.", blocks: [
    { type: "form", form: "partner", title: "Partner registration", text: "Tell us about your business. A person on our partner team reads every application." } ] },
  { path: "/partners/benefits", title: "Partner benefits", description: "What partners can expect when they work with Velora.", blocks: [
    points("What we bring to the partnership", "Specific entitlements are confirmed in your partner agreement.", `A wider offer | Add software, cloud and automation to what you already sell.
Pre-sales support | Help with requirements, demos and proposals.
Product knowledge | Briefings on the solutions relevant to your customers.
A named contact | One person to call about a customer or a deal.
Shared planning | Regular conversations about where the opportunities are.
Clear terms | Commercial arrangements in writing before work begins.`),
    text("What we ask in return", `Represent Velora and its products accurately. Protect customer information. Tell us early when something is not going well.`),
    cta("See how the program works", "Stages, responsibilities and support.", "/partners/program", "View the partner program") ] },
  { path: "/partners/program", title: "Partner program", description: "How the Velora partner program is structured, from application to joint growth.", blocks: [
    steps("The path of a partner", "", `Application | You tell us about your business and customers.
Review and approval | We check the fit and discuss expectations.
Onboarding | Agreement, product briefings and introductions.
First opportunity | We work on the first customer together.
Growth | We review results and plan what to do next.`),
    points("Who does what", "", `You | Introduce the customer, understand the need and keep the relationship.
Velora | Advise on the solution, deliver the agreed scope and support the product.
Together | Agree on the proposal, the timeline and how the customer is supported.`),
    links("More information", `Partner benefits | What you can expect | /partners/benefits
Partner FAQs | Common questions | /partners/faq`),
    cta("Join the program", "Applications are open.", "/partners/become-a-partner", "Become a partner") ] },
  { path: "/partners/contact", title: "Partner enquiry", description: "Ask the Velora partner team a question before you apply.", blocks: [
    { type: "form", form: "partner-enquiry", title: "Ask our partner team", text: "Use this form for questions and alliance proposals. To join the program, use the partner registration form." } ] },
  { path: "/partners/faq", title: "Partner FAQs", description: "Answers to common questions about the Velora partner program.", blocks: [
    { type: "faqs", title: "Questions partners ask", topic: "Partners" },
    cta("Still have a question?", "Our partner team will answer it.", "/partners/contact", "Ask the partner team") ] },
  { path: "/resources", title: "Knowledge you can use at work", description: "Articles, insights, guides and answers on business technology from Velora.", blocks: [] },
  { path: "/faqs", title: "Frequently asked questions", description: "Answers about Velora's services, products, projects and privacy.", blocks: [
    { type: "faqs", title: "General", topic: "General" }, { type: "faqs", title: "Working with us", topic: "Working with us" }, { type: "faqs", title: "Data and privacy", topic: "Data and privacy" }, { type: "faqs", title: "Partners", topic: "Partners" },
    cta("Did not find your answer?", "Ask us directly.", "/contact-us", "Contact our team") ] },
  { path: "/contact-us", title: "Talk to our team", description: "Contact Velora about software, cloud, automation or partnerships.", blocks: [
    { type: "form", form: "contact", title: "Send us a message", text: "Tell us what you need. The more specific you are, the more useful our reply." }, dyn("offices", "Visit or write") ] },
  { path: "/request-demo", title: "Request a demo", description: "Ask for a walkthrough of a Velora product or solution.", blocks: [
    { type: "form", form: "demo", title: "Arrange a walkthrough", text: "We will confirm what is currently available, then show you the parts that matter to your business." } ] },
  { path: "/request-quote", title: "Request a quote", description: "Describe your requirement and receive an estimate from Velora.", blocks: [
    { type: "form", form: "quote", title: "Tell us what you need", text: "We may reply with a few questions before sending an estimate." } ] },
  { path: "/enterprise-enquiry", title: "Enterprise enquiry", description: "Technology programmes for larger organisations, planned in stages.", blocks: [
    { type: "form", form: "enterprise", title: "Discuss a larger programme", text: "For multiple locations, complex systems or phased modernisation. Please do not include confidential information at this stage." } ] },
  { path: "/support", title: "Customer support", description: "Get help with a Velora product or service.", blocks: [
    { type: "form", form: "support", title: "Tell us what is wrong", text: "Include what you were doing, what you expected and what happened. Never send passwords or card details." } ] },
  { path: "/vendor-enquiry", title: "Vendor enquiry", description: "Introduce your products or services to Velora.", blocks: [
    { type: "form", form: "vendor", title: "Introduce your company", text: "We keep vendor details on file and contact you when there is a suitable requirement." } ] },
  { path: "/data-deletion", title: "Data requests", description: "Ask Velora to share, correct or delete your personal data.", blocks: [
    { type: "form", form: "privacy", title: "Make a request about your data", text: "Use the email address you gave us before, so we can find your records. We may ask you to confirm your identity." } ] },
];
