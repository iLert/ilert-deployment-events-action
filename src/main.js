import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import * as core from "./actions.js";
import { buildDeploymentEvent } from "./event.js";
import { sendDeploymentEvent } from "./ilert.js";
import { VERSION } from "./version.js";

const PROXY_VARIABLES = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"];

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

const defaultSetGlobalProxy = typeof http.setGlobalProxyFromEnv === "function"
  ? (env) => http.setGlobalProxyFromEnv(env)
  : undefined;

// Node's fetch ignores HTTP(S)_PROXY unless enabled at startup (NODE_USE_ENV_PROXY=1,
// --use-env-proxy) or, from Node 24.14 (runner v2.333.0), at runtime.
export function useProxyFromEnv(env, { setGlobalProxy = defaultSetGlobalProxy, execArgv = process.execArgv } = {}) {
  if (!PROXY_VARIABLES.some((name) => env[name])) {
    return;
  }
  const appliedAtStartup = env.NODE_USE_ENV_PROXY === "1"
    || execArgv.includes("--use-env-proxy")
    || (env.NODE_OPTIONS ?? "").split(/\s+/).includes("--use-env-proxy");
  if (appliedAtStartup) {
    return;
  }
  if (setGlobalProxy) {
    try {
      setGlobalProxy(env);
    } catch (error) {
      // Not error.message: Node.js puts the whole proxy URL, password included, in some of them.
      const variables = PROXY_VARIABLES.filter((name) => env[name]).join(", ");
      throw new Error(`The proxy settings in ${variables} are not valid${error.code ? ` (${error.code})` : ""}. A proxy URL starts with http:// or https://, for example http://proxy.example.com:3128.`);
    }
  } else {
    core.warning(`A proxy is configured, but Node.js ${process.version} cannot apply it at runtime. Set NODE_USE_ENV_PROXY=1 in the step's env, or update the runner to v2.333.0 or later.`);
  }
}

export async function run({ env = process.env } = {}) {
  try {
    const integrationKey = core.getInput("integration-key", { env });
    if (integrationKey) {
      core.setSecret(integrationKey);
    }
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
    // Checked only for events that are sent, so that fork and Dependabot runs,
    // which get no secrets, do not fail on events the action ignores.
    if (!integrationKey) {
      throw new Error("Input required and not supplied: integration-key");
    }

    useProxyFromEnv(env);
    const { status } = await sendDeploymentEvent(event, {
      userAgent: `ilert-deployment-events-action/${VERSION}`
    });
    // Do not log the response body: a line in it could be read as a workflow command.
    core.info(`ilert accepted the deployment event (HTTP ${status}).`);
  } catch (error) {
    core.setFailed(error.message);
  }
}
