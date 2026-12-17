// What came back from HANA, against this repository (book chapter 24).
//
//   node test/hana-compare.mjs <out> [<in>]
//
// <out> is the folder `osd hana extract --out <out>` wrote; <in> is what went
// onto the system: the folder the abapGit zip was unpacked into (default: this
// repository's src/, which lacks the SEGW classes the zip tool generates).
// Offline: it reads the two folders, nothing else, and opens no connection.
// For every file the extract wrote it finds the repository's file of the same
// name (abapGit names are unique across folders) and sorts the pair into:
//
//   same        byte for byte
//   blanks      the same once trailing blanks are cut from every line (the
//               system stores source lines without them)
//   baseinfo    a CDS source the same once the /*+[internal] ...*/ block the
//               system appends on activation is cut
//   layout      XML the same once a byte order mark and the whitespace
//               between tags are dropped
//   xml         XML that still differs: the system's own values (a text's
//               stored length, an internal type, an origin it adds) or a part
//               the extract does not write; the first differing tag is printed
//   differs     a source (ABAP, CDS) that differs otherwise; first line printed
//   extra       written by the extract, not in <in> (an object the system
//               generated, such as a CDS view's SQL view)
//
// and, for every object the extract wrote, lists the files of that object in
// <in> it did not write ("missing"), such as a test-class include the
// system does not have. An object of <in> the extract did not write at all
// (the package's own package.devc.xml, an object left out of the import) is
// not listed: the extract's report says which objects were in scope. Exit 0
// when no source "differs", 1 otherwise, 2 on usage or a file name found twice.
import {existsSync, readdirSync, readFileSync, statSync} from "node:fs";
import {basename, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const repo = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const out = process.argv[2];
const input = process.argv[3] ?? join(repo, "src");
const isDir = (d) => existsSync(d) && statSync(d).isDirectory();
if (!out || !isDir(join(out, "src")) || !isDir(input)) {
  console.error("usage: node test/hana-compare.mjs <out> [<in>]   (the folder osd hana extract wrote; what was imported)");
  process.exit(2);
}

function files(dir) {
  const all = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) all.push(...files(p));
    else all.push(p);
  }
  return all;
}

// abapGit file names: <object>.<type>[.<part>].<ext>; package.devc.xml is the package.
const objectOf = (name) => name.split(".").slice(0, 2).join(".");
// Files of this repository that are not abapGit's (L2 rules and traces, L3
// settings) are left out. A name found twice is refused: it could be compared
// against the wrong file.
const byName = (list) => {
  const m = new Map();
  for (const p of list) {
    if (m.has(basename(p))) { console.error(`hana-compare: ${basename(p)} twice: ${m.get(basename(p))} and ${p}`); process.exit(2); }
    m.set(basename(p), p);
  }
  return m;
};
const ours = byName(files(input).filter((p) => !/\.(json|ya?ml)$/.test(p)));

const cutBlanks = (s) => s.split("\n").map((l) => l.replace(/[ \t]+$/, "")).join("\n");
const cutBaseinfo = (s) => s.replace(/\n?\/\*\+\[internal\][\s\S]*?\*\/\s*$/, "\n");
const xmlLayout = (s) => s.replace(/^\uFEFF/, "").replace(/>\s+</g, "><").trim();
const firstDiff = (a, b) => {
  const x = a.split("\n"), y = b.split("\n");
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if (x[i] !== y[i]) return `line ${i + 1}: ${JSON.stringify(x[i] ?? "<none>")} -> ${JSON.stringify(y[i] ?? "<none>")}`;
  return "";
};

const rows = {same: [], blanks: [], baseinfo: [], layout: [], xml: [], differs: [], extra: [], missing: []};
const written = new Set(byName(files(join(out, "src"))).keys());
for (const p of files(join(out, "src"))) {
  const name = basename(p);
  const mine = ours.get(name);
  if (!mine) { rows.extra.push(name); continue; }
  const a = readFileSync(mine, "utf8"), b = readFileSync(p, "utf8");
  if (a === b) rows.same.push(name);
  else if (cutBlanks(a) === cutBlanks(b)) rows.blanks.push(name);
  else if (name.endsWith(".asddls") && cutBlanks(a).trimEnd() === cutBlanks(cutBaseinfo(b)).trimEnd()) rows.baseinfo.push(name);
  else if (name.endsWith(".xml") && xmlLayout(a) === xmlLayout(b)) rows.layout.push(name);
  else if (name.endsWith(".xml")) rows.xml.push(`${name}  ${firstDiff(xmlLayout(a).replace(/></g, ">\n<"), xmlLayout(b).replace(/></g, ">\n<"))}`);
  else rows.differs.push(`${name}  ${firstDiff(a, b)}`);
}
const objects = new Set([...written].map(objectOf));
for (const [name] of ours) if (objects.has(objectOf(name)) && !written.has(name)) rows.missing.push(name);

const sources = (list) => list.filter((n) => !n.endsWith(".xml")).length;
console.log(`hana-compare: ${resolve(out)} against ${resolve(input)}`);
console.log(`  written ${written.size} files of ${objects.size} objects; sources: ${sources(rows.same)} same, ${sources(rows.blanks)} trailing blanks, ${rows.baseinfo.length} CDS baseinfo`);
for (const [k, list] of Object.entries(rows)) {
  if (!list.length) continue;
  console.log(`  ${k.padEnd(8)} ${list.length}`);
  if (k !== "same") for (const n of list) console.log(`    ${n}`);
}
process.exit(rows.differs.length ? 1 : 0);
