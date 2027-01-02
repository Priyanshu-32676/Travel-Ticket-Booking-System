import { build } from 'esbuild';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
export async function receiptModule(entry) {
  const result = await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'cjs',
    plugins:[{name:'deno-npm',setup(build) {
      build.onResolve({filter:/^npm:/}, args => {
        const name = args.path.slice(4).replace(/@[^@]+$/,'');
        return {path:name,external:true};
      });
    }}]});
  const module = {exports:{}};
  new Function('require','module','exports','Deno',result.outputFiles[0].text)(require,module,module.exports,{env:{get:() => undefined}});
  return module.exports;
}
