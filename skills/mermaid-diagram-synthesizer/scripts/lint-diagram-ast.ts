import path from 'node:path';
import {
  Node,
  SyntaxKind,
  VariableDeclarationKind,
  type Expression,
  type Identifier,
  type ImportDeclaration,
  type SourceFile,
} from 'ts-morph';
import {
  argumentsFor,
  executeGate,
  isMain,
  jsonFile,
  optionsFrom,
  printReport,
  withinRoot,
  type Diagnostic,
  type GateOptions,
} from './lib/gate.js';
import { createProject, walkFiles } from './lib/context.js';

function diagnostic(
  source: SourceFile,
  root: string,
  node: Node,
  code: string,
  message: string
): Diagnostic {
  const location = source.getLineAndColumnAtPos(node.getStart());
  return {
    code,
    message,
    file: path.relative(root, source.getFilePath()).replaceAll(path.sep, '/'),
    line: location.line,
    column: location.column,
  };
}

function immutableLiteral(expression: Expression): boolean {
  if (
    Node.isStringLiteral(expression) ||
    Node.isNumericLiteral(expression) ||
    Node.isNoSubstitutionTemplateLiteral(expression)
  ) {
    return true;
  }
  if (
    [SyntaxKind.TrueKeyword, SyntaxKind.FalseKeyword, SyntaxKind.NullKeyword].includes(
      expression.getKind()
    )
  ) {
    return true;
  }
  if (Node.isArrowFunction(expression) || Node.isFunctionExpression(expression)) {
    return true;
  }
  if (Node.isPrefixUnaryExpression(expression)) {
    return immutableLiteral(expression.getOperand());
  }
  if (Node.isAsExpression(expression) || Node.isParenthesizedExpression(expression)) {
    return immutableLiteral(expression.getExpression());
  }
  return false;
}

function immutableFrozen(expression: Expression): boolean {
  if (
    !Node.isCallExpression(expression) ||
    expression.getExpression().getText() !== 'Object.freeze'
  ) {
    return false;
  }
  const value = expression.getArguments()[0];
  if (!value) {
    return false;
  }
  if (Node.isArrayLiteralExpression(value)) {
    return value
      .getElements()
      .every(
        (element) =>
          Node.isExpression(element) && (immutableLiteral(element) || immutableFrozen(element))
      );
  }
  if (Node.isObjectLiteralExpression(value)) {
    return value.getProperties().every((property) => {
      if (!Node.isPropertyAssignment(property)) {
        return false;
      }
      const initializer = property.getInitializer();
      return Boolean(
        initializer && (immutableLiteral(initializer) || immutableFrozen(initializer))
      );
    });
  }
  return false;
}

function moduleStateDiagnostics(source: SourceFile, root: string): Diagnostic[] {
  const results: Diagnostic[] = [];
  for (const statement of source.getVariableStatements()) {
    const kind = statement.getDeclarationKind();
    for (const declaration of statement.getDeclarations()) {
      const initializer = declaration.getInitializer();
      if (kind !== VariableDeclarationKind.Const) {
        results.push(
          diagnostic(
            source,
            root,
            declaration,
            'MODULE_MUTABLE_BINDING',
            'DB module-scoped let/var state must move into each DB instance.'
          )
        );
      } else if (initializer && !immutableLiteral(initializer) && !immutableFrozen(initializer)) {
        if (
          Node.isArrayLiteralExpression(initializer) ||
          Node.isObjectLiteralExpression(initializer) ||
          Node.isNewExpression(initializer) ||
          declaration.getType().isArray() ||
          declaration.getType().isTuple()
        ) {
          results.push(
            diagnostic(
              source,
              root,
              declaration,
              'MODULE_MUTABLE_COLLECTION',
              'A const binding does not make its object/collection instance-scoped or immutable.'
            )
          );
        } else if (Node.isCallExpression(initializer) && initializer.getType().isObject()) {
          results.push(
            diagnostic(
              source,
              root,
              declaration,
              'MODULE_FACTORY_STATE',
              'A module-level factory returns mutable object state; instantiate it inside the DB factory.'
            )
          );
        }
      }
    }
  }
  for (const declaration of source.getClasses()) {
    for (const property of declaration.getStaticProperties()) {
      if (!Node.isPropertyDeclaration(property)) {
        continue;
      }
      const initializer = property.getInitializer();
      if (initializer && !immutableLiteral(initializer) && !immutableFrozen(initializer)) {
        results.push(
          diagnostic(
            source,
            root,
            property,
            'STATIC_DB_STATE',
            'Static DB object state is shared across instances.'
          )
        );
      }
    }
  }
  return results;
}

