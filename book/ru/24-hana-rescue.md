# 24. Флот из мёртвой системы: спасение из HANA

В главе 7 флот отправился в систему. В этой главе он возвращается обратно
трудным путём: без системы. Сервер ABAP умирает по-разному: кончается
пробная лицензия, бэкап восстанавливают на машине, которую никто не может
запустить, сервер приложений просто исчезает. А база данных за ним обычно
его переживает. Ваш код лежит в этой базе: строки исходников в `REPOSRC`,
объекты в `TADIR`, словарь в таблицах `DD*`.

`osd hana` из open-steamgate читает его оттуда и записывает репозиторий
abapGit
([docs/hana-rescue.md](https://github.com/oisee/open-steamgate/blob/vscode-stable-v0.7.3140/docs/hana-rescue.md)).
`osd hana doctor` осматривает базу и говорит, можно ли спасти код;
`osd hana extract` записывает его в папку. Обе команды читают только через
маленькую программу-сайдкар `osd-hana-dump`, а она переводит каждую свою
сессию в режим только для чтения на уровне базы: запись отклоняет сама
HANA, под каким бы логином вы ни вошли.

В этой главе флот ставится в песочницу, читается обратно из её HANA, минуя
сервер приложений, и то, что вернулось, сравнивается с тем, что ушло.
Сравнение делает `test/hana-compare.mjs` (приложение A).

## Что понадобится

- Песочница наподобие A4H, которую вам можно менять: одноразовый пакет,
  здесь `$ZOSG_TMP`, и abapGit в системе. Никогда не продуктивная и не
  клиентская система.
- Доступ с вашей машины к SQL-порту её HANA: порт тенанта — `3<NN>15` для
  инстанса `NN` (инстанс `02` отвечает на `30215`), и логин в тенант. Проще
  всего взять владельца схемы ABAP (`SAPA4H` на A4H). Подойдёт любой логин,
  который может читать схему, а отдельного пользователя только для чтения
  может завести сам doctor (последний раздел).
- Checkout open-steamgate на теге книги, в котором сделано `npm ci`.
  Команды `osd` выполняются в этом checkout как `node bin/osd.mjs`.

## Поставьте флот в систему

1. Соберите zip-архив abapGit с флотом, как описано на странице
   [Перенос в систему](91-take-to-system.md), в `/tmp/osg-demo.zip`. Потом
   уберите то, что не нужно в этом прогоне:

   ```sh
   cp /tmp/osg-demo.zip /tmp/osg-demo-hana.zip
   zip -q -d /tmp/osg-demo-hana.zip 'src/zosg_demo*' 'src/zosd_fleet.iwpr.xml' \
     'src/zosd_fleet_srv*' 'src/zosd_fleet_mdl*' 'src/zosd_fleet_stop*' \
     'src/zosd_fleet_voyage.tabl.xml' 'src/zosd_fleet_voyage_d.tabl.xml' \
     'src/zi_osd_fleet_*' 'src/zosd_fleet_status_sh*'
   unzip -Z1 /tmp/osg-demo-hana.zip | wc -l
   ```

   Ожидаемо: `56`. Первые пять шаблонов — это проект SEGW, его сервис и
   модель, приложение BSP и его узел ICF. Они регистрируют то, что лежит
   вне пакета (сервис шлюза, узел в дереве ICF), а этот прогон держит всё
   внутри `$ZOSG_TMP`. Остальные — объекты, которые на этом коммите не
   активируются в системе; почему, сказано в последнем разделе.

2. Импортируйте архив в `$ZOSG_TMP` через abapGit (офлайн-репозиторий, как
   на странице «Перенос в систему»). Ожидаемо, когда abapGit заберёт архив:
   шестнадцать классов, пять отчётов, три таблицы и CDS-представление куба,
   всё активно, плюс два собственных объекта системы для этого
   представления: его SQL-представление `ZVOSDFLEETCUBE` и структурированный
   объект. Всего 27 записей в пакете.

## Спросите doctor

3. Возьмите сайдкар: файл для своей платформы из
   [релиза v2.62.1](https://github.com/oisee/vibing-steampunk/releases/tag/v2.62.1),
   на Linux это `osd-hana-dump-linux-amd64`. Сверьте его с хешем,
   закреплённым в теге, затем сделайте исполняемым и укажите путь к нему:

   ```sh
   sha256sum osd-hana-dump-linux-amd64
   grep linux-x64 tools/osd-hana/sidecar.lock.json
   chmod +x osd-hana-dump-linux-amd64
   export OSD_HANA_DUMP=$PWD/osd-hana-dump-linux-amd64
   ```

   Ожидаемо: один и тот же хеш дважды,
   `a2ddcc018a049dabc20accce092b0ca5cb72e7a6651d5c9aa1eeb3702938c68d`
   (во второй строке видно ещё и имя файла в релизе). `osd` проверяет его
   заново перед каждым запуском и отказывается работать с незакреплённым
   бинарником.

4. Пароль передайте через окружение. Флага `--password` нет: командную
   строку может прочитать любой пользователь машины. Затем запустите doctor:

   ```sh
   read -rs OSD_HANA_PASSWORD && export OSD_HANA_PASSWORD
   node bin/osd.mjs hana doctor --host <host> --port 30215 --database HDB --user SAPA4H
   ```

   Ожидаемо:

   ```text
   osd-hana-dump: warning: unencrypted connection, the password and the data travel in clear (--encrypt)
   Verdict for the ABAP rescue:
     Reachable: yes -- logged on as SAPA4H to <host>, a tenant database.
     ABAP schema *** (owned by this login): found, release 758/0000000002, clients 000, 001, repository: 2828891 source rows (REPOSRC), 1329318 repository objects (TADIR).
     ABAP server still attached: yes (informational -- you do not need it; the database alone is enough).
     This login is the ABAP schema's owner and can do more than read on the schema.
     TLS: off -- the connection is NOT encrypted.
     Extraction is safe with this login even though it can write: every session the sidecar opens is read-only at the database level -- the database itself refuses any write, whoever logs on.
     Ready to extract: yes -- the next step is `osd hana extract`.
   ```

   Код выхода 0. Число строк исходников и объектов у вас будет своё. Имя
   схемы doctor не печатает. Сервер приложений здесь ещё работал, и doctor
   говорит, что он не нужен: всё дальнейшее читает только базу. В сети,
   которой вы не доверяете, добавьте `--encrypt`.

## Прочитайте флот обратно

5. Сначала посмотрите план. С `--dry-run` исходники не читаются и вопросов
   нет:

   ```sh
   node bin/osd.mjs hana extract --out /tmp/fleet-rescued --package '$ZOSG_TMP%' \
     --host <host> --port 30215 --database HDB --user SAPA4H --dry-run
   ```

   Ожидаемо, после того же предупреждения:

   ```text
   plan: 27 objects in scope (system holds 27: 27 customer, 0 sap)
     per type:
       CLAS         16      0.1 MB
       DDLS          1      0.0 MB
       PROG          5      0.0 MB
       STOB          1      0.0 MB  (unsupported -- will be listed, not written)
       TABL          3      0.0 MB
       VIEW          1      0.0 MB
     per package:
       $ZOSG_TMP                            27      0.1 MB
     per author (local objects):
       <your user>                          27      0.1 MB
     biggest packages: $ZOSG_TMP (27, 0.1 MB)
   ```

   Шаблон — это SQL `LIKE`: `$ZOSG_TMP%` означает пакет и все его
   подпакеты. Без `--package` в выборку попали бы все клиентские объекты
   системы: объекты Z и Y и все локальные пакеты всех пользователей.

6. Запустите выгрузку. В терминале команда спрашивает разрешения, прежде
   чем что-то читать; в скрипте за вас отвечает `--yes`:

   ```sh
   node bin/osd.mjs hana extract --out /tmp/fleet-rescued --package '$ZOSG_TMP%' \
     --host <host> --port 30215 --database HDB --user SAPA4H --yes
   echo $?
   ```

   Ожидаемо: снова план, потом по строке на каждую таблицу, которую
   прочитал сайдкар (`table TADIR: 29 rows`, `table TRDIR: 232 rows`, …
   `table DD27S: 7 rows`), и в конце, через несколько секунд:

   ```text
   catalog: 0 procedures, 0 functions, 0 views, 0 tables, 0 errors
   extract-report: /tmp/fleet-rescued/extract-report.md
   1 object of 27 could not be fully extracted (STOB 1). 26 objects written. For 24 of them this tool could not check: component texts (DD03T) 3, component texts (SEOCOMPOTX) 16, dynpros 5, foreign keys (DD05S/DD08L) 3, GUI status 5, search-help assignments (DD35L/DD36S) 3, secondary indexes (DD12L/DD17S) 3, variants 5.
   3
   ```

   Код выхода 3 означает *частично*: структурированный объект — тип,
   который этот конвертер записывать не умеет, поэтому он только указан в
   списке. Перечень в последней строке — честность инструмента: в дампе
   нет таблиц экранов, статусов GUI и вариантов и нет текстов компонентов,
   поэтому он не может сказать, есть ли у отчётов экраны и есть ли у
   методов классов тексты. Он пишет «не удалось проверить», а не «нет».

7. Посмотрите, что записано:

   ```sh
   ls -A /tmp/fleet-rescued /tmp/fleet-rescued/src
   head -1 /tmp/fleet-rescued/extract-report.md
   ```

   Ожидаемо: `.abapgit.xml`, `.gitignore`, `.osd-hana`,
   `extract-report.json`, `extract-report.md` и `src`, а в `src` одна папка
   `zosg_tmp`: это пакет, по логике папок PREFIX в abapGit. `.osd-hana/dump`
   — сырой дамп, и `.gitignore` уже его называет. Первая строка отчёта —
   итог шага 6; в его таблицах каждый объект стоит ровно в одном состоянии
   (здесь 26 записано и 1 не поддерживается, вместе 27 объектов выборки).

## Сравните

8. Распакуйте то, что ушло в систему, и сравните:

   ```sh
   mkdir /tmp/fleet-in && unzip -q /tmp/osg-demo-hana.zip -d /tmp/fleet-in
   node test/hana-compare.mjs /tmp/fleet-rescued /tmp/fleet-in/src
   ```

   (в папке этого репозитория). Ожидаемо, список под `layout` здесь
   сокращён:

   ```text
   hana-compare: /tmp/fleet-rescued against /tmp/fleet-in/src
     written 53 files of 26 objects; sources: 25 same, 1 trailing blanks, 1 CDS baseinfo
     same     27
     blanks   1
       zcl_zosd_fleet_mpc_ann.clas.abap
     baseinfo 1
       zc_osd_fleetcube.ddls.asddls
     layout   15
       zcl_osd_fleet_audit.clas.xml
       …
     xml      8
       zc_osd_fleetcube.ddls.xml  line 7: "<DDLANGUAGE>E</DDLANGUAGE>" -> "<LANGU>E</LANGU>"
       zcl_zosd_fleet_dpc.clas.xml  line 14: "<DESCRIPTIONS>" -> "</asx:values>"
       zcl_zosd_fleet_mpc.clas.xml  line 14: "<DESCRIPTIONS>" -> "<TPOOL>"
       zosd_fleet_job.prog.xml  line 22: "<LENGTH>14</LENGTH>" -> "<LENGTH>22</LENGTH>"
       zosd_fleet_ready.prog.xml  line 22: "<LENGTH>14</LENGTH>" -> "<LENGTH>22</LENGTH>"
       zosd_fleet_ship.tabl.xml  line 63: "<INTTYPE>I</INTTYPE>" -> "<INTTYPE>X</INTTYPE>"
       zosd_fleet_voy.tabl.xml  line 77: "</DD03P>" -> "<SHLPORIGIN>T</SHLPORIGIN>"
       zosd_fleet_voyage.prog.xml  line 22: "<LENGTH>14</LENGTH>" -> "<LENGTH>22</LENGTH>"
     extra    1
       zvosdfleetcube.view.xml
     missing  1
       zosd_demo_hello.clas.testclasses.abap
   ```

   Код выхода 0: ни один исходник не отличается. Следующий раздел разбирает
   вывод построчно. Когда закончите, удалите `/tmp/fleet-rescued`,
   `/tmp/fleet-in` и оба архива.

9. Уберите флот из песочницы: объекты `$ZOSG_TMP`, сам пакет и
   офлайн-репозиторий abapGit для него. Проверьте, что ничего не осталось:
   в `TADIR` нет объектов с пакетом `$ZOSG_TMP`, и пакета `$ZOSG_TMP` тоже
   нет.

## Что вернулось

Из 27 исходников ABAP и CDS, ушедших в систему, 25 вернулись байт в байт,
и написанные вручную классы и отчёты, и сгенерированные классы SEGW. Два
других отличаются тем, что с ними сделала система, а не инструмент:

- **`ZCL_ZOSD_FLEET_MPC_ANN`** в архиве содержал строки из одних
  пробелов, а система хранит строку исходника без пробелов в конце.
  Спасённый файл — ровно то, что лежит в системе; `blanks` значит «то же
  самое, если срезать пробелы в конце строк».
- **`ZC_OSD_FLEETCUBE`**: при активации система дописывает к исходнику
  CDS свой блок комментария, `/*+[internal] { "BASEINFO": … }*/`, где
  перечислены источники представления. В спасённом файле он есть; срежьте
  его, и исходник совпадёт.

XML здесь в формате abapGit, но пишет его конвертер по таблицам словаря, а
не сам abapGit. Поэтому XML сравнивается без метки порядка байтов и без
пробелов между тегами (`layout`, 15 файлов). Восемь файлов всё равно
отличаются (`xml`), и у каждого отличия есть причина:

- **Значения, которые система хранит по-своему.** У обоих отчётов-заданий
  текст выбора `P_RUN` возвращается с той длиной, которую сохранила
  система (22; в архиве было 14), внутренний тип 4-байтового целого в
  словаре — `X` (в архиве было `I`), а у двух полей с датами в таблице
  рейсов появляется `SHLPORIGIN` со значением `T`, которое система
  проставила при активации.
- **Части, которые выгрузка не пишет.** Описания методов двух
  сгенерированных классов SEGW — это тексты компонентов, а их в дампе нет
  («не удалось проверить» из шага 6). У XML для DDLS куба вообще нет
  описания: на этом теге конвертер читает исходник CDS, но не его таблицу
  текстов, поэтому `DDTEXT` теряется
  ([open-steamgate#1045](https://github.com/oisee/open-steamgate/issues/1045)).

`extra` — SQL-представление куба, которое система сгенерировала из
исходника CDS. В архиве его никогда не было; выгрузка пишет его как VIEW,
потому что в системе оно есть. Структурированный объект, вторая
сгенерированная часть куба, — тот самый единственный неподдерживаемый
объект из шага 6.

`missing` — неожиданность. `ZOSD_DEMO_HELLO` ушёл в систему со своим
тестовым классом, а вернулся без него. Выгрузка ни при чём: в системе у
этого класса вообще нет тестового include. abapGit создаёт тестовый include
класса, только если в его XML указано `WITH_UNIT_TESTS`, а в
`zosd_demo_hello.clas.xml` этого репозитория такого нет; у остальных
классов с тестами есть. abapGit выбросил файл без всякой ошибки. Спасение
было верно системе, а система оказалась неверна репозиторию.

## Чему система научила книгу

На шаге 1 девять объектов остались за бортом. Шесть из них убраны потому,
что первый импорт, где они были, оборвался на середине: на этом коммите они
не активируются в системе.

- **У трёх таблиц главы 21 имена длиннее 16 символов**:
  `ZOSD_FLEET_VOYAGE`, `ZOSD_FLEET_VOYAGE_D` и `ZOSD_FLEET_STOP_D`. Имя
  таблицы — не больше 16 символов; локальный движок этого не проверял. У
  четвёртой, `ZOSD_FLEET_STOP`, не задан класс поставки. Два представления
  над ними, `ZI_OSD_FLEET_VOYAGE` и `ZI_OSD_FLEET_STOP`, без них не
  активируются.
- **Поисковая справка по статусам** называет свои параметры без элементов
  данных, поверх таблицы, поля которой типизированы напрямую, и система её
  не принимает.

abapGit сначала активирует словарь, и первый импорт на нём и остановился:
классы попали в систему, а до отчётов дело так и не дошло. Без этих шести
объектов импорт прошёл чисто. Страница «Перенос в систему» числит их
переносимыми, но пока они не переносятся. Это, как и `WITH_UNIT_TESTS`,
исправлять книге, а не инструментам.

## Без владельца схемы

Спасением часто занимается человек, которому не стоит знать пароль
владельца схемы. doctor может завести пользователя, который умеет только
читать: `--create-reader` создаёт `OSD_READER` (или пользователя с именем
из `--reader-name`), показывает точный SQL, прежде чем что-то отправить, а
потом доказывает, что база отказывает этому пользователю в записи. На
измеренных системах для этого нужны два логина: администратор создаёт
пользователя, а владелец схемы выдаёт `SELECT` на схему; второй логин doctor
спрашивает сам. `--drop-reader` удаляет пользователя. Сгенерированный пароль
хранится в файле, который можете прочитать только вы; после этого extract
входит под этим пользователем. Прогон этой главы шёл под владельцем схемы и
такого пользователя не заводил.

## Известные ограничения на этом теге

- Структурированные объекты (`STOB`) попадают в список, но не
  записываются: код выхода 3.
- Описание CDS-представления (`DDTEXT`) не записывается (#1045).
- Экраны, статусы GUI, варианты, тексты компонентов, вторичные индексы и
  привязки поисковых справок — «не проверено»: в дампе нет их таблиц.
- **Содержимое** таблиц не выгружается никогда. Шесть кораблей флота
  остаются в мёртвой базе; выходят только их определения.
- Прежде чем публиковать спасённый репозиторий, удалите
  `extract-report.json`, `extract-report.md` и `.osd-hana/`: там локальные
  пути и сырой дамп.

## Проверка

`test/hana-compare.mjs <out> [<in>]` сравнивает папку, которую записал
`osd hana extract`, с тем, что импортировали, офлайн: соединений не
открывает и читает только две папки. Без `<in>` сравнение идёт с `src/`
этого репозитория, где нет классов SEGW (их генерирует инструмент сборки
архива), поэтому на шаге 8 ей передаётся распакованный архив. Каждый файл
она раскладывает по тем же группам, что выше, и падает, только если
исходник ABAP или CDS отличается так, что она не может это объяснить:

<!-- code: test/hana-compare.mjs lines 73-79 -->
```js
const a = readFileSync(mine, "utf8"), b = readFileSync(p, "utf8");
if (a === b) rows.same.push(name);
else if (cutBlanks(a) === cutBlanks(b)) rows.blanks.push(name);
else if (name.endsWith(".asddls") && cutBlanks(a).trimEnd() === cutBlanks(cutBaseinfo(b)).trimEnd()) rows.baseinfo.push(name);
else if (name.endsWith(".xml") && xmlLayout(a) === xmlLayout(b)) rows.layout.push(name);
else if (name.endsWith(".xml")) rows.xml.push(`${name}  ${firstDiff(xmlLayout(a).replace(/></g, ">\n<"), xmlLayout(b).replace(/></g, ">\n<"))}`);
else rows.differs.push(`${name}  ${firstDiff(a, b)}`);
```

Шаги 1–7 и 9 требуют песочницы; прогон выше сделан в песочнице A4H
2026-11-29. В CI ничего из этого не входит.
