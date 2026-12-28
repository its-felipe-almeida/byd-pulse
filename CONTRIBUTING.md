# Contributing

Thank you for wanting to help. You can report a problem, suggest an idea, improve the documents or change the code. English and Portuguese are both fine.

**Everything on GitHub is public.** Never post your BYD password, e-mail, vehicle number (VIN), number plate or location, not even in a screenshot or a log. For a security problem, follow [SECURITY.md](SECURITY.md).

## Start

You need Node.js 24.12 or later. You don't need a car to run the tests: they use a fake BYD.

```bash
npm install
npm run dev      # http://localhost:3000, signing in needs a real BYD account
```

[Architecture](docs/architecture.md) explains how the code is organised and has steps for common tasks, such as adding a setting or a text.

## Before you open a pull request

For anything large, open an issue first, so we can agree on it before you spend time.

```bash
npm run lint
npm run build
npm test         # uses the build, so build again after a change
```

GitHub runs the same checks on every pull request, plus the ones for Vercel mode, which need a database and are skipped on your computer.

## Rules of the project

- **The dashboard only reads.** It never sends commands to the car.
- **Reading wakes the car and uses its battery.** Don't add readings, or anything that asks the server for data at intervals.
- **Every text exists in English and Portuguese** (from Portugal), side by side in the code. A test fails if one is missing. The documents are only in English.
- **Technical details are for the administrator only**, and the server leaves them out for everyone else.
- **Tests never contact BYD** and use made-up people and cars.
- **Keep it simple.** Prefer the platform and what is already here to a new library.

What you contribute is shared under the project's [MIT licence](LICENSE).

A pull request that is accepted goes live at <https://bydpulse.vercel.app> as soon as it reaches `main`.
