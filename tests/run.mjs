// tests/run.mjs — node 测试执行器
import { allTests } from './assertions.mjs';
const results = await allTests();
let fail = 0;
for (const r of results) {
  console.log((r.pass ? '✅' : '❌') + ' ' + r.name + (r.err ? ' — ' + r.err : ''));
  if (!r.pass) fail++;
}
console.log(`\n${results.length - fail}/${results.length} passed`);
process.exit(fail ? 1 : 0);
