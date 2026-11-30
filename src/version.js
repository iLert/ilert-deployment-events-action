// The version is read from package.json and inlined into dist/index.js at
// build time, so releases only need the version bumped in package.json.
import pkg from "../package.json" with { type: "json" };

export const VERSION = pkg.version;
