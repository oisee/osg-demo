# Приложение B. Перенос в систему

Локальное демо - это отправная точка. Импорт в систему - это явное действие человека в авторизованной A4H или другой одноразовой песочнице, в пакет, который не жалко выбросить. Перед упаковкой просмотрите [манифест](../../deploy/manifest.json) и весь исходный код. Не направляйте импорт в продуктивную систему или систему заказчика.

## Сборка офлайн-zip

Используйте checkout open-steamgate на теге `vscode-stable-v0.7.3140` или новее. Его `segw:zip` принимает `--unit` и `--manifest` и перебазирует манифест приложения под его расположение в BSP. Инструмент отвергает каждый объект, которого нет в списке модуля развертывания, поэтому подготовьте копию этой папки без объектов, работающих только локально (ниже: четыре объекта; определение поведения, определение службы, пул поведения и класс EML бизнес-объекта рейсов в `src/rap`; папки `src/l3` и `src/iti`), а затем упакуйте копию в zip. Задайте в `DEMO` путь к своему клону и выполните эти команды из checkout open-steamgate:

```sh
DEMO=/path/to/osg-demo
STAGE="$(mktemp -d)/osg-demo"
cp -r "$DEMO" "$STAGE" && rm -rf "$STAGE/.git"
rm -r "$STAGE"/src/l3 "$STAGE"/src/iti "$STAGE"/src/zcl_osd_fleet_tran.clas.* "$STAGE"/src/zcl_osd_fleet_tpl.clas.* "$STAGE"/src/zcl_osd_fleet_doctor.clas.* "$STAGE"/src/l2/*.l2.yaml "$STAGE"/src/l2/*.trace.json "$STAGE"/src/l2/*.trace.meta.json "$STAGE"/src/zosd_fleet.tran.xml \
  "$STAGE"/src/rap/*.bdef.* "$STAGE"/src/rap/*.srvd.* "$STAGE"/src/rap/zbp_osd_fleet_voyage.clas.* "$STAGE"/src/rap/zcl_osd_fleet_voyage_eml.clas.*
npm run segw:zip -- "$STAGE" --unit osg-demo \
  --manifest "$DEMO/deploy/manifest.json" --out /tmp/osg-demo.zip
unzip -Z1 /tmp/osg-demo.zip
rm -rf "$(dirname "$STAGE")"
```

Получив саму папку, инструмент рассматривает ее как пак (pack): он компилирует `src/zosd_fleet.stg.yaml` в объекты SEGW, отдает предпочтение написанному вручную `ZCL_ZOSD_FLEET_DPC_EXT` перед сгенерированным и превращает `webapp/` в BSP-приложение с его узлом ICF. Ожидается такой вывод (так его напечатал инструмент на этом теге): сводка по zip, затем что попало в архив, по типам объектов (инструмент дополняет (pad) имена IWSV/IWMO пробелами перед их версией, а строка SICF заканчивается идентификатором узла), по строке `NOT carried` на каждый файл начальных данных и подсказка для импорта:

