# Publish `sipiteno-preflight`

Do **not** publish from this PR. Maryan must create/approve the PyPI account first.

## Accounts needed

- PyPI account on `sales@sipiteno.com`
- API token with upload rights for `sipiteno-preflight`

## Local build (no publish)

```bash
cd packages/sipiteno-preflight
python3 -m pip install -e ".[dev]"
python3 -m pytest
python3 -m pip install build
python3 -m build
```

## Publish (after the account exists)

```bash
cd packages/sipiteno-preflight
python3 -m pytest
python3 -m build
python3 -m twine upload dist/*
```

Use TestPyPI first if you want a dry run: `twine upload --repository testpypi dist/*`.
