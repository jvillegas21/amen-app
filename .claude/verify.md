# Verifying amen-app

Expo SDK 58, React Native 0.88. Node 22 in CI. No check contacts a real backend.

## Commands

Run each from the project root.

| Command | What it proves |
| --- | --- |
| `npm ci --dry-run` | The lockfile installs with no extra flags |
| `npm run type-check` | TypeScript, 0 errors |
| `npm run lint` | ESLint, 0 errors (warnings remain) |
| `npm run test:ci` | Jest with the coverage floor |
| `npx jest --ci src/__tests__/app/boot.test.tsx` | Launch gate, retry, setup screen, error boundary |
| `npm run check:bundle` | iOS and Android bundles build |
| `npm run check:browser` | The web build boots in Chrome against the mock backend |

`npm run test:database` talks to a live Supabase project. It is not part of verification.

The contract in `.claude/runs/20261225-0449-amen-app-revival/contract.md` adds more
commands (design, auth and prayer checks) as those units land.

## Browser check and mock backend

`scripts/check-browser.js` exports the web build twice (with and without Supabase
variables), serves both locally, and runs each file in `scripts/browser/flows/` in
light and dark at 390x844. It needs Google Chrome installed. It fails on any page
error or any request that leaves the machine. Screenshots are written to
`test-results/browser/`.

`scripts/browser/mockServer.js` stands in for the Supabase REST and auth APIs:

- `mock.setTable(name, rows)`: rows returned for reads of a table (filters are ignored).
- `mock.handle(method, pathPattern, reply)`: override one request. `reply(request)`
  returns `{ status, body }`.
- `mock.setHanging(true)`: never answer, to imitate an unreachable backend.
- `mock.user`, `mock.profile`, `mock.session()`: the signed-in fixture.

To add a flow, add one file to `scripts/browser/flows/` exporting `name`,
`run({ page, mock, screenshot })` and optionally `signedIn`, `configured: false`
and `setup(mock)`.

Checks set their own environment through `scripts/expoExport.js`, with
`EXPO_NO_DOTENV=1` so that `.env` is never loaded.

## Jest

One config, `jest.config.js`. `src/__tests__/utils/queryMock.ts` fakes a Supabase
query chain. Only Supabase, services and navigators are mocked, per suite.

## Feature map

| Area | Screens and navigation | State and data |
| --- | --- | --- |
| Launch | `App.tsx`, `src/navigation/RootNavigator.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/ui/SetupRequired.tsx` | `src/config/supabase.ts` |
| Sign in and onboarding | `src/screens/auth`, `AuthNavigator.tsx` | `authStore`, `services/auth` |
| Tabs | `MainNavigator.tsx` | |
| Prayer feed and detail | `screens/main/HomeScreen.tsx`, `screens/prayer` | `prayerStore`, `prayerService`, `repositories` |
| Discover, search, study | `screens/main` | `searchService`, `bibleStudyService`, `aiService` |
| Groups | `screens/groups`, `GroupsNavigator.tsx` | `groupService`, `group.repository` |
| Profile | `screens/profile`, `ProfileNavigator.tsx` | `profileService` |
| Settings, help, support | `screens/settings`, `screens/help`, `screens/support` | `services/api` |
| Notifications | `screens/settings/NotificationsScreen.tsx` | `services/notifications`, `notificationStore` |
| Database types | | `src/types/database.types.ts` |

`src/utils/interactionManagerShim.js` keeps React Navigation 6 working on React
Native 0.88. Remove it when React Navigation is upgraded to 7.
