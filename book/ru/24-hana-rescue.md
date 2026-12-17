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
HANA, под каким бы логином вы ни вошли. (Единственное исключение
необязательно: doctor может завести пользователя только для чтения, об этом
ниже, в разделе «Без владельца схемы».)

В этой главе флот ставится в песочницу, читается обратно из её HANA, минуя
сервер приложений, и то, что вернулось, сравнивается с тем, что ушло.
Сравнение делает `test/hana-compare.mjs` (приложение A).

## Что понадобится

- Песочница наподобие A4H, которую вы можете менять: одноразовый пакет,
  здесь `$ZOSG_TMP`, и abapGit в системе. Никогда не продуктивная система
  и не система заказчика.
- Доступ с вашей машины к SQL-порту её HANA: порт тенанта — `3<NN>15` для
  инстанса `NN` (инстанс `02` отвечает на `30215`), и логин в тенант. Проще
  всего взять владельца схемы ABAP (`SAPA4H` на A4H). Подойдёт любой логин,
  который может читать схему, а отдельного пользователя только для чтения
  может завести сам doctor (раздел «Без владельца схемы»).
- Checkout open-steamgate на теге книги, в котором один раз сделано
  `npm ci && npm run bootstrap` (приложение A).
  Команды `osd` выполняются в этом checkout как `node bin/osd.mjs`.

## Поставьте флот в систему

1. Соберите zip-архив abapGit с флотом, как описано на странице
   [Перенос в систему](91-take-to-system.md), в `/tmp/osg-demo.zip`. Потом
   уберите то, что не нужно в этом прогоне:

   ```sh
   cp /tmp/osg-demo.zip /tmp/osg-demo-hana.zip
   zip -q -d /tmp/osg-demo-hana.zip 'src/zosg_demo*' 'src/zosd_fleet.iwpr.xml' \
     'src/zosd_fleet_srv*' 'src/zosd_fleet_mdl*'
   unzip -Z1 /tmp/osg-demo-hana.zip | wc -l
   ```

   Ожидается: `67`. Четыре шаблона убирают пять объектов: проект SEGW, его
   сервис и модель, а также приложение BSP с его узлом ICF (`zosg_demo*`
   покрывает оба). Они регистрируют то, что лежит вне пакета (сервис шлюза,
   узел в дереве ICF), а этот прогон держит всё внутри `$ZOSG_TMP`.

2. Импортируйте архив в `$ZOSG_TMP` через abapGit (офлайн-репозиторий, как
   на странице «Перенос в систему»). В этом прогоне импорт делал
   `vsp git import-zip`, инструмент командной строки, который запускает
   abapGit самой системы фоновым заданием (офлайн-репозиторий для пакета,
   проверки abapGit, десериализация, активация). Ожидается, когда abapGit
   заберёт архив:
   шестнадцать классов, пять отчётов, семь таблиц, два элемента данных,
   средство поиска и три CDS-представления (куб и два представления
   рейсов), всё активно, плюс собственные объекты системы для этих
   представлений: SQL-представление куба `ZVOSDFLEETCUBE` и по
   структурированному объекту на каждое из трёх. Всего 38 записей в пакете.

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

   Ожидается: хеш
   `a2ddcc018a049dabc20accce092b0ca5cb72e7a6651d5c9aa1eeb3702938c68d` от
   `sha256sum` и две строки из закрепления: имя файла в релизе, потом тот
   же хеш. `osd` проверяет файл заново перед каждым запуском и отказывается
   работать с незакреплённым бинарником, если только вы не передадите
   `--allow-unpinned-sidecar` и не поверите его заявлению о чтении на
   слово.

4. Пароль передайте через окружение. Флага `--password` нет: командную
   строку может прочитать любой пользователь машины. Затем запустите doctor:

   ```bash
   read -rs OSD_HANA_PASSWORD && export OSD_HANA_PASSWORD
   node bin/osd.mjs hana doctor --host <host> --port 30215 --database HDB --user SAPA4H
   ```

   Ожидается:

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

   Код выхода 0. Число строк исходников и объектов у вас будет своё. Имя
   схемы doctor не печатает. Сервер приложений здесь ещё работал, и doctor
   говорит, что он не нужен: выгрузка дальше читает только базу (уборка на
   шаге 9 снова идёт через сервер приложений). В сети,
   которой вы не доверяете, добавьте `--encrypt`.

## Прочитайте флот обратно

