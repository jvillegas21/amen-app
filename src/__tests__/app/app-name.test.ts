/**
 * The app is called "Amen". Its old name may only remain where renaming needs
 * a decision outside the code: web and email addresses, the placeholder phone
 * number, and the key the saved theme is stored under.
 */
import fs from 'fs';
import path from 'path';

const SRC = path.join(__dirname, '..', '..');
const KEPT =
  /https?:\/\/[^\s'"`]*|mailto:[^\s'"`?]*|[\w.-]+@Amenity[\w.-]*|1-800-Amenity|@Amenity_app_theme_mode/g;

const sourceFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });

describe('the app name', () => {
  it('is Amen everywhere, never the old name', () => {
    const found = sourceFiles(SRC).flatMap((file) =>
      fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .map((line, index) => ({ line: line.replace(KEPT, ''), index }))
        .filter(({ line }) => /amenity/i.test(line))
        .map(({ line, index }) => `${path.relative(SRC, file)}:${index + 1}: ${line.trim()}`)
    );

    expect(found).toEqual([]);
  });
});
