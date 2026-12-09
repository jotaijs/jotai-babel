import { parseSync, transformSync } from '@babel/core';
import { expect, it } from 'vitest';
import plugin from 'jotai-babel/plugin-debug-label';

const transform = (
  code: string,
  filename?: string,
  customAtomNames?: string[],
) =>
  transformSync(code, {
    babelrc: false,
    configFile: false,
    filename,
    plugins: [[plugin, { customAtomNames }]],
  })?.code;

it('Should add a debugLabel to an atom', () => {
  expect(
    transform(`import { atom } from 'jotai';
const countAtom = atom(0);`),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const countAtom = atom(0);
    countAtom.debugLabel = "countAtom";"
  `);
});

it('Should handle a atom from a default export', () => {
  expect(
    transform(`import * as jotai from 'jotai';
const countAtom = jotai.atom(0);`),
  ).toMatchInlineSnapshot(`
    "import * as jotai from 'jotai';
    const countAtom = jotai.atom(0);
    countAtom.debugLabel = "countAtom";"
  `);
});

it('Should handle a atom being exported', () => {
  expect(
    transform(`import { atom } from 'jotai';
export const countAtom = atom(0);`),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    export const countAtom = atom(0);
    countAtom.debugLabel = "countAtom";"
  `);
});

it('Should handle a default exported atom', () => {
  expect(
    transform(
      `import { atom } from 'jotai';
export default atom(0);`,
      'countAtom.ts',
    ),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const countAtom = atom(0);
    countAtom.debugLabel = "countAtom";
    export default countAtom;"
  `);
});

it('Should handle a default exported atom in a barrel file', () => {
  expect(
    transform(
      `import { atom } from 'jotai';
export default atom(0);`,
      'atoms/index.ts',
    ),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const atoms = atom(0);
    atoms.debugLabel = "atoms";
    export default atoms;"
  `);
});

it('Should handle a default exported atom with a Windows path', () => {
  const code = `import { atom } from 'jotai';
export default atom(0);`;
  expect(transform(code, 'C:\\project\\src\\countAtom.ts'))
    .toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const countAtom = atom(0);
    countAtom.debugLabel = "countAtom";
    export default countAtom;"
  `);
  expect(transform(code, 'C:\\project\\src\\atoms\\index.ts'))
    .toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const atoms = atom(0);
    atoms.debugLabel = "atoms";
    export default atoms;"
  `);
});

it('Should use a valid identifier for a default exported atom', () => {
  const code = `import { atom } from 'jotai';
export default atom(0);`;
  expect(transform(code, 'src/user-atoms.ts')).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const userAtoms = atom(0);
    userAtoms.debugLabel = "user-atoms";
    export default userAtoms;"
  `);
  expect(transform(code, 'src/user-atoms/index.ts')).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const userAtoms = atom(0);
    userAtoms.debugLabel = "user-atoms";
    export default userAtoms;"
  `);
  expect(transform(code, 'src/2fa.ts')).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const fa = atom(0);
    fa.debugLabel = "2fa";
    export default fa;"
  `);
  expect(transform(code, 'src/class.ts')).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const _class = atom(0);
    _class.debugLabel = "class";
    export default _class;"
  `);
});

it('Should not reuse an existing binding for a default exported atom', () => {
  expect(
    transform(
      `import { atom } from 'jotai';
export default atom(0);`,
      'src/atom.ts',
    ),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const _atom = atom(0);
    _atom.debugLabel = "atom";
    export default _atom;"
  `);
  expect(
    transform(
      `import { atom } from 'jotai';
const count = 1;
export default atom(count);`,
      'src/count.ts',
    ),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const count = 1;
    const _count = atom(count);
    _count.debugLabel = "count";
    export default _count;"
  `);
  expect(
    transform(
      `import { atom } from 'jotai';
export default atom(0);
console.log('loaded');`,
      'src/console.ts',
    ),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const _console = atom(0);
    _console.debugLabel = "console";
    export default _console;
    console.log('loaded');"
  `);
});

it('Should not bind eval or arguments for a default exported atom', () => {
  const code = `import { atom } from 'jotai';
export default atom(0);`;
  const evalOutput = transform(code, 'src/eval.ts');
  expect(evalOutput).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const _eval = atom(0);
    _eval.debugLabel = "eval";
    export default _eval;"
  `);
  const argumentsOutput = transform(code, 'src/arguments.ts');
  expect(argumentsOutput).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const _arguments = atom(0);
    _arguments.debugLabel = "arguments";
    export default _arguments;"
  `);
  // Modules are strict mode code, where eval and arguments can't be bound
  for (const output of [evalOutput, argumentsOutput]) {
    expect(() =>
      parseSync(output!, {
        babelrc: false,
        configFile: false,
        sourceType: 'module',
      }),
    ).not.toThrow();
  }
});

it('Should not clash with the CommonJS module wrapper for a default exported atom', () => {
  const wrapperNames = [
    'exports',
    'require',
    'module',
    '__filename',
    '__dirname',
  ];
  for (const name of wrapperNames) {
    const output = transformSync(
      `import { atom } from 'jotai';
export default atom(0);`,
      {
        babelrc: false,
        configFile: false,
        filename: `src/${name}.ts`,
        plugins: [plugin],
        presets: [
          [
            '@babel/preset-env',
            { modules: 'commonjs', targets: { node: 'current' } },
          ],
        ],
      },
    )!.code!;
    const module = { exports: {} as Record<string, unknown> };
    const require = () => ({ atom: (init: unknown) => ({ init }) });
    new Function(...wrapperNames, output)(
      module.exports,
      require,
      module,
      `src/${name}.ts`,
      'src',
    );
    expect(module.exports.default).toEqual({ init: 0, debugLabel: name });
  }
});

it('Should not read inherited names as a default export label', () => {
  expect(
    transform(
      `import { atom } from 'jotai';
export default atom(0);
export const constructor = atom(1);
export const toString = atom(2);`,
      'src/user-atoms.ts',
    ),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    const userAtoms = atom(0);
    userAtoms.debugLabel = "user-atoms";
    export default userAtoms;
    export const constructor = atom(1);
    constructor.debugLabel = "constructor";
    export const toString = atom(2);
    toString.debugLabel = "toString";"
  `);
});

