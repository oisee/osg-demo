# 24. The fleet out of a dead system: rescue from HANA

Chapter 7 took the fleet to a system. This chapter takes it back out the
hard way: without the system. An ABAP server dies in many ways (a trial
licence runs out, a backup is restored on a box nobody can start, the
application server is simply gone), and the database behind it usually
outlives it. Your code is in that database: the source lines in `REPOSRC`,
the objects in `TADIR`, the dictionary in the `DD*` tables.

open-steamgate's `osd hana` reads it out and writes an abapGit repository
([docs/hana-rescue.md](https://github.com/oisee/open-steamgate/blob/vscode-stable-v0.7.3140/docs/hana-rescue.md)).
`osd hana doctor` looks at the database and says whether the code can be
rescued; `osd hana extract` writes it into a folder. Both read only through a
small sidecar program, `osd-hana-dump`, whose every session is switched to
read-only at the database level: HANA itself refuses a write, whoever logs
on. (The one exception is optional, the doctor's setup of a read-only user,
in "Without the schema owner" below.)

The run in this chapter puts the fleet on a sandbox, reads it out of the
sandbox's HANA with the application server left out of it, and compares
what came back with what went in. `test/hana-compare.mjs` makes the
comparison (appendix A).

## What you need

- An A4H-like sandbox you may change: a throwaway package, here `$ZOSG_TMP`,
  and abapGit on the system. Never a productive or customer system.
- Its HANA's SQL port reachable from your machine: the tenant's port is
  `3<NN>15` for instance `NN` (an instance `02` answers on `30215`), and a
  login to the tenant. The ABAP schema's owner (`SAPA4H` on A4H) is the
  simplest; any login that can read the schema will do, and the doctor can
  set up a dedicated read-only one ("Without the schema owner").
- An open-steamgate checkout at the book's tag with `npm ci && npm run
  bootstrap` done once (appendix A).
  Commands with `osd` run in that checkout as `node bin/osd.mjs`.

## Put the fleet there

1. Build the fleet's abapGit zip as
   [Take it to a system](../docs/take-to-system.md) describes, into
   `/tmp/osg-demo.zip`. Then leave out what does not belong in this run:

   ```sh
   cp /tmp/osg-demo.zip /tmp/osg-demo-hana.zip
   zip -q -d /tmp/osg-demo-hana.zip 'src/zosg_demo*' 'src/zosd_fleet.iwpr.xml' \
     'src/zosd_fleet_srv*' 'src/zosd_fleet_mdl*'
   unzip -Z1 /tmp/osg-demo-hana.zip | wc -l
   ```

   Expected: `67`. The four patterns remove five objects: the SEGW
   project, its service and model, and the BSP application with its ICF
   node (`zosg_demo*` is both). They register things outside the package
   (a gateway service, a node in the ICF tree), and this run keeps
   everything inside `$ZOSG_TMP`.

2. Import it into `$ZOSG_TMP` with abapGit (an offline repository, as in
   Take it to a system). The run here used `vsp git import-zip`, a
   command-line tool that runs the system's own abapGit in a background job
   (an offline repository for the package, abapGit's checks, deserialize,
   activation). Expected, once abapGit has pulled the zip:
   sixteen classes, five reports, seven tables, two data elements, the
   search help and three CDS views (the cube and the voyage's two), all
   active, and the system's own objects for those views: the cube's SQL
   view `ZVOSDFLEETCUBE` and a structured object for each of the three.
   That is 38 entries in the package.

## Ask the doctor

3. Get the sidecar: the file for your platform from the
   [v2.62.1 release](https://github.com/oisee/vibing-steampunk/releases/tag/v2.62.1),
   `osd-hana-dump-linux-amd64` on Linux. Check it against the pin the tag
   carries, then make it executable and name it:

   ```sh
   sha256sum osd-hana-dump-linux-amd64
   grep linux-x64 tools/osd-hana/sidecar.lock.json
   chmod +x osd-hana-dump-linux-amd64
   export OSD_HANA_DUMP=$PWD/osd-hana-dump-linux-amd64
   ```

   Expected: the hash
   `a2ddcc018a049dabc20accce092b0ca5cb72e7a6651d5c9aa1eeb3702938c68d`
   from `sha256sum`, and two lines from the pin: the asset's name, then
   the same hash. `osd` checks the file again before every run and refuses
   a binary that is not pinned, unless you pass `--allow-unpinned-sidecar`
   and take its read-only claim on trust.

4. Give the password through the environment; there is no `--password`
   flag, because every user of a machine can read a command line. Then
   run the doctor:

   ```bash
   read -rs OSD_HANA_PASSWORD && export OSD_HANA_PASSWORD
   node bin/osd.mjs hana doctor --host <host> --port 30215 --database HDB --user SAPA4H
   ```

   Expected:

   ```text
   osd-hana-dump: warning: unencrypted connection, the password and the data travel in clear (--encrypt)
   Verdict for the ABAP rescue:
     Reachable: yes -- logged on as SAPA4H to <host>, a tenant database.
     ABAP schema *** (owned by this login): found, release 758/0000000002, clients 000, 001, repository: 2828895 source rows (REPOSRC), 1329329 repository objects (TADIR).
     ABAP server still attached: yes (informational -- you do not need it; the database alone is enough).
     This login is the ABAP schema's owner and can do more than read on the schema.
     TLS: off -- the connection is NOT encrypted.
     Extraction is safe with this login even though it can write: every session the sidecar opens is read-only at the database level -- the database itself refuses any write, whoever logs on.
     Ready to extract: yes -- the next step is `osd hana extract`.
   ```

   Exit code 0. Your numbers of source rows and objects are your system's.
   The doctor does not print the schema's name. The application server was still
   running here, and the doctor says it is not needed: the extraction
   below reads the database only (step 9's cleanup goes through the
   application server again). On a network you do not trust, add
   `--encrypt`.

## Read the fleet out

5. Look at the plan first. `--dry-run` reads no source and asks nothing:

   ```sh
   node bin/osd.mjs hana extract --out /tmp/fleet-rescued --package '$ZOSG_TMP%' \
     --host <host> --port 30215 --database HDB --user SAPA4H --dry-run
   ```

   Expected, after the same warning:

   ```text
   plan: 38 objects in scope (system holds 38: 38 customer, 0 sap)
     per type:
       CLAS         16      0.1 MB
       DDLS          3      0.0 MB
       DTEL          2      0.0 MB
       PROG          5      0.0 MB
       SHLP          1      0.0 MB
       STOB          3      0.0 MB  (unsupported -- will be listed, not written)
       TABL          7      0.0 MB
       VIEW          1      0.0 MB
     per package:
       $ZOSG_TMP                            38      0.1 MB
     per author (local objects):
       <your user>                          38      0.1 MB
     biggest packages: $ZOSG_TMP (38, 0.1 MB)
   ```

   The pattern is SQL `LIKE`: `%` is any text and `_` any one character,
   so `$ZOSG_TMP%` is the package, its subpackages, and any name that
   differs only where the pattern has `_`. Without `--package` the scope would be every customer object
   of the system, the Z and Y objects and every local package of every
   user.

6. Run it. On a terminal it asks after the plan, before it dumps anything;
   `--yes` answers for a script:

   ```sh
   node bin/osd.mjs hana extract --out /tmp/fleet-rescued --package '$ZOSG_TMP%' \
     --host <host> --port 30215 --database HDB --user SAPA4H --yes
   echo $?
   ```

   Expected: the plan again, the warning again, a line each about the
   dependencies the sidecar closed over (`closure: …`), two about the
   sources it read (`sources: 233 programs in 1 statements`, `sources: 233
   written, 0 failed to decode`), then one line per table (`table TADIR:
   40 rows`, `table TRDIR: 233 rows`, … `table DD28S: 0 rows`), and at the
   end, in a few seconds:

   ```text
   catalog: 0 procedures, 0 functions, 0 views, 0 tables, 0 errors
   extract-report: /tmp/fleet-rescued/extract-report.md
   3 objects of 38 could not be fully extracted (STOB 3). 35 objects written. For 28 of them this tool could not check: component texts (DD03T) 7, component texts (SEOCOMPOTX) 16, dynpros 5, foreign keys (DD05S/DD08L) 7, GUI status 5, search-help assignments (DD35L/DD36S) 7, secondary indexes (DD12L/DD17S) 7, variants 5.
   3
   ```

   Exit code 3 means *partial*: the structured objects are a type this
   converter cannot write, so they are listed and not written. The last
   line's list is the tool being honest: the dump carries no screen,
   GUI-status or variant tables and no component texts, so it cannot say
   whether the reports have screens or the classes' methods have texts. It
   says "could not check", not "none".

7. Look at what was written:

   ```sh
   ls -A /tmp/fleet-rescued /tmp/fleet-rescued/src
   sed -n 3p /tmp/fleet-rescued/extract-report.md
   ```

   Expected: `.abapgit.xml`, `.gitignore`, `.osd-hana`, `extract-report.json`,
   `extract-report.md` and `src`, and in `src` one folder, `zosg_tmp`: the
   package, by abapGit's PREFIX folder logic. `.osd-hana/dump` is the raw
   dump, and `.gitignore` already names it. The report's third line, after
   its title, is the summary of step 6; its tables count every object in exactly one state
   (here 35 written and 3 unsupported, adding up to the 38 in scope).

## Compare

8. Unpack what went in, and compare:

   ```sh
   mkdir /tmp/fleet-in && unzip -q /tmp/osg-demo-hana.zip -d /tmp/fleet-in
   node test/hana-compare.mjs /tmp/fleet-rescued /tmp/fleet-in/src
   ```

   (in this repository's folder). Expected, the list under `layout`
   shortened here:

   ```text
   hana-compare: /tmp/fleet-rescued against /tmp/fleet-in/src
     written 65 files of 35 objects; sources: 26 same, 1 trailing blanks, 3 CDS baseinfo
     same     28
     blanks   1
       zcl_zosd_fleet_mpc_ann.clas.abap
     baseinfo 3
       zc_osd_fleetcube.ddls.asddls
       zi_osd_fleet_stop.ddls.asddls
       zi_osd_fleet_voyage.ddls.asddls
     layout   17
       zcl_osd_fleet_audit.clas.xml
       …
     xml      15
       zc_osd_fleetcube.ddls.xml  line 7: "<DDLANGUAGE>E</DDLANGUAGE>" -> "<LANGU>E</LANGU>"
       zcl_zosd_fleet_dpc.clas.xml  line 14: "<DESCRIPTIONS>" -> "</asx:values>"
       zcl_zosd_fleet_mpc.clas.xml  line 14: "<DESCRIPTIONS>" -> "<TPOOL>"
       zi_osd_fleet_stop.ddls.xml  line 2: "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_DDLS\">" -> "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_DDLS\" serializer_version=\"v1.0.0\">"
       zi_osd_fleet_voyage.ddls.xml  line 2: "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_DDLS\">" -> "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_DDLS\" serializer_version=\"v1.0.0\">"
       zosd_fleet_job.prog.xml  line 22: "<LENGTH>14</LENGTH>" -> "<LENGTH>22</LENGTH>"
       zosd_fleet_ready.prog.xml  line 22: "<LENGTH>14</LENGTH>" -> "<LENGTH>22</LENGTH>"
       zosd_fleet_ship.tabl.xml  line 63: "<INTTYPE>I</INTTYPE>" -> "<INTTYPE>X</INTTYPE>"
       zosd_fleet_status_sh.shlp.xml  line 10: "<SELMTYPE>T</SELMTYPE>" -> "<SELMETHOD>ZOSD_FLEET_STAT</SELMETHOD>"
       zosd_fleet_stop.tabl.xml  line 2: "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_TABL\">" -> "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_TABL\" serializer_version=\"v1.0.0\">"
       zosd_fleet_stopd.tabl.xml  line 2: "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_TABL\">" -> "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_TABL\" serializer_version=\"v1.0.0\">"
       zosd_fleet_voy.tabl.xml  line 77: "</DD03P>" -> "<SHLPORIGIN>T</SHLPORIGIN>"
       zosd_fleet_voyage.prog.xml  line 22: "<LENGTH>14</LENGTH>" -> "<LENGTH>22</LENGTH>"
       zosd_fleet_vyg.tabl.xml  line 2: "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_TABL\">" -> "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_TABL\" serializer_version=\"v1.0.0\">"
       zosd_fleet_vygd.tabl.xml  line 2: "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_TABL\">" -> "<abapGit version=\"v1.0.0\" serializer=\"LCL_OBJECT_TABL\" serializer_version=\"v1.0.0\">"
     extra    1
       zvosdfleetcube.view.xml
   ```

   Exit code 0: no source differs. The next section reads it line by line.
   When you are done, remove `/tmp/fleet-rescued`, `/tmp/fleet-in` and
   the two zips.

9. Remove the fleet from the sandbox: the objects of `$ZOSG_TMP`, the
   package, and abapGit's offline repository for it. The run here used
   `vsp git delete-objects --delete-repo`, naming the 34 objects of step 2
   that came from the zip (the SQL view and the structured objects go with
   their CDS views, and the tool refuses to delete them by name). Two of
   them it could not delete:

   - The voyage's two views use each other, the root through its
     composition and the child through its parent association, and the
     system deletes neither while the other names it. A stand-in source
     for the root, `define root view entity ZI_OSD_FLEET_VOYAGE as select
     from t000 { key mandt as voyage_uuid }`, written and left inactive
     (the tables are gone by then), no longer names the child; then the
     child and the root could be deleted, in that order.
   - The tool has no delete for a search help; a short ABAP run calling
     `RS_DD_DELETE_OBJ` removed it.

   Check that nothing is left: no object in `TADIR` with package
   `$ZOSG_TMP`, and no package `$ZOSG_TMP`.

## What came back

The zip held 30 ABAP and CDS source files, and all 30 came back. 26 of
them came back byte for byte, the hand-written classes and reports and the
generated SEGW classes alike. The other four differ in what the system did
with them, not in what the tool did:

- **`ZCL_ZOSD_FLEET_MPC_ANN`** had lines of blanks in the zip, and the
  system stores a source line without its trailing blanks. The rescued
  file is what the system holds; `blanks` means "the same once trailing
  blanks are cut".
- **The three CDS views**: on activation the system appends a comment
  block of its own to a CDS source, `/*+[internal] { "BASEINFO": … }*/`,
  naming the view's sources. The rescued files have it; cut it, and the
  source is the same.

The XML is abapGit's layout, written by the converter from the system's
tables rather than by abapGit, so it is compared after its byte order mark
and the whitespace between tags are dropped (`layout`, 17 files). Fifteen
files still differ (`xml`), and each difference has an owner:

- **Values the system keeps its own way.** The three job reports'
  selection texts come back with the length the system stored (`P_RUN`:
  22, the zip said 14; the others likewise), a 4-byte integer's internal type is `X` in the dictionary (the
  zip said `I`), and the voyage tables' date fields come back with a
  `SHLPORIGIN` of `T` that the system set on activation.
- **What the system fills in.** The four RAP tables are written compactly
  in this repository, with the fields a table needs and no more. The
  system keeps more: the buffering setting, the activation state, and for
  every field `ADMINFIELD` and a `MASK`. The rescued XML has all of them,
  where abapGit would write them too. (The line `hana-compare` shows for
  these files, and for the two RAP views, is only the first difference:
  the converter's header names a serializer version, the repository's does
  not.)
- **Parts the extract does not write.** The two generated SEGW classes'
  method descriptions are component texts, which the dump does not carry
  (step 6's "could not check"). The three views' DDLS XML is written with
  other tags (`LANGU` and `SOURCE_TYPE` where the zip had `DDLANGUAGE`)
  and has no description at all: at this tag the converter reads the CDS
  source but not its text table, so `DDTEXT` is lost
  ([open-steamgate#1045](https://github.com/oisee/open-steamgate/issues/1045)).
- **The search help** comes back with its header's fields in another
  order, with a `DD31V` block that names the help as its own included
  help and a `DD33V` block, neither of which an elementary help has in the
  zip, and with `ROLLCHANGE` `X` where the zip said `N`. Whether abapGit
  takes the rescued file back as it is was not tried here.

`extra` is the cube's SQL view, which the system generated from the CDS
source. It was never in the zip; the extract writes it as a VIEW because the
system has it. The voyage's two views are view entities, which have no SQL
view. The structured objects, the views' other generated part, are the
three `unsupported` objects of step 6.

Nothing is `missing`. In this chapter's first run, `ZOSD_DEMO_HELLO` came
back without its test class, and the extract was not at fault: the system
had no test-class include for that class at all. abapGit creates a class's
test include only when the class's XML says `WITH_UNIT_TESTS`, and this
repository's `zosd_demo_hello.clas.xml` did not; abapGit dropped the file
without an error. The rescue was faithful to the system, and the system was
not faithful to the repository. The flag is set now.

## What the system taught the book

The first run of this chapter, on 2026-11-29, could not take the whole
fleet: its import stopped in the dictionary, with the classes in and the
reports never reached, and seven objects were the reason. The book fixed
them, not the tools:

- **Three of chapter 21's tables had names longer than 16 characters**:
  `ZOSD_FLEET_VOYAGE`, `ZOSD_FLEET_VOYAGE_D` and `ZOSD_FLEET_STOP_D`.
  A table name has at most 16; the local engine never checked. They are
  `ZOSD_FLEET_VYG`, `ZOSD_FLEET_VYGD` and `ZOSD_FLEET_STOPD` now. None of
  the four RAP tables had a delivery class, and the system stopped at the
  fourth, `ZOSD_FLEET_STOP`, for it; all four have `A` now. The two views
  over them activate with them.
- **The status search help** named its parameters without data elements,
  over a table whose fields were typed directly, and the system refused
  it. Two data elements, `ZOSD_FLEET_STATUS` and `ZOSD_FLEET_STATUS_TXT`,
  now type both the table's fields and the help's parameters.

Two smaller things came with them: the voyage views' labels were longer
than the 40 characters a label may have, which the system only warned
about, and the missing `WITH_UNIT_TESTS` above. This run is the second one,
on 2026-12-17, with the fixes in.

## Without the schema owner

A rescue is often done by someone who should not hold the schema owner's
password. The doctor can set up a user that can only read:
`--create-reader` creates `OSD_READER` (or the name of `--reader-name`),
shows the exact SQL before anything is sent, and proves afterwards that the
database refuses the user a write. On the systems measured it takes two
logins, an administrator to create the user and the schema owner to grant
`SELECT` on the schema; the doctor asks for the second one.
`--drop-reader` removes it again. On the command line the generated
password is kept in a file only you can read (on Linux and macOS; on
Windows it has the profile's rights); the VS Code command keeps it in VS
Code's secret storage and then offers to log on as the reader; on the
command line, give `--user OSD_READER` and its password as in step 4. This
chapter's run used the schema owner and did not create a reader.

## Known limits at this tag

- Structured objects (`STOB`) are listed and not written: exit code 3.
- A CDS view's description (`DDTEXT`) is not written (#1045).
- Screens, GUI statuses, variants, component texts, secondary indexes and
  search-help assignments are "not checked": the dump does not carry their
  tables.
- Table **contents** are never extracted, only the definitions. Rows in
  a dead database stay there. (This run's zip carried no rows: Take it to
  a system says why, so the fleet's tables were empty on the sandbox.)
- Before you publish a rescued repository, remove `extract-report.json`,
  `extract-report.md` and `.osd-hana/`: they hold local paths and the raw
  dump.

## The check

`test/hana-compare.mjs <out> [<in>]` compares a folder `osd hana extract`
wrote with what was imported, offline: it opens no connection and reads only
the two folders. Without `<in>` it compares with this repository's `src/`,
which lacks the generated SEGW classes (the zip tool generates them from
the YAML), so step 8 hands it the unpacked zip. It sorts every file as above and fails only when an ABAP
or CDS source differs in a way it cannot explain:

<!-- code: test/hana-compare.mjs lines 73-79 -->
```js
const firstDiff = (a, b) => {
  const x = a.split("\n"), y = b.split("\n");
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if (x[i] !== y[i]) return `line ${i + 1}: ${JSON.stringify(x[i] ?? "<none>")} -> ${JSON.stringify(y[i] ?? "<none>")}`;
  return "";
};

```

Steps 2, 4 to 7 and 9 need a sandbox; the run above was made on an A4H
sandbox on 2026-12-17. None is part of CI.