function propertyName(expression: Expression): string | undefined {
  if (Node.isPropertyAccessExpression(expression)) {
    return expression.getName();
  }
  if (Node.isElementAccessExpression(expression)) {
    const argument = expression.getArgumentExpression();
    if (argument && Node.isStringLiteral(argument)) {
      return argument.getLiteralValue();
    }
  }
  return undefined;
}

// eslint-disable-next-line @typescript-eslint/no-redundant-type-constituents -- ts-morph is installed in the isolated skill package
function propertyReceiver(expression: Expression): Expression | undefined {
  if (Node.isPropertyAccessExpression(expression) || Node.isElementAccessExpression(expression)) {
    return expression.getExpression();
  }
  return undefined;
}

function globalQueryDiagnostics(source: SourceFile, root: string): Diagnostic[] {
  const documentAliases = new Set(['document']);
  const queryAliases = new Set<string>();
  const isDocument = (expression: Expression): boolean => {
    if (Node.isIdentifier(expression)) {
      return documentAliases.has(expression.getText());
    }
    if (Node.isParenthesizedExpression(expression) || Node.isAsExpression(expression)) {
      return isDocument(expression.getExpression());
    }
    const receiver = propertyReceiver(expression);
    return (
      propertyName(expression) === 'document' &&
      Boolean(receiver && ['window', 'globalThis', 'self'].includes(receiver.getText()))
    );
  };
  const isQuery = (expression: Expression): boolean => {
    if (Node.isIdentifier(expression)) {
      return queryAliases.has(expression.getText());
    }
    const receiver = propertyReceiver(expression);
    return (
      ['querySelector', 'querySelectorAll'].includes(propertyName(expression) ?? '') &&
      Boolean(receiver && isDocument(receiver))
    );
  };
  let changed = true;
  while (changed) {
    changed = false;
    for (const declaration of source.getDescendantsOfKind(SyntaxKind.VariableDeclaration)) {
      const initializer = declaration.getInitializer();
      if (!initializer) {
        continue;
      }
      const nameNode = declaration.getNameNode();
      if (Node.isObjectBindingPattern(nameNode) && isDocument(initializer)) {
        for (const element of nameNode.getElements()) {
          const property = element.getPropertyNameNode()?.getText() ?? element.getName();
          if (
            ['querySelector', 'querySelectorAll'].includes(property) &&
            !queryAliases.has(element.getName())
          ) {
            queryAliases.add(element.getName());
            changed = true;
          }
        }
      } else if (Node.isIdentifier(nameNode)) {
        const name = nameNode.getText();
        if (isDocument(initializer) && !documentAliases.has(name)) {
          documentAliases.add(name);
          changed = true;
        }
        let query = isQuery(initializer);
        if (Node.isCallExpression(initializer)) {
          const target = initializer.getExpression();
          const receiver = propertyReceiver(target);
          query ||= propertyName(target) === 'bind' && Boolean(receiver && isQuery(receiver));
        }
        if (query && !queryAliases.has(name)) {
          queryAliases.add(name);
          changed = true;
        }
      }
    }
  }
  return source.getDescendantsOfKind(SyntaxKind.CallExpression).flatMap((call) => {
    const target = call.getExpression();
    const receiver = propertyReceiver(target);
    const raw =
      isQuery(target) ||
      (['call', 'apply', 'bind'].includes(propertyName(target) ?? '') &&
        Boolean(receiver && isQuery(receiver)));
    return raw
      ? [
          diagnostic(
            source,
            root,
            call,
            'GLOBAL_DOM_QUERY',
            'Use the scoped Mermaid SVG/container selection, not a global document query or alias.'
          ),
        ]
      : [];
  });
}

