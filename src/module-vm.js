// Loaded on demand. Guest source is never evaluated by the browser's JS engine.
import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';

let runtime;
export async function loadRuntime() {
  runtime ??= newQuickJSWASMModuleFromVariant(variant);
  return runtime;
}

// No module loader, host functions or I/O. Each position gets a fresh realm,
// so even mutable module globals cannot affect the next move or replay.
export function compute(engine, source, previous, move) {
  const vm = engine.newContext();
  const deadline = performance.now() + 60;
  vm.runtime.setMemoryLimit(3 * 1024 * 1024);
  vm.runtime.setMaxStackSize(128 * 1024);
  vm.runtime.setInterruptHandler(() => performance.now() > deadline);
  function evaluate(code, type) {
    const result = vm.evalCode(code, type === 'module' ? 'game.js' : 'adapter.js', { type });
    if (result.error) {
      result.error.dispose();
      throw Error(
        performance.now() >= deadline
          ? 'Game exceeded its time limit.'
          : 'Game module failed. Check the API and syntax.',
      );
    }
    return result.value;
  }
  try {
    const ns = evaluate(source, 'module');
    try {
      vm.setProp(vm.global, '__game', ns);
    } finally {
      ns.dispose();
    }
    // Supply only data. Never send the match record, station or radio keys.
    const input = JSON.stringify([previous, move]);
    const value = evaluate(
      `(()=>{
      const g=__game.default;
      const [prev,move]=JSON.parse(${JSON.stringify(input)});
      const state=prev===null?g.createState():g.applyMove(prev,move);
      const result=g.getResult(state);
      const moves=result===null?g.legalMoves(state):[];
      const bot=moves.length?(g.botMove?.(state)??moves[0]):null;
      return JSON.stringify({
        meta:[g.id,g.name,g.version,g.description,g.instructions,g.maxTurns],
        state,result,moves,bot,view:g.render(state),
        labels:moves.map(m=>g.describeMove?.(m)??String(m))
      });
    })()`,
      'global',
    );
    try {
      if (vm.typeof(value) !== 'string') throw Error('Invalid game response.');
      const json = vm.getString(value);
      if (json.length > 16384) throw Error('Game response is too large.');
      return JSON.parse(json);
    } finally {
      value.dispose();
    }
  } finally {
    vm.dispose();
  }
}
