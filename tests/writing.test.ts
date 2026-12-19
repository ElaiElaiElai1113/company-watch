import { spawnSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../server/store.ts";
import { manual } from "../server/leads.ts";
import { dateAt, policySchema } from "../server/screen.ts";
import type { Route } from "../server/contacts.ts";
import { readOpportunity } from "../server/opportunity.ts";
import { openOllama } from "../server/ollama.ts";
const policy = policySchema.parse({ timeZone: "America/New_York" });
const ctx = { dir: "", policy, settings: { connected: false }, blocks: [] };
const checked = dateAt(policy.timeZone);
const source = "https://maple.example/jobs";
const route: Route = {
  domain: "maple.example",
  aliases: [],
  channel: "Email",
  source,
  second: "https://maple.example/team",
  destination: "jobs@maple.example",
  published: "jobs@maple.example",
  subject: "Introduction",
  purpose: "Introductions",
  history: "No previous contact",
  instructions: "Use the exact subject",
  writing: "Assistance permitted",
  independent: true,
  verified: true,
  checked,
  reviewer: "Editor",
  reference: "Log",
};
const claim = "I tested a print proof.";
const draft = {
  body: "Hello team! " + claim + " Are you taking interns?",
  claim,
  proof: "Private flyer log",
  check: "Inspected print",
  verified: true,
  reason: "First take",
  verdict: "Ready for human review",
  reviewed: true,
  questions: "Availability",
};
const sent = {
  type: "Sent",
  receipt: "receipt-1",
  thread: "thread-1",
  original: "original reference",
  actor: "Editor",
  confirmed: true,
  occurred: new Date(Date.now() - 9 * 86400000).toISOString(),
};
const response = {
  type: "Reply",
  receipt: "receipt-2",
  thread: sent.thread,
  actor: "Editor",
  confirmed: true,
  occurred: new Date().toISOString(),
};
const review = {
  thread: sent.thread,
  confirmed: true,
  reference: "Conversation checked",
  checked,
  actor: "Editor",
};
async function fixture(
  extra = {},
  options = ctx,
  writer?: ReturnType<typeof openOllama>,
) {
  const db = await openStore([], [], undefined, writer);
  await db.leads.add([
    manual({ company: "Maple", kind: "Invitation", url: source }, []),
  ]);
  const { id } = (await db.leads.list())[0];
  const facts = {
    official: source,
    checked,
    excerpt: "Introductions welcome",
    guard: "Yes",
    location: "Yes",
    open: "Yes",
    requirements: "Yes",
    ...extra,
  };
  await db.leads.review({ id, version: 1, facts }, options.policy, []);
  const key = { id, leadVersion: 2, version: 1 };
  const save = (version: number, writing: Route["writing"]) =>
    db.contacts.action(
      "route",
      { ...key, version, route: { ...route, writing } },
      options,
    );
  await save(0, route.writing);
  const run = (op: string, data = {}) =>
    db.writing(op, { ...key, ...data }, options);
  return { db, save, run, key, facts };
}
const localOnly = { cloud: { disabled: true } };
const rewrite = "I checked a print proof.";
const completion = (text: string) => ({
  done: true,
  done_reason: "stop",
  response: JSON.stringify({ rewrite: text }),
});
test("local rewrite sends only a previewed passage once, checks approval and preserves assisted provenance", async () => {
  const calls: { url: string; body?: string }[] = [];
  const writer = openOllama("sample:small", async (url, signal, body) => {
    assert.ok(signal instanceof AbortSignal);
    calls.push({ url, body });
    return body ? completion(rewrite) : localOnly;
  });
  const { db, run } = await fixture({}, ctx, writer);
  try {
    const saved = {
      ...draft,
      claim: "Studio note. " + claim,
      body: "Studio note. " + claim,
    };
    await run("save", { revision: 0, draft: saved });
    const preview = async () =>
      (await run("preview", { revision: 1, selection: { excerpt: claim } }))
        .preview!;
    await assert.rejects(
      run("preview", { revision: 1, selection: { excerpt: draft.proof } }),
    );
    const { token, body, destination } = await preview();
    assert.equal(destination, "http://127.0.0.1:11434/api/generate");
    assert.ok(body.includes(claim));
    for (const secret of [
      "Studio",
      draft.proof,
      draft.questions,
      route.domain,
      route.reference,
      "Introductions welcome",
    ])
      assert.ok(!body.includes(secret));
    const ask = (changes = {}) =>
      run("generate", {
        revision: 1,
        selection: { excerpt: claim, token, consent: true, ...changes },
      });
    await assert.rejects(ask({ consent: false }));
    await assert.rejects(
      ask({ token: (await preview()).token, excerpt: "Studio note." }),
    );
    assert.deepEqual(calls, []);
    const result = await ask();
    assert.equal(result.drafts.length, 1);
    assert.equal(result.comparison?.rewrite, rewrite);
    await assert.rejects(ask());
    assert.deepEqual(calls, [
      { url: "http://127.0.0.1:11434/api/status", body: undefined },
      { url: destination, body },
    ]);
    const adopt = (changes = {}, proof = "Print log") =>
      run("adopt", {
        revision: 1,
        approval: { ...result.comparison, consent: true, ...changes },
        proof,
        check: "Rechecked sample",
      });
    await assert.rejects(adopt({ consent: false }));
    await assert.rejects(adopt({}, ""));
    const adopted = await adopt();
    assert.equal(adopted.drafts[1].body, saved.body);
    assert.equal(adopted.drafts[0].body, "Studio note. " + rewrite);
    assert.equal(adopted.drafts[0].assisted, "Ollama");
    assert.equal(adopted.drafts[0].reviewed, false);
    await assert.rejects(run("packet", { revision: 2, share: true }));
    const revised = await run("save", {
      revision: 2,
      draft: { ...draft, body: rewrite, claim: rewrite },
    });
    assert.equal(revised.drafts[0].assisted, "Ollama");
    await assert.rejects(adopt());
  } finally {
    await db.close();
  }
});

test("a changed answer or new restriction blocks adoption even with a valid original preview", async () => {
  const writer = openOllama("sample", async (_url, _signal, body) =>
    body ? completion(rewrite) : localOnly,
  );
  const { db, run } = await fixture({}, ctx, writer);
  try {
    await run("save", { revision: 0, draft });
    const propose = async () => {
      const preview = await run("preview", {
        revision: 1,
        selection: { excerpt: claim },
      });
      const generated = await run("generate", {
        revision: 1,
        selection: {
          excerpt: claim,
          token: preview.preview!.token,
          consent: true,
        },
      });
      return {
        revision: 1,
        approval: { ...generated.comparison!, consent: true },
        proof: "Print log",
        check: "Rechecked paper",
      };
    };
    const altered = await propose();
    altered.approval.rewrite = "I managed a whole team.";
    await assert.rejects(run("adopt", altered));
    const unchanged = await propose();
    await run("event", { event: { ...response, type: "Opt-out" } });
    const stopped = await run("adopt", unchanged);
    assert.ok(stopped.error);
    assert.equal(stopped.drafts.length, 1);
    assert.equal(stopped.drafts[0].body, draft.body);
  } finally {
    await db.close();
  }
});

test("missing provider, manual restrictions, opt-out and changed revisions never release a passage", async () => {
  let calls = 0;
  for (const mode of [undefined, "manual", "stop", "stale"]) {
    const writer = openOllama(mode, async () => {
      calls++;
      return localOnly;
    });
    const { db, run, save } = await fixture({}, ctx, writer);
    try {
      await run("save", { revision: 0, draft });
      const preview = () =>
        run("preview", { revision: 1, selection: { excerpt: claim } });
      if (!mode) {
        assert.equal((await run("load")).localWriter, false);
        await assert.rejects(preview());
        continue;
      }
      const { token } = (await preview()).preview!;
      const ask = (version = 1) =>
        run("generate", {
          revision: 1,
          version,
          selection: { excerpt: claim, token, consent: true },
        });
      if (mode === "manual") {
        await save(1, "Unaided");
        await assert.rejects(ask());
        assert.ok((await ask(2)).error);
        const res = await run("save", { version: 2, revision: 1, draft });
        assert.equal(res.drafts[0].assisted, undefined);
        assert.equal(res.decision.assistance, false);
      } else if (mode === "stale") {
        await run("save", { revision: 1, draft });
        await assert.rejects(ask());
      } else {
        await run("event", { event: { ...response, type: "Opt-out" } });
        assert.ok((await ask()).error);
      }
    } finally {
      await db.close();
    }
  }
  assert.equal(calls, 0);
});

test("local-only preflight, refusals, limits and unsupported claims fail safely without retries", async () => {
  for (const model of [
    "model:cloud",
    "remote/host",
    "model-cloud",
    "https://example.org",
  ])
    assert.equal(openOllama(model).enabled, false);
  for (const [status, response, pattern] of [
    [{}, null, /disabled/],
    [{ cloud: { disabled: false } }, null, /disabled/],
    [localOnly, Error("Quota"), /usage limit/],
    [localOnly, new DOMException("secret", "AbortError"), /timed out/],
    [localOnly, Error("secret"), /unavailable/],
    [localOnly, { done: true, response: "I refuse" }, /no usable/],
    [localOnly, completion("I made 500 sales."), /no usable/],
    [localOnly, completion("I made sales. I led a studio."), /no usable/],
    [localOnly, completion("See https://sample.example."), /no usable/],
    [localOnly, completion(""), /no usable/],
  ] as const) {
    let calls = 0;
    const writer = openOllama("sample", async (_url, _signal, body) => {
      calls++;
      if (!body) return status;
      if (response instanceof Error) throw response;
      return response;
    });
    for (const excerpt of [
      "Call 123",
      "jobs@maple.example",
      "https://example.org",
    ])
      assert.throws(() => writer.preview("scope", excerpt, { excerpt }));
    const { token } = writer.preview("scope", claim, { excerpt: claim });
    const res = await writer.generate(
      "scope",
      claim,
      { excerpt: claim, token, consent: true },
      async () => true,
    );
    assert.match(res.error!, pattern);
    assert.equal(res.comparison, undefined);
    assert.ok(!res.error!.includes("secret"));
    assert.equal(calls, status === localOnly ? 2 : 1);
  }
});
test("private manual revisions enforce evidence and writing rules and only release a minimal opt-in packet", async () => {
  const { db, save, run } = await fixture();
  try {
    for (const changes of [
      { verified: false },
      { claim: "missing" },
      { origin: "Demo" },
      { demo: true },
      { reviewed: false },
      { proof: "" },
    ])
      await assert.rejects(
        run("save", { revision: 0, draft: { ...draft, ...changes } }),
      );
    const saveDraft = () => run("save", { revision: 0, draft });
    const result = await Promise.allSettled([saveDraft(), saveDraft()]);
    assert.equal(result.filter((v) => v.status === "fulfilled").length, 1);
    const next = await run("save", {
      revision: 1,
      draft: { ...draft, reason: "Shorter", body: claim },
    });
    assert.equal(next.drafts[1].body, draft.body);
    await assert.rejects(run("packet", { revision: 2 }));
    const packet = (await run("packet", { revision: 2, share: true })).packet!;
    assert.equal(readOpportunity(JSON.stringify(packet)).excerpt, claim);
    const cli = spawnSync(process.execPath, ["server/opportunity.ts"], {
      input: JSON.stringify(packet),
      encoding: "utf8",
    });
    assert.equal(cli.status, 0);
    assert.match(cli.stdout, /outreach-review/);
    for (const forbidden of [
      draft.proof,
      route.destination,
      route.instructions,
      draft.questions,
      "Introductions welcome",
    ])
      assert.ok(!JSON.stringify(packet).includes(forbidden));
    for (const extra of [
      { demo: true },
      { format: "company-watch/1" },
      { restricted: true },
      { body: "secret" },
      { assistance: false },
    ])
      assert.throws(() =>
        readOpportunity(JSON.stringify({ ...packet, ...extra })),
      );
    await save(1, "Unaided");
    await assert.rejects(
      run("packet", { revision: 2, share: true, version: 2 }),
    );
    await assert.rejects(run("save", { revision: 2, draft }));
    assert.equal((await run("load", { version: 2 })).current, false);
    await save(2, "Assistance permitted");
    assert.equal(
      (await run("load", { version: 3 })).decision.assistance,
      false,
    );
  } finally {
    await db.close();
  }
});
test("receipt proof, one same-thread review, reply and lasting suppression", async () => {
  const { db, run } = await fixture();
  try {
    await assert.rejects(run("checkin", { review }));
    for (const changes of [
      { original: "" },
      { occurred: "2090-01-01T10:20:30Z" },
      { confirmed: false },
    ])
      await assert.rejects(run("event", { event: { ...sent, ...changes } }));
    const first = await run("event", { event: sent });
    assert.equal(first.events.length, 1);
    assert.equal(first.decision.status, "Hold");
    await assert.rejects(run("event", { event: sent }));
    assert.ok((await run("save", { revision: 0, draft })).error);
    await assert.rejects(
      run("checkin", { review: { ...review, thread: "wrong" } }),
    );
    assert.match(
      (await run("checkin", { review })).suggestion!,
      /same thread/i,
    );
    await assert.rejects(run("checkin", { review }));
    assert.equal((await run("load")).suggestion, undefined);
    for (const type of ["Reply", "Bounced", "Opt-out"]) {
      const result = await run("event", {
        event: { ...response, type, receipt: type },
      });
      assert.equal(
        result.decision.status,
        type === "Reply" ? "Hold" : "Blocked",
      );
      assert.equal(result.suggestion, undefined);
    }
  } finally {
    await db.close();
  }
});
test("a reply or a competing historical contact cancels the check-in", async () => {
  const { db, key, run } = await fixture();
  try {
    await run("event", { event: sent });
    await db.contacts.action(
      "stop",
      {
        ...key,
        stop: { checked, status: "Sent", reference: "Another receipt" },
      },
      ctx,
    );
    await assert.rejects(run("checkin", { review }));
    await run("event", { event: response });
    await assert.rejects(run("checkin", { review }));
  } finally {
    await db.close();
  }
});

test("requested delays, explicit refusal and automated replies take precedence", async () => {
  for (const interval of [null, 20, 1]) {
    const { db, run } = await fixture();
    try {
      const result = await run("event", { event: { ...sent, interval } });
      assert.equal(result.canCheck, interval === 1);
      const stop = await run("event", {
        event: { ...response, type: "Automated reply" },
      });
      assert.equal(stop.canCheck, false);
      await assert.rejects(run("checkin", { review }));
    } finally {
      await db.close();
    }
  }
});
test("imported references suppress duplicates even with inconsistent company spelling", async () => {
  const { db, run, key } = await fixture();
  try {
    await db.leads.add([
      manual(
        { company: "Other", kind: "Company", url: "https://other.example" },
        [],
      ),
    ]);
    const [other] = await db.leads.list();
    await db.contacts.action(
      "stop",
      {
        id: other.id,
        leadVersion: 1,
        version: 0,
        stop: { checked, status: "Bounced", reference: sent.receipt },
      },
      ctx,
    );
    await assert.rejects(
      run("event", { event: { ...sent, receipt: "RECEIPT-1" } }),
    );
    assert.equal((await run("load")).canCheck, false);
  } finally {
    await db.close();
  }
});
test("a linked response cancels a check-in even if recorded as a standalone restriction", async () => {
  const { db, run, key } = await fixture();
  try {
    assert.equal((await run("event", { event: sent })).canCheck, true);
    await db.contacts.action(
      "stop",
      {
        ...key,
        stop: { checked, status: "Reply", reference: response.receipt },
      },
      ctx,
    );
    assert.equal((await run("load")).canCheck, false);
  } finally {
    await db.close();
  }
});

test("exploratory packets ask about unresolved ranges and exchange rates without exposing the policy", async () => {
  for (const extra of [
    { currency: "USD", high: "24" },
    { currency: "EUR" },
    {
      currency: "EUR",
      fx: "1",
      fxDate: "2000-01-01",
      fxUrl: "https://bank.example/rates",
    },
  ]) {
    const options = { ...ctx, policy: { ...policy, minimum: "19.87" } };
    const { db, run } = await fixture(
      { low: "15", payProof: "Official hourly amount", ...extra },
      options,
    );
    try {
      await run("save", { revision: 0, draft });
      const packet = (await run("packet", { revision: 1, share: true }))
        .packet!;
      assert.equal(packet.status, "Exploratory");
      assert.deepEqual(packet.missing, ["Confirm pay", "Human review"]);
      assert.ok(!JSON.stringify(packet).includes("19.87"));
    } finally {
      await db.close();
    }
  }
});
