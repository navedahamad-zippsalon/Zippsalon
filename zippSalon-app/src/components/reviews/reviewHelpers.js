// Small helpers shared by the review components.

// A short line shown under the stars while writing a review.
export const MOODS = {
  1: "We're sorry to hear that",
  2: "We'll do better",
  3: "It was fine",
  4: "Really good",
  5: "Exceptional",
};

// Tap to add a starter phrase to the review text.
export const PROMPTS = ["Ambience", "Skill", "Cleanliness", "Value", "Friendly team"];

export function reviewDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// Turns { 5: 3, 4: 1 } into [5, 5, 5, 4] so RatingSummary can draw its bars.
export function ratingsFromDistribution(distribution = {}) {
  return Object.entries(distribution).flatMap(([star, count]) => Array(count).fill(Number(star)));
}

// Which badge to show for a review the customer wrote.
export function reviewStatusBadge(review) {
  if (review.status === "PENDING") return { label: "In review", tone: "gold" };
  if (review.status === "APPROVED" && review.visibility === "PUBLIC") {
    return { label: "Live", tone: "success" };
  }
  return { label: "Not published", tone: "primary" };
}
