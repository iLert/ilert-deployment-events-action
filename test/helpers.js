// Webhook payloads trimmed to the fields the action reads.
// Shapes follow https://docs.github.com/en/webhooks/webhook-events-and-payloads

export const NOW = new Date("2026-01-02T03:04:05.000Z");
export const KEY = "test-integration-key";
export const VERSION = "9.9.9";

export function pushPayload(overrides = {}) {
  return {
    ref: "refs/heads/main",
    compare: "https://github.com/octo-org/octo-repo/compare/1111111...2222222",
    repository: {
      full_name: "octo-org/octo-repo",
      html_url: "https://github.com/octo-org/octo-repo"
    },
    sender: {
      login: "octocat",
      html_url: "https://github.com/octocat"
    },
    ...overrides
  };
}

export function mergedPullRequestPayload(pullRequestOverrides = {}) {
  return {
    action: "closed",
    pull_request: {
      title: "Add feature",
      body: "Description of the change",
      merged: true,
      commits: 3,
      additions: 10,
      deletions: 2,
      changed_files: 4,
      review_comments: 1,
      merged_at: "2026-01-02T01:00:00Z",
      html_url: "https://github.com/octo-org/octo-repo/pull/42",
      user: {
        login: "author",
        html_url: "https://github.com/author"
      },
      merged_by: {
        login: "maintainer",
        html_url: "https://github.com/maintainer"
      },
      ...pullRequestOverrides
    },
    repository: {
      full_name: "octo-org/octo-repo"
    }
  };
}

export const RUN_ENV = {
  GITHUB_REPOSITORY: "octo-org/octo-repo",
  GITHUB_SERVER_URL: "https://github.com",
  GITHUB_RUN_ID: "123456789"
};

// Replaces process.stdout.write while fn runs and returns what was written.
export async function captureStdout(fn) {
  const original = process.stdout.write;
  let output = "";
  process.stdout.write = (chunk) => {
    output += chunk;
    return true;
  };
  try {
    await fn();
  } finally {
    process.stdout.write = original;
  }
  return output;
}
