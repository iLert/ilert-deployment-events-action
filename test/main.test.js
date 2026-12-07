import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import http from "node:http";
import { join } from "node:path";
import { after, afterEach, beforeEach, describe, it, mock } from "node:test";
import { run, useProxyFromEnv } from "../src/main.js";
import { KEY, RUN_ENV, captureStdout, mergedPullRequestPayload, pushPayload } from "./helpers.js";

const dir = mkdtempSync(join(tmpdir(), "ilert-action-test-"));
after(() => rmSync(dir, { recursive: true, force: true }));

function envFor(eventName, payload, inputs = {}) {
  const eventPath = join(dir, `${eventName}.json`);
  writeFileSync(eventPath, JSON.stringify(payload));
  return {
    ...RUN_ENV,
    GITHUB_EVENT_NAME: eventName,
    GITHUB_EVENT_PATH: eventPath,
    "INPUT_INTEGRATION-KEY": KEY,
    ...inputs
  };
}

describe("run", () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    process.exitCode = undefined;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.exitCode = undefined;
  });

  it("sends a push event and succeeds on 202", async () => {
    const fetch = mock.fn(async () => new Response("", { status: 202 }));
    globalThis.fetch = fetch;

    const output = await captureStdout(() => run({ env: envFor("push", pushPayload()) }));

    assert.equal(process.exitCode, undefined);
    assert.equal(fetch.mock.callCount(), 1);
    const sent = JSON.parse(fetch.mock.calls[0].arguments[1].body);
    assert.equal(sent.apiKey, KEY);
    assert.equal(sent.summary, "octocat pushed branch main from octo-org/octo-repo");
    assert.match(sent.customDetails.githubActionVersion, /^\d+\.\d+\.\d+$/);
    assert.match(output, new RegExp(`::add-mask::${KEY}`));
    assert.match(output, /ilert accepted the deployment event \(HTTP 202\)\./);
  });

  it("does not log the response body", async () => {
    globalThis.fetch = async () => new Response("accepted\n::warning title=injected::from the response body", { status: 202 });

    const output = await captureStdout(() => run({ env: envFor("push", pushPayload()) }));

    assert.equal(process.exitCode, undefined);
    assert.doesNotMatch(output, /^::warning/m);
    assert.doesNotMatch(output, /injected/);
  });

  it("sends a merged pull request", async () => {
    const fetch = mock.fn(async () => new Response("", { status: 202 }));
    globalThis.fetch = fetch;

    await captureStdout(() => run({ env: envFor("pull_request", mergedPullRequestPayload()) }));

    assert.equal(process.exitCode, undefined);
    assert.equal(JSON.parse(fetch.mock.calls[0].arguments[1].body).summary, "PR merged - octo-org/octo-repo Add feature");
  });

  it("sends the custom event whatever triggered the workflow", async () => {
    const fetch = mock.fn(async () => new Response("", { status: 202 }));
    globalThis.fetch = fetch;

    await captureStdout(() => run({ env: envFor("workflow_run", {}, { "INPUT_CUSTOM-EVENT": "  Deployment success  " }) }));

    assert.equal(process.exitCode, undefined);
    assert.equal(JSON.parse(fetch.mock.calls[0].arguments[1].body).summary, "Deployment success");
  });

  it("fails the step when ilert does not answer 202", async () => {
    globalThis.fetch = async () => new Response('{"message":"Bad Request"}', { status: 400 });

    const output = await captureStdout(() => run({ env: envFor("push", pushPayload()) }));

    assert.equal(process.exitCode, 1);
    assert.match(output, /::error::ilert API returned status code 400: \{"message":"Bad Request"\}/);
  });

  it("fails the step on network errors", async () => {
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed");
    };

    const output = await captureStdout(() => run({ env: envFor("push", pushPayload()) }));

    assert.equal(process.exitCode, 1);
    assert.match(output, /::error::Sending the deployment event to ilert failed: fetch failed/);
  });

  it("does nothing for events it does not handle", async () => {
    const fetch = mock.fn();
    globalThis.fetch = fetch;

    const output = await captureStdout(() => run({ env: envFor("pull_request", { ...mergedPullRequestPayload(), action: "opened" }) }));

    assert.equal(process.exitCode, undefined);
    assert.equal(fetch.mock.callCount(), 0);
    assert.match(output, /No action taken/);
  });

  it("does nothing for events it does not handle, also without an integration key", async () => {
    const fetch = mock.fn();
    globalThis.fetch = fetch;

    const closedUnmerged = mergedPullRequestPayload({ merged: false, merged_at: null });
    const output = await captureStdout(() => run({ env: envFor("pull_request", closedUnmerged, { "INPUT_INTEGRATION-KEY": "" }) }));

    assert.equal(process.exitCode, undefined);
    assert.equal(fetch.mock.callCount(), 0);
    assert.match(output, /No action taken/);
    assert.doesNotMatch(output, /::add-mask::|::error::/);
  });

  it("fails without an integration key and sends nothing", async () => {
    const fetch = mock.fn();
    globalThis.fetch = fetch;

    const output = await captureStdout(() => run({ env: envFor("push", pushPayload(), { "INPUT_INTEGRATION-KEY": "" }) }));

    assert.equal(process.exitCode, 1);
    assert.equal(fetch.mock.callCount(), 0);
    assert.match(output, /::error::Input required and not supplied: integration-key/);
  });

  it("fails on a proxy URL that is not valid, without logging it", { skip: typeof http.setGlobalProxyFromEnv !== "function" && "needs http.setGlobalProxyFromEnv" }, async () => {
    const fetch = mock.fn();
    globalThis.fetch = fetch;

    const output = await captureStdout(() => run({ env: envFor("push", pushPayload(), { HTTPS_PROXY: "http://user:s3cret@[proxy.example.com:3128" }) }));

    assert.equal(process.exitCode, 1);
    assert.equal(fetch.mock.callCount(), 0);
    assert.match(output, /^::error::The proxy settings in HTTPS_PROXY are not valid/m);
    assert.doesNotMatch(output, /s3cret/);
  });
});

