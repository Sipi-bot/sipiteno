# Publish `n8n-nodes-sipiteno`

Do **not** publish from this PR.

## Accounts needed

- npm organisation **`@sipiteno`** (or an npm user that can publish the unscoped name `n8n-nodes-sipiteno`) on `sales@sipiteno.com`
- n8n Creator Portal account on `sales@sipiteno.com` to list the node after it is on npm

n8n community packages must:

- keep the name `n8n-nodes-sipiteno`
- include the keyword `n8n-community-node-package`
- declare nodes and credentials in `package.json` → `n8n`
- ship **no runtime dependencies**

Verified listing (Creator Portal) currently expects a GitHub Actions publish with npm provenance. Add that workflow only when Maryan is ready to publish.

## Local build (no publish)

```bash
cd packages/n8n-nodes-sipiteno
npm test
npm pack --dry-run
```

## Publish (after accounts exist)

```bash
cd packages/n8n-nodes-sipiteno
npm test
npm publish
```

Then install in n8n via **Settings → Community Nodes** using `n8n-nodes-sipiteno`, and submit the package in the n8n Creator Portal if you want verification.