5. Сначала посмотрите план. С `--dry-run` исходники не читаются и вопросов
   нет:

   ```sh
   node bin/osd.mjs hana extract --out /tmp/fleet-rescued --package '$ZOSG_TMP%' \
     --host <host> --port 30215 --database HDB --user SAPA4H --dry-run
   ```

   Ожидается, после того же предупреждения:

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

   Шаблон — это SQL `LIKE`: `%` — любой текст, `_` — любой один символ,
   так что `$ZOSG_TMP%` — это пакет, его подпакеты и любое имя, которое
   отличается только там, где в шаблоне стоит `_`. Без `--package` в
   выборку попали бы все объекты заказчика
   системы: объекты Z и Y и все локальные пакеты всех пользователей.

6. Запустите выгрузку. В терминале команда спрашивает разрешения после
   плана, прежде чем что-то выгружать; в скрипте за вас отвечает `--yes`:

   ```sh
   node bin/osd.mjs hana extract --out /tmp/fleet-rescued --package '$ZOSG_TMP%' \
     --host <host> --port 30215 --database HDB --user SAPA4H --yes
   echo $?
   ```

   Ожидается: снова план, снова предупреждение, строка о зависимостях,
   которые сайдкар добрал сам (`closure: …`), две строки об исходниках,
   которые он прочитал (`sources: 233 programs in 1 statements`,
   `sources: 233 written, 0 failed to decode`), потом по строке на каждую
   таблицу (`table TADIR: 40 rows`, `table TRDIR: 233 rows`, …
   `table DD28S: 0 rows`), и в конце, через несколько секунд:

   ```text
   catalog: 0 procedures, 0 functions, 0 views, 0 tables, 0 errors
   extract-report: /tmp/fleet-rescued/extract-report.md
   3 objects of 38 could not be fully extracted (STOB 3). 35 objects written. For 28 of them this tool could not check: component texts (DD03T) 7, component texts (SEOCOMPOTX) 16, dynpros 5, foreign keys (DD05S/DD08L) 7, GUI status 5, search-help assignments (DD35L/DD36S) 7, secondary indexes (DD12L/DD17S) 7, variants 5.
   3
   ```

   Код выхода 3 означает *частично*: структурированные объекты — тип,
   который этот конвертер записывать не умеет, поэтому они только указаны в
   списке. Перечень в последней строке — честность инструмента: в дампе
   нет таблиц экранов, статусов GUI и вариантов и нет текстов компонентов,
   поэтому он не может сказать, есть ли у отчётов экраны и есть ли у
   методов классов тексты. Он пишет «не удалось проверить», а не «нет».

7. Посмотрите, что записано:

   ```sh
   ls -A /tmp/fleet-rescued /tmp/fleet-rescued/src
   sed -n 3p /tmp/fleet-rescued/extract-report.md
   ```

   Ожидается: `.abapgit.xml`, `.gitignore`, `.osd-hana`,
   `extract-report.json`, `extract-report.md` и `src`, а в `src` одна папка
   `zosg_tmp`: это пакет, по логике папок PREFIX в abapGit. `.osd-hana/dump`
   — сырой дамп, и `.gitignore` уже его называет. Третья строка отчёта,
   после заголовка, — итог шага 6; в его таблицах каждый объект стоит ровно в одном состоянии
   (здесь 35 записано и 3 не поддерживаются, вместе 38 объектов выборки).

## Сравните

8. Распакуйте то, что ушло в систему, и сравните:

   ```sh
   mkdir /tmp/fleet-in && unzip -q /tmp/osg-demo-hana.zip -d /tmp/fleet-in
   node test/hana-compare.mjs /tmp/fleet-rescued /tmp/fleet-in/src
   ```

   (в папке этого репозитория). Ожидается, список под `layout` здесь
   сокращён:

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

   Код выхода 0: ни один исходник не отличается. Следующий раздел разбирает
   вывод построчно. Когда закончите, удалите `/tmp/fleet-rescued`,
   `/tmp/fleet-in` и оба архива.

9. Уберите флот из песочницы: объекты `$ZOSG_TMP`, сам пакет и
   офлайн-репозиторий abapGit для него. В этом прогоне это делала команда
   `vsp git delete-objects --delete-repo` с перечнем 34 объектов шага 2,
   пришедших из архива (SQL-представление и структурированные объекты
   уходят вместе со своими CDS-представлениями, а удалять их по имени
   инструмент отказывается). Два объекта она удалить не смогла:

   - Два представления рейсов ссылаются друг на друга: корень через
     композицию, дочернее через ассоциацию к родителю, и система не
     удаляет ни одно, пока на него ссылается другое. Временный исходник
     корня, `define root view entity ZI_OSD_FLEET_VOYAGE as select from
     t000 { key mandt as voyage_uuid }`, записанный и оставленный
     неактивным (таблиц к этому моменту уже нет), на дочернее больше не
     ссылается; после этого удалились дочернее и корень, в этом порядке.
   - Удалять средства поиска инструмент не умеет; его убрал короткий
     прогон ABAP с вызовом `RS_DD_DELETE_OBJ`.

   Проверьте, что ничего не осталось: в `TADIR` нет объектов с пакетом
   `$ZOSG_TMP`, и пакета `$ZOSG_TMP` тоже нет.

