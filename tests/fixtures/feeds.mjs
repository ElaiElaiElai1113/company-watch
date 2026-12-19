// Isolate every disposable local browser test from external HTTPS requests.
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import assert from "node:assert/strict";

let requests = 0;
https.request = (url, options, reply) => {
  assert.equal(url.href, "https://example.org/news.xml");
  assert.equal(++requests, 1);
  assert.equal(options.agent, false);
  const req = new EventEmitter();
  req.end = () => {
    const xml =
      "<feed><entry><title>Cedar Kite update</title><link href='/post'/></entry></feed>";
    reply(
      Object.assign(Readable.from([Buffer.from(xml)]), { statusCode: 200 }),
    );
  };
  return req;
};
syncBuiltinESMExports();
