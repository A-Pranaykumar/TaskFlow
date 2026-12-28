# TaskFlow frontend

React and Vite render the sign-in screen and task list. See the [project setup](../README.md) for environment variables
and the local Express API. Use a personal Gmail account for sign-in.

## Entry points

- [AuthGate](src/components/AuthGate.jsx) checks the session and decides which screen to show.
- [LoginScreen](src/components/LoginScreen.jsx) prepares Google sign-in, keeps it working in several tabs and handles retry.
- [App](src/App.jsx) owns the current view, search and dialogs.
- [useTaskData](src/hooks/useTaskData.js) loads data and coordinates pending edits.
- [API client](src/api/api.js) sends requests and interprets failures.

## Local checks

Run these commands from the frontend directory with Node 24.

```sh
npm ci
npm run lint
npm run format:check
npm run test:coverage -- --maxWorkers=2
npm run build
```

Run `npm run dev` for local development. Browser-visible Vite variables must never contain database credentials.
