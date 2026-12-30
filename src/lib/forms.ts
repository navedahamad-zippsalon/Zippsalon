import "server-only";
import { formDefs, type FormKey } from "./form-defs";
import { getOpenJobs, getSolutions } from "./queries";
export const jobLabel = (j: { title: string; location: string }) => `${j.title}, ${j.location}`;
/** The general job form also lists the open positions. On a job's own page the position is already known. */
export async function getForm(key: FormKey, jobSlug: string | null = null) {
  const s = await getSolutions();
  return formDefs(s.map((x) => x.navTitle), ["Velora One"], key === "job" && !jobSlug ? (await getOpenJobs()).map(jobLabel) : [])[key];
}