```
/tmp/osg-demo.zip: 75 files, 64.1 KB, deploy unit "osg-demo"
  CLAS  zcl_osd_fleet_audit, zcl_osd_fleet_bal, zcl_osd_fleet_bal_view, zcl_osd_fleet_chain, zcl_osd_fleet_fuel, zcl_osd_fleet_job, zcl_osd_fleet_l2_maint, zcl_osd_fleet_lift, zcl_osd_fleet_report, zcl_osd_fleet_summary, zcl_zosd_fleet_dpc, zcl_zosd_fleet_dpc_ext, zcl_zosd_fleet_mpc, zcl_zosd_fleet_mpc_ann, zcl_zosd_fleet_mpc_ext, zosd_demo_hello
  DDLS  zc_osd_fleetcube, zi_osd_fleet_stop, zi_osd_fleet_voyage
  DTEL  zosd_fleet_status, zosd_fleet_status_txt
  IWMO  zosd_fleet_mdl                  0001
  IWPR  zosd_fleet
  IWSV  zosd_fleet_srv                     0001
  PROG  zosd_fleet_alv, zosd_fleet_balv, zosd_fleet_job, zosd_fleet_ready, zosd_fleet_voyage
  SHLP  zosd_fleet_status_sh
  SICF  zosg_demo      cd9e40a087f42f00d838becd9
  TABL  zosd_fleet_ship, zosd_fleet_stat, zosd_fleet_stop, zosd_fleet_stopd, zosd_fleet_voy, zosd_fleet_vyg, zosd_fleet_vygd
  WAPA  zosg_demo
  NOT carried: zosd_fleet_ship.tabu.json has no .conf.json, so abapGit has rows and no instruction to take them
  NOT carried: zosd_fleet_stat.tabu.json has no .conf.json, so abapGit has rows and no instruction to take them
  NOT carried: zosd_fleet_stop.tabu.json has no .conf.json, so abapGit has rows and no instruction to take them
  NOT carried: zosd_fleet_voy.tabu.json has no .conf.json, so abapGit has rows and no instruction to take them
  NOT carried: zosd_fleet_vyg.tabu.json has no .conf.json, so abapGit has rows and no instruction to take them

Import it in abapGit: "New Online/Offline" -> Offline -> pick the zip,
then give it the package. The zip does not name one, so nothing here
decides where it lands.
```

Потом `unzip -Z1` перечисляет файлы архива, а последняя строка удаляет копию. Если локальные объекты оставить в копии, команда завершается с `not-in-manifest` для `CLAS ZCL_OSD_FLEET_DOCTOR`, `CLAS ZCL_OSD_FLEET_TPL`, `CLAS ZCL_OSD_FLEET_TRAN`, `TRAN ZOSD_FLEET`, `CLAS ZBP_OSD_FLEET_VOYAGE`, `CLAS ZCL_OSD_FLEET_VOYAGE_EML` и каждого объекта из `src/l3` и `src/iti`; для `BDEF ZI_OSD_FLEET_VOYAGE` и `SRVD ZUI_OSD_FLEET_VOY` она сообщает еще `not-an-object` (суффиксы `.asbdef` и `.srvdsrv` ей неизвестны) и `name-not-stated`. Zip она не записывает; более старый zip по тому же пути остается как был, поэтому удалите его перед повторной попыткой.

## Что переносится в систему, а что нет

Проверено приведенными выше командами; столбец «в системе» описывает, что нужно объектам там. 2026-12-17 архив без пяти объектов, которые регистрируют что-то вне пакета (проект SEGW, сервис и модель, приложение BSP и его узел ICF), импортирован abapGit в одноразовый пакет песочницы A4H: все объекты активировались, тест `ZOSD_DEMO_HELLO` прошел. Остальное в этом столбце из этого репозитория не опробовано.

