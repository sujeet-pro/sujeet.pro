// Node-only checks of the pure helpers (no browser): series order, group README frontmatter, variant fallbacks.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { readGroupReadme, sortSeries, type SeriesItem } from '../../src/lib/series.ts';
import { discoverVariants, parseVariantName, resolveVariant } from '../../src/lib/media/variants.ts';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sp-unit-'));
const folders = (items: SeriesItem[], order?: string[]) => sortSeries(items, (i) => i, order).map((i) => i.folder);
const item = (folder: string, day: number, order?: number): SeriesItem => ({
  folder,
  title: folder,
  date: new Date(Date.UTC(2027, 0, day)),
  order,
});

test('series order: post override, then README order, then date and title', () => {
  const items = [item('c', 1), item('b', 3), item('a', 3), item('d', 9)];
  expect(folders(items)).toEqual(['c', 'a', 'b', 'd']);
  expect(folders(items, ['d', 'b'])).toEqual(['d', 'b', 'c', 'a']);
  expect(folders([item('a', 1), item('z', 5, 1)], ['a', 'z'])).toEqual(['a', 'z']);
  expect(folders([item('a', 1), item('z', 5, 1)])).toEqual(['z', 'a']);
});

test('group README: frontmatter wins, heading and paragraph are the fallbacks, unknown keys fail', () => {
  const dir = tmp();
  expect(readGroupReadme(dir)).toEqual({ series: false });
  fs.writeFileSync(path.join(dir, 'README.md'), '---\nseries: true\norder: [two, one]\n---\n# Agents\n\nFirst line\nsecond line.\n\nMore.\n');
  expect(readGroupReadme(dir)).toMatchObject({ series: true, order: ['two', 'one'], title: 'Agents', description: 'First line second line.' });
  fs.writeFileSync(path.join(dir, 'README.md'), '---\ntitle: Set\nserie: true\n---\n');
  expect(() => readGroupReadme(dir)).toThrow(/invalid frontmatter/);
  fs.rmSync(dir, { recursive: true });
});

test('variants: mobile falls back to desktop, then light to dark', () => {
  const dir = tmp();
  const file = (n: string) => path.join(dir, n);
  const touch = (n: string) => fs.writeFileSync(file(n), '');
  const pick = (layout: 'desktop' | 'mobile', theme: 'dark' | 'light') =>
    path.basename(resolveVariant(discoverVariants(file('x.desktop.dark.png')), layout, theme)!);

  expect(parseVariantName('x.light.png')).toBeUndefined();
  touch('x.desktop.dark.png');
  expect(pick('mobile', 'light')).toBe('x.desktop.dark.png');
  touch('x.mobile.dark.png');
  expect(pick('mobile', 'light')).toBe('x.mobile.dark.png');
  touch('x.desktop.light.webp');
  expect(pick('mobile', 'light')).toBe('x.desktop.light.webp');
  touch('x.mobile.light.png');
  expect(pick('mobile', 'light')).toBe('x.mobile.light.png');
  expect(pick('desktop', 'light')).toBe('x.desktop.light.webp');
  fs.rmSync(dir, { recursive: true });
});
