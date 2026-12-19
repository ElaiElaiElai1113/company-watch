export const criteria = {
  role: "Role",
  engagement: "Type of work",
  location: "Home location",
  rights: "Where you can work",
  arrangement: "Work arrangement",
  zone: "Time zone",
} as const;
export type Criterion = keyof typeof criteria;
export const priorities = ["Undecided", "Preferred", "Required"] as const;
export const engagements = [
  "Employment",
  "Internship",
  "Contract",
  "Freelance",
] as const;
export const arrangements = ["Remote", "Hybrid", "On-site"] as const;
export const origins = [
  "Employment",
  "School",
  "Volunteer",
  "Self-directed",
  "Career change",
  "Other",
] as const;
export const periods = ["hour", "week", "month", "year"] as const;
export const keys = Object.keys(criteria) as Criterion[];
export const prioritiesHelp =
  "Required means a mismatch rules it out and missing evidence needs checking. Preferred helps order qualified jobs. Undecided has no weight.";
