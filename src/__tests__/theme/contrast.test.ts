/**
 * WCAG contrast for every colour pair the design system puts together, in
 * both themes: 4.5:1 for text, 3:1 for control borders and meaningful icons.
 */
import { ColorRole, palette } from '@/theme/palette';
import { colors } from '@/theme/colors';

const TEXT_MIN = 4.5;
const NON_TEXT_MIN = 3;

const SURFACES: ColorRole[] = ['bg', 'card', 'sunk'];

/** Text roles that may sit on any surface. */
const TEXT_ON_SURFACES: ColorRole[] = [
  'text',
  'textSecondary',
  'textTertiary',
  'primary',
  'goldText',
  'success',
  'error',
  'warning',
];

/** Text on a fill or tint: [foreground, background]. */
const TEXT_ON_FILLS: [ColorRole, ColorRole][] = [
  ['onPrimary', 'primary'],
  ['onGold', 'gold'],
  ['onError', 'error'],
  ['text', 'primarySoft'],
  ['primary', 'primarySoft'],
  ['text', 'goldSoft'],
  ['goldText', 'goldSoft'],
];

/** Control outlines, fills and state icons against the surface around them. */
const NON_TEXT_ON_SURFACES: ColorRole[] = ['border', 'primary', 'gold', 'success', 'error', 'warning'];

/** Never carry meaning on their own, so they have no contrast requirement. */
const DECORATIVE: ColorRole[] = ['divider', 'scrim', 'shadow'];

const channel = (hex: string, start: number): number => {
  const value = parseInt(hex.slice(start, start + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string): number => {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) throw new Error(`not a 6-digit hex colour: ${hex}`);
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
};

const contrast = (a: string, b: string): number => {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
};

describe('contrast maths', () => {
  it('matches the WCAG reference values', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });
});

describe.each(['light', 'dark'] as const)('%s theme', (scheme) => {
  const color = palette[scheme];

  const textPairs: [ColorRole, ColorRole][] = [
    ...TEXT_ON_SURFACES.flatMap((role) => SURFACES.map((surface): [ColorRole, ColorRole] => [role, surface])),
    ...TEXT_ON_FILLS,
  ];
  const nonTextPairs = NON_TEXT_ON_SURFACES.flatMap((role) =>
    SURFACES.map((surface): [ColorRole, ColorRole] => [role, surface])
  );

  it.each(textPairs)('text %s on %s is at least 4.5:1', (foreground, background) => {
    expect(contrast(color[foreground], color[background])).toBeGreaterThanOrEqual(TEXT_MIN);
  });

  it.each(nonTextPairs)('%s against %s is at least 3:1', (foreground, background) => {
    expect(contrast(color[foreground], color[background])).toBeGreaterThanOrEqual(NON_TEXT_MIN);
  });

  it('checks every colour role, or lists it as decorative', () => {
    const checked = new Set<ColorRole>([...textPairs.flat(), ...nonTextPairs.flat(), ...DECORATIVE]);
    const unchecked = (Object.keys(color) as ColorRole[]).filter((role) => !checked.has(role));

    expect(unchecked).toEqual([]);
  });

  it('keeps the legacy theme text readable on the legacy surfaces', () => {
    const legacy = colors[scheme];
    const surfaces = [legacy.background.primary, legacy.background.secondary, legacy.surface.card];

    const texts = [
      legacy.text.primary,
      legacy.text.secondary,
      legacy.text.tertiary,
      legacy.text.link,
      legacy.text.error,
      legacy.text.success,
      legacy.text.warning,
    ];

    for (const text of texts) {
      for (const surface of surfaces) {
        expect(contrast(text, surface)).toBeGreaterThanOrEqual(TEXT_MIN);
      }
    }
    expect(contrast(legacy.text.inverse, legacy.interactive.primary)).toBeGreaterThanOrEqual(TEXT_MIN);
    expect(contrast(legacy.text.primary, legacy.interactive.secondary)).toBeGreaterThanOrEqual(TEXT_MIN);
    expect(contrast(legacy.border.secondary, legacy.background.primary)).toBeGreaterThanOrEqual(NON_TEXT_MIN);
  });
});

/**
 * Screens that are not migrated yet import the static `theme`, which is always
 * light, and mix its semantic colours with the old numbered scales.
 */
describe('static legacy theme (light only)', () => {
  const brand = colors.primary[600];

  it('keeps inverse text readable on the old brand fills', () => {
    expect(contrast(colors.text.inverse, brand)).toBeGreaterThanOrEqual(TEXT_MIN);
    expect(contrast(colors.text.inverse, colors.primary[700])).toBeGreaterThanOrEqual(TEXT_MIN);
    for (const fill of [colors.success[600], colors.warning[600], colors.error[600]]) {
      expect(contrast(colors.text.inverse, fill)).toBeGreaterThanOrEqual(TEXT_MIN);
    }
  });

  it('keeps the old brand purple readable as text on the new surfaces', () => {
    for (const surface of [colors.background.primary, colors.background.secondary, colors.surface.card]) {
      expect(contrast(brand, surface)).toBeGreaterThanOrEqual(TEXT_MIN);
      expect(contrast(colors.prayer.answered, surface)).toBeGreaterThanOrEqual(TEXT_MIN);
      expect(contrast(colors.prayer.urgent, surface)).toBeGreaterThanOrEqual(TEXT_MIN);
    }
  });

  it('keeps new text readable on the old pale tints', () => {
    for (const tint of [colors.primary[50], colors.primary[100], colors.neutral[0], colors.neutral[100]]) {
      expect(contrast(colors.text.primary, tint)).toBeGreaterThanOrEqual(TEXT_MIN);
      expect(contrast(colors.text.secondary, tint)).toBeGreaterThanOrEqual(TEXT_MIN);
      expect(contrast(colors.text.tertiary, tint)).toBeGreaterThanOrEqual(TEXT_MIN);
    }
  });
});
