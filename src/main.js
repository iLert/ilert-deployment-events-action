import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import * as core from "./actions.js";
import { buildDeploymentEvent } from "./event.js";
import { sendDeploymentEvent } from "./ilert.js";
import { VERSION } from "./version.js";

const PROXY_VARIABLES = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"];

// Same as the context of @actions/github: the event name comes from
// GITHUB_EVENT_NAME, the webhook payload from the file at GITHUB_EVENT_PATH.
function readGitHubContext(env = process.env) {
  let payload = {};
  const eventPath = env.GITHUB_EVENT_PATH;
  if (eventPath) {
    if (existsSync(eventPath)) {
      payload = JSON.parse(readFileSync(eventPath, { encoding: "utf8" }));
    } else {
      core.info(`GITHUB_EVENT_PATH ${eventPath} does not exist`);
    }
  }
  return { eventName: env.GITHUB_EVENT_NAME, payload };
}

// Node's fetch ignores HTTP(S)_PROXY unless told to use them. Node 24.14 and
// later (bundled with runner v2.333.0 and later) can switch that on at runtime.
function useProxyFromEnv(env) {
  if (!PROXY_VARIABLES.some((name) => env[name])) {
    return;
  }
  if (typeof http.setGlobalProxyFromEnv === "function") {
    http.setGlobalProxyFromEnv(env);
  } else {
    core.warning(`A proxy is configured, but Node.js ${process.version} cannot apply it at runtime. Set NODE_USE_ENV_PROXY=1 in the step's env, or update the runner to v2.333.0 or later.`);
  }
}

export async function run({ env = process.env } = {}) {
  try {
    const integrationKey = core.getInput("integration-key", { required: true, env });
    core.setSecret(integrationKey);
    const customEvent = core.getInput("custom-event", { env });
    const { eventName, payload } = readGitHubContext(env);

    const event = buildDeploymentEvent({
      eventName,
      payload,
      customEvent,
      integrationKey,
      env,
      version: VERSION,
      now: new Date()
    });

    if (!event) {
      core.info("No action taken. This event or action is not handled by this action.");
      return;
    }

    useProxyFromEnv(env);
    const { status, body } = await sendDeploymentEvent(event, {
      userAgent: `ilert-deployment-events-action/${VERSION}`
    });
    core.info(`Deployment response: ${status}${body ? ` - ${body}` : ""}`);
  } catch (error) {
    core.setFailed(error.message);
  }
}
