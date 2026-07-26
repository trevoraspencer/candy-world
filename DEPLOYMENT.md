# Deploying Sweet, Sweet World to Cloudflare

This repository deploys as a Cloudflare Worker containing static assets only.
There is no build step, package manifest, server-side code, or Worker
`main` entrypoint. GitHub Actions runs Wrangler after every push to `main`,
and Cloudflare serves the checked-in HTML, CSS, and JavaScript directly.

The configuration is intentionally compatible with the Cloudflare Free plan.
Cloudflare currently documents requests to static assets as free and
unlimited. Review the [current Workers pricing] before relying on that policy
for a new deployment.

## Deployment files

| File | Purpose |
| --- | --- |
| [`wrangler.jsonc`](./wrangler.jsonc) | Names the Worker, selects the asset directory, and attaches the custom domain. |
| [`.assetsignore`](./.assetsignore) | Excludes repository metadata, tests, evidence, documentation, and deployment configuration from the public asset manifest. |
| [`_headers`](./_headers) | Applies ETag revalidation plus CSP, transport, framing, MIME-sniffing, referrer, cross-origin, and browser-permission protections, and carves out the one policy exception the service worker needs. |
| [`manifest.webmanifest`](./manifest.webmanifest) and `icons/` | Make the game installable to an iPad or Android Home Screen. |
| [`sw.js`](./sw.js) | Caches the app shell so an installed copy launches and plays with no network. |
| [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) | Deploys on pushes to `main` using GitHub Actions and Wrangler 4. |

The workflow runs Wrangler from `.github/`. The Wrangler Action may install
temporary npm files in its working directory, and `.github/` is excluded by
`.assetsignore`. This prevents generated `package.json`, `package-lock.json`,
and `node_modules/` files from entering the deployed asset manifest.

### The service worker's Content Security Policy

The site-wide policy sets `connect-src 'none'`: the game itself never talks to
a network. A service worker is the one exception — caching the app shell *is*
fetching — and a worker's own fetches are governed by the CSP served with the
worker script.

Two `Content-Security-Policy` headers do not override one another; browsers
enforce the intersection, which would leave `connect-src 'none'` in force and
silently break offline support. `_headers` therefore unsets the inherited
policy for `/sw.js` before applying a narrower one:

```
/sw.js
  ! Content-Security-Policy
  Content-Security-Policy: default-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'
```

The worker still cannot reach any other origin, and the page keeps
`connect-src 'none'`. The deploy workflow asserts both after every release, so
if this ever stops behaving as documented the deploy fails loudly instead of
quietly shipping a game that cannot work offline.

Cloudflare stores a rule's sets and unsets as two separate collections, so the
order of the lines inside the block does not matter — what matters is that the
unset is applied first at request time. Confirmed against Cloudflare's own
local runtime (Wrangler 4.114.0): `/sw.js` comes back with exactly one
`Content-Security-Policy` header carrying `connect-src 'self'`, and still
inherits `Cache-Control`, `Referrer-Policy`, and `X-Content-Type-Options` from
the `/*` rule. To re-check after a Wrangler upgrade, serve the deployable files
locally and read the headers back:

```sh
npx --yes wrangler@4 dev --port 8788
curl -sSI http://127.0.0.1:8788/       | grep -i content-security-policy  # connect-src 'none'
curl -sSI http://127.0.0.1:8788/sw.js  | grep -i content-security-policy  # connect-src 'self'
```

Point `assets.directory` at a copy of the deployable files rather than the
repository root: Wrangler writes its `.wrangler` state beside the config, and
if that lands inside the watched asset directory the dev server reloads in a
loop.

If you change the app shell, bump `CACHE_VERSION` in `sw.js` and keep its
`APP_SHELL` list in step with the `?v=` query strings in `index.html`. A test
(`test/pwa-install.test.js`) fails if the two drift apart.

## Before you begin

You need:

- A fork or copy of this repository with GitHub Actions enabled.
- A Cloudflare account; the Free plan is sufficient for this assets-only
  deployment.
- An active Cloudflare DNS zone for a domain you control.
- A hostname such as `game.example.com` without an existing CNAME record.
- A current Node.js LTS release for local Wrangler commands.
- Optional: the authenticated [GitHub CLI] for setting repository secrets and
  watching workflow runs.

GitHub does not copy Actions secrets into forks. Every fork owner must create
their own Cloudflare token and add their own repository secrets.

## 1. Customize the Worker and hostname

Edit these values in `wrangler.jsonc`:

```jsonc
{
  "name": "your-candy-world",
  "compatibility_date": "YYYY-MM-DD",
  "routes": [
    {
      "pattern": "game.example.com",
      "custom_domain": true
    }
  ]
}
```

