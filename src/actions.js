// The few runner interactions this action needs, implemented the same way
// as in @actions/core, which would otherwise add about 1 MB of bundled HTTP
// client code (undici, tunnel) that this action never calls.
// Inputs: https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax#inputs
// Commands: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands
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
