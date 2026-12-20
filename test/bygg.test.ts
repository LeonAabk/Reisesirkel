import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('bygget', () => {
  it('lager dist/index.html med riktig base-sti for aabakstudio.com/Reisesirkel/', () => {
    execSync('npx vite build --logLevel silent', { stdio: 'inherit' });
    expect(existsSync('dist/index.html')).toBe(true);
    expect(existsSync('dist/favicon.svg')).toBe(true);
    const html = readFileSync('dist/index.html', 'utf8');
    expect(html).toContain('/Reisesirkel/assets/');
    expect(html).toContain('lang="nb"');
    // Kartet trenger MapLibre-arbeideren som egen fil, ellers tegnes ingen kartfliser.
    const filer = readdirSync('dist/assets');
    expect(filer.some((f) => /^maplibre-gl-worker.*\.mjs$/.test(f))).toBe(true);
  }, 60_000);
});
