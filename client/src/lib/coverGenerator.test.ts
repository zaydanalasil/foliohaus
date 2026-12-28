import { describe, expect, it } from 'vitest';
import { coverDataUri } from './coverGenerator';

describe('deterministic covers', () => {
  const book = { title: 'The Quiet Harbor', author: 'Elena Marsh', genre: 'Fiction', theme: 'harbor' };
  it('produces an SVG data URI', () => {
    expect(coverDataUri(book)).toMatch(/^data:image\/svg\+xml/);
  });
  it('is deterministic for the same book', () => {
    expect(coverDataUri(book)).toBe(coverDataUri({ ...book }));
  });
  it('differs across titles', () => {
    expect(coverDataUri(book)).not.toBe(coverDataUri({ ...book, title: 'Something Else Entirely' }));
  });
  it('escapes markup in titles', () => {
    const uri = coverDataUri({ ...book, title: '<script>alert(1)</script>' });
    expect(decodeURIComponent(uri)).not.toContain('<script>alert');
  });
});
