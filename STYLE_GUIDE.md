# Amen Style Guide

The design system for the Amen app. The code is the source of truth: every value
here lives in `src/theme/`, and `npm run check:design` keeps migrated code on it.

## Concept

A prayer moves through three states: **Shared → Prayed for → Answered**.

- **Purple means prayer.** Primary actions, the active tab, links.
- **Gold means answered prayer and scripture.** Nothing else is gold.
- Warm cream surfaces in light, deep plum in dark. No pure white or black.
- Serif (Lora) for the words that matter: prayers, scripture, titles. System sans
  for everything you operate.

## Using the tokens

```tsx
import { StyleSheet, View } from 'react-native';
import { AppText, Button } from '@/components/ui';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

const Example = () => {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.box}>
      <AppText variant="title2">Pray with us</AppText>
      <Button label="Share a prayer" onPress={share} />
    </View>
  );
};

// Outside the component, so the sheet is rebuilt only when the theme changes
const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    box: { backgroundColor: t.color.card, borderRadius: t.radius.md, padding: t.space[4] },
  });
```

- `useTokens()` returns the tokens for the active theme: `t.color`, `t.type`,
  `t.fontSize`, `t.radius`, `t.space`, `t.icon`, `t.minTouch`, `t.motion`, `t.shadow`.
- `useThemedStyles(makeStyles)` builds a style sheet from them.
- Do not import `theme` or `colors` from `@/theme`. They are light-only and exist
  for screens that have not been migrated yet.

## Color

Defined in `src/theme/palette.ts`. Use the role, never the value.

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| `bg` | `#FBF7F0` | `#17121F` | Page background, header |
| `card` | `#FFFDF9` | `#211A2C` | Cards, sheets, inputs, tab bar |
| `sunk` | `#F3ECE1` | `#2B2338` | Wells, pressed state, avatar fallback |
| `text` | `#241B2F` | `#F7F2EA` | Main text |
| `textSecondary` | `#5B5066` | `#CFC5D8` | Supporting text, inactive tabs |
| `textTertiary` | `#6F6479` | `#A99DB5` | Timestamps, placeholders |
| `primary` | `#7C3AED` | `#B794F6` | Prayer: main buttons, links, active tab |
| `onPrimary` | `#FFFFFF` | `#1E1033` | Text and icons on `primary` |
| `primarySoft` | `#EFE7FD` | `#33264D` | Selected row, active tab pill |
| `gold` | `#A16207` | `#E3B552` | Answered: fills only |
| `onGold` | `#FFFFFF` | `#1E1033` | Text and icons on `gold` |
| `goldText` | `#854D0E` | `#E3B552` | Gold text: scripture, "Answered" |
| `goldSoft` | `#F7EBCB` | `#3A2F1C` | Tint behind answered content |
| `success` | `#047857` | `#4ADE9F` | Success text and icons |
| `error` | `#B91C1C` | `#FCA5A5` | Error text, destructive fill |
| `onError` | `#FFFFFF` | `#1E1033` | Text on the destructive fill |
| `warning` | `#92400E` | `#FBBF24` | Warning text and icons |
| `border` | `#8F8499` | `#7D718A` | Outlines of inputs and buttons (3:1) |
| `divider` | `#E4DACB` | `#3A3048` | Hairlines and skeletons. Decorative only |
| `scrim` | plum, 55% | near-black, 70% | Behind sheets |
| `shadow` | plum, 10% | black, 40% | Shadow colour |

### Contrast

`src/__tests__/theme/contrast.test.ts` computes every pair below in both themes.
A new colour role fails that test until it is given a pair or listed as decorative.

- Text (4.5:1): `text`, `textSecondary`, `textTertiary`, `primary`, `goldText`,
  `success`, `error` and `warning` on `bg`, `card` and `sunk`; `onPrimary` on
  `primary`; `onGold` on `gold`; `onError` on `error`; `text` and `primary` on
  `primarySoft`; `text` and `goldText` on `goldSoft`.
- Non-text (3:1): `border`, `primary`, `gold`, `success`, `error` and `warning`
  against `bg`, `card` and `sunk`.

The tightest pairs: `border` on `sunk` in light is 3.02:1, and `gold` as text on
`sunk` in light would be 4.20:1, which is why gold text uses `goldText`.

Never use colour alone to carry meaning. Pair it with an icon or words.

## Typography

Defined in `src/theme/tokens.ts`. Sizes: 12, 14, 16, 18, 22, 28, 34.

| Variant | Font | Size / line | Use |
| --- | --- | --- | --- |
| `display` | Lora SemiBold | 34 / 42 | Welcome, celebration |
| `title1` | Lora SemiBold | 28 / 36 | Screen titles in content |
| `title2` | Lora SemiBold | 22 / 30 | Section and empty-state titles |
| `title3` | Lora SemiBold | 18 / 26 | Header, sheet and card titles |
| `prayer` | Lora Regular | 18 / 28 | The text of a prayer |
| `scripture` | Lora Italic | 16 / 26 | Bible verses |
| `body` | System 400 | 16 / 24 | Default text |
| `bodyStrong` | System 600 | 16 / 24 | Emphasis, list actions |
| `label` | System 500 | 14 / 20 | Hints, errors, toasts |
| `labelStrong` | System 600 | 14 / 20 | Field labels, names |
| `caption` | System 400 | 12 / 16 | Timestamps, tab labels |
| `captionStrong` | System 600 | 12 / 16 | Active tab label, badges |
| `button` | System 600 | 16 / 24 | Button labels |

