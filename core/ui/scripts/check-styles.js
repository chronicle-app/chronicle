import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';

/**
 * Looks live in core/ui/src/theme and nowhere else. Run in a package, with its source
 * folder: `node ../ui/scripts/check-styles.js src`.
 * A component may have a class name, and Mantine's own `size` and `variant`.
 */
const STYLE_PROPS =
  /^(style|styles|classNames|vars|sx|[mp][tblrxyse]?|bg|c|opacity|ff|fz|fw|lts|ta|lh|fs|tt|td|w|h|miw|maw|mih|mah|gap|bd|bdrs|pos|top|left|right|bottom|inset|display|flex|color|radius|shadow)$/;
const RAW = /#[\da-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab)\(|\b\d+(\.\d+)?(px|rem|em)\b/i;
const problems = [];
const [root] = process.argv.slice(2);
const home = process.cwd().endsWith('core/ui');
for (const name of readdirSync(root, { recursive: true })) {
  const path = `${root}/${name}`;
  const inTheme = home && name.startsWith('theme/');
  if (path.endsWith('.css')) {
    if (!inTheme) problems.push(`${path}: CSS belongs in core/ui/src/theme.`);
    else if (!/(tokens|looks)\.css$/.test(path))
      readFileSync(path, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (RAW.test(line) && !line.startsWith('@media'))
            problems.push(`${path}:${i + 1}: use a token, not "${line.trim()}".`);
        });
    continue;
  }
  if (!/\.tsx?$/.test(path) || path.endsWith('.d.ts')) continue;
  const file = ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const report = (node, words) =>
    problems.push(
      `${path}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${words}`
    );
  const visit = node => {
    if (!inTheme) {
      if (ts.isJsxAttribute(node) && STYLE_PROPS.test(node.name.getText()))
        report(node, `\`${node.name.getText()}\` sets a style here. Put it in core/ui/src/theme.`);
      if (
        (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
        RAW.test(node.text)
      )
        report(node, `"${node.text}" is a raw colour or size. Use a token.`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Styles: none outside the theme.');
