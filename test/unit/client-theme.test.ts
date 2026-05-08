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
    expect(usesAdaptiveSystemColor(colors.ink)).toBe(true);
    expect(usesAdaptiveSystemColor(colors.muted)).toBe(true);
    expect(usesAdaptiveSystemColor(colors.surface)).toBe(true);
    expect(usesAdaptiveSystemColor(colors.successText)).toBe(true);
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
