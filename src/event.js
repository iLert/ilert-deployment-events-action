// Builds the deployment event that is sent to the ilert API
// (https://docs.ilert.com/integrations/deployment-integrations/api).

// Size limits of ilert's deployment events API:
// - request bodies over 250 KiB are rejected with HTTP 413;
// - the body must also stay within 256 KiB once it is encoded as a JSON
//   string with HTML-safe escaping, in which quotes, backslashes, <, > and &
//   grow the most; larger bodies are rejected with HTTP 500.
// MAX_ESCAPED_BYTES keeps 16 KiB of headroom below the second limit.
export const MAX_REQUEST_BYTES = 250 * 1024;
export const MAX_ESCAPED_BYTES = 256 * 1024 - 16 * 1024;

const MAX_SUMMARY_LENGTH = 1024;

// Shortens text to at most `max` UTF-16 code units without splitting a surrogate pair.
export function truncateSummary(text, max = MAX_SUMMARY_LENGTH) {
  if (text.length <= max) {
    return text;
  }
  const last = text.charCodeAt(max - 1);
  const end = last >= 0xd800 && last <= 0xdbff ? max - 1 : max;
  return text.slice(0, end);
}

function customDetails(version, extra = {}) {
  return {
    ilertDeploymentEventsAction: true,
    githubActionVersion: version,
    ...extra
  };
}

export function buildCustomEvent({ summary, integrationKey, env, version, now }) {
  const repository = env.GITHUB_REPOSITORY;

  return {
    apiKey: integrationKey,
    summary,
    timestamp: now.toISOString(),
    customDetails: customDetails(version),
    repository,
    links: [
      {
        href: `${env.GITHUB_SERVER_URL}/${repository}/actions/runs/${env.GITHUB_RUN_ID}`,
        text: "View run"
      }
    ]
  };
}

// "refs/heads/feature/x" -> "branch feature/x", "refs/tags/v1.2.3" -> "tag v1.2.3"
function describeRef(ref) {
  if (ref.startsWith("refs/heads/")) {
    return `branch ${ref.slice("refs/heads/".length)}`;
  }
  if (ref.startsWith("refs/tags/")) {
    return `tag ${ref.slice("refs/tags/".length)}`;
  }
  return `branch ${ref}`;
}

export function buildPushEvent(payload, { integrationKey, version, now }) {
  const {
    ref,
    compare: compareHref,
    repository: {
      full_name: repoFullName,
      html_url: repoHref
    },
    sender: {
      login: senderLogin,
      html_url: senderHref
    }
  } = payload;

  return {
    apiKey: integrationKey,
    summary: truncateSummary(`${senderLogin} pushed ${describeRef(ref)} from ${repoFullName}`),
    timestamp: now.toISOString(),
    customDetails: customDetails(version),
    userName: senderLogin,
    repository: repoFullName,
    links: [
      {
        href: compareHref,
        text: "View on GitHub"
      }, {
        href: repoHref,
        text: "Repo"
      }, {
        href: senderHref,
        text: `Sender - ${senderLogin}`
      }
    ]
  };
}

// Length in bytes of str encoded as a JSON string with HTML-safe escaping:
// quotes, backslashes, \b, \f, \n, \r and \t take 2 bytes; <, > and & take
// 6 (\u003c), as do other control characters and U+2028/U+2029;
// everything else is its UTF-8 length.
export function escapedJsonStringBytes(str) {
  let bytes = 2;
  for (const ch of str) {
    const cp = ch.codePointAt(0);
    if (ch === "\"" || ch === "\\" || ch === "\b" || ch === "\f" || ch === "\n" || ch === "\r" || ch === "\t") {
      bytes += 2;
    } else if (ch === "<" || ch === ">" || ch === "&" || cp < 0x20 || cp === 0x2028 || cp === 0x2029) {
      bytes += 6;
    } else {
      bytes += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    }
  }
  return bytes;
}

// Sizes of the request body that is sent for the event, raw and escaped.
export function eventSize(event) {
  const json = JSON.stringify(event);
  return { requestBytes: Buffer.byteLength(json, "utf8"), escapedBytes: escapedJsonStringBytes(json) };
}

export function fitsSizeLimits(event) {
  const { requestBytes, escapedBytes } = eventSize(event);
  return requestBytes <= MAX_REQUEST_BYTES && escapedBytes <= MAX_ESCAPED_BYTES;
}

// Shortens event.customDetails.body to the longest prefix (whole characters)
// with which the event fits the size limits.
function truncateBodyToFit(event) {
  const body = event.customDetails.body;
  if (typeof body !== "string" || body === "" || fitsSizeLimits(event)) {
    return;
  }
  const chars = Array.from(body);
  const withPrefix = (n) => ({ ...event, customDetails: { ...event.customDetails, body: chars.slice(0, n).join("") } });
  let low = 0;
  let high = chars.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fitsSizeLimits(withPrefix(middle))) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  event.customDetails.body = chars.slice(0, low).join("");
}

export function buildPullRequestEvent(payload, { integrationKey, version }) {
  const {
    pull_request: {
      title,
      body,
      commits,
      additions,
      deletions,
      changed_files: changedFiles,
      review_comments: reviewComments,
      merged_at: mergedAt,
      html_url: pullRequestUrl,
      user: {
        login: userLogin,
        html_url: userUrl
      },
      merged_by: {
        login: mergedByLogin,
        html_url: mergedByUrl
      }
    },
    repository: {
      full_name: repoName
    }
  } = payload;

  const deploymentEvent = {
    apiKey: integrationKey,
    summary: truncateSummary(`PR merged - ${repoName} ${title}`),
    timestamp: mergedAt,
    customDetails: customDetails(version, {
      body,
      repo: repoName,
      commits,
      review_comments: reviewComments,
      additions,
      deletions,
      changed_files: changedFiles
    }),
    userName: userLogin,
    repository: repoName,
    links: [
      {
        href: pullRequestUrl,
        text: "View on GitHub"
      }, {
        href: mergedByUrl,
        text: `Merged by - ${mergedByLogin}`
      }, {
        href: userUrl,
        text: `Opened by - ${userLogin}`
      }
    ]
  };

  // Stay within ilert's size limits by cutting the end of the PR description.
  truncateBodyToFit(deploymentEvent);

  return deploymentEvent;
}

// Returns the deployment event for this workflow run, or null when the
// triggering event is not handled.
export function buildDeploymentEvent({ eventName, payload, customEvent, integrationKey, env, version, now }) {
  if (typeof customEvent === "string" && customEvent !== "") {
    return buildCustomEvent({ summary: customEvent, integrationKey, env, version, now });
  }
  if (eventName === "push") {
    return buildPushEvent(payload, { integrationKey, version, now });
  }
  if (eventName === "pull_request" && payload.action === "closed" && payload.pull_request?.merged) {
    return buildPullRequestEvent(payload, { integrationKey, version });
  }
  return null;
}
