<p align="center">
  <a href="https://www.ilert.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/iLert/ilert-deployment-events-action/HEAD/.github/assets/ilert-logo-dark-mode.svg">
      <img alt="ilert" src="https://raw.githubusercontent.com/iLert/ilert-deployment-events-action/HEAD/.github/assets/ilert-logo.svg" width="160">
    </picture>
  </a>
</p>

<h1 align="center">ilert deployment events action</h1>

<p align="center">
  Send deployment events from GitHub Actions to ilert, so responders see what changed right before an alert.
</p>

<p align="center">
  <a href="https://github.com/iLert/ilert-deployment-events-action/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/iLert/ilert-deployment-events-action/actions/workflows/ci.yml/badge.svg?branch=master"></a>
  <a href="https://github.com/iLert/ilert-deployment-events-action/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/iLert/ilert-deployment-events-action?sort=semver"></a>
  <a href="https://github.com/marketplace/actions/ilert-deployment-events"><img alt="GitHub Marketplace" src="https://img.shields.io/badge/marketplace-ilert--deployment--events-blue?logo=github"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <a href="#usage">Usage</a> ·
  <a href="#inputs">Inputs</a> ·
  <a href="https://docs.ilert.com/integrations/deployment-integrations/github">ilert docs</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

This action creates a deployment event in ilert from a workflow run. ilert shows deployment events next to alerts and incidents, so during triage responders see what was deployed, merged or pushed shortly before a problem started. The action sends one event per run: for a push, for a merged pull request, or with a summary you set yourself, for example after a rollout finished.

## Features

- **One step**: add it to a workflow that runs on `push` or on merged pull requests, or send your own summary after a deployment job.
- **Context for responders**: the event links the compare view or the pull request and the people involved, and carries the pull request description. Custom events link the workflow run.
- **Small and dependency-free**: a single bundled file that runs on the runner's Node.js 24.
- **Safe defaults**: the integration key is masked in logs, and the action needs no `GITHUB_TOKEN` permissions.

## Usage

```yaml
on:
  push:
    branches:
      - main
  pull_request:
    branches:
      - main
    types:
      - closed

permissions: {}

jobs:
  ilert-deployment-event:
    runs-on: ubuntu-latest
    steps:
      - name: Create an ilert deployment event
        # Pull requests from forks get no secrets; their merge still sends an event through the push.
        if: github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository
        uses: iLert/ilert-deployment-events-action@v2
        with:
          integration-key: ${{ secrets.ILERT_DEPLOYMENT_PIPELINE_INTEGRATION_KEY }}
```

### Report the result of a deployment

With `custom-event` set, the action sends that text as the summary, whatever triggered the workflow. Combined with `needs.<job>.result` this reports how a deployment job ended (`success`, `failure`, `cancelled` or `skipped`):

```yaml
on:
  push:
    branches:
      - main

permissions: {}

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Deploy
        run: echo "Deploying..."

  notify-ilert:
    needs: deploy
    if: always()
    runs-on: ubuntu-latest
    steps:
      - name: Create an ilert deployment event
        uses: iLert/ilert-deployment-events-action@v2
        with:
          integration-key: ${{ secrets.ILERT_DEPLOYMENT_PIPELINE_INTEGRATION_KEY }}
          custom-event: Deployment ${{ needs.deploy.result }}
```

## Inputs

| Name | Required | Default | Description |
| --- | --- | --- | --- |
| `integration-key` | yes | | The integration key that identifies the deployment pipeline the event relates to. |
| `custom-event` | no | empty | Custom event summary. If provided the GitHub event type is ignored and the given summary used. A link to the run is included in the event. |

The action has no outputs.

## Handled events

| Trigger | When an event is sent | Summary |
| --- | --- | --- |
| `custom-event` input set | always | the `custom-event` text |
| `push` | for every push the workflow runs on, branches and tags | `<user> pushed branch <branch> from <owner>/<repo>`, or `<user> pushed tag <tag> from <owner>/<repo>` |
| `pull_request` | only when a pull request is closed and merged, so add `types: [closed]` | `PR merged - <owner>/<repo> <title>` |

For any other event, or a pull request that is opened, updated or closed without merging, the action sends nothing and the step succeeds. Use the workflow's `on:` filters to choose the branches.

### Runs without secrets

The step fails when it has an event to send and `integration-key` is empty; events it does not handle need no key. Two kinds of runs get no secrets:

- **Pull requests from forks**: GitHub does not pass secrets to workflows triggered by them, so the usage example skips the step for them with `if: github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository`. This also covers pull requests whose fork was deleted. The push to the base branch that the merge creates still sends an event.
- **Dependabot**: runs that Dependabot triggers get no Actions secrets either. In the usage example, those are Dependabot closing its own pull requests, which the action does not send. A workflow that sends events for Dependabot's runs, for example one that runs on pushes to all branches, including Dependabot's, fails for them: skip the step with `if: github.actor != 'dependabot[bot]'`, or also store the key as a Dependabot secret.

## What is sent to ilert

One `POST` request to `https://api.ilert.com/api/deployment-events` with a JSON body:

| Field | Content |
| --- | --- |
| `apiKey` | the `integration-key` input |
| `summary` | see [Handled events](#handled-events); push and pull request summaries are cut at 1024 characters |
| `timestamp` | the time the step runs; for a merged pull request, the merge time |
| `userName` | push: the user who pushed; pull request: its author (not sent for custom events) |
| `repository` | `<owner>/<repo>` |
| `links` | push: the compare view, the repository and the user's profile; pull request: the pull request, and the profiles of who merged and who opened it; custom event: the workflow run |
| `customDetails` | `ilertDeploymentEventsAction: true` and `githubActionVersion`; for a merged pull request also its description (`body`), `repo`, `commits`, `review_comments`, `additions`, `deletions` and `changed_files` |

- **Size**: ilert accepts request bodies of up to 250 KiB, and less for text with many quotes, backslashes or `<`, `>` and `&` characters, which take more space once ilert has processed them. When a pull request description is too long, the action cuts its end so that the event fits.
- **Failures**: the step fails if ilert answers with any status other than `202 Accepted`, if the request fails, or if it takes longer than 30 seconds. The error message includes the status and the response body; the integration key is masked in the log.
- **Wrong keys**: ilert accepts the request before it checks whether the key is valid (it rejects only a missing key, with `400`), so a `202` also comes back for a wrong or rotated key. Check **Alerting** → **Deployment events** in ilert to confirm that events arrive.
- **Rate limit**: ilert limits how many deployment events one integration key can send per minute and answers `429 Too Many Requests` above that limit, for example when many jobs of a matrix send events at once. The action does not retry. To keep a failed notification from failing the workflow, set `continue-on-error: true` on the step.

## Requirements

- A deployment pipeline in ilert and its integration key. See [GitHub deployment pipelines](https://docs.ilert.com/integrations/deployment-integrations/github) in the ilert docs. Store the key as a repository or organization secret, for example `ILERT_DEPLOYMENT_PIPELINE_INTEGRATION_KEY`.
- A runner that supports the `node24` runtime: GitHub-hosted runners, or self-hosted runners on [runner v2.328.0 or later](https://github.blog/changelog/2025-09-19-deprecation-of-node-20-on-github-actions-runners/). Node.js 24 does not run on macOS 13.4 and earlier, and is not officially supported on ARM32.
- Outbound HTTPS from the runner to `api.ilert.com`. Behind a proxy:
  - The action uses `HTTPS_PROXY` (or `HTTP_PROXY` if `HTTPS_PROXY` is not set) and `NO_PROXY`, or their lowercase forms, on runner v2.333.0 or later. On older runners, also set `NODE_USE_ENV_PROXY: 1` in the step's `env`. A proxy URL starts with `http://` or `https://`, for example `http://proxy.example.com:3128`; with a URL that Node.js rejects, the step fails before anything is sent.
  - Requests are tunneled through the proxy and check the certificate of `api.ilert.com`, so a proxy that inspects TLS traffic needs its CA certificate. In the step's `env`, set `NODE_EXTRA_CA_CERTS` to the path of a PEM file with the certificate, or set `NODE_OPTIONS: --use-system-ca` if the certificate is in the runner's system trust store.

The action does not use the `GITHUB_TOKEN`, so it needs no `permissions`.

## Versioning

Releases follow [semantic versioning](https://semver.org) and are published on the [releases page](https://github.com/iLert/ilert-deployment-events-action/releases) as `vX.Y.Z` tags. The major tag `v2` is moved to the latest `v2.x.y` release.

- `@v2` gets fixes and new features without breaking changes.
- `@v2.0.0` stays on one release.
- `@<full commit SHA> # v2.0.0` is immutable; recommended if you pin all third-party actions. Dependabot's `github-actions` ecosystem keeps such pins up to date.

Do not use `@master`: it is the development branch. The older `1.0.0` and `1.0.1` tags declare the deprecated `node20` runtime and ship dependencies with known vulnerabilities; there is no `v1` major tag.

### Upgrading from 1.0.x

Workflows that use `@master`, `@1.0.0` or `@1.0.1` can switch to `@v2`. 1.0.0 never sent an event: its tag lacks part of the axios dependency, so its step failed on every run with `Cannot find module …/axios/dist/node/axios.cjs`.

Compared with 1.0.1, which `@master` ran as well, version 2 differs in these ways:

- It runs on Node.js 24, so self-hosted runners need v2.328.0 or later.
- When it has an event to send and `integration-key` is empty, the step fails before anything is sent, with `Input required and not supplied: integration-key`. 1.0.1 sent the event with the empty key, which ilert rejects, so its step failed with `Request failed with status code 400`. Skip the step for runs that get no secrets, as described in [Runs without secrets](#runs-without-secrets).
- Push summaries name the whole branch, `feature/x` instead of `x`, and tag pushes read `pushed tag <tag>` instead of `pushed branch <tag>`.
- Behind a proxy, requests are tunneled; 1.0.1 sent them, with the integration key, to the proxy unencrypted.
- Version 2 reads the proxy variables listed in [Requirements](#requirements); 1.0.1 also read `ALL_PROXY` and the `npm_config_https_proxy` and `npm_config_proxy` variables, but not `HTTP_PROXY`. On runners before v2.333.0, version 2 connects directly unless the step sets `NODE_USE_ENV_PROXY: 1`.
- A request that takes longer than 30 seconds fails the step; 1.0.1 had no timeout.
- Pull request descriptions that are too long for ilert's API are shortened instead of being rejected.

## Contributing

Bug reports, feature requests and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to build and test the action, and the [Code of Conduct](CODE_OF_CONDUCT.md).

## Support

- **Bugs and feature requests**: [GitHub issues](https://github.com/iLert/ilert-deployment-events-action/issues/new/choose).
- **ilert customers**: [support@ilert.com](mailto:support@ilert.com), see [contact options](https://docs.ilert.com/knowledge-base/contact).
- **Security vulnerabilities**: please report them privately, as described in [SECURITY.md](SECURITY.md).

## License

Licensed under the [MIT License](LICENSE).
