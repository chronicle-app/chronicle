import '@mantine/core/styles.css';
import './tokens.css';
import './looks.css';
import './styles.css';
import {
  createTheme,
  defaultVariantColorsResolver,
  type CSSVariablesResolver,
  type MantineColorsTuple,
} from '@mantine/core';

/** Mantine, set from Chronicle's tokens. Its own colours and sizes never show. */

const accent = Array<string>(10).fill('var(--accent)') as unknown as MantineColorsTuple;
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
  const size = (name: string) => parseFloat(get(name));
  return {
    ground: get('ground'),
    ink: get('ink'),
    soft: get('ink-soft'),
    faint: get('ink-faint'),
    rule: get('rule'),
    lit: get('surface-lit'),
    accent: get('accent'),
    onAccent: get('on-accent'),
    spine: get('spine'),
    onSpine: get('on-spine'),
    onSpineSoft: get('on-spine-soft'),
    spineRule: get('spine-rule'),
    chosen: get('chosen'),
    onChosen: get('on-chosen'),
    onChosenSoft: get('on-chosen-soft'),
    chosenMarker: get('chosen-marker'),
    onChosenMarker: get('on-chosen-marker'),
    fontMajor: `${get('weight-strong')} ${size('timeline-major')}px ${get('font')}`,
    title: size('timeline-title'),
    labels: get('timeline-labels') === 'left' ? ('left' as const) : ('right' as const),
    figures: size('timeline-figures') > 0,
    markerFill: get('marker'),
    markerEdge: get('marker-edge'),
    onMarker: get('on-marker'),
    accentSoft: get('accent-soft'),
    bar: get('bar'),
    font: `${size('text-m')}px ${get('font')}`,
    fontStrong: `${get('weight-strong')} ${size('text-m')}px ${get('font')}`,
    fontTitle: `${get('weight-title')} ${size('timeline-title')}px ${get('font-title')}`,
    caps: get('case-title') === 'uppercase',
    fontSmall: `${size('text-s')}px ${get('font')}`,
    dates: size('timeline-dates'),
    row: size('timeline-row'),
    marker: size('timeline-marker'),
    bars: size('timeline-bars'),
    markerRadius: size('timeline-marker-radius'),
    line: size('timeline-line'),
    barGap: size('timeline-bar-gap'),
    barRadius: size('timeline-bar-radius'),
    icon: size('icon-s'),
    stroke: size('icon-stroke'),
    radius: size('radius'),
    gap: size('space-m'),
  };
}
export type Tokens = ReturnType<typeof readTokens>;