- `name` must be a Worker name in your Cloudflare account.
- Set `compatibility_date` to the date you establish the deployment.
- Replace `game.example.com` with the exact hostname you own.

Keep the following properties unchanged unless you intentionally redesign the
hosting model:

```jsonc
{
  "workers_dev": false,
  "preview_urls": false,
  "assets": {
    "directory": ".",
    "html_handling": "auto-trailing-slash",
    "not_found_handling": "none",
    "run_worker_first": false
  }
}
```

Do not add a `main` property. A `main` entrypoint introduces executable Worker
code. This repository deliberately serves only static assets so normal game
requests do not create Worker invocations.

The route is a Cloudflare Custom Domain, not a Worker Route. With
`custom_domain: true`, Cloudflare creates the DNS record and issues the
certificate. The zone must be active in the same account, and the hostname
cannot already have a CNAME record.

## 2. Validate locally

Wrangler does not need to be installed globally:

```sh
npx --yes wrangler@4 --version
npx --yes wrangler@4 deploy --dry-run --strict
```

The dry run must finish without uploading anything. Confirm that its output
reports no bindings. The asset list is controlled by `.assetsignore`.

For an authenticated local deployment, sign in through Wrangler's browser
flow:

```sh
npx --yes wrangler@4 login
npx --yes wrangler@4 whoami
```

Treat the `whoami` output as account metadata. Do not paste it into public
issues or documentation if you want to keep account identifiers private.

## 3. Create a least-privilege Cloudflare token

In the Cloudflare dashboard:

1. Open **My Profile > API Tokens > Create Token**.
2. Start with the **Edit Cloudflare Workers** template, or create a custom
   token.
3. Restrict account resources to the account that will own the Worker.
4. Restrict zone resources to the zone that contains your hostname.
5. For a custom token, grant:
   - Account: **Workers Scripts — Edit**
   - Zone: **Workers Routes — Edit**
6. Create the token and copy it once into your password manager.

Never commit the token, put it in `wrangler.jsonc`, paste it into a command
argument, or include it in an issue or Actions log.

## 4. Add the GitHub Actions secrets

The workflow expects two repository-level Actions secrets:

- `CLOUDFLARE_API_TOKEN`: the scoped token created above.
- `CLOUDFLARE_ACCOUNT_ID`: the target account ID shown by `wrangler whoami`
  or the Cloudflare dashboard.

With the GitHub CLI, run each command and paste the value only into its secure
prompt:

```sh
gh secret set CLOUDFLARE_API_TOKEN --repo OWNER/REPOSITORY
gh secret set CLOUDFLARE_ACCOUNT_ID --repo OWNER/REPOSITORY
```

Alternatively, use **Repository Settings > Secrets and variables > Actions**.
Secret values never belong in the repository.

Confirm only the secret names and update timestamps:

```sh
gh secret list --repo OWNER/REPOSITORY
```

## 5. Deploy from `main`

Commit the customized `wrangler.jsonc`, then merge or push it to `main`.
The workflow:

- runs only for pushes to `main`;
- has read-only repository-content permission;
- cancels an older production run if a newer push arrives;
- pins `cloudflare/wrangler-action` and the other Actions to immutable commit SHAs;
- installs an exact Wrangler 4 release;
- checks JavaScript syntax and runs the full Node test suite before deployment;
- runs `wrangler deploy --config ../wrangler.jsonc --strict`; and
- uses the two repository secrets for non-interactive authentication.

Watch the deployment:

```sh
gh run list --workflow deploy.yml --limit 5
gh run watch RUN_ID --exit-status
```

The first successful deployment creates the Worker, attaches the custom
domain, creates its DNS record, and provisions HTTPS. Certificate issuance and
DNS propagation can take a short time even after the Actions job is green.

## Verify production

Set the commands below to your deployed hostname.

### HTTPS and cache revalidation

```sh
curl -sI https://game.example.com/
curl -sI https://game.example.com/js/main.js
```

`js/main.js` should return:

```text
HTTP/2 200
Cache-Control: no-cache
Content-Security-Policy: default-src 'self'; ...
Strict-Transport-Security: max-age=31536000
ETag: "..."
```

Copy the returned ETag into a conditional request:

```sh
curl -sI \
  -H 'If-None-Match: "<etag-from-the-first-response>"' \
  https://game.example.com/js/main.js
```

The conditional request should return `HTTP/2 304`.

### Excluded files

These paths should all return `404`:

