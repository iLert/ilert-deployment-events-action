// Checks the requests the self-test job sent to the ilert API stub.
// Usage: node check-requests.js <stub log>
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
const requests = readFileSync(process.argv[2], "utf8").trim().split("\n").map((line) => JSON.parse(line));

assert.equal(requests.length, 2, `expected 2 requests, got ${requests.length}`);
const [success, failure] = requests;

for (const request of requests) {
  assert.equal(request.method, "POST");
  assert.equal(request.url, "/api/deployment-events");
  assert.equal(request.headers["content-type"], "application/json");
  assert.equal(request.headers["user-agent"], `ilert-deployment-events-action/${pkg.version}`);
}

assert.equal(success.body.apiKey, "self-test-key");
assert.equal(success.body.summary, "Self-test of the ilert deployment events action");
assert.deepEqual(success.body.customDetails, {
  ilertDeploymentEventsAction: true,
  githubActionVersion: pkg.version
});
assert.equal(success.body.repository, process.env.GITHUB_REPOSITORY);
assert.equal(
  success.body.links[0].href,
  `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
);

assert.equal(failure.body.apiKey, "self-test-fail");

console.log("Both requests reached the stub as expected.");
