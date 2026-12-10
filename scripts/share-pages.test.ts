import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const index = JSON.parse(readFileSync(join(root, 'public', 'gallery', 'index.json'), 'utf8')) as {
  repos: { fullName: string }[];
};

/** Width and height from a baseline or progressive JPEG's frame header. */
function jpegSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1] ?? 0;
    const length = bytes.readUInt16BE(offset + 2);
    if (marker === 0xc0 || marker === 0xc2) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}

describe('gallery share pages', () => {
  it.each(index.repos.map((repo) => repo.fullName))(
    '%s has a share page with its own preview that leads into the app',
    (fullName) => {
      const [owner = '', name = ''] = fullName.split('/');
      const directory = join(root, 'public', 's', owner, name);
      const html = readFileSync(join(directory, 'index.html'), 'utf8');
      const path = `s/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/`;
      expect(html).toContain(`<meta property="og:title" content="${fullName} as a 3D city`);
      expect(html).toContain(
        `<meta property="og:image" content="https://abolfazlrwm.github.io/code-city/${path}card.jpg"`,
      );
      expect(html).toMatch(/Gallery snapshot of [A-Z][a-z]{2} \d{1,2}, \d{4}/);
      const app = `../../../#/gallery/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
      expect(html).toContain(`location.replace(${JSON.stringify(app)})`);
      expect(existsSync(join(directory, 'card.jpg'))).toBe(true);
      expect(jpegSize(readFileSync(join(directory, 'card.jpg')))).toEqual({
        width: 1200,
        height: 630,
      });
    },
  );
});