```sh
for path in \
  /.github/workflows/deploy.yml \
  /test/core.test.js \
  /evidence/FINAL_AUDIT.md \
  /README.md \
  /DEPLOYMENT.md \
  /LICENSE \
  /wrangler.jsonc \
  /.gitignore \
  /_headers \
  /.assetsignore
do
  curl -s -o /dev/null \
    -w '%{http_code}  %{url_effective}\n' \
    "https://game.example.com${path}"
done
```

If an excluded path returns `200`, update `.assetsignore` and deploy again.
Removing a file from Git is not enough if another checked-in file still
matches the public asset manifest.

### Browser behavior

Open the site in a WebGL2-capable desktop browser and confirm:

- the title screen and world render over HTTPS;
- clicking the canvas engages pointer lock;
- both `js/chunk-worker.js` workers load;
- the browser console has no errors; and
- a refresh keeps the saved world available.

### Tablet and installability

On an iPad (or any browser with device emulation set to a tablet), confirm:

- the on-screen controls appear and the game is playable by touch alone;
- **Share → Add to Home Screen** offers to install it, with the candy icon;
- the installed copy opens fullscreen with no Safari chrome; and
- with the network fully off, the installed copy still launches and generates
  a world.

Verify the headers that make the last point possible:

```sh
curl -sSI https://your-candy-world.example.com/ | grep -i content-security-policy
curl -sSI https://your-candy-world.example.com/sw.js | grep -i content-security-policy
```

The page must keep `connect-src 'none'`. `/sw.js` must not — it needs
`connect-src 'self'` to populate its cache.

### Assets-only behavior

After authenticating locally, ask Cloudflare to tail the Worker:

```sh
npx --yes wrangler@4 tail your-candy-world --format json
```

For this assets-only project, Cloudflare should reject the request with code
`100311` and the message `Cannot tail a Worker which only has assets.` This is
expected: there is no executable Worker invocation stream.

## Roll back a deployment

Keep Git as the source of truth. Revert the unwanted commit and push the revert
to `main`:

```sh
git revert BAD_COMMIT_SHA
git push origin main
```

The normal workflow will publish the restored asset tree. Watch the resulting
Actions run and repeat the production checks above.

## Troubleshooting

- **Authentication or account error:** Confirm both secret names, the account
  selected by the token, and the token's account/zone restrictions.
- **Custom-domain creation fails:** Confirm the zone is active in the same
  account and remove any existing CNAME at that exact hostname.
- **Package files appear publicly:** Keep `workingDirectory: .github` in the
  workflow and `.github/` in `.assetsignore`, then redeploy.
- **Tests, Markdown, or config files are public:** Confirm `.assetsignore` is
  at the asset root and its patterns cover the path, then redeploy.
- **`wrangler tail` returns code `100311`:** This is expected for an
  assets-only Worker.
- **A fork's workflow cannot see secrets:** Repository and organization
  secrets are not inherited by forks; add secrets to the fork itself.
- **The game fails only under `file://`:** Serve it with
  `python3 -m http.server 8000` so browsers can load Web Workers normally.

## Security and privacy checklist

- Keep API tokens, global API keys, account emails, and password-manager output
  out of Git.
- Store the API token and account ID in GitHub Actions secrets.
- Scope the token to one account and one zone whenever possible.
- Do not include dashboard screenshots or unredacted CLI authentication output
  in public issues or pull requests.
- Review staged changes for credential-shaped strings before every push.
- Keep the service worker's `connect-src` at `'self'`; it never needs another
  origin, and the deploy check will fail if the page's `'none'` is weakened.
- Revoke and replace the token immediately if it is exposed.

## References

- [Cloudflare: Static Assets configuration]
- [Cloudflare: Static Assets headers]
- [Cloudflare: Custom Domains]
- [Cloudflare: GitHub Actions]
- [Cloudflare: Workers pricing]
- [Cloudflare: API token templates]
- [Cloudflare Wrangler Action]

[current Workers pricing]: https://developers.cloudflare.com/workers/platform/pricing/
[GitHub CLI]: https://cli.github.com/
[Cloudflare: Static Assets configuration]: https://developers.cloudflare.com/workers/static-assets/binding/
[Cloudflare: Static Assets headers]: https://developers.cloudflare.com/workers/static-assets/headers/
[Cloudflare: Custom Domains]: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/
[Cloudflare: GitHub Actions]: https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/
[Cloudflare: Workers pricing]: https://developers.cloudflare.com/workers/platform/pricing/
[Cloudflare: API token templates]: https://developers.cloudflare.com/fundamentals/api/reference/template/
[Cloudflare Wrangler Action]: https://github.com/cloudflare/wrangler-action