it('Should handle all types of exports', () => {
  expect(
    transform(
      `import { atom } from 'jotai';
      export const countAtom = atom(0);
      export default atom(0);
    `,
      'atoms/index.ts',
    ),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    export const countAtom = atom(0);
    countAtom.debugLabel = "countAtom";
    const atoms = atom(0);
    atoms.debugLabel = "atoms";
    export default atoms;"
  `);
});

it('Should handle all atom types', () => {
  expect(
    transform(
      `
      import { atom, atomFamily } from 'jotai';
      import { atomWithDefault, atomWithObservable, atomWithReducer, atomWithReset, atomWithStorage, freezeAtom, loadable, selectAtom, splitAtom, unwrap } from 'jotai/utils';
      import { atomWithSubscription, atomWithStore } from 'jotai-redux';
      import { atomWithHash, atomWithLocation } from 'jotai-location';
      import { focusAtom } from 'jotai-optics';
      import { atomWithValidate, validateAtoms } from 'jotai-form';
      import { atomWithCache } from 'jotai-cache';
      import { atomWithRecoilValue } from 'jotai-recoil';
      export const countAtom = atom(0);
      const myFamily = atomFamily((param) => atom(param));
      const countAtomWithDefault = atomWithDefault((get) => get(countAtom) * 2);
      const observableAtom = atomWithObservable(() => {});
      const reducerAtom = atomWithReducer(0, () => {});
      const resetAtom = atomWithReset(0);
      const storageAtom = atomWithStorage('count', 1);
      const freezedAtom = freezeAtom(atom({ count: 0 }));
      const loadedAtom = loadable(countAtom);
      const selectedValueAtom = selectAtom(atom({ a: 0, b: 'othervalue' }), (v) => v.a);
      const splittedAtom = splitAtom(atom([]));

      const unwrappedAtom = unwrap(asyncArrayAtom, () => []);

      const someatomWithSubscription = atomWithSubscription(() => {});

      const someAtomWithStore = atomWithStore(() => {});

      const someAtomWithHash = atomWithHash('', '');
      
      const someAtomWithLocation = atomWithLocation();

      const someFocusAtom = focusAtom(someAtom, () => {});

      const someAtomWithValidate = atomWithValidate('', {});

      const someValidateAtoms = validateAtoms({}, () => {});

      const someAtomWithCache = atomWithCache(async () => {});

      const someAtomWithRecoilValue = atomWithRecoilValue({});
      
    `,
      'atoms/index.ts',
    ),
  ).toMatchInlineSnapshot(`
    "import { atom, atomFamily } from 'jotai';
    import { atomWithDefault, atomWithObservable, atomWithReducer, atomWithReset, atomWithStorage, freezeAtom, loadable, selectAtom, splitAtom, unwrap } from 'jotai/utils';
    import { atomWithSubscription, atomWithStore } from 'jotai-redux';
    import { atomWithHash, atomWithLocation } from 'jotai-location';
    import { focusAtom } from 'jotai-optics';
    import { atomWithValidate, validateAtoms } from 'jotai-form';
    import { atomWithCache } from 'jotai-cache';
    import { atomWithRecoilValue } from 'jotai-recoil';
    export const countAtom = atom(0);
    countAtom.debugLabel = "countAtom";
    const myFamily = atomFamily(param => atom(param));
    myFamily.debugLabel = "myFamily";
    const countAtomWithDefault = atomWithDefault(get => get(countAtom) * 2);
    countAtomWithDefault.debugLabel = "countAtomWithDefault";
    const observableAtom = atomWithObservable(() => {});
    observableAtom.debugLabel = "observableAtom";
    const reducerAtom = atomWithReducer(0, () => {});
    reducerAtom.debugLabel = "reducerAtom";
    const resetAtom = atomWithReset(0);
    resetAtom.debugLabel = "resetAtom";
    const storageAtom = atomWithStorage('count', 1);
    storageAtom.debugLabel = "storageAtom";
    const freezedAtom = freezeAtom(atom({
      count: 0
    }));
    freezedAtom.debugLabel = "freezedAtom";
    const loadedAtom = loadable(countAtom);
    loadedAtom.debugLabel = "loadedAtom";
    const selectedValueAtom = selectAtom(atom({
      a: 0,
      b: 'othervalue'
    }), v => v.a);
    selectedValueAtom.debugLabel = "selectedValueAtom";
    const splittedAtom = splitAtom(atom([]));
    splittedAtom.debugLabel = "splittedAtom";
    const unwrappedAtom = unwrap(asyncArrayAtom, () => []);
    unwrappedAtom.debugLabel = "unwrappedAtom";
    const someatomWithSubscription = atomWithSubscription(() => {});
    someatomWithSubscription.debugLabel = "someatomWithSubscription";
    const someAtomWithStore = atomWithStore(() => {});
    someAtomWithStore.debugLabel = "someAtomWithStore";
    const someAtomWithHash = atomWithHash('', '');
    someAtomWithHash.debugLabel = "someAtomWithHash";
    const someAtomWithLocation = atomWithLocation();
    someAtomWithLocation.debugLabel = "someAtomWithLocation";
    const someFocusAtom = focusAtom(someAtom, () => {});
    someFocusAtom.debugLabel = "someFocusAtom";
    const someAtomWithValidate = atomWithValidate('', {});
    someAtomWithValidate.debugLabel = "someAtomWithValidate";
    const someValidateAtoms = validateAtoms({}, () => {});
    someValidateAtoms.debugLabel = "someValidateAtoms";
    const someAtomWithCache = atomWithCache(async () => {});
    someAtomWithCache.debugLabel = "someAtomWithCache";
    const someAtomWithRecoilValue = atomWithRecoilValue({});
    someAtomWithRecoilValue.debugLabel = "someAtomWithRecoilValue";"
  `);
});

it('Handles custom atom names a debugLabel to an atom', () => {
  expect(
    transform(`const mySpecialThing = myCustomAtom(0);`, undefined, [
      'myCustomAtom',
    ]),
  ).toMatchInlineSnapshot(`
    "const mySpecialThing = myCustomAtom(0);
    mySpecialThing.debugLabel = "mySpecialThing";"
  `);
});

it('Should not transform atom-like functions not imported from jotai', () => {
  expect(
    transform(`import { unwrap } from 'some-other-lib';
const result = unwrap(something);`),
  ).toMatchInlineSnapshot(`
    "import { unwrap } from 'some-other-lib';
    const result = unwrap(something);"
  `);
});

it('Should not transform atom-like namespace calls not imported from jotai', () => {
  expect(
    transform(`import * as foo from 'some-other-lib';
const result = foo.atom(0);`),
  ).toMatchInlineSnapshot(`
    "import * as foo from 'some-other-lib';
    const result = foo.atom(0);"
  `);
});

it('Should not transform shadowed jotai named imports', () => {
  expect(
    transform(`import { atom } from 'jotai';
function create(atom) {
  const value = atom(0);
  return value;
}`),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    function create(atom) {
      const value = atom(0);
      return value;
    }"
  `);
});

