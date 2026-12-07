import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { DEPLOYMENTS_URL, sendDeploymentEvent } from "../src/ilert.js";
import { KEY } from "./helpers.js";

const event = { apiKey: KEY, summary: "Deployment success" };

describe("sendDeploymentEvent", () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("posts the event as JSON and resolves on 202", async () => {
    const fetch = mock.fn(async () => new Response("", { status: 202 }));
    globalThis.fetch = fetch;

    const result = await sendDeploymentEvent(event, { userAgent: "ilert-deployment-events-action/9.9.9" });

    assert.deepEqual(result, { status: 202, body: "" });
    assert.equal(fetch.mock.callCount(), 1);
    const [url, init] = fetch.mock.calls[0].arguments;
    assert.equal(url, DEPLOYMENTS_URL);
    assert.equal(init.method, "POST");
    assert.equal(init.headers["Content-Type"], "application/json");
    assert.equal(init.headers["User-Agent"], "ilert-deployment-events-action/9.9.9");
    assert.deepEqual(JSON.parse(init.body), event);
    assert.ok(init.signal instanceof AbortSignal);
  });

  for (const status of [200, 201, 204, 400, 401, 404, 429, 500, 503]) {
    it(`rejects status ${status} with the status and response body`, async () => {
      globalThis.fetch = async () => new Response(status === 204 ? null : `{"message":"status ${status}"}`, { status });

      await assert.rejects(sendDeploymentEvent(event), (error) => {
        assert.match(error.message, new RegExp(`status code ${status}`));
        if (status !== 204) {
          assert.match(error.message, new RegExp(`"message":"status ${status}"`));
        }
        return true;
      });
    });
  }

  it("never puts the integration key into an error", async () => {
    globalThis.fetch = async () => new Response(`{"message":"unknown key ${KEY}"}`, { status: 400 });

    await assert.rejects(sendDeploymentEvent(event), (error) => {
      assert.ok(!error.message.includes(KEY), error.message);
      assert.match(error.message, /unknown key \*\*\*/);
      return true;
    });
  });

  it("shortens long response bodies", async () => {
    globalThis.fetch = async () => new Response("x".repeat(5000), { status: 502 });

    await assert.rejects(sendDeploymentEvent(event), (error) => {
      assert.ok(error.message.length < 1100, `message is ${error.message.length} characters`);
      return true;
    });
  });

  it("rejects network errors with their cause", async () => {
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed", { cause: Object.assign(new Error("getaddrinfo ENOTFOUND api.ilert.com"), { code: "ENOTFOUND" }) });
    };

    await assert.rejects(sendDeploymentEvent(event), /fetch failed \(getaddrinfo ENOTFOUND api\.ilert\.com\)/);
  });

  it("reports the innermost cause of a network error", async () => {
    globalThis.fetch = async () => {
      const refusal = new Error("Proxy response (403) !== 200 when HTTP Tunneling");
      throw new TypeError("fetch failed", { cause: new Error("Request was cancelled.", { cause: refusal }) });
    };

    await assert.rejects(sendDeploymentEvent(event), /fetch failed \(Proxy response \(403\) !== 200 when HTTP Tunneling\)$/);
  });

  it("reports the code of a cause without a message", async () => {
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed", { cause: Object.assign(new AggregateError([], ""), { code: "ECONNREFUSED" }) });
    };

    await assert.rejects(sendDeploymentEvent(event), /fetch failed \(ECONNREFUSED\)$/);
  });

  it("gives up after the timeout", async () => {
    globalThis.fetch = (url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(init.signal.reason));
    });

    await assert.rejects(sendDeploymentEvent(event, { timeoutMs: 10 }), /failed: .*timeout/i);
  });
});
