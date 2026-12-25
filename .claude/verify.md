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
| `npx jest --ci src/__tests__/app/boot.test.tsx src/__tests__/auth/signup-onboarding.test.tsx src/__tests__/prayer/feed.test.tsx src/__tests__/prayer/answered-flow.test.tsx src/__tests__/theme/contrast.test.ts src/__tests__/theme/reduced-motion.test.tsx` | The six contract suites, listed below |
| `npm run check:design` | Migrated code uses the design tokens (see below) |
| `npm run check:bundle` | iOS and Android bundles build |
| `npm run check:browser` | The web build boots in Chrome against the mock backend and runs every flow in `scripts/browser/flows/` |
| `test -s .claude/verify.md` | This file exists |

These nine lines are the verify commands of the contract in
`.claude/runs/20261225-0449-amen-app-revival/contract.md`.

`npm run test:database` talks to a live Supabase project. It is not part of verification.

What the six suites of the fifth command prove:

| Suite | What it proves |
| --- | --- |
| `src/__tests__/app/boot.test.tsx` | Launch gate, retry, setup screen, error boundary |
| `src/__tests__/auth/signup-onboarding.test.tsx` | Sign-up, the emailed code, onboarding, failed auth keeps the form, sign-in, sign-out from onboarding |
| `src/__tests__/prayer/feed.test.tsx` | The feed: loading, empty, error, end of list, pray, anonymous prayers |
| `src/__tests__/prayer/answered-flow.test.tsx` | Mark as answered, the celebration, comments, the owner of an anonymous prayer |
| `src/__tests__/theme/contrast.test.ts` | Text and control-border contrast in both themes |
| `src/__tests__/theme/reduced-motion.test.tsx` | Reduced motion gives a static celebration |

`npm run test:ci` also runs the suites for what happens when a session ends:
`src/__tests__/auth/sign-out.test.ts` (nothing of the user stays in the stores or the
offline queue), `src/__tests__/auth/sign-out-offline.test.ts` (the real auth client with
a failing network) and `src/__tests__/app/session-wiring.test.tsx` (what `App.tsx`
wires to the session).

## Design system

`STYLE_GUIDE.md` describes the tokens and components. Entry points:

| Need | Import |
| --- | --- |
| Components: `AppText`, `Button`, `IconButton`, `Input`, `Card`, `Avatar`, `SegmentedControl`, `EmptyState`, `ErrorState`, `LoadingState`, `Skeleton`, `SkeletonCard`, `Sheet`, `ActionSheet`, `useToast` | `@/components/ui` |
| Tokens for the active theme: `useTokens()`, `useThemedStyles(makeStyles)` | `@/theme/ThemeContext` |
| The `Tokens` type | `@/theme/tokens` |
| Animation: `transition(value, toValue, duration, reduceMotion)` | `@/theme/motion` |
| `useReducedMotion()` | `@/hooks/useReducedMotion` |
| Header options and the navigation theme: `createHeaderOptions(t)`, `createNavigationTheme(t)` | `@/navigation/headerUtils` |
| The five tabs | `@/components/navigation/TabBar` |

`scripts/check-design.js` fails on a raw colour, a literal font size, an emoji, a
static `theme` or `colors` import, or `Alert.alert`, in every path listed in
`scripts/design-scope/*.txt`. When a screen is migrated, add its path to a file
there (one path per line; one file per area keeps parallel work from colliding).

`App.tsx` mounts `ThemeProvider`, `ReducedMotionProvider`, `SafeAreaProvider` and
`ToastProvider`. A test that renders a ui component needs `ThemeProvider`; one
that uses a sheet, a toast or the tab bar also needs `ToastProvider` and the
safe-area mock. `src/__tests__/components/ui.test.tsx` shows the setup.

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
