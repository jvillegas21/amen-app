/**
 * Keeps migrated code on the design tokens. Fails when a file in scope has:
 *   - a raw colour (hex, rgb(), hsl() or a colour name)
 *   - a literal font size
 *   - an emoji
 *   - a static import of `theme` or `colors` (they are light-only)
 *   - Alert.alert (it does nothing on web)
 *
 * The scope is every path listed in scripts/design-scope/*.txt. To bring more
 * code into scope, add a .txt file there (one path per line, `#` for comments)
 * or add lines to one. Test files are skipped.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SCOPE_DIR = path.join(__dirname, 'design-scope');
const SOURCE = /\.(ts|tsx|js|jsx)$/;
const TEST = /(__tests__|\.test\.)/;

const COLOR_NAMES = 'white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|gold|silver';

/** Checked line by line. */
const LINE_RULES = [
  { name: 'raw color', pattern: /['"`]#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/ },
  { name: 'raw color', pattern: /\b(?:rgb|hsl)a?\(/ },
  { name: 'raw color', pattern: new RegExp(`[cC]olor\\w*\\s*[:=]\\s*\\{?\\s*['"](?:${COLOR_NAMES})['"]`) },
  { name: 'literal font size', pattern: /fontSize\s*[:=]\s*\{?\s*\d/ },
  { name: 'emoji', pattern: /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u },
  { name: 'Alert.alert', pattern: /\bAlert\s*\.\s*alert\s*\(/ },
];

/** Checked against the whole file, because an import can span lines. */
const STATIC_THEME_IMPORT =
  /import\s*\{[^}]*\b(?:theme|colors)\b[^}]*\}\s*from\s*['"][^'"]*(?:theme(?:\/index|\/colors)?|\/colors)['"]/g;

const readScope = () =>
  fs
    .readdirSync(SCOPE_DIR)
    .filter((file) => file.endsWith('.txt'))
    .sort()
    .flatMap((file) =>
      fs
        .readFileSync(path.join(SCOPE_DIR, file), 'utf8')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#'))
        .map((entry) => ({ entry, listedIn: file }))
    );

const sourceFiles = (target) => {
  if (fs.statSync(target).isFile()) return [target];

  return fs.readdirSync(target, { withFileTypes: true }).flatMap((item) => {
    const full = path.join(target, item.name);
    if (item.isDirectory()) return sourceFiles(full);
    return SOURCE.test(item.name) ? [full] : [];
  });
};

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

const checkFile = (file) => {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const found = [];

  lines.forEach((line, index) => {
    for (const rule of LINE_RULES) {
      if (rule.pattern.test(line)) found.push({ line: index + 1, rule: rule.name });
    }
  });
  for (const match of text.matchAll(STATIC_THEME_IMPORT)) {
    found.push({ line: lineOf(text, match.index), rule: 'static theme import' });
  }

  const relative = path.relative(ROOT, file);
  return found.map(({ line, rule }) => `${relative}:${line}  ${rule}: ${lines[line - 1].trim()}`);
};

const main = () => {
  const scope = readScope();
  if (scope.length === 0) throw new Error('no paths listed in scripts/design-scope/');

  const files = new Set();
  for (const { entry, listedIn } of scope) {
    const target = path.join(ROOT, entry);
    if (!fs.existsSync(target)) {
      throw new Error(`${entry} (listed in scripts/design-scope/${listedIn}) does not exist`);
    }
    sourceFiles(target)
      .filter((file) => !TEST.test(file))
      .forEach((file) => files.add(file));
  }

  const violations = [...files].sort().flatMap(checkFile);
  violations.forEach((violation) => console.log(violation));

  if (violations.length) {
    throw new Error(`${violations.length} violation(s) in ${files.size} files`);
  }
  console.log(`check:design passed (${files.size} files in ${scope.length} scope paths)`);
};

try {
  main();
} catch (error) {
  console.error(`check:design failed: ${error.message}`);
  process.exit(1);
}