function colorDiagnostics(source: SourceFile, root: string): Diagnostic[] {
  const colors =
    /#[\da-f]{3}(?:[\da-f]|[\da-f]{3}|[\da-f]{5})?\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\s*\(/i;
  const namedColor =
    /\b(?:fill|stroke|color|background(?:-color)?)\s*:\s*(?:red|blue|green|black|white|yellow|orange|purple|gray|grey|pink|cyan|magenta|navy|teal|lime|maroon|olive|silver|aqua|fuchsia)\b/i;
  const literals = source
    .getDescendants()
    .filter(
      (node) =>
        Node.isStringLiteral(node) ||
        Node.isNoSubstitutionTemplateLiteral(node) ||
        Node.isTemplateHead(node) ||
        Node.isTemplateMiddle(node) ||
        Node.isTemplateTail(node)
    );
  const diagnostics = literals.flatMap((node) =>
    colors.test(node.getText()) || namedColor.test(node.getText())
      ? [
          diagnostic(
            source,
            root,
            node,
            'HARDCODED_COLOR',
            'Derive diagram colours from Mermaid theme variables.'
          ),
        ]
      : []
  );
  for (const call of source.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    if (!['attr', 'style', 'setAttribute'].includes(propertyName(call.getExpression()) ?? '')) {
      continue;
    }
    const [attribute, value] = call.getArguments();
    if (!attribute || !value || !Node.isStringLiteral(attribute) || !Node.isStringLiteral(value)) {
      continue;
    }
    if (!['fill', 'stroke', 'color', 'background-color'].includes(attribute.getLiteralValue())) {
      continue;
    }
    const literal = value.getLiteralValue();
    if (
      /^[a-z]+$/i.test(literal) &&
      !['none', 'inherit', 'initial', 'unset', 'currentcolor', 'transparent'].includes(
        literal.toLowerCase()
      )
    ) {
      diagnostics.push(
        diagnostic(
          source,
          root,
          value,
          'HARDCODED_COLOR',
          'SVG colour attributes must use theme variables, not named colour literals.'
        )
      );
    }
  }
  return diagnostics;
}

function importsFrom(source: SourceFile, root: string, relative: string): ImportDeclaration[] {
  const expected = path.resolve(root, relative);
  return source.getImportDeclarations().filter((declaration) => {
    const specifier = declaration.getModuleSpecifierValue();
    if (!specifier.startsWith('.')) {
      return false;
    }
    return (
      path.resolve(path.dirname(source.getFilePath()), specifier.replace(/\.js$/, '.ts')) ===
      expected
    );
  });
}

function resolvesTo(identifier: Identifier, declaration: Node): boolean {
  return Boolean(
    identifier
      .getSymbol()
      ?.getDeclarations()
      .some((origin) => origin.compilerNode === declaration.compilerNode)
  );
}

function parserHelperDiagnostics(source: SourceFile, root: string): Diagnostic[] {
  const imports = importsFrom(
    source,
    root,
    'packages/mermaid/src/diagrams/common/parser/runChevrotainParse.ts'
  ).filter((declaration) => !declaration.isTypeOnly());
  const named = imports
    .flatMap((declaration) => declaration.getNamedImports())
    .filter((binding) => binding.getName() === 'runChevrotainParse' && !binding.isTypeOnly());
  const namespaces = imports.flatMap((declaration) => {
    const name = declaration.getNamespaceImport();
    return name ? [name] : [];
  });
  const calls = source.getDescendantsOfKind(SyntaxKind.CallExpression);
  const used = calls.some((call) => {
    const target = call.getExpression();
    if (Node.isIdentifier(target)) {
      return named.some((binding) => resolvesTo(target, binding));
    }
    if (Node.isPropertyAccessExpression(target) && target.getName() === 'runChevrotainParse') {
      const receiver = target.getExpression();
      if (!Node.isIdentifier(receiver)) {
        return false;
      }
      return namespaces.some((binding) =>
        receiver
          .getSymbol()
          ?.getDeclarations()
          .some((origin) =>
            binding
              .getSymbol()
              ?.getDeclarations()
              .some((candidate) => origin.compilerNode === candidate.compilerNode)
          )
      );
    }
    return false;
  });
  return used
    ? []
    : [
        diagnostic(
          source,
          root,
          source,
          'MISSING_PRODUCTION_PARSE_HELPER',
          'The production Chevrotain wrapper must import and call the actual common runChevrotainParse binding; a shadowed local function does not satisfy this contract.'
        ),
      ];
}

