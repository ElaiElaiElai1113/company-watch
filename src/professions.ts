export const professions = [
  "Custom role",
  "Graphic designer",
  "Marketing specialist",
  "Operations coordinator",
  "Software developer",
  "Video editor",
  "Virtual assistant",
] as const;
export const stages = [
  "Choose later",
  "Student",
  "Recent graduate",
  "Career changer",
  "Experienced",
] as const;

type Profession = (typeof professions)[number];
type Guide = {
  terms: string;
  employer: string;
  example: string;
  question: string;
};
// Only public vocabulary from this table can be offered as Jobicy keywords.
// Custom titles and personal constraints stay in the private profile.
export const guides: Record<Profession, Guide> = {
  "Custom role": {
    terms: "",
    employer:
      "Browse a professional directory in your sector and check members’ careers pages. Try a public title and a related service as keywords.",
    example:
      "Pick a task relevant to your role. Explain your part and how you checked the outcome.",
    question: "What would someone in this role be responsible for first?",
  },
  "Graphic designer": {
    terms: "graphic designer, visual designer, graphic design",
    employer:
      "Check studio directories and in-house brand teams for portfolio invitations.",
    example:
      "Describe a layout decision and how you checked the printed proof. Check permission before showing the design.",
    question: "Do you accept a short case study in place of a portfolio site?",
  },
  "Marketing specialist": {
    terms: "marketing specialist, campaign coordinator",
    employer:
      "Look at agency careers pages and brand teams hiring for campaigns.",
    example:
      "Name one campaign task you owned. Attribute a result only if you can verify it.",
    question: "Which channel would the new hire work on first?",
  },
  "Operations coordinator": {
    terms: "operations coordinator, operations assistant",
    employer:
      "Check logistics providers and service teams hiring for scheduling and process support.",
    example:
      "Describe a handover checklist and how you checked for missed steps.",
    question: "Which teams would I coordinate handovers between?",
  },
  "Software developer": {
    terms: "software developer, software engineer, test automation",
    employer:
      "Look for product teams hiring for integrations or test automation.",
    example:
      "Describe a change you implemented and a test that checked its behavior.",
    question: "Which integration would the new developer work on first?",
  },
  "Video editor": {
    terms: "video editor, post-production",
    employer: "Look for production houses and media teams that accept reels.",
    example:
      "Identify a short edit, the cuts you made and what you checked before export. Verify reel permissions.",
    question:
      "Do you prefer a finished piece or a reel with annotated credits?",
  },
  "Virtual assistant": {
    terms: "virtual assistant, administrative assistant",
    employer:
      "Check distributed operations teams and assistant agencies for scheduling vacancies.",
    example:
      "Show how you resolved a calendar conflict or documented a routine without sharing client details.",
    question: "Which hours require real-time calendar coverage?",
  },
};

export const stageIdeas = {
  "Choose later": "",
  Student:
    "Check student programs and enrollment rules. A class assignment can count.",
  "Recent graduate":
    "Look for graduate programs and check graduation dates. Consider a final project.",
  "Career changer":
    "Check returnships and entry-level routes. Connect a transferable skill to this work.",
  Experienced:
    "Check the scope of ownership. Choose a recent example at a similar scale.",
};
export const workIdeas: Record<string, string> = {
  "": "",
  Employment:
    "Check the employer’s careers page for employee openings and expected hours.",
  Internship:
    "Check internship pages for dates, supervision and who can apply. Are applications still open for the next intake?",
  Contract:
    "Check contracting notices for the term, hours and payment schedule. Is the duration confirmed?",
  Freelance:
    "Look for open calls for proposals. What deliverables, fee and revisions are in scope? An estimated hourly rate is not guaranteed pay.",
};
