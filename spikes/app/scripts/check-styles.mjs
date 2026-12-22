import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';

/**
 * Looks live in src/theme and nowhere else, and the layers stay apart.
 * A component may have a class name, and Mantine's own `size` and `variant`.
 */
const STYLE_PROPS =
  /^(style|styles|classNames|vars|sx|[mp][tblrxyse]?|bg|c|opacity|ff|fz|fw|lts|ta|lh|fs|tt|td|w|h|miw|maw|mih|mah|gap|bd|bdrs|pos|top|left|right|bottom|inset|display|flex|color|radius|shadow)$/;
const RAW = /#[\da-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab)\(|\b\d+(\.\d+)?(px|rem|em)\b/i;
/** What each folder may import from the others, besides types. */
const MAY = {
  client: [],
  schema: [],
  theme: [],
  ui: ['schema'],
  timeline: ['schema', 'theme'],
  app: ['schema', 'theme', 'ui', 'timeline', 'client'],
};

const problems = [];
for (const name of readdirSync('src', { recursive: true })) {
  const path = `src/${name}`;
  const folder = name.split('/')[0];
  if (path.endsWith('.css')) {
    if (folder !== 'theme') problems.push(`${path}: CSS belongs in src/theme.`);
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
    if (folder !== 'theme') {
      if (ts.isJsxAttribute(node) && STYLE_PROPS.test(node.name.getText()))
        report(node, `\`${node.name.getText()}\` sets a style here. Put it in src/theme.`);
      if (
        (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
        RAW.test(node.text)
      )
        report(node, `"${node.text}" is a raw colour or size. Use a token.`);
    }
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
      const to = /^\.\.\/(\w+)\//.exec(node.moduleSpecifier.text)?.[1];
      const onlyTypes = node.importClause?.namedBindings?.elements?.every(e => e.isTypeOnly);
      if (to && to !== folder && !onlyTypes && !MAY[folder].includes(to))
        report(node, `src/${folder} can't use src/${to}.`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Styles: all in src/theme, and no layer reaches into another.');
