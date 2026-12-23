import {
  createTheme,
  defaultVariantColorsResolver,
  type CSSVariablesResolver,
  type MantineColorsTuple,
} from '@mantine/core';

/** Mantine, set from Chronicle's tokens. Its own colours and sizes never show. */

const accent = Array.from({ length: 10 }).fill('var(--accent)') as unknown as MantineColorsTuple;
const scale = (name: string) => ({
  xs: `var(--${name}-xs, var(--${name}-s))`,
  sm: `var(--${name}-s)`,
  md: `var(--${name}-m)`,
  lg: `var(--${name}-l)`,
  xl: `var(--${name}-xl)`,
});

export const theme = createTheme({
  colors: { accent },
  primaryColor: 'accent',
  fontFamily: 'var(--font)',
  fontFamilyMonospace: 'var(--font-code)',
  fontSizes: scale('text'),
  spacing: scale('space'),
  defaultRadius: 'md',
  radius: { md: 'var(--radius)' },
  headings: { fontWeight: 'var(--weight-title)', fontFamily: 'var(--font-title)' },
  variantColorResolver: input => ({
    ...defaultVariantColorsResolver(input),
    ...(input.variant === 'filled' && { color: 'var(--on-accent)' }),
  }),
  components: {
    ActionIcon: { defaultProps: { variant: 'subtle' } },
    Button: { defaultProps: { variant: 'default', size: 'xs' } },
    Kbd: { defaultProps: { size: 'xs' } },
    Tooltip: { defaultProps: { openDelay: 400, withArrow: true } },
  },
});

/** Mantine's greys, light to dark, for the parts that name one of its own. */
const greys = (name: string, from: string[]) =>
  Object.fromEntries(from.map((token, i) => [`--mantine-color-${name}-${i}`, `var(--${token})`]));

const colours = {
  '--mantine-color-body': 'var(--ground)',
  '--mantine-color-text': 'var(--ink)',
  '--mantine-color-dimmed': 'var(--ink-soft)',
  '--mantine-color-placeholder': 'var(--ink-faint)',
  '--mantine-color-anchor': 'var(--accent-text)',
  '--mantine-color-default': 'var(--surface)',
  '--mantine-color-default-hover': 'var(--surface-lit)',
  '--mantine-color-default-color': 'var(--ink)',
  '--mantine-color-default-border': 'var(--rule)',
  '--mantine-color-disabled': 'var(--surface-lit)',
  '--mantine-color-disabled-color': 'var(--ink-faint)',
  '--mantine-color-error': 'var(--accent-text)',
  '--mantine-color-accent-light': 'var(--accent-soft)',
  '--mantine-color-accent-light-hover': 'var(--accent-soft)',
  '--mantine-color-accent-light-color': 'var(--accent-text)',
};
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    ...colours,
    ...greys('gray', [
      'surface-lit',
      'surface-lit',
      'surface-lit',
      'rule',
      'rule',
      'ink-faint',
      'ink-soft',
      'ink-soft',
      'ink',
      'ink',
    ]),
    '--mantine-color-white': 'var(--surface)',
  },
  dark: {
    ...colours,
    ...greys('dark', [
      'ink',
      'ink-soft',
      'ink-soft',
      'ink-faint',
      'rule',
      'surface-lit',
      'surface',
      'ground',
      'ground',
      'ground',
    ]),
  },
});

/** What the canvas needs, as it comes to on the page now. */
export function readTokens(from: Element) {
  const style = getComputedStyle(from);
  const get = (name: string) => style.getPropertyValue(`--${name}`).trim();
  const size = (name: string) => Number.parseFloat(get(name));
  return {
    ground: get('ground'),
    ink: get('ink'),
    card: get('surface'),
    accent: get('accent'),
    onAccent: get('on-accent'),
    lanes: {
      where: get('lane-where'),
      doing: get('lane-doing'),
      with: get('lane-with'),
      also: get('lane-also'),
    },
    onLane: get('on-lane'),
    shadow: get('timeline-shadow'),
    family: get('font'),
    line: size('timeline-line'),
    radius: size('timeline-radius'),
  };
}
export type Tokens = ReturnType<typeof readTokens>;
