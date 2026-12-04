export const DEPLOYMENTS_URL = "https://api.ilert.com/api/deployment-events";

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

export async function sendDeploymentEvent(event, { userAgent, fetch = globalThis.fetch, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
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
