import type * as babel from '@babel/core';
import _templateBuilder from '@babel/template';
import { defaultExportBindings, isAtom } from './utils.js';
import type { PluginOptions } from './utils.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const templateBuilder = (_templateBuilder as any).default || _templateBuilder;

// Binding name -> debugLabel for atoms made from `export default atom()`
const debugLabelsKey = 'jotaiDefaultExportDebugLabels';

// Names the generated binding must never take:
// - the CommonJS module wrapper's parameters. Babel's CommonJS transform
//   renames user bindings with these names, but not the binding made here,
//   so `const module = atom(0)` would clash with the wrapper.
// - globals used by code other plugins add (`globalThis.jotaiAtomCache`,
//   `new Map()`) and names strict mode code can't bind. Babel's own list of
//   known globals covers these too, but it depends on the Babel version.
const reservedNames = new Set([
  'exports',
  'require',
  'module',
  '__filename',
  '__dirname',
  'globalThis',
  'Map',
  'eval',
  'arguments',
]);

// Declarators that already got a debugLabel. To add the label after
// `if (x) var a = atom(0)`, Babel wraps the declaration in a block and then
// visits the declarator again.
const labeledDeclarators = new WeakSet<babel.types.VariableDeclarator>();

export default function debugLabelPlugin(
  { types: t }: typeof babel,
  options?: PluginOptions,
): babel.PluginObj {
  return {
    visitor: {
      ExportDefaultDeclaration(nodePath, state) {
        const { node } = nodePath;
        if (
          t.isCallExpression(node.declaration) &&
          isAtom(t, node.declaration.callee, options?.customAtomNames, nodePath)
        ) {
          const filename = (state.filename || 'unknown').replace(/\.\w+$/, '');

          // Windows paths use backslashes
          let displayName = filename.split(/[\\/]/).pop()!;

          // ./{module name}/index.js
          if (displayName === 'index') {
            displayName =
              filename.slice(0, -'/index'.length).split(/[\\/]/).pop() ||
              'unknown';
          }
          // The file name may not be a valid or free binding name
          // (`user-atoms.js`, `class.js`, `atom.js`, `console.js`).
          const { scope } = nodePath;
          let atomIdentifier = t.identifier(t.toIdentifier(displayName));
          if (
            reservedNames.has(atomIdentifier.name) ||
            scope.hasBinding(atomIdentifier.name) ||
            scope.hasGlobal(atomIdentifier.name) ||
            scope.hasReference(atomIdentifier.name)
          ) {
            atomIdentifier = scope.generateUidIdentifier(atomIdentifier.name);
          }
          // A Map, so names like `constructor` don't read Object.prototype
          let debugLabels: Map<string, string> | undefined =
            state.get(debugLabelsKey);
          if (!debugLabels) {
            debugLabels = new Map();
            state.set(debugLabelsKey, debugLabels);
          }
          debugLabels.set(atomIdentifier.name, displayName);
          defaultExportBindings.set(state.file, atomIdentifier.name);
          // Relies on visiting the variable declaration to add the debugLabel
          const buildExport = templateBuilder(`
          const %%atomIdentifier%% = %%atom%%;
          export default %%atomIdentifier%%
          `);
          const ast = buildExport({
            atomIdentifier,
            atom: node.declaration,
          });
          nodePath.replaceWithMultiple(ast as babel.Node[]);
        }
      },
      VariableDeclarator(path, state) {
        if (
          t.isIdentifier(path.node.id) &&
          t.isCallExpression(path.node.init) &&
          isAtom(t, path.node.init.callee, options?.customAtomNames, path) &&
          // No statement can follow a declaration in a loop head like
          // `for (let a = atom(0); ; )`
          !(
            path.parentPath.parentPath?.isFor() &&
            path.parentPath.key !== 'body'
          ) &&
          !labeledDeclarators.has(path.node)
        ) {
          labeledDeclarators.add(path.node);
          const debugLabels: Map<string, string> | undefined =
            state.get(debugLabelsKey);
          path.parentPath.insertAfter(
            t.expressionStatement(
              t.assignmentExpression(
                '=',
                t.memberExpression(
                  t.identifier(path.node.id.name),
                  t.identifier('debugLabel'),
                ),
                t.stringLiteral(
                  (path.scope.block.type === 'Program' &&
                    debugLabels?.get(path.node.id.name)) ||
                    path.node.id.name,
                ),
              ),
            ),
          );
        }
      },
    },
  };
}