| Часть | В zip | Почему и что нужно в системе |
|---|---|---|
| `ZOSD_DEMO_HELLO` и его тест | да | Обычный ABAP. |
| Таблицы `ZOSD_FLEET_SHIP`, `_VOY`, `_STAT` | да, пустые | Определения DDIC переносятся; их строки - нет (ниже). |
| Элементы данных `ZOSD_FLEET_STATUS`, `ZOSD_FLEET_STATUS_TXT` | да (DTEL) | Типы двух полей `ZOSD_FLEET_STAT`. Средство поиска в системе берет типы параметров из элементов данных, поэтому они нужны полям. |
| Средство поиска `ZOSD_FLEET_STATUS_SH` | да | Элементарное, над `ZOSD_FLEET_STAT`; его параметры называют оба элемента данных. |
| `ZCL_OSD_FLEET_REPORT` и `ltcl_fleet` | да | Тест читает таблицы, поэтому проходит только тогда, когда в них есть начальные строки (seed). |
| `ZCL_OSD_FLEET_AUDIT` и `ltcl_audit` | да | Только чтение: подсчеты и результат; не пишет и не отображает журнал BAL. Его тестам нужны начальные строки (seed). |
| `ZCL_OSD_FLEET_BAL` и `ZCL_OSD_FLEET_BAL_VIEW` | да | Вызывают стандартный интерфейс `CL_BALI_*`. Перед запуском зарегистрируйте в целевой системе объект BAL `ZOSD_FLEET` и подобъект `AUDIT`. Записывающий класс фиксирует три журнала; его тест ABAP Unit пишет строки и помечен `DANGEROUS`. Для ожидаемых подсчетов нужны начальные строки (seed). |
| Проект SEGW `ZOSD_FLEET`, сервис `ZOSD_FLEET_SRV 0001`, модель `ZOSD_FLEET_MDL 0001` | да (IWPR, IWSV, IWMO) | Скомпилированы из YAML. Сервис еще нужно активировать в хабе шлюза (`/IWFND/MAINT_SERVICE`), прежде чем `/sap/opu/odata/sap/ZOSD_FLEET_SRV/` начнет отвечать. |
| `ZCL_ZOSD_FLEET_MPC`, `_MPC_EXT`, `_MPC_ANN`, `_DPC`, `_DPC_EXT` | да | Сгенерированные классы и написанный вручную `_DPC_EXT`. `VoyageSet` обслуживается SADL над `ZOSD_FLEET_VOY` через сгенерированный `_DPC`. |
| Приложение Fiori | да, как BSP `ZOSG_DEMO` (WAPA) | Источник данных в его манифесте перебазирован под расположение в BSP: `../../../../opu/odata/sap/ZOSD_FLEET_SRV/`, что соответствует `/sap/opu/odata/sap/ZOSD_FLEET_SRV/` относительно `/sap/bc/ui5_ui5/sap/zosg_demo/`. SAPUI5 по-прежнему загружается с ui5.sap.com (`index.html`), поэтому браузер должен иметь к нему доступ. |
| Отчет `ZOSD_FLEET_BALV` | да (PROG) | `CL_SALV_TABLE` над `ZCL_OSD_FLEET_BAL_VIEW=>MESSAGES`, стандартное чтение `CL_BALI_*`. Демонстрационное представление журнала флота; в системе те же журналы показывает SLG1. Его транзакция `ZGUI_OSD_FLEET_BALV` - обертка движка и в систему не переносится. |
| Отчет `ZOSD_FLEET_JOB` и `ZCL_OSD_FLEET_JOB` | да (PROG, CLAS) | Шаг задания и его планировщик используют только стандартные `JOB_OPEN`, `SUBMIT ... VIA JOB` и `JOB_CLOSE`. Шаг пишет журнал BAL через `ZCL_OSD_FLEET_BAL`, поэтому объект BAL нужно сначала зарегистрировать. В системе выпущенное задание выполняется через обычную фоновую обработку (SM37); локальный worker (процесс, который выполняет задания; `tools/osd-batch-runs.mjs`) принадлежит движку и в систему не переносится. |
| Отчеты `ZOSD_FLEET_VOYAGE`, `ZOSD_FLEET_READY` и `ZCL_OSD_FLEET_CHAIN` | да (PROG, CLAS), там не измерено | Стандартные `JOB_OPEN`, `SUBMIT ... VIA JOB`, `JOB_CLOSE` с `EVENT_ID`/`EVENT_PARAM` и `BP_EVENT_RAISE`; без собственных (private) расширений. Задание готовности закрывается до того, как выпущено задание рейса, поэтому оно ждет раньше, чем что-либо может вызвать его событие; это документированный SAP шаблон событий, измеренный только на open-steamgate. В системе вызванное событие запускает каждое задание, ожидающее `ZOSD_FLEET_VOYAGE_DONE` с этим параметром или без параметра, поэтому run ID разделяет цепочки; сначала зарегистрируйте событие в SM64 и дайте пользователю задания полномочие вызывать его, иначе задание рейса прервется после того, как его журнал сообщит OK. Задание готовности, у которого задание рейса прервалось, никогда не получит свое событие; рассчитывайте, что оно останется запланированным, пока кто-нибудь его не удалит (не измерено). `ROLLBACK` вызывающей стороны после неудачного `JOB_CLOSE` не отменяет задание, которое уже запустилось. Оба шага пишут журналы BAL под `ZOSD_FLEET/AUDIT`. |
| Отчет `ZOSD_FLEET_ALV` | да (PROG) | Обычный ABAP с `CL_SALV_TABLE`; в системе запускается как отчет (SE38/SA38). Его транзакция `ZGUI_OSD_FLEET_ALV` - собственная обертка движка и в систему не переносится. |
| Куб `ZC_OSD_FLEETCUBE` | да (DDLS) | Исходный код CDS; при активации система создает его SQL-представление `ZVOSDFLEETCUBE`, а из-за `@OData.publish: true` - сервис `ZC_OSD_FLEETCUBE_CDS`, который еще нужно активировать в хабе шлюза. Там его свойства сохраняют псевдонимы CDS (`VoyageId`, `ShipId`, ...), тогда как локальный движок отдает их в верхнем регистре (`VOYAGEID`, `SHIPID`, ...). |
| Классы AMDP `ZCL_OSD_FLEET_FUEL`, `ZCL_OSD_FLEET_SUMMARY` | да | Настоящий AMDP в системе на базе HANA: исходный код не переписывается для локального движка. Чтобы показать ожидаемые итоги, classrun нужны начальные строки (seed). |
| Узел ICF приложения | да, как SICF `/sap/bc/ui5_ui5/sap/zosg_demo` | Имя из пространства заказчика по пути, где система хранит свои приложения UI5. |
| Таблицы RAP `ZOSD_FLEET_VYG`, `_VYGD`, `ZOSD_FLEET_STOP`, `_STOPD` (глава 21) | да, пустые | Активные и черновые таблицы бизнес-объекта рейсов, независимые от манданта, класс поставки `A`. Имя таблицы в системе не длиннее 16 символов. Черновые таблицы - обычные таблицы, в которых поля черновика перечислены явно; без определения поведения система не использует их как черновые. |
| Представления `ZI_OSD_FLEET_VOYAGE`, `ZI_OSD_FLEET_STOP` | да (DDLS) | Корневая сущность представления с композицией и дочерняя сущность с ассоциацией к родителю, поверх активных таблиц. В системе активируются. |
| Определение поведения `ZI_OSD_FLEET_VOYAGE` и определение службы `ZUI_OSD_FLEET_VOY` | нет | Инструмент упаковки на этом теге не знает их суффиксов файлов abapGit (`.asbdef`, `.srvdsrv`) и поэтому отвергает их. В системе службе понадобилась бы еще привязка службы (service binding), которой в этом репозитории нет. |
| Пул поведения `ZBP_OSD_FLEET_VOYAGE` и `ZCL_OSD_FLEET_VOYAGE_EML` | нет | Оба опираются на определение поведения (`FOR BEHAVIOR OF`, `TYPE TABLE FOR CREATE` ...), поэтому в системе без него не активируются. |
| Приложение Voyages (`voyage/`) и его плитка | нет | Движок собирает его как второе BSP-приложение пака, `ZOSD_VOYAGE4`, а zip его не сериализует; плитка, как и у приложения флота, записана в `osd-pack.json`. |
| Плитка панели запуска | нет | Плитка - это `osd-pack.json`, который читает только панель запуска open-steamgate. В системе на inbound `AirshipFleet-display` в манифесте указывали бы каталог launchpad и целевое сопоставление; ни того, ни другого в zip нет. |
| Начальные строки (`data/*.tabu.json`) | нет | Понадобились бы две вещи, и ни одной здесь нет: `.conf.json` рядом с каждым `.tabu.json` (инструкция abapGit: какая таблица, какое условие) и запись `TABU <table>` в модуле развертывания (без нее инструмент отвергает строки как `not-in-manifest`). При наличии обеих строки были бы записаны в мандант входа в систему, что бы ни стояло в их `MANDT`. |
| `ZCL_OSD_FLEET_LIFT` и `ltcl_fleet_lift` | да | Обычный Open SQL над таблицами флота; после генерации поднятая область - обычный ABAP. Его HARMLESS-тесты читают начальные строки (seed), поэтому проходят только тогда, когда строки есть. `test/lift.mjs`, который заново генерирует область, требует open-steamgate и в систему не переносится. |
| `ZCL_OSD_FLEET_L2_MAINT` и его тестовый класс | да | Сгенерирован из `src/l2/maintenance_no_voyage.l2.yaml` компилятором L2 open-steamgate, но после генерации это обычный Open SQL. Его тестовый класс имеет `DANGEROUS`: он вставляет строки своих примеров в таблицы флота и снова удаляет их. В системе тесты предполагают, что ни у одного другого корабля на обслуживании нет рейса после 2027-03-01 и что ключи `X001`-`X003`/`X00001`-`X00007` свободны; существующая строка с таким ключом приведет к ошибке вставки, а teardown ее удалит, поэтому запускайте их только в песочнице. Файл правила и файлы `*.trace.json` / `*.trace.meta.json` - файлы этого репозитория и не переносятся. |
| `ZCL_OSD_FLEET_DOCTOR` | нет | Он обращается к «доктору» заданий open-steamgate `ZCL_OSD_JOB_DOCTOR`; в системе на тот же вопрос отвечают SM37 и журнал задания. |
| `ZCL_OSD_FLEET_TPL` | нет | Он формирует текст через `ZCL_OSD_TPL` и `ZCL_AJSON` среды выполнения open-steamgate; в системе нет ни того, ни другого, если оба не импортированы заранее. |
| Ночной набор и набор watch, `src/l3` (`ZCL_OSD_FLEET_NIGHT`, `ZCL_OSD_FLEET_WATCH`, их отчеты для заданий, правила, порты, настройки и classrun) | нет | Они читают и пишут общие таблицы L3 open-steamgate (`ZOSD_L3_ALERT`, `ZOSD_L3_PILE`, `ZOSD_L3_STAGE`, `ZOSD_L3_WORK`, `ZOSD_L3_RUN`, а набор watch еще таблицы регулятора и настроек), которых в этом модуле нет; если сначала импортировать эти таблицы, их код — это стандартные функциональные модули заданий и Open SQL. |
| C в ABAP, `src/iti` (`ZCL_WASM_MANDEL`, `ZCL_OSD_FLEET_ITI`, глава 18) | нет | Игрушка; ее не берут, чтобы модуль оставался флотом. Классы, которые генерирует abapiti, по записям самого abapiti выполнялись на A4H; этот из этого репозитория в системе не проверялся. |
| Транзакция `ZOSD_FLEET` и `ZCL_OSD_FLEET_TRAN` | нет | Класс реализует `ZIF_OSD_TRANSACTION`, интерфейс среды выполнения open-steamgate, которого в системе нет, поэтому ни того, ни другого нет в модуле развертывания. |
| `test/*.mjs`, `docs/`, `book/`, README | нет | Файлы этого репозитория, а не объекты ABAP. |

