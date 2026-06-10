# Contributing to TalkinWeb

Thanks for taking the time to improve TalkinWeb.

## Development

TalkinWeb is intentionally small and has no runtime dependencies.

```bash
npm start
```

The app runs at:

```text
http://localhost:3000
```

## Checks

Before opening a pull request, run:

```bash
npm run check
npm test
```

This performs syntax checks for the server and browser JavaScript, then runs
the API test suite.

## Pull requests

- Keep changes focused and easy to review.
- Update `README.md` when behavior, configuration, or deployment steps change.
- Do not commit local chat data from `data/`.
- Include screenshots or short notes for user interface changes.

## Reporting issues

Please include:

- What you expected to happen.
- What actually happened.
- Your Node.js version and operating system.
- Any relevant logs or reproduction steps.