## Что вернулось

В архиве было 30 файлов с исходниками ABAP и CDS, и вернулись все 30. Байт
в байт вернулись 26: и написанные вручную классы и отчёты, и
сгенерированные классы SEGW. Четыре других отличаются тем, что с ними
сделала система, а не инструмент:

- **`ZCL_ZOSD_FLEET_MPC_ANN`** в архиве содержал строки из одних
  пробелов, а система хранит строку исходника без пробелов в конце.
  Спасённый файл — ровно то, что лежит в системе; `blanks` значит «то же
  самое, если срезать пробелы в конце строк».
- **Три CDS-представления**: при активации система дописывает к
  исходнику CDS свой блок комментария, `/*+[internal] { "BASEINFO": … }*/`,
  где перечислены источники представления. В спасённых файлах он есть;
  срежьте его, и исходник совпадёт.

XML здесь в формате abapGit, но пишет его конвертер по таблицам системы, а
не сам abapGit. Поэтому XML сравнивается без метки порядка байтов и без
пробелов между тегами (`layout`, 17 файлов). Пятнадцать файлов всё равно
отличаются (`xml`), и у каждого отличия есть причина:

- **Значения, которые система хранит по-своему.** У трёх отчётов-заданий
  тексты выбора возвращаются с той длиной, которую сохранила система
  (`P_RUN`: 22, в архиве было 14; остальные так же), внутренний тип 4-байтового целого в
  словаре — `X` (в архиве было `I`), а у полей с датами в таблицах
  рейсов появляется `SHLPORIGIN` со значением `T`, которое система
  проставила при активации.
- **То, что дописывает система.** Четыре таблицы RAP записаны в этом
  репозитории компактно: только поля, без которых таблицы нет. Система
  хранит больше: настройку буферизации, состояние активации и у каждого
  поля `ADMINFIELD` и `MASK`. В спасённом XML всё это есть, там же, где это
  записал бы и сам abapGit. (Строка, которую `hana-compare` показывает для
  этих файлов и для двух представлений RAP, — лишь первое отличие: в
  заголовке конвертера указана версия сериализатора, а в заголовке
  репозитория нет.)
