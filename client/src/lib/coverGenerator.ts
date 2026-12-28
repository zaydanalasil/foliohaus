/**
 * Deterministic inline-SVG book covers.
 * The same (title, author, genre, theme) always produces the same cover —
 * no external image URLs, no broken artwork.
 */

const GENRE_PALETTES: Record<string, { bg: string; band: string; accent: string; ink: string; pattern: number }> = {
  Fiction: { bg: '#F3EEE4', band: '#8B2635', accent: '#B48A3E', ink: '#1C1917', pattern: 0 },
  'Non-Fiction': { bg: '#ECE7DA', band: '#4A6B5D', accent: '#B48A3E', ink: '#1C1917', pattern: 1 },
  Technology: { bg: '#EDEAE2', band: '#475569', accent: '#B48A3E', ink: '#1C1917', pattern: 2 },
  History: { bg: '#F1E9D8', band: '#7C4A21', accent: '#8B2635', ink: '#1C1917', pattern: 3 },
  Science: { bg: '#E9EFEA', band: '#2F5D50', accent: '#B48A3E', ink: '#1C1917', pattern: 4 },
  Essays: { bg: '#FAF7F2', band: '#1C1917', accent: '#8B2635', ink: '#1C1917', pattern: 1 },
};

export function hashString(input: string): number {
  let h = 5381;
  for (let i = 0; i < input.length; i++) {
    h = ((h << 5) + h + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapWords(text: string, perLine = 3, maxLines = 5): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  for (let i = 0; i < words.length && lines.length < maxLines; i += perLine) {
    lines.push(words.slice(i, i + perLine).join(' '));
  }
  if (lines.length === 0) lines.push(text);
  return lines;
}

function patternSvg(variant: number, accent: string, band: string): string {
  switch (variant % 5) {
    case 0: // horizontal bands
      return [0, 1, 2, 3].map((i) => `<rect x="56" y="${150 + i * 26}" width="180" height="7" fill="${accent}" opacity="${0.85 - i * 0.16}"/>`).join('');
    case 1: // dots column
      return [0, 1, 2, 3, 4].map((i) => `<circle cx="${86 + (i % 3) * 52}" cy="${170 + Math.floor(i / 3) * 52}" r="9" fill="${band}" opacity="0.75"/>`).join('');
    case 2: // arch / orbit rings
      return `<circle cx="212" cy="196" r="66" fill="none" stroke="${accent}" stroke-width="5"/><circle cx="212" cy="196" r="40" fill="none" stroke="${band}" stroke-width="3"/><circle cx="212" cy="196" r="9" fill="${accent}"/>`;
    case 3: // sun over horizon
      return `<circle cx="212" cy="186" r="42" fill="${accent}"/><rect x="56" y="232" width="180" height="5" fill="${band}"/><rect x="76" y="250" width="140" height="5" fill="${band}" opacity="0.6"/>`;
    default: // columns / spine ticks
      return [0, 1, 2, 3, 4].map((i) => `<rect x="${66 + i * 38}" y="150" width="12" height="96" fill="${i % 2 ? band : accent}" opacity="0.8"/>`).join('');
  }
}

export interface CoverInput {
  title: string;
  author: string;
  genre: string;
  theme?: string;
}

export function coverDataUri(input: CoverInput): string {
  const palette = GENRE_PALETTES[input.genre] ?? GENRE_PALETTES.Fiction;
  const h = hashString(`${input.title}|${input.author}|${input.genre}|${input.theme ?? ''}`);
  const variant = palette.pattern + (h % 2);
  const lines = wrapWords(input.title.toUpperCase(), input.title.length > 26 ? 3 : 2, 4);
  const titleBlock = lines
    .map((line, i) => `<text x="212" y="${330 + i * 44}" text-anchor="middle" font-family="Georgia, serif" font-size="30" font-weight="700" fill="${palette.ink}">${escapeXml(line)}</text>`)
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 424 600" width="424" height="600">
<rect width="424" height="600" fill="${palette.bg}"/>
<rect x="0" y="0" width="34" height="600" fill="${palette.band}"/>
<rect x="34" y="0" width="7" height="600" fill="${palette.accent}"/>
<rect x="56" y="52" width="180" height="26" fill="none" stroke="${palette.band}" stroke-width="1.5"/>
<text x="67" y="70" font-family="Georgia, serif" font-size="15" letter-spacing="3" fill="${palette.band}">${escapeXml(input.genre.toUpperCase())}</text>
${patternSvg(variant, palette.accent, palette.band)}
${titleBlock}
<rect x="162" y="522" width="100" height="4" fill="${palette.accent}"/>
<text x="212" y="556" text-anchor="middle" font-family="Georgia, serif" font-size="20" letter-spacing="2" fill="${palette.ink}">${escapeXml(input.author.toUpperCase())}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
