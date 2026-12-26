/* Snapshot tests: runs every examples/*.fw and compares stdout, stderr and the rendered app
 * with test/expected/<name>.txt.  `node test/run.js --update` rewrites the snapshots. */
"use strict";
const fs = require("fs");
const path = require("path");
const Flywheel = require("../flywheel.js");

const root = path.join(__dirname, "..");
const exDir = path.join(root, "examples"), expDir = path.join(__dirname, "expected");
const update = process.argv.includes("--update");
fs.mkdirSync(expDir, { recursive: true });

function capture(file) {
  const lines = [];
  const code = fs.readFileSync(path.join(exDir, file), "utf8");
  const r = Flywheel.run(code, { name: file, print: s => lines.push(s), error: s => lines.push("! " + s), maxSteps: 5e7 });
  lines.push(`-- exit ${r.status}`);
  if (r.value instanceof Flywheel.FwElement) lines.push("-- app", r.interp.render(r.value));
  else if (r.html != null) lines.push("-- html", r.html);
  else if (r.text != null) lines.push("-- text", r.text);
  return lines.join("\n") + "\n";
}

let failed = 0, n = 0;
for (const file of fs.readdirSync(exDir).filter(f => f.endsWith(".fw")).sort()) {
  n++;
  const got = capture(file), snap = path.join(expDir, file.replace(/\.fw$/, ".txt"));
  if (update || !fs.existsSync(snap)) { fs.writeFileSync(snap, got); console.log(`wrote ${path.relative(root, snap)}`); continue; }
  const want = fs.readFileSync(snap, "utf8");
  if (got === want) console.log(`ok   ${file}`);
  else {
    failed++;
    console.log(`FAIL ${file}`);
    const a = want.split("\n"), b = got.split("\n");
    const i = a.findIndex((l, k) => l !== b[k]);
    console.log(`  first difference at line ${i + 1}:\n  - ${a[i]}\n  + ${b[i]}`);
  }
}
// Tracebacks: the failing range of every frame, as the compiler prints it.
{
  n++;
  const lines = [];
  const code = "function divide(int a, int b) returns int\n    return a // b\nend\nprint divide(1, 0)\n";
  const r = Flywheel.run(code, { name: "trace.fw", print: () => {}, error: s => lines.push(s) });
  const want = "Flywheel runtime error: NumericError: division by zero\n  at trace.fw:2:14 in divide\n" +
    "    2 | return a // b\n      |        ~~^^~~\n  at trace.fw:4:7 in <module>\n    4 | print divide(1, 0)\n" +
    "      |       ^^^^^^^^^^^^\n  learn more: https://flywheel.polymorphia.dev/#/errors/division-by-zero";
  if (r.status === 1 && lines.join("\n") === want) console.log("ok   traceback");
  else { failed++; console.log(`FAIL traceback\n${lines.join("\n")}`); }
}
// Every uncaught error links to a page about it: Flywheel's, or the `docs` of its own type.
{
  const pages = "https://flywheel.polymorphia.dev/#/errors/";
  const failing = 'error Failed(int code) docs "https://example.com/failed"\n';
  for (const [code, link] of [
    [failing + 'throw Failed(3) with "boom"\n', "https://example.com/failed"],
    [failing + "try\n    throw Failed(3)\ncatch Failed e\n    print e.code, e.docs\nend\nstring docs = \"a name\"\nprint docs\nthrow Failed(4)\n", "https://example.com/failed"],
    ["error Plain\nthrow Plain\n", pages + "uncaught-error"],
    ['throw "Named" with "integer division by zero"\n', pages + "uncaught-error"],
    ['throw ValueError("something of my own")\n', pages + "value-error"],
    ["function f(int n) returns int\n    return f(n + 1) + 1\nend\nprint f(1)\n", pages + "stack-overflow"],
    ["int i = 0\nwhile true do\n    i += 1\nend\n", pages + "time-limit"],
    ["int x = \n", pages + "expected-expression"],
    ["error Failed docs 5\n", pages + "error-docs"],
    ['error Failed(string docs) docs "x"\n', pages + "error-docs"],
  ]) {
    n++;
    const lines = [];
    const r = Flywheel.run(code, { name: "docs.fw", print: () => {}, error: s => lines.push(s), maxSteps: 1e6 });
    if (r.status === 1 && lines.join("\n").endsWith("\n  learn more: " + link)) continue;
    failed++;
    console.log(`FAIL link to ${link}\n${lines.join("\n")}`);
  }
}
console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