function diagramDefinitionDiagnostics(source: SourceFile, root: string): Diagnostic[] {
  const imports = importsFrom(source, root, 'packages/mermaid/src/diagram-api/types.ts');
  const named = imports
    .flatMap((declaration) => declaration.getNamedImports())
    .filter((binding) => binding.getName() === 'DiagramDefinition');
  const namespaces = imports.flatMap((declaration) => {
    const name = declaration.getNamespaceImport();
    return name ? [name] : [];
  });
  const declarations = source
    .getVariableStatements()
    .filter((statement) => statement.isExported())
    .flatMap((statement) => statement.getDeclarations())
    .filter((declaration) => declaration.getName() === 'diagram');
  const typed = declarations.some((declaration) => {
    const annotation = declaration.getTypeNode();
    if (!annotation || !Node.isTypeReference(annotation)) {
      return false;
    }
    const name = annotation.getTypeName();
    if (Node.isIdentifier(name)) {
      return named.some((binding) => resolvesTo(name, binding));
    }
    if (Node.isQualifiedName(name) && name.getRight().getText() === 'DiagramDefinition') {
      const receiver = name.getLeft();
      if (!Node.isIdentifier(receiver)) {
        return false;
      }
      return namespaces.some((binding) =>
        receiver
          .getSymbol()
          ?.getDeclarations()
          .some((origin) =>
            binding
              .getSymbol()
              ?.getDeclarations()
              .some((candidate) => origin.compilerNode === candidate.compilerNode)
          )
      );
    }
    return false;
  });
  return typed
    ? []
    : [
        diagnostic(
          source,
          root,
          source,
          'UNTYPED_DIAGRAM_DEFINITION',
          'Export const diagram with an explicit DiagramDefinition type imported from the actual diagram-api/types contract; repository TypeScript checks must also pass.'
        ),
      ];
}

export function lintSourceText(filename: string, text: string, root = process.cwd()): Diagnostic[] {
  const project = createProject();
  const source = project.createSourceFile(path.resolve(root, filename), text);
  return lintSource(source, root);
}

function lintSource(source: SourceFile, root: string): Diagnostic[] {
  const filename = path.basename(source.getFilePath());
  const diagnostics: Diagnostic[] = [];
  if (/(?:Db|db)\.[jt]s$/.test(filename)) {
    diagnostics.push(...moduleStateDiagnostics(source, root));
  }
  if (/(?:[Rr]enderer|[Ss]tyles)\.[jt]s$/.test(filename)) {
    diagnostics.push(...colorDiagnostics(source, root));
  }
  if (/[Rr]enderer\.[jt]s$/.test(filename)) {
    diagnostics.push(...globalQueryDiagnostics(source, root));
  }
  if (filename.endsWith('.chevrotain.ts')) {
    diagnostics.push(...parserHelperDiagnostics(source, root));
  }
  if (/[Dd]iagram\.ts$/.test(filename)) {
    diagnostics.push(...diagramDefinitionDiagnostics(source, root));
  }
  return diagnostics;
}

export async function lintDiagram(options: GateOptions & { name?: string }) {
  return executeGate('diagram-ast', options, async (report) => {
    let name = options.name;
    if (!name && options.manifest) {
      const manifest = await jsonFile<{ diagramId?: string }>(
        withinRoot(options.root, options.manifest)
      );
      name = manifest.diagramId;
    }
    if (!name || !/^[a-z][\d_a-z-]{0,47}$/.test(name)) {
      throw new Error('Supply --name or a manifest with a valid diagramId.');
    }
    const files = await walkFiles(options.root, `packages/mermaid/src/diagrams/${name}`);
    const project = createProject();
    let checked = 0;
    for (const filename of files) {
      if (/\.jison$/i.test(filename)) {
        report.diagnostics.push({
          code: 'LEGACY_JISON',
          message: 'New diagram parsers must use the local Chevrotain path.',
          file: filename,
        });
      }
      if (/\.[jt]s$/.test(filename) && !/\.(test|spec)\.[jt]s$/.test(filename)) {
        const source = project.addSourceFileAtPath(path.join(options.root, filename));
        report.diagnostics.push(...lintSource(source, options.root));
        checked += 1;
      }
    }
    if (checked === 0) {
      throw new Error('The diagram directory has no TypeScript or JavaScript source to inspect.');
    }
    report.measurements = {
      diagramId: name,
      checkedFiles: checked,
      scope: 'structural anti-patterns; not a whole-program soundness proof',
    };
  });
}

if (isMain(import.meta.url)) {
  const args: Record<string, string | boolean | undefined> = argumentsFor({
    name: { type: 'string' },
  });
  printReport(
    await lintDiagram({
      ...optionsFrom(args),
      name: typeof args.name === 'string' ? args.name : undefined,
    })
  );
}