describe("useProxyFromEnv", () => {
  const proxy = { HTTPS_PROXY: "http://proxy.example.com:3128" };

  it("does nothing without a proxy variable", async () => {
    const setGlobalProxy = mock.fn();

    const output = await captureStdout(async () => useProxyFromEnv({}, { setGlobalProxy, execArgv: [] }));

    assert.equal(setGlobalProxy.mock.callCount(), 0);
    assert.equal(output, "");
  });

  it("applies the proxy variables at runtime", async () => {
    const setGlobalProxy = mock.fn();

    await captureStdout(async () => useProxyFromEnv(proxy, { setGlobalProxy, execArgv: [] }));

    assert.equal(setGlobalProxy.mock.callCount(), 1);
    assert.deepEqual(setGlobalProxy.mock.calls[0].arguments[0], proxy);
  });

  for (const [name, env, execArgv] of [
    ["NODE_USE_ENV_PROXY=1", { ...proxy, NODE_USE_ENV_PROXY: "1" }, []],
    ["--use-env-proxy in NODE_OPTIONS", { ...proxy, NODE_OPTIONS: "--max-old-space-size=512 --use-env-proxy" }, []],
    ["--use-env-proxy on the command line", proxy, ["--use-env-proxy"]]
  ]) {
    it(`leaves the proxy to Node.js with ${name}`, async () => {
      const setGlobalProxy = mock.fn();

      const output = await captureStdout(async () => useProxyFromEnv(env, { setGlobalProxy, execArgv }));

      assert.equal(setGlobalProxy.mock.callCount(), 0);
      assert.equal(output, "");
    });
  }

  it("fails on a proxy URL that Node.js rejects, without logging the URL", () => {
    const env = { HTTPS_PROXY: "http://user:s3cret@[proxy.example.com:3128" };
    const setGlobalProxy = () => {
      throw Object.assign(new Error(env.HTTPS_PROXY), { code: "ERR_PROXY_INVALID_CONFIG" });
    };

    assert.throws(() => useProxyFromEnv(env, { setGlobalProxy, execArgv: [] }), {
      message: "The proxy settings in HTTPS_PROXY are not valid (ERR_PROXY_INVALID_CONFIG). A proxy URL starts with http:// or https://, for example http://proxy.example.com:3128."
    });
  });

  it("warns when Node.js cannot apply the proxy at runtime", async () => {
    const output = await captureStdout(async () => useProxyFromEnv(proxy, { setGlobalProxy: null, execArgv: [] }));

    assert.match(output, /^::warning::A proxy is configured, but Node\.js .* cannot apply it at runtime\./m);
  });
});