- **Части, которые выгрузка не пишет.** Описания методов двух
  сгенерированных классов SEGW — это тексты компонентов, а их в дампе нет
  («не удалось проверить» из шага 6). XML для DDLS трёх представлений
  записан другими тегами (`LANGU` и `SOURCE_TYPE` там, где в архиве был
  `DDLANGUAGE`), и описания в нём нет вовсе: на этом теге конвертер читает
  исходник CDS, но не его таблицу текстов, поэтому `DDTEXT` теряется
  ([open-steamgate#1045](https://github.com/oisee/open-steamgate/issues/1045)).
- **Средство поиска** возвращается с полями заголовка в другом порядке, с
  блоком `DD31V`, где оно названо включённым средством поиска самого себя,
  и с блоком `DD33V`, которых у элементарного средства поиска в архиве нет,
  а также с `ROLLCHANGE` `X` там, где в архиве было `N`. Примет ли abapGit спасённый
  файл обратно как есть, здесь не проверялось.

`extra` — SQL-представление куба, которое система сгенерировала из
исходника CDS. В архиве его никогда не было; выгрузка пишет его как VIEW,
потому что в системе оно есть. Два представления рейсов — сущности
представлений (view entity), у них SQL-представления нет. Структурированные
объекты, вторая сгенерированная часть представлений, — те самые три
неподдерживаемых объекта из шага 6.

В `missing` пусто. В первом прогоне этой главы `ZOSD_DEMO_HELLO` вернулся
без своего тестового класса, и выгрузка была ни при чём: в системе у этого
класса вообще не было тестового include. abapGit создаёт тестовый include
класса, только если в его XML указано `WITH_UNIT_TESTS`, а в
`zosd_demo_hello.clas.xml` этого репозитория такого не было; abapGit
выбросил файл без всякой ошибки. Спасение точно отразило систему, а вот
система не отразила репозиторий. Теперь флаг стоит.

## Чему система научила книгу

Первый прогон этой главы, 2026-11-29, не смог взять флот целиком: импорт
остановился на словаре, классы попали в систему, а до отчётов дело так и
не дошло, и причиной были семь объектов. Исправила их книга, а не
инструменты:

- **У трёх таблиц главы 21 имена были длиннее 16 символов**:
  `ZOSD_FLEET_VOYAGE`, `ZOSD_FLEET_VOYAGE_D` и `ZOSD_FLEET_STOP_D`. Имя
  таблицы — не больше 16 символов; локальный движок этого не проверял.
  Теперь это `ZOSD_FLEET_VYG`, `ZOSD_FLEET_VYGD` и `ZOSD_FLEET_STOPD`.
  Класс поставки не был задан ни у одной из четырёх таблиц RAP, и система
  остановилась из-за этого на четвёртой, `ZOSD_FLEET_STOP`; теперь у всех
  четырёх `A`. Два представления над ними активируются вместе с ними.
- **Средство поиска по статусам** называло свои параметры без элементов
  данных, поверх таблицы, поля которой были типизированы напрямую, и
  система его не принимала. Теперь два элемента данных,
  `ZOSD_FLEET_STATUS` и `ZOSD_FLEET_STATUS_TXT`, задают типы и полям
  таблицы, и параметрам средства поиска.

Заодно нашлись две мелочи: подписи представлений рейсов были длиннее
40 символов, допустимых для подписи, о чём система только предупредила, и
недостающий `WITH_UNIT_TESTS`, о котором выше. Прогон в этой главе —
второй, 2026-12-17, уже с исправлениями.

## Без владельца схемы

Спасением часто занимается человек, который не должен знать пароль
владельца схемы. doctor может завести пользователя, который умеет только
читать: `--create-reader` создаёт `OSD_READER` (или пользователя с именем
из `--reader-name`), показывает точный SQL, прежде чем что-то отправить, а
потом доказывает, что база отказывает этому пользователю в записи. На
измеренных системах для этого нужны два логина: администратор создаёт
пользователя, а владелец схемы выдаёт `SELECT` на схему; второй логин doctor
спрашивает сам. `--drop-reader` удаляет пользователя. В командной строке
сгенерированный пароль хранится в файле, который можете прочитать только вы
(на Linux и macOS; на Windows у файла права профиля); команда VS Code
хранит его в секретном хранилище VS Code и после этого предлагает
войти под этим пользователем; в командной строке укажите `--user OSD_READER`
и его пароль, как на шаге 4. Прогон этой главы шёл под владельцем схемы и
такого пользователя не заводил.

## Известные ограничения на этом теге

- Структурированные объекты (`STOB`) попадают в список, но не
  записываются: код выхода 3.
- Описание CDS-представления (`DDTEXT`) не записывается (#1045).
- Экраны, статусы GUI, варианты, тексты компонентов, вторичные индексы и
  привязки поисковых справок — «не проверено»: в дампе нет их таблиц.
- **Содержимое** таблиц не выгружается никогда, только определения.
  Строки так и остаются в мёртвой базе. (Архив этого прогона строк не нёс,
  почему, объясняет страница «Перенос в систему», так что таблицы флота в
  песочнице были пусты.)
- Прежде чем публиковать спасённый репозиторий, удалите
  `extract-report.json`, `extract-report.md` и `.osd-hana/`: там локальные
  пути и сырой дамп.

## Проверка

`test/hana-compare.mjs <out> [<in>]` сравнивает папку, которую записал
`osd hana extract`, с тем, что импортировали, офлайн: соединений не
открывает и читает только две папки. Без `<in>` сравнение идёт с `src/`
этого репозитория, где нет сгенерированных классов SEGW (их генерирует из
YAML инструмент сборки архива), поэтому на шаге 8 скрипту передаётся распакованный архив. Каждый
файл скрипт раскладывает по тем же группам, что выше, и падает, только
если исходник ABAP или CDS отличается так, что он не может это объяснить:

<!-- code: test/hana-compare.mjs lines 73-79 -->
```js
const firstDiff = (a, b) => {
  const x = a.split("\n"), y = b.split("\n");
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if (x[i] !== y[i]) return `line ${i + 1}: ${JSON.stringify(x[i] ?? "<none>")} -> ${JSON.stringify(y[i] ?? "<none>")}`;
  return "";
};

```

Шаги 2, 4–7 и 9 требуют песочницы; прогон выше сделан в песочнице A4H
2026-12-17. В CI ничего из этого не входит.
