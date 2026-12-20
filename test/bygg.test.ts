import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('bygget', () => {
  it('lager dist/index.html med riktig base-sti for aabakstudio.com/Reisesirkel/', () => {
    execSync('npx vite build --logLevel silent', { stdio: 'inherit' });
    expect(existsSync('dist/index.html')).toBe(true);
    expect(existsSync('dist/favicon.svg')).toBe(true);
    const html = readFileSync('dist/index.html', 'utf8');
    expect(html).toContain('/Reisesirkel/assets/');
    expect(html).toContain('lang="nb"');
  }, 60_000);
});
