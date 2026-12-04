# Contributing to the ilert deployment events action

Thank you for helping improve the ilert deployment events action. This guide explains how to report problems, propose changes and get a pull request merged.

Everyone taking part is expected to follow our [Code of Conduct](CODE_OF_CONDUCT.md).

## Questions and support

For questions about your ilert account or the ilert platform, contact [ilert support](https://docs.ilert.com/knowledge-base/contact). GitHub issues are for bugs and feature requests in this repository.

## Reporting bugs and requesting features

[Open an issue](https://github.com/iLert/ilert-deployment-events-action/issues/new/choose) and pick the bug report or feature request template. A good bug report names the action version, the runner, and includes the workflow and the step output with secrets removed.

Do not report security vulnerabilities in issues. Follow the [security policy](SECURITY.md) instead.

## Development

### Prerequisites

- Node.js 24 (the runtime the action runs on)

### Build and test

```sh
npm ci
npm test        # unit tests (node --test)
npm run build   # bundles src/ into dist/index.js with @vercel/ncc
```

The action runs `dist/index.js`, so commit the rebuilt `dist/` together with any change to `src/` or `package.json`. CI rebuilds it and fails if it differs from the committed file. CI also runs the action against a local stub of the ilert API (see `test/self-test/`).

### Project layout

| Path | Contents |
| --- | --- |
| `src/main.js` | Reads the inputs and the GitHub event, sends the event |
| `src/event.js` | Builds the deployment event and applies the size limits |
| `src/ilert.js` | The HTTP request to ilert |
| `src/actions.js` | The workflow commands the action uses (inputs, masking, errors) |
| `dist/` | The bundled action (generated, committed) |
| `test/` | Unit tests and the self-test stub |

## Pull requests

1. Fork the repository and create a branch from `master`.
2. Keep each pull request to one topic. Add or update tests for behavior changes, rebuild `dist/`, and update the README when inputs or behavior change.
3. Keep the action free of runtime dependencies where possible: everything in `dist/` runs in every user's workflow.
4. Write commit subjects in the imperative mood with a [Conventional Commits](https://www.conventionalcommits.org) type, for example `fix: name tag pushes correctly`.
5. Make sure `npm test` passes and `dist/` is current, then open the pull request and fill in the template.

A maintainer reviews every pull request and merges it only after CI has passed.

## Releases

Maintainers set the new version in `package.json`, rebuild `dist/`, merge to `master` and push the tag `v<version>`, for example `v2.0.0`, on the merged commit, one tag per push (GitHub starts no workflow for tags when more than three are pushed at once). Releases up to 1.0.1 were tagged without the `v`.

The release workflow runs CI, checks that the tag matches `package.json` and is on `master`, creates the GitHub release with generated notes and moves the major version tag (for example `v2`). GitHub does not let the workflow's token move a tag across changes to `.github/workflows`; the step then fails with the command that moves the tag by hand. The release is then published to the GitHub Marketplace from the release page. For a new major version, add the upgrade notes to the release notes.

Releases run one at a time: a release whose tag is pushed while another one runs waits for it. A release becomes GitHub's latest release only if its tag is the highest `vX.Y.Z` tag, and the major tag moves only to the highest release of that major version. A tag counts whether or not its release succeeded: delete the tag of a release that failed and will not be retried, or lower releases after it are not marked as latest and do not get the major tag. A failed release can be re-run; a GitHub release that exists already is left unchanged. If the major tag could not be moved, a re-run fails the same way: move it by hand as described above. GitHub allows re-runs for 30 days after the run; after that, create the GitHub release with `gh release create v<version> --verify-tag --generate-notes --title v<version>`, adding `--latest=false` unless it is the highest release, and move the major tag by hand.

## License

Contributions are licensed under the project's license, the [MIT License](LICENSE).
