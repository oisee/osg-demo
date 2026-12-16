# Preface

This book walks a small ABAP application from its first class to background
jobs, generated code and a lifted legacy routine, on a local ABAP system that
runs inside VS Code: open-steamgate. No SAP system and no ADT connection are
needed. Every chapter says what to do, what you should see, and where the
local system differs from a real one.

## The fleet

All chapters share one small domain: six airships, twenty voyages and three
statuses.

| Table | Rows | Key | What it holds |
|---|---|---|---|
| `ZOSD_FLEET_SHIP` | 6 | `SHIP_ID` | name, status, steam in percent, home port |
| `ZOSD_FLEET_VOY` | 20 | `VOYAGE_ID` | ship, ports, dates, passengers, fuel, distance |
| `ZOSD_FLEET_STAT` | 3 | `STATUS` | `A` Aloft, `D` Docked, `M` Maintenance |

Chapter 21 adds a RAP voyage object with tables of its own (`ZOSD_FLEET_VOYAGE`,
`ZOSD_FLEET_STOP` and their draft tables): three voyages and six stops.

`S006 Old Boiler` has no voyages, which several chapters use on purpose. The
[fleet contract](../docs/fleet-contract.md) fixes names and shapes.

## This edition

The book is written for the open-steamgate VS Code extension **0.7.3140 or
later** (book v0.6). Its workbench pictures were retaken with the verified
VSIX from `vscode-stable-v0.7.3140`.
<!-- shot: phase 2: not yet true; the workbench pictures are still from the previous baseline until they are retaken with this VSIX -->

Where a chapter works in an
open-steamgate checkout (chapters 7 and 14, the command lines elsewhere, the
checks of appendix A), use the tag **`vscode-stable-v0.7.3140` or later**. Where the
extension does not yet do what a step needs, the step says so.

## Before you start

1. Install the **open-steamgate** extension (`oisee.open-steamgate`,
   stable channel): search for it in the Extensions view, or take the `.vsix`
   from the latest
   [`vscode-stable-v*` release](https://github.com/oisee/open-steamgate/releases)
   (0.7.3140 or later) and
   run **Extensions: Install from VSIX...**.
2. Clone [oisee/osg-demo](https://github.com/oisee/osg-demo) and open the
   clone as a VS Code folder.
3. Run **osd: Start (build + run this system)**. The bundled system starts,
   and this folder is layered on top as a pack in package `$ZOSD_DEMO`: its
   classes, tables, seed rows and app. It shows up under **Workspace layers**
   in the Testing view.

To add this folder to a multi-folder workspace, add it before you start. The
editable ABAP is in `src/`; activating an object loads it into the running
system.

From an open-steamgate checkout the same pack runs in a terminal:
`OSD_PACKS=/path/to/osg-demo STG_PORT=8099 npm start`. The URLs in this book
use port 8099.

## Keys

The extension uses ADT's keys: **F9** runs a class (its classrun), **F8** runs
a report or previews a table or CDS view, **Ctrl+F2** checks, **Ctrl+F3**
activates, **Ctrl+Shift+F10** runs the ABAP Unit tests of the class or test include you
are in, **Ctrl+Shift+B** toggles a breakpoint. F9 and F8 act as debugger keys
only while execution is paused at a line. F8, F9 and the editor's ▷ never run
ABAP Unit; tests run with Ctrl+Shift+F10, the beaker button in the editor's
title bar, or Testing. The title bar also has a check mark for Check and a
match for Activate.

## How the book is organised

| Part | Chapters | What you do |
|---|---|---|
| Basics | 1 Hello, 2 Debug, tests and dumps | a class, its test, the debugger, a dump, a classic ALV |
| Services and apps | 3 OData, 4 Fiori, 5 CDS, 6 AMDP | the fleet as a service, an app, a cube, SQLScript |
| Out of the sandbox | 7 Take it to a system | an abapGit zip with what may travel |
| Operations | 8 Business log, 9 Background jobs | BAL logs, a job, a job chain, a doctor |
| Code that writes code | 10 Generated code, 11 Lift, 12 Rules, 13 Trace | templates and traces (L0, L1, L2), a lifted routine, a fleet rule compiled to ABAP with its proof, one line traced back to the rule |
| Out of the server | 14 My ABAP escaped | a report compiled into a native command line program and terminal form; F4 opens a file browser in the terminal, and a second report shows the chosen CSV as a list |
| The workbench | 15 From a service to its code | the System view, `.http` requests resolved to their DPC method, a call from the code to its HTTP answer, the readers of a class |
| Orchestration | 16 The night set, 17 The governor | a set of rules in YAML (DSL L3): a filter stage, a worklist, piles run as jobs, a gate that opens the next stage once, a nightly schedule; a budget of open alerts per run that stops it until a person continues it with a reason |
| Because we can | 18 JavaScript and C in ABAP | QuickJS running as ABAP on a real kernel (abapiti's result); in your sandbox, a C function compiled to WebAssembly and by abapiti to an ABAP class, drawing the Mandelbrot set in the classrun console, byte for byte as native C |
| An agent at the keyboard | 19 An agent that writes ABAP from inside the system | PIA, a coding agent written in ABAP, reads, changes, activates and tests a class on the system it runs in: green, a deliberate break, red, fixed, green (shown on SAP A4H and on open-steamgate) |
| The tools come home | 20 abaplint in ABAP | abapiti translates abaplint to Go and ABAP; all 11,060 active tests of abaplint pass on Go, on open-steamgate's Go runtime and on a real SAP kernel (abapiti's result), and the ABAP build checks the abapGit standalone report; in your terminal, the Go build of the same suite |
| RAP | 21 Voyages as a business object | the fleet's voyages as a managed RAP object with draft: behavior definition, rules written with EML, a Fiori Elements V4 app; SAP's flight reference scenario on the same runtime |
| Pinned by digest | 22 The fleet pinned by digest | the fleet as an OCI layer, a system of open-steamgate plus the fleet installed by digest, the book's checks against it, what such a system refuses |
| In the browser | 23 The fleet in a browser tab | open-steamgate in vscode.dev, with nothing installed on your machine; the fleet as a web bundle: the OSD view, F8, a SQL notebook and the Airship fleet app in a browser tab; what stays on the desktop |
| Out of a dead system | 24 The fleet out of a dead system | the fleet read back out of a sandbox's HANA database with `osd hana doctor` and `extract`, compared with what went in; what came back byte for byte, what the system changed, and what it taught the book |
| Appendices | A Run the checks, B Take it to a system (what travels), C Limits and glossary | the automated checks, the transport list, the fine print |
