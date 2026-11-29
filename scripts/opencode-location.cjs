"use strict";

function quoteShell(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'";
}

function openCodeCommand(executable) {
  if (!executable) return "opencode";
  if (typeof executable !== "string" || !executable.startsWith("/") ||
      /[\x00-\x1f]/.test(executable) || !executable.endsWith("/opencode")) {
    throw new Error("Invalid configured OpenCode executable. Run Seneschal setup again.");
  }
  return quoteShell(executable);
}

module.exports = { quoteShell, openCodeCommand };