## Офлайн-импорт через abapGit

1. В песочнице создайте новый пронумерованный пакет, который не жалко выбросить, и откройте abapGit. Выберите **New Offline Repository**, назначьте этот пакет, выберите **Import zip**, затем **Pull zip**. Просмотрите список объектов и результаты активации. Zip не выбирает целевой пакет.
2. Запустите в песочнице `ZOSD_DEMO_HELLO` и его тест ABAP Unit; тест ABAP Unit должен пройти. `ZCL_OSD_FLEET_REPORT` тоже запускается, но печатает только заголовок, пока в таблицах флота нет строк, и `ltcl_fleet` падает по той же причине. Транзакции для проверки нет.
3. Если импорт прерывается на полпути, для следующей попытки используйте новые пронумерованные имена и новый пакет. Наблюдалось, что неудачный импорт SEGW оставляет строки в реестре; повторная попытка с теми же именами может привести к конфликту. Имя BSP-приложения должно быть не длиннее 15 символов.

Необязательное развертывание через `vsp` предназначено для той же границы A4H/одноразовой песочницы, с явным подтверждением цели и просмотренным списком объектов. Его операция `EDITSOURCE` **сохраняет и активирует**; это не пробный запуск. Для этого модуля документирован путь через офлайн-zip. Этот пак не развертывает представления CDS/SADL, AMDP, APC или транзакции.
