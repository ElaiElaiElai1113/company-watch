// Loaded only in a disposable Playwright server. Never open a provider socket.
import http from "node:http";
import { syncBuiltinESMExports } from "node:module";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import assert from "node:assert/strict";

let attempts = 0;
http.request = (url, options, reply) => {
  assert.equal(options.agent, false);
  assert.ok(options.signal instanceof AbortSignal);
  const req = new EventEmitter();
  req.end = (body) => {
    let statusCode = 200;
    let result = { cloud: { disabled: true } };
    if (body) {
      assert.equal(url, "http://127.0.0.1:11434/api/generate");
      assert.equal(options.method, "POST");
      assert.ok(body.includes("I checked the printed flyer."));
      assert.doesNotMatch(body, /Maple|paper sizes|Local print log/);
      attempts++;
      if (attempts === 1) statusCode = 302;
      if (attempts === 2) statusCode = 429;
      result = {
        done: true,
        done_reason: "stop",
        response: JSON.stringify({ rewrite: "I reviewed the printed flyer." }),
      };
    } else {
      assert.equal(url, "http://127.0.0.1:11434/api/status");
      assert.equal(options.method, "GET");
    }
    const res = Readable.from([Buffer.from(JSON.stringify(result))]);
    res.statusCode = statusCode;
    res.headers = { location: "https://invalid.example" };
    reply(res);
  };
  return req;
};
syncBuiltinESMExports();