it('Should not transform shadowed jotai namespace imports', () => {
  expect(
    transform(`import * as jotai from 'jotai';
function create(jotai) {
  const value = jotai.atom(0);
  return value;
}`),
  ).toMatchInlineSnapshot(`
    "import * as jotai from 'jotai';
    function create(jotai) {
      const value = jotai.atom(0);
      return value;
    }"
  `);
});

it('Should transform aliased jotai atom imports', () => {
  expect(
    transform(`import { atom as jotaiAtom } from 'jotai';
const countAtom = jotaiAtom(0);`),
  ).toMatchInlineSnapshot(`
    "import { atom as jotaiAtom } from 'jotai';
    const countAtom = jotaiAtom(0);
    countAtom.debugLabel = "countAtom";"
  `);
});

it('Should not transform non-atom jotai imports aliased to atom-like names', () => {
  expect(
    transform(`import { useAtom as atom } from 'jotai';
const result = atom(someAtom);`),
  ).toMatchInlineSnapshot(`
    "import { useAtom as atom } from 'jotai';
    const result = atom(someAtom);"
  `);
});

it('Should not crash on an atom in a for loop head', () => {
  expect(
    transform(`import { atom } from 'jotai';
for (let a = atom(0), i = 0; i < 3; i++) {}`),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    for (let a = atom(0), i = 0; i < 3; i++) {}"
  `);
});

it('Should add one debugLabel to an atom in a statement without a block', () => {
  expect(
    transform(`import { atom } from 'jotai';
if (x) var a = atom(0);
else var b = atom(1);
for (;;) var c = atom(2);`),
  ).toMatchInlineSnapshot(`
    "import { atom } from 'jotai';
    if (x) {
      var a = atom(0);
      a.debugLabel = "a";
    } else {
      var b = atom(1);
      b.debugLabel = "b";
    }
    for (;;) {
      var c = atom(2);
      c.debugLabel = "c";
    }"
  `);
});
