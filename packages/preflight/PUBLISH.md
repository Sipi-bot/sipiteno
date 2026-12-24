# Publish `@sipiteno/preflight`

Do **not** publish from this PR. Maryan must create/approve the npm org first.

## Accounts needed

- npm organisation **`@sipiteno`** on `sales@sipiteno.com`
- npm login with publish rights to that org

## Local build (no publish)

```bash
cd packages/preflight
npm test
npm pack --dry-run
```

## Publish (after the org exists)

```bash
cd packages/preflight
npm test
npm publish --access public
```

Confirm the tarball contains `dist/`, `README.md`, and `PUBLISH.md` only.
