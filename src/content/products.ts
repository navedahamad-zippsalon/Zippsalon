import type { Item, ProductContent } from "./types";
type Seed = { slug: string; title: string; category: string; summary: string; accent: string; content: ProductContent };
const i = (s: string): Item[] => s.trim().split("\n").map((l) => { const [title, text] = l.split(" | "); return { title: title.trim(), text: text.trim() }; });
/** Ventures with their own identity. Velora One is the solutions portfolio and lives under /solutions/velora-one. */
export const products: Seed[] = [
  { slug: "zippsalon", title: "ZippSalon", category: "Salon technology", accent: "#C2356B",
    summary: "Appointments, clients and billing for salons, without the paper diary.",
    content: {
      intro: "ZippSalon is made for salons, spas and beauty studios. It is designed around the front desk, where bookings, walk-ins, payments and stylists all meet at once.",
      problem: "A paper diary cannot stop a double booking, remember a client's last colour or show which services earn the most. Busy salons lose time and repeat visits to small gaps like these.",
      features: i(`Appointment book | Bookings arranged by stylist, service and time.
Client history | Past visits, preferences and notes for the next one.
Billing | Services and retail products on one bill.
Staff schedule | Who is working, when and on which services.`),
      audience: i(`Independent salons | Owners who also run the front desk.
Salon chains | Teams that need the same process at every branch.
Spas and studios | Businesses that sell time by appointment.`),
      benefits: ["Fewer double bookings", "Client preferences remembered", "A quicker front desk", "Clearer view of daily sales"], ctaLabel: "Ask about pricing", relatedSolutions: ["crm", "ai-automation"] } },
  { slug: "staybuddy", title: "StayBuddy", category: "Hospitality technology", accent: "#0F766E",
    summary: "A simpler way to manage rooms, residents and stays.",
    content: {
      intro: "StayBuddy focuses on accommodation: the rooms, the people staying in them and the daily questions in between. It is designed to replace registers and scattered chat messages.",
      problem: "Operators track occupancy in one register, dues in another and complaints on the phone. It becomes hard to know what is vacant, who has paid and what is still broken.",
      features: i(`Room and bed view | What is occupied, vacant or being prepared.
Resident records | Stay details kept in one place.
Dues tracking | What has been paid and what is pending.
Requests | Maintenance and service requests with a status.`),
      audience: i(`PG and hostel operators | Owners managing many residents and shared rooms.
Guest houses | Small teams handling check-ins and upkeep.
Property managers | People responsible for several buildings.`),
      benefits: ["Vacancies visible at once", "Fewer missed dues", "Requests that do not get lost", "Less register work"], ctaLabel: "Ask about pricing", relatedSolutions: ["ai-automation", "cloud"] } },
  { slug: "tutorconnect", title: "TutorConnect", category: "Education technology", accent: "#6D3FC4",
    summary: "Helping learners and tutors find each other and stay organised.",
    content: {
      intro: "TutorConnect is for tutoring: the search for the right teacher, the schedule that follows and the communication that keeps parents, students and tutors aligned.",
      problem: "Families rely on word of mouth to find tutors, while good tutors struggle to be found. Once lessons begin, timings and progress are managed across calls and messages.",
      features: i(`Tutor profiles | Subjects, levels and teaching preferences.
Requirement matching | A learner's needs set against suitable tutors.
Class scheduling | Lesson times that both sides can see.
Progress notes | A simple record of what was covered.`),
      audience: i(`Students and parents | Families looking for the right subject support.
Independent tutors | Teachers who want to be found and stay organised.
Coaching centres | Institutes coordinating tutors and batches.`),
      benefits: ["A clearer way to compare tutors", "Fewer scheduling mix-ups", "Progress that parents can follow", "Less admin for tutors"], ctaLabel: "Ask about early access", relatedSolutions: ["crm", "cloud"] } },
];
