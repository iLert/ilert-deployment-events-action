import { createRequire as __WEBPACK_EXTERNAL_createRequire } from "module";
/******/ var __webpack_modules__ = ({

/***/ 722:
/***/ ((__webpack_module__, __unused_webpack___webpack_exports__, __nccwpck_require__) => {

__nccwpck_require__.a(__webpack_module__, async (__webpack_handle_async_dependencies__, __webpack_async_result__) => { try {
/* harmony import */ var _main_js__WEBPACK_IMPORTED_MODULE_0__ = __nccwpck_require__(471);


await (0,_main_js__WEBPACK_IMPORTED_MODULE_0__/* .run */ .e)();

__webpack_async_result__();
} catch(e) { __webpack_async_result__(e); } }, 1);

/***/ }),

/***/ 471:
/***/ ((__unused_webpack___webpack_module__, __webpack_exports__, __nccwpck_require__) => {


// EXPORTS
__nccwpck_require__.d(__webpack_exports__, {
  e: () => (/* binding */ run)
});

// UNUSED EXPORTS: useProxyFromEnv

;// CONCATENATED MODULE: external "node:fs"
const external_node_fs_namespaceObject = __WEBPACK_EXTERNAL_createRequire(import.meta.url)("node:fs");
;// CONCATENATED MODULE: external "node:http"
const external_node_http_namespaceObject = __WEBPACK_EXTERNAL_createRequire(import.meta.url)("node:http");
;// CONCATENATED MODULE: external "node:os"
const external_node_os_namespaceObject = __WEBPACK_EXTERNAL_createRequire(import.meta.url)("node:os");
;// CONCATENATED MODULE: ./src/actions.js
// Same behavior as @actions/core, without the ~1 MB of bundled HTTP client
// code (undici, tunnel) it would add and this action never calls.


function escapeData(value) {
  return String(value ?? "")
    .replace(/%/g, "%25")
    .replace(/\r/g, "%0D")
    .replace(/\n/g, "%0A");
}

function issueCommand(command, message) {
  process.stdout.write(`::${command}::${escapeData(message)}${external_node_os_namespaceObject.EOL}`);
}

function getInput(name, { required = false, env = process.env } = {}) {
  const value = (env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] || "").trim();
  if (required && !value) {
    throw new Error(`Input required and not supplied: ${name}`);
  }
  return value;
}

function setSecret(secret) {
  issueCommand("add-mask", secret);
}

function info(message) {
  process.stdout.write(`${message}${external_node_os_namespaceObject.EOL}`);
}

function warning(message) {
  issueCommand("warning", message);
}

function setFailed(message) {
  process.exitCode = 1;
  issueCommand("error", message);
}

;// CONCATENATED MODULE: ./src/event.js
// ilert answers 413 to bodies over 250 KiB, and 500 to bodies over 256 KiB
// once encoded as a JSON string with HTML-safe escaping.
const MAX_REQUEST_BYTES = 250 * 1024;
const MAX_ESCAPED_BYTES = 256 * 1024 - 16 * 1024;

const MAX_SUMMARY_LENGTH = 1024;

// Does not split a surrogate pair.
function truncateSummary(text, max = MAX_SUMMARY_LENGTH) {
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

function buildCustomEvent({ summary, integrationKey, env, version, now }) {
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

function describeRef(ref) {
  if (ref.startsWith("refs/heads/")) {
    return `branch ${ref.slice("refs/heads/".length)}`;
  }
  if (ref.startsWith("refs/tags/")) {
    return `tag ${ref.slice("refs/tags/".length)}`;
  }
  return `branch ${ref}`;
}

function buildPushEvent(payload, { integrationKey, version, now }) {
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

// Byte length of str as a JSON string literal with HTML-safe escaping.
function escapedJsonStringBytes(str) {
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

function eventSize(event) {
  const json = JSON.stringify(event);
  return { requestBytes: Buffer.byteLength(json, "utf8"), escapedBytes: escapedJsonStringBytes(json) };
}

function fitsSizeLimits(event) {
  const { requestBytes, escapedBytes } = eventSize(event);
  return requestBytes <= MAX_REQUEST_BYTES && escapedBytes <= MAX_ESCAPED_BYTES;
}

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

function buildPullRequestEvent(payload, { integrationKey, version }) {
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

  truncateBodyToFit(deploymentEvent);

  return deploymentEvent;
}

function buildDeploymentEvent({ eventName, payload, customEvent, integrationKey, env, version, now }) {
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

;// CONCATENATED MODULE: ./src/ilert.js
const DEPLOYMENTS_URL = "https://api.ilert.com/api/deployment-events";

const REQUEST_TIMEOUT_MS = 30_000;
const MAX_LOGGED_BODY_LENGTH = 1000;

function redact(text, secrets) {
  let result = text;
  for (const secret of secrets) {
    if (secret) {
      result = result.split(secret).join("***");
    }
  }
  return result;
}

function shorten(text) {
  return text.length > MAX_LOGGED_BODY_LENGTH ? `${text.slice(0, MAX_LOGGED_BODY_LENGTH)}...` : text;
}

// fetch can nest the real cause, e.g. a proxy's tunnel refusal inside "Request was cancelled.".
function failureReason(error) {
  let cause = error.cause;
  while (cause?.cause) {
    cause = cause.cause;
  }
  return cause?.message || cause?.code;
}

async function sendDeploymentEvent(event, { userAgent, fetch = globalThis.fetch, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const secrets = [event.apiKey];

  let response;
  try {
    response = await fetch(DEPLOYMENTS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": userAgent
      },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (error) {
    const reason = failureReason(error);
    const detail = reason ? `${error.message} (${reason})` : error.message;
    throw new Error(`Sending the deployment event to ilert failed: ${redact(detail, secrets)}`);
  }

  const body = shorten(redact(await response.text().catch(() => ""), secrets));

  if (response.status !== 202) {
    throw new Error(`ilert API returned status code ${response.status}${body ? `: ${body}` : ""}`);
  }

  return { status: response.status, body };
}

;// CONCATENATED MODULE: ./package.json
const package_namespaceObject = {"rE":"2.0.0"};
;// CONCATENATED MODULE: ./src/version.js


const VERSION = package_namespaceObject.rE;

;// CONCATENATED MODULE: ./src/main.js







const PROXY_VARIABLES = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"];

function readGitHubContext(env = process.env) {
  let payload = {};
  const eventPath = env.GITHUB_EVENT_PATH;
  if (eventPath) {
    if ((0,external_node_fs_namespaceObject.existsSync)(eventPath)) {
      payload = JSON.parse((0,external_node_fs_namespaceObject.readFileSync)(eventPath, { encoding: "utf8" }));
    } else {
      info(`GITHUB_EVENT_PATH ${eventPath} does not exist`);
    }
  }
  return { eventName: env.GITHUB_EVENT_NAME, payload };
}

const defaultSetGlobalProxy = typeof external_node_http_namespaceObject.setGlobalProxyFromEnv === "function"
  ? (env) => external_node_http_namespaceObject.setGlobalProxyFromEnv(env)
  : undefined;

// Node's fetch ignores HTTP(S)_PROXY unless enabled at startup (NODE_USE_ENV_PROXY=1,
// --use-env-proxy) or, from Node 24.14 (runner v2.333.0), at runtime.
function useProxyFromEnv(env, { setGlobalProxy = defaultSetGlobalProxy, execArgv = process.execArgv } = {}) {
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
    warning(`A proxy is configured, but Node.js ${process.version} cannot apply it at runtime. Set NODE_USE_ENV_PROXY=1 in the step's env, or update the runner to v2.333.0 or later.`);
  }
}

async function run({ env = process.env } = {}) {
  try {
    const integrationKey = getInput("integration-key", { env });
    if (integrationKey) {
      setSecret(integrationKey);
    }
    const customEvent = getInput("custom-event", { env });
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
      info("No action taken. This event or action is not handled by this action.");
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
    info(`ilert accepted the deployment event (HTTP ${status}).`);
  } catch (error) {
    setFailed(error.message);
  }
}


/***/ })

/******/ });
/************************************************************************/
/******/ // The module cache
/******/ var __webpack_module_cache__ = {};
/******/ 
/******/ // The require function
/******/ function __nccwpck_require__(moduleId) {
/******/ 	// Check if module is in cache
/******/ 	var cachedModule = __webpack_module_cache__[moduleId];
/******/ 	if (cachedModule !== undefined) {
/******/ 		return cachedModule.exports;
/******/ 	}
/******/ 	// Create a new module (and put it into the cache)
/******/ 	var module = __webpack_module_cache__[moduleId] = {
/******/ 		// no module.id needed
/******/ 		// no module.loaded needed
/******/ 		exports: {}
/******/ 	};
/******/ 
/******/ 	// Execute the module function
/******/ 	var threw = true;
/******/ 	try {
/******/ 		__webpack_modules__[moduleId](module, module.exports, __nccwpck_require__);
/******/ 		threw = false;
/******/ 	} finally {
/******/ 		if(threw) delete __webpack_module_cache__[moduleId];
/******/ 	}
/******/ 
/******/ 	// Return the exports of the module
/******/ 	return module.exports;
/******/ }
/******/ 
/************************************************************************/
/******/ /* webpack/runtime/asset-relocator-loader */
/******/ if (typeof __nccwpck_require__ !== 'undefined') __nccwpck_require__.ab = decodeURIComponent(new URL('.', import.meta.url).pathname).slice(import.meta.url.match(/^file:\/\/\/\w:/) ? 1 : 0, -1) + "/";
/******/ 
/******/ /* webpack/runtime/async module */
/******/ (() => {
/******/ 	var webpackQueues = typeof Symbol === "function" ? Symbol("webpack queues") : "__webpack_queues__";
/******/ 	var webpackExports = typeof Symbol === "function" ? Symbol("webpack exports") : "__webpack_exports__";
/******/ 	var webpackError = typeof Symbol === "function" ? Symbol("webpack error") : "__webpack_error__";
/******/ 	var resolveQueue = (queue) => {
/******/ 		if(queue && queue.d < 1) {
/******/ 			queue.d = 1;
/******/ 			queue.forEach((fn) => (fn.r--));
/******/ 			queue.forEach((fn) => (fn.r-- ? fn.r++ : fn()));
/******/ 		}
/******/ 	}
/******/ 	var wrapDeps = (deps) => (deps.map((dep) => {
/******/ 		if(dep !== null && typeof dep === "object") {
/******/ 			if(dep[webpackQueues]) return dep;
/******/ 			if(dep.then) {
/******/ 				var queue = [];
/******/ 				queue.d = 0;
/******/ 				dep.then((r) => {
/******/ 					obj[webpackExports] = r;
/******/ 					resolveQueue(queue);
/******/ 				}, (e) => {
/******/ 					obj[webpackError] = e;
/******/ 					resolveQueue(queue);
/******/ 				});
/******/ 				var obj = {};
/******/ 				obj[webpackQueues] = (fn) => (fn(queue));
/******/ 				return obj;
/******/ 			}
/******/ 		}
/******/ 		var ret = {};
/******/ 		ret[webpackQueues] = x => {};
/******/ 		ret[webpackExports] = dep;
/******/ 		return ret;
/******/ 	}));
/******/ 	__nccwpck_require__.a = (module, body, hasAwait) => {
/******/ 		var queue;
/******/ 		hasAwait && ((queue = []).d = -1);
/******/ 		var depQueues = new Set();
/******/ 		var exports = module.exports;
/******/ 		var currentDeps;
/******/ 		var outerResolve;
/******/ 		var reject;
/******/ 		var promise = new Promise((resolve, rej) => {
/******/ 			reject = rej;
/******/ 			outerResolve = resolve;
/******/ 		});
/******/ 		promise[webpackExports] = exports;
/******/ 		promise[webpackQueues] = (fn) => (queue && fn(queue), depQueues.forEach(fn), promise["catch"](x => {}));
/******/ 		module.exports = promise;
/******/ 		body((deps) => {
/******/ 			currentDeps = wrapDeps(deps);
/******/ 			var fn;
/******/ 			var getResult = () => (currentDeps.map((d) => {
/******/ 				if(d[webpackError]) throw d[webpackError];
/******/ 				return d[webpackExports];
/******/ 			}))
/******/ 			var promise = new Promise((resolve) => {
/******/ 				fn = () => (resolve(getResult));
/******/ 				fn.r = 0;
/******/ 				var fnQueue = (q) => (q !== queue && !depQueues.has(q) && (depQueues.add(q), q && !q.d && (fn.r++, q.push(fn))));
/******/ 				currentDeps.map((dep) => (dep[webpackQueues](fnQueue)));
/******/ 			});
/******/ 			return fn.r ? promise : getResult();
/******/ 		}, (err) => ((err ? reject(promise[webpackError] = err) : outerResolve(exports)), resolveQueue(queue)));
/******/ 		queue && queue.d < 0 && (queue.d = 0);
/******/ 	};
/******/ })();
/******/ 
/******/ /* webpack/runtime/define property getters */
/******/ (() => {
/******/ 	// define getter functions for harmony exports
/******/ 	__nccwpck_require__.d = (exports, definition) => {
/******/ 		for(var key in definition) {
/******/ 			if(__nccwpck_require__.o(definition, key) && !__nccwpck_require__.o(exports, key)) {
/******/ 				Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
/******/ 			}
/******/ 		}
/******/ 	};
/******/ })();
/******/ 
/******/ /* webpack/runtime/hasOwnProperty shorthand */
/******/ (() => {
/******/ 	__nccwpck_require__.o = (obj, prop) => (Object.prototype.hasOwnProperty.call(obj, prop))
/******/ })();
/******/ 
/************************************************************************/
/******/ 
/******/ // startup
/******/ // Load entry module and return exports
/******/ // This entry module used 'module' so it can't be inlined
/******/ var __webpack_exports__ = __nccwpck_require__(722);
/******/ __webpack_exports__ = await __webpack_exports__;
/******/ 
