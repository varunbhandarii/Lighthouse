import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { colors, confidenceColors } from '../../src/client/theme';

const hexColorPattern = /#[0-9a-fA-F]{6}/g;

describe('client design tokens', () => {
  it('keeps raw hex colors in theme.ts only', () => {
    const clientRoot = join(process.cwd(), 'src', 'client');
    const offenders = walk(clientRoot)
      .filter((path) => /\.(css|html|ts|tsx)$/.test(path))
      .flatMap((path) => {
        const matches = readFileSync(path, 'utf8').match(hexColorPattern) ?? [];
        const rel = relative(clientRoot, path);
        return rel === 'theme.ts' ? [] : matches.map((match) => `${rel}:${match}`);
      });

    expect(offenders).toEqual([]);
  });

  it('keeps critical text colors above the small-text contrast target', () => {
    expect(contrastRatio(confidenceColors.red_85_plus, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(confidenceColors.orange_65_85, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(confidenceColors.gray_uncertain, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(usesAdaptiveSystemColor(colors.ink)).toBe(true);
    expect(usesAdaptiveSystemColor(colors.muted)).toBe(true);
    expect(usesAdaptiveSystemColor(colors.surface)).toBe(true);
    expect(usesAdaptiveSystemColor(colors.successText)).toBe(true);
  });

  it('keeps light and dark theme variables above WCAG AA text contrast', () => {
    const light = {
      ink: '#111827',
      muted: '#596273',
      shell: '#F6F8FA',
      success: '#047857',
      surface: '#FFFFFF',
      surfaceSubtle: '#F3F6F8',
    };
    const dark = {
      ink: '#F6F7FB',
      muted: '#AAA6B6',
      shell: '#111217',
      success: '#86EFAC',
      surface: '#1B1A22',
      surfaceSubtle: '#24232C',
    };

    expect(contrastRatio(light.ink, light.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(light.muted, light.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(light.muted, light.surfaceSubtle)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(light.success, light.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.ink, dark.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.muted, dark.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.muted, dark.surfaceSubtle)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.success, dark.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FF7A1A', dark.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps critical accessibility hooks in the dashboard and panel sources', () => {
    const sources = [
      readFileSync(
        join(process.cwd(), 'src', 'client', 'components', 'TimeSeriesChart.tsx'),
        'utf8',
      ),
      readFileSync(join(process.cwd(), 'src', 'client', 'components', 'FeatureBars.tsx'), 'utf8'),
      readFileSync(join(process.cwd(), 'src', 'client', 'components', 'RecentFeed.tsx'), 'utf8'),
      readFileSync(join(process.cwd(), 'src', 'client', 'components', 'TopOffenders.tsx'), 'utf8'),
      readFileSync(join(process.cwd(), 'src', 'client', 'index.css'), 'utf8'),
    ].join('\n');

    expect(sources).toContain('role="img"');
    expect(sources).toContain('tabIndex={0}');
    expect(sources).toContain('role="meter"');
    expect(sources).toContain('aria-label={`');
    expect(sources).toContain('.lh-sr-only');
    expect(sources).toContain(':focus-visible');
  });
});

function walk(root: string): string[] {
  return readdirSync(root).flatMap((entry) => {
    const fullPath = join(root, entry);
    return statSync(fullPath).isDirectory() && !fullPath.split(sep).includes('node_modules')
      ? walk(fullPath)
      : [fullPath];
  });
}

function contrastRatio(foreground: string, background: string): number {
  const fg = relativeLuminance(parseHexColor(foreground));
  const bg = relativeLuminance(parseHexColor(background));
  const lighter = Math.max(fg, bg);
  const darker = Math.min(fg, bg);
  return (lighter + 0.05) / (darker + 0.05);
}

function relativeLuminance([red, green, blue]: readonly [number, number, number]): number {
  return 0.2126 * linearize(red) + 0.7152 * linearize(green) + 0.0722 * linearize(blue);
}

function linearize(channel: number): number {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function parseHexColor(color: string): readonly [number, number, number] {
  return [
    Number.parseInt(color.slice(1, 3), 16),
    Number.parseInt(color.slice(3, 5), 16),
    Number.parseInt(color.slice(5, 7), 16),
  ];
}

function usesAdaptiveSystemColor(color: string): boolean {
  return (
    ['CanvasText', 'GrayText', 'Canvas', 'Field', 'ButtonBorder'].includes(color) ||
    color.startsWith('var(--lh-')
  );
}