- Use `<AppText variant="…" color="…">`. It applies the type token and a colour role.
- Lora is loaded in `App.tsx`. Each weight is its own font family, so never add
  `fontWeight` to a serif style.
- Text scales with the system text size. Do not set `allowFontScaling={false}`,
  and use `minHeight`, not `height`, on anything that holds text.

## Shape, spacing and elevation

- **Radius** (`t.radius`): `sm` 12 for buttons, inputs and toasts; `md` 20 for
  cards; `lg` 28 for the top of sheets; `full` for pills and avatars.
- **Spacing** (`t.space`): a 4pt scale. `t.space[1]` is 4, `[2]` 8, `[3]` 12,
  `[4]` 16 (screen gutter and card padding), `[6]` 24, `[8]` 32.
- **Icons** (`t.icon`): `sm` 16, `md` 20, `lg` 24, `xl` 32. Ionicons only; outline
  by default, filled for the active state. No emoji.
- **Tap targets** (`t.minTouch`): 44pt on iOS and web, 48dp on Android.
- **Shadow** (`t.shadow`): `card` for cards, `raised` for sheets and toasts. In
  dark, surfaces are told apart by their colour and a `divider` hairline.

## Motion

Defined in `src/theme/motion.ts`, with React Native `Animated`.

| Token | Duration | Use |
| --- | --- | --- |
| `t.motion.fast` | 120 ms | Press feedback, leaving |
| `t.motion.base` | 220 ms | Sheets, toasts, most changes |
| `t.motion.slow` | 360 ms | Entrances, the answered celebration |

- Enter with `t.motion.easing.enter`, leave with `t.motion.easing.exit`.
- Animate with `transition(value, toValue, duration, reduceMotion)`. Get
  `reduceMotion` from `useReducedMotion()` (`src/hooks/useReducedMotion.ts`). When
  it is true the value jumps to its end state. Skip loops and particles entirely.
- Animate opacity and transform only. Pressing must never move the layout.

## Components

All in `src/components/ui`, exported from `@/components/ui`.

| Component | Notes |
| --- | --- |
| `AppText` | Text in a type variant and a colour role |
| `Button` | `primary`, `secondary`, `ghost`, `danger`, `gold`; `icon`, `loading`, `disabled` |
| `IconButton` | Icon-only; `accessibilityLabel` is required; `filled` for the main action |
| `Input` | Visible label, hint, inline `error`; show/hide for passwords; forwards its ref |
| `Card` | Surface for content; pass `onPress` and a label to make it a button |
| `Avatar` | Picture, then initials, then an icon; `kind="group"` |
| `SegmentedControl` | Two to four views of the same content; the highlight slides, or jumps under reduced motion |
| `EmptyState` | Icon, title, message and one action |
| `ErrorState` | Says what failed; `onRetry` adds a retry button (`retryLabel`) |
| `LoadingState` | Spinner with a label. Prefer a skeleton where the layout is known |
| `Skeleton`, `SkeletonCard` | Placeholders that pulse, or stand still under reduced motion |
| `Sheet` | Bottom sheet with a title and a close button |
| `ActionSheet` | Choices or a destructive confirmation. Use it instead of `Alert.alert` |
| `ToastProvider`, `useToast` | `showToast({ message, tone, action })`. Use it instead of `Alert.alert` |

Rules for every control:

- Pressed feedback through opacity or a `sunk` background, never a size change.
- `accessibilityRole`, a name, and state (`disabled`, `busy`, `selected`, `checked`).
- Disabled controls are dimmed and ignore presses.
- A failed form keeps what was typed and shows the error under the field.

## Shell

- **Header** (`src/navigation/headerUtils.ts`): `createHeaderOptions(t)`. Cream
  `bg`, a centred `title3` title, a hairline divider, `IconButton` actions.
  `createNavigationTheme(t)` gives `NavigationContainer` the same surfaces.
- **Tab bar** (`src/components/navigation/TabBar.tsx`): five labelled tabs: Home,
  Discover, Create, Groups, Profile. The active tab has a filled icon on a
  `primarySoft` pill and a `primary` label. Create is always a `primary` pill.
- **Status bar**: dark icons in light, light icons in dark.
- The app follows the system theme (`userInterfaceStyle: 'automatic'`), unless
  the user picks one in Settings.

## Checks

| Command | What it enforces |
| --- | --- |
| `npm run check:design` | No raw colours, literal font sizes, emoji, static `theme`/`colors` imports or `Alert.alert` in the paths listed in `scripts/design-scope/*.txt` |
| `npx jest src/__tests__/theme` | Contrast in both themes; reduced motion |
| `npm run check:browser` | Screenshots of the running app in light and dark, in `test-results/browser/` |

When you migrate a screen, add its path to a file in `scripts/design-scope/`.

## Legacy

`theme`, `colors`, `typography`, `borderRadius` and `shadows` from `@/theme`, and
`useTheme().theme`, still work for screens that have not been migrated. Their
surface, text and border colours now read from the Amen palette; their numbered
colour scales (`primary[600]` and so on) are the old values and do not follow the
theme. Do not use them in new code.
