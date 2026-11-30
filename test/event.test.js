import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_ESCAPED_BYTES,
  MAX_REQUEST_BYTES,
  buildDeploymentEvent,
  eventSize,
  escapedJsonStringBytes,
  truncateSummary
} from "../src/event.js";
import { KEY, NOW, RUN_ENV, VERSION, mergedPullRequestPayload, pushPayload } from "./helpers.js";

function build(eventName, payload, customEvent = "") {
  return buildDeploymentEvent({
    eventName,
    payload,
    customEvent,
    integrationKey: KEY,
    env: RUN_ENV,
    version: VERSION,
    now: NOW
  });
}

describe("push event", () => {
  it("builds the event", () => {
    assert.deepEqual(build("push", pushPayload()), {
      apiKey: KEY,
      summary: "octocat pushed branch main from octo-org/octo-repo",
      timestamp: "2026-01-02T03:04:05.000Z",
      customDetails: {
        ilertDeploymentEventsAction: true,
        githubActionVersion: VERSION
      },
      userName: "octocat",
      repository: "octo-org/octo-repo",
      links: [
        { href: "https://github.com/octo-org/octo-repo/compare/1111111...2222222", text: "View on GitHub" },
        { href: "https://github.com/octo-org/octo-repo", text: "Repo" },
        { href: "https://github.com/octocat", text: "Sender - octocat" }
      ]
    });
  });

  it("keeps slashes in branch names", () => {
    const event = build("push", pushPayload({ ref: "refs/heads/release/2026-01" }));
    assert.equal(event.summary, "octocat pushed branch release/2026-01 from octo-org/octo-repo");
  });

  it("names tags as tags", () => {
    const event = build("push", pushPayload({ ref: "refs/tags/v1.2.3" }));
    assert.equal(event.summary, "octocat pushed tag v1.2.3 from octo-org/octo-repo");
  });

  it("caps the summary at 1024 characters", () => {
    const event = build("push", pushPayload({ ref: `refs/heads/${"b".repeat(2000)}` }));
    assert.equal(event.summary.length, 1024);
  });
});

describe("pull_request event", () => {
  it("builds the event for a merged pull request", () => {
    assert.deepEqual(build("pull_request", mergedPullRequestPayload()), {
      apiKey: KEY,
      summary: "PR merged - octo-org/octo-repo Add feature",
      timestamp: "2026-01-02T01:00:00Z",
      customDetails: {
        ilertDeploymentEventsAction: true,
        githubActionVersion: VERSION,
        body: "Description of the change",
        repo: "octo-org/octo-repo",
        commits: 3,
        review_comments: 1,
        additions: 10,
        deletions: 2,
        changed_files: 4
      },
      userName: "author",
      repository: "octo-org/octo-repo",
      links: [
        { href: "https://github.com/octo-org/octo-repo/pull/42", text: "View on GitHub" },
        { href: "https://github.com/maintainer", text: "Merged by - maintainer" },
        { href: "https://github.com/author", text: "Opened by - author" }
      ]
    });
  });

  it("ignores pull requests closed without merging", () => {
    assert.equal(build("pull_request", mergedPullRequestPayload({ merged: false, merged_by: null })), null);
  });

  it("ignores other pull request actions", () => {
    assert.equal(build("pull_request", { ...mergedPullRequestPayload(), action: "opened" }), null);
  });

  it("accepts a pull request without a description", () => {
    const event = build("pull_request", mergedPullRequestPayload({ body: null }));
    assert.equal(event.customDetails.body, null);
  });
});

describe("custom event", () => {
  it("builds the event with a link to the run", () => {
    assert.deepEqual(build("workflow_dispatch", {}, "Deployment success"), {
      apiKey: KEY,
      summary: "Deployment success",
      timestamp: "2026-01-02T03:04:05.000Z",
      customDetails: {
        ilertDeploymentEventsAction: true,
        githubActionVersion: VERSION
      },
      repository: "octo-org/octo-repo",
      links: [
        { href: "https://github.com/octo-org/octo-repo/actions/runs/123456789", text: "View run" }
      ]
    });
  });

  it("takes precedence over the triggering event", () => {
    assert.equal(build("push", pushPayload(), "Rolled out").summary, "Rolled out");
  });
});

