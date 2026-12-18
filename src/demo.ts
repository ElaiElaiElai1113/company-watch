import type { State, Change, Entry } from "./model.ts";
const notes = [
  [
    "Fieldwork",
    "Project timelines now include dependencies",
    "Review milestones across projects and see which tasks have to finish first.",
  ],
  [
    "Relay Studio",
    "A new home for webhook logs",
    "Filter delivery attempts and retry failed events from the dashboard.",
  ],
  [
    "Arc & Co",
    "Autumn design collection",
    "Explore color palettes and type pairings for your next identity project.",
  ],
  [
    "Northline",
    "Reserve a court for a group",
    "Group bookings are now available. A member can add multiple participants to a single court reservation.",
  ],
];
const entry = (i: number): Entry => ({
  key: String(i),
  title: notes[i][1],
  summary: notes[i][2],
  url: "",
  published: null,
});
function change(i: number): Change {
  return {
    id: String(i),
    company: notes[i][0],
    source: "Sample changelog",
    seen: new Date().toISOString(),
    entry: entry(i),
    previous:
      i === 3
        ? {
            ...entry(i),
            title: "Reserve a court",
            summary: "Each reservation supports one participant.",
          }
        : null,
    review: "inbox",
  };
}
export function start(): State {
  return {
    changes: [0, 1, 2].map(change),
    health: notes.map(([company]) => ({
      company,
      url: "",
      last: new Date().toISOString(),
      error: null,
      attempts: 1,
    })),
    projects: [
      {
        name: "Court scheduler",
        proof: "Added a regression test for group reservations.",
        verification:
          "I checked that an owner and a guest with the same ID count as two participants.",
        terms: ["group bookings", "participants"],
        link: "./sample.html",
      },
      {
        name: "Planning board",
        proof:
          "Built a timeline view and tested how dependency changes affect milestones.",
        terms: ["milestones", "dependencies"],
      },
      {
        name: "Delivery worker",
        proof:
          "Implemented duplicate checks and bounded retries for webhook delivery.",
        terms: ["retry", "webhook"],
      },
    ],
  };
}
export function simulate(state: State, fail: boolean): State {
  return {
    ...state,
    health: state.health.map((h) => ({
      ...h,
      last: fail ? h.last : new Date().toISOString(),
      attempts: fail ? 3 : 1,
      error: fail ? "Timeout" : null,
    })),
    changes:
      fail || state.changes.some((c) => c.id === "3")
        ? state.changes
        : [change(3), ...state.changes],
  };
}
