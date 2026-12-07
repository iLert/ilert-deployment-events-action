// Same behavior as @actions/core, without the ~1 MB of bundled HTTP client
// code (undici, tunnel) it would add and this action never calls.
import { EOL } from "node:os";

function escapeData(value) {
  return String(value ?? "")
    .replace(/%/g, "%25")
    .replace(/\r/g, "%0D")
    .replace(/\n/g, "%0A");
}

function issueCommand(command, message) {
  process.stdout.write(`::${command}::${escapeData(message)}${EOL}`);
}

export function getInput(name, { required = false, env = process.env } = {}) {
  const value = (env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] || "").trim();
  if (required && !value) {
    throw new Error(`Input required and not supplied: ${name}`);
  }
  return value;
}

export function setSecret(secret) {
  issueCommand("add-mask", secret);
}

export function info(message) {
  process.stdout.write(`${message}${EOL}`);
}

export function warning(message) {
  issueCommand("warning", message);
}

export function setFailed(message) {
  process.exitCode = 1;
  issueCommand("error", message);
}