describe("other events", () => {
  it("are not handled", () => {
    assert.equal(build("release", { action: "published" }), null);
    assert.equal(build(undefined, {}), null);
  });
});

describe("size limit", () => {
  const fits = ({ requestBytes, escapedBytes }) => requestBytes <= MAX_REQUEST_BYTES && escapedBytes <= MAX_ESCAPED_BYTES;

  function assertTruncated(originalBody) {
    const event = build("pull_request", mergedPullRequestPayload({ body: originalBody }));
    const body = event.customDetails.body;
    const size = eventSize(event);
    assert.ok(fits(size), `event does not fit: ${JSON.stringify(size)}`);
    assert.ok(body.length < originalBody.length, "body was cut");
    assert.ok(originalBody.startsWith(body), "body is a prefix of the original");
    assert.ok(!body.includes("�"), "no replacement characters");
    assert.ok(!/[\uD800-\uDBFF]$/.test(body), "no dangling high surrogate");

    // It is the longest such prefix: the same event with one more character does not fit.
    const longerBody = Array.from(originalBody).slice(0, Array.from(body).length + 1).join("");
    const longer = { ...event, customDetails: { ...event.customDetails, body: longerBody } };
    assert.ok(!fits(eventSize(longer)), "one more character would still fit");
    return size;
  }

  it("cuts the end of a long plain description", () => {
    const { requestBytes, escapedBytes } = assertTruncated("a".repeat(300 * 1024));
    // Plain text barely grows when escaped, so nearly the whole budget is used.
    assert.ok(escapedBytes > MAX_ESCAPED_BYTES - 16);
    assert.ok(requestBytes < MAX_REQUEST_BYTES);
  });

  it("measures UTF-8 bytes, not characters", () => {
    assertTruncated("ä€😀".repeat(40 * 1024));
  });

  it("accounts for the escaping ilert applies to quotes, backslashes, <, > and &", () => {
    const { requestBytes } = assertTruncated("<a href=\"https://example.com\">a &amp; b</a> \\ \"q\"\n".repeat(10 * 1024));
    // Markup grows a lot when escaped, so the request ends up far below 250 KiB.
    assert.ok(requestBytes < 150 * 1024, `request is ${requestBytes} bytes`);
  });

  it("leaves a description that fits unchanged", () => {
    const original = "b".repeat(200 * 1024);
    const event = build("pull_request", mergedPullRequestPayload({ body: original }));
    assert.equal(event.customDetails.body, original);
  });
});

describe("escapedJsonStringBytes", () => {
  // Expected values come from a reference encoder with HTML-safe escaping
  // (Go's encoding/json).
  it("matches HTML-safe JSON string escaping", () => {
    assert.equal(escapedJsonStringBytes(""), 2);
    assert.equal(escapedJsonStringBytes("ab"), 4);
    assert.equal(escapedJsonStringBytes("\"\\"), 6);
    assert.equal(escapedJsonStringBytes("<>&"), 20);
    assert.equal(escapedJsonStringBytes("\n\t\r"), 8);
    assert.equal(escapedJsonStringBytes("\u0001\b\f\u001f"), 18);
    assert.equal(escapedJsonStringBytes("é€😀"), 11);
    assert.equal(escapedJsonStringBytes("\u2028\u2029"), 14);
    assert.equal(escapedJsonStringBytes("\u007f"), 3);
  });
});

describe("truncateSummary", () => {
  it("keeps short text", () => {
    assert.equal(truncateSummary("deployed", 1024), "deployed");
  });

  it("cuts long text to the limit", () => {
    assert.equal(truncateSummary("a".repeat(2000), 1024).length, 1024);
  });

  it("does not split a surrogate pair at the limit", () => {
    const text = "a".repeat(1023) + "\u{1F680}" + "b";

    const summary = truncateSummary(text, 1024);

    assert.equal(summary, "a".repeat(1023));
    assert.equal(summary.isWellFormed(), true);
  });
});
