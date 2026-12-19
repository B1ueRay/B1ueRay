# REAL_WORLD — реальные города в SIDEWAYS SYNDICATE: право, данные, пайплайн, выбор города

Команда: World Tech + Legal (техарт открытого мира, GIS-инженер, игровой юрист).
Дата: декабрь 2026. Документ — рабочая позиция команды, а не юридическое заключение. Перед релизом на Steam его должен проверить юрист той юрисдикции, где зарегистрирован издатель (§10).

> **Решение клиента от 19.12.2026:** первые рынки — **Европа и США**. Флагман и DLC выбираются только из ЕС, Великобритании и США. Владивосток, который рассматривался раньше, **снят с флагмана**. Почему он был сильным кандидатом и почему отложен — в Приложении A.

> **Как проверяли источники.** Пункт 3.2.3 Google Maps Platform Terms прочитан напрямую на `cloud.google.com`; в документе стоит «Last modified August 26, 2026». Страницы `developers.google.com`, `osmfoundation.org`, `wiki.openstreetmap.org` и все серверы Overpass из нашей среды не открылись: сеть сессии их не пропускает. Их формулировки взяты из поисковой выдачи и помечены **[проверить по первоисточнику]**. Bbox в §8 подобран по опубликованным координатам: центр Signal Hill ≈ 33.79935 N, 118.16558 W. Запрос на живом сервере не запускался, сначала его нужно открыть в overpass-turbo (§8.3).

---

## 0. TL;DR

| Вопрос | Ответ |
|---|---|
| **Можно «взять всё из Google Maps»?** | **Нет.** ToS Google Maps Platform прямо запрещают скрейпинг, кэширование, оцифровку дорог и зданий со спутника, 3D-модели по 45°-снимкам, рельеф по Elevation API. Запрещено и показывать Google-контент рядом с «не-Google картой», а наш игровой мир именно такая карта. Photorealistic 3D Tiles разрешены только для визуализации и только онлайн, в билд их не вшить. Цитаты — в §1. |
| **Что можно** | Google-карта на маркетинговом сайте (с логотипом и атрибуцией). Художник может смотреть Street View, чтобы понять место. Трассировать по нему и класть скриншоты в ассеты нельзя. |
| **Легальный стек** | **OpenStreetMap (ODbL)** — дороги, здания, парковки, гаражи, пропсы. **Рельеф:** для США — **USGS 3DEP 1 м (public domain)**, для Англии — **лидар Environment Agency 1 м (Open Government Licence)**, для Польши — **NMT от GUGiK** [проверить лицензию], везде запасной вариант **Copernicus DEM GLO-30**. Пробелы в зданиях закрываем **Overture / Microsoft / Google Open Buildings**. Плюс свои фото- и дрон-экспедиции на hero-споты. Референсы — **Mapillary / Panoramax**. |
| **Флагман** | **Лос-Анджелес: Long Beach + Signal Hill + порт LA/LB + San Pedro + Palos Verdes.** Это родина Formula Drift (Round 1 на улицах Long Beach с 2006 года), крупнейший контейнерный порт Западного полушария, крутые холмы посреди плоского города, классические переулки, склады self-storage и свалки «pick-your-part». У США самый сильный рынок Steam и самые полные открытые данные. |
| **DLC** | **DLC-1: Манчестер + перевалы Peak District (Великобритания).** Левостороннее движение и праворульные машины, британские lock-up гаражи, Snake Pass, Cat and Fiddle, Winnats Pass, лидар OGL. **DLC-2: Варшава.** Город Гранд-финала Drift Masters, гаражи-«блашаки», промзоны времён ПНР. Альтернатива для DLC-2 — Рига. |
| **Bbox прототипа (Overpass)** | `33.790,-118.176,33.808,-118.154` (S, W, N, E), ≈ 2.0 × 2.0 км. **Signal Hill**: холм с перепадом около 100 м, нефтепромысел с качалками и сервисными дорогами, кварталы с переулками, большие парковки торговых центров, автосалоны. Запрос — §8. |
| **Атрибуция** | «© OpenStreetMap contributors» со ссылкой на openstreetmap.org/copyright: на стартовом экране, на карте и в титрах. Плюс строки USGS, Environment Agency, Copernicus. Тексты — §11. |

---

## 1. Вердикт по Google Maps / Google Earth

### 1.1. Прямые запреты (Google Maps Platform Terms of Service)

Источник: https://cloud.google.com/maps-platform/terms (проверено напрямую, «Last modified August 26, 2026»). Раздел 3.2.3 «Restrictions Against Misusing the Services»:

> **(a) No Scraping.** Customer will not export, extract, or otherwise scrape Google Maps Content for use outside the Services. For example, Customer will not: (i) pre-fetch, index, store, reshare, or rehost Google Maps Content outside the services; (ii) bulk download Google Maps tiles, Street View images, geocodes, directions, distance matrix results, roads information, places information, elevation values, and time zone details; (iii) copy and save business names, addresses, or user reviews; …

> **(b) No Caching.** Customer will not cache Google Maps Content except as expressly permitted under the Maps Service Specific Terms.

> **(c) No Creating Content From Google Maps Content.** Customer will not create content based on Google Maps Content. For example, Customer will not: (i) trace or digitize roadways, building outlines, utility posts, or electrical lines from the Maps JavaScript API Satellite base map type; (ii) create 3D building models from 45° Imagery from Maps JavaScript API; (iii) build terrain models based on elevation values from the Elevation API; … (v) construct an index of tree locations within a city from Street View imagery; … (vii) use Google Maps Content to improve machine learning and artificial intelligence models, including to train, test, validate or fine-tune the models.

> **(d) No Re-Creating Google Products or Features.** … Customer's product or service must contain substantial, independent value and features beyond the Google products or services.

> **(e) No Use With Non-Google Maps.** To avoid quality issues and/or brand confusion, Customer will not use the Google Maps Core Services with or near a non-Google Map in a Customer Application. For example, Customer will not (i) display or use Places content on a non-Google Map, (ii) display Street View imagery and non-Google Maps on the same screen, or (iii) link a Google Map to non-Google Maps Content or a non-Google Map.

Как эти пункты ложатся на наш проект:

| Что хотелось бы сделать | Какой пункт запрещает | Итог |
|---|---|---|
| Перенести со спутника дороги, здания, столбы, деревья | (c)(i), (c)(v) | **Нельзя** |
| Собрать здания по 45°-снимкам или 3D-виду | (c)(ii) | **Нельзя** |
| Рельеф из Elevation API или из меша 3D Tiles | (c)(iii), (a)(ii) | **Нельзя** |
| Скачать тайлы, Street View или высоты «на запас» | (a), (b) | **Нельзя** |
| Обучить генератор фасадов на Street View | (c)(vii) | **Нельзя** |
| Показать Google-контент рядом с нашей OSM-картой (миникарта, меню мира) | (e) | **Нельзя**, поэтому гибрид «наш мир + Google сверху» тоже исключён |

### 1.2. Photorealistic 3D Tiles (Map Tiles API)

Источник: Map Tiles API Policies, https://developers.google.com/maps/documentation/tile/policies **[проверить по первоисточнику]**. По выдаче на декабрь 2026:

- API — **только для визуализации карты**. Использование «не для визуализации» запрещено: анализ изображений, машинная интерпретация, детекция объектов, **offline-использование, извлечение геоданных**.
- Кэш — только в рамках §3.2.3 и с соблюдением `Cache-Control`/`ETag`.
- Свои 3D-объекты накладывать можно, если они **не извлечены, не обведены и не получены из самих тайлов**.
- Обязательны логотип Google Maps и динамическая строка поставщиков данных.

Что говорит Cesium:
- Экспорт Clips не работает с Google 3D Tiles «due to their terms of use».
- Скрейп тайлов и их импорт в Fortnite в ветке поддержки прямо назван нарушением ToS: https://community.cesium.com/t/is-it-possible-to-stream-google-3d-tiles-to-fortnite/27766 , https://community.cesium.com/t/saving-google-map-data/31228

Вывод для Steam-игры:
1. **Вшить тайлы в билд нельзя.** «Риппинг» через RenderDoc и импорт Google 3D Cities через Blosm с экспортом в UE нарушают (a), (b), (c) и Tiles Policies. Blosm технически это умеет (https://github.com/vvoovv/blosm/wiki/Import-of-Google-3D-Cities), но лицензия аддона (GPL) не даёт прав на данные Google.
2. **Стрим в рантайме** (Cesium for Unreal + ключ) технически возможен. Для нас это всё равно «нет», по четырём причинам:
   - коллизии и физика по мешу — это non-visualization use;
   - §3.2.3(e) запрещает смешивать Google-контент с OSM-миром;
   - каждая сессия игрока стоит денег. С 01.03.2025 Google заменил кредит $200 бесплатными лимитами по SKU (https://developers.google.com/maps/billing-and-pricing/march-2025);
   - условия меняются, ключ могут отозвать, и игра на Steam просто перестанет работать.

### 1.3. Google Earth / Google Maps для конечного пользователя

- **Google Earth Additional Terms** (ред. июнь 2025, https://www.google.com/help/terms_maps-earth/ **[проверить]**) запрещают «mass download or create bulk feeds of the content», а также создание продуктов на основе Earth.
- **Google Maps Additional Terms** (ред. 27.01.2026, https://www.google.com/help/terms_maps/) повторяют запрет массового скачивания.

Отсюда: скриншоты Google Earth как текстуры, Earth Studio как источник геометрии, «фотограмметрия по Google Earth» — **нет**.

### 1.4. Что МОЖНО

| Действие | Статус |
|---|---|
| Google-карта на сайте игры через Embed / JS API | Да: с логотипом и атрибуцией, без нашей карты на том же экране |
| Художник смотрит Street View, чтобы понять характер района | Общепринятая практика, но без трассировки, скриншотов в ассетах и копирования уникальных объектов (муралы, вывески). Основные референсы — свои фото + Mapillary / Panoramax |
| «Сделано по Google Maps» в маркетинге | **Нет.** Это и неправда: мир сделан из OSM |

**Итог.** Запрос клиента «бери всё из Google Maps» мы переформулируем как «реальный мир из открытых данных + наши экспедиции». Город получится тот же, реальный и узнаваемый, и права на каждый полигон будут нашими.

---

## 2. Легальный стек данных

### 2.1. Глобальная основа

| Слой | Источник | Лицензия | Что берём | Обязательства |
|---|---|---|---|---|
| Дороги, полосы, покрытия, мосты, ж/д, здания, парковки, гаражи, склады, свалки, промзоны, деревья, столбы | **OpenStreetMap** (снапшот Geofabrik) | **ODbL 1.0** | Почти всё векторное | Атрибуция + share-alike для *производной БД* (§2.3) |
| Пробелы в футпринтах | **Microsoft GlobalMLBuildingFootprints** | ODbL (https://github.com/microsoft/globalmlbuildingfootprints) | Контуры зданий, которых нет в OSM | Как у OSM |
| То же | **Google Open Buildings** | CC BY 4.0 **или** ODbL (https://sites.research.google/open-buildings/) | Контуры. В основном Глобальный Юг, для США и ЕС покрытие слабее | Атрибуция. Это **не** Google Maps, у продукта своя открытая лицензия |
| Сведённые слои (GeoParquet, ID GERS) | **Overture Maps** | Buildings / Transportation / Base — **ODbL**; Places — **CDLA-Permissive-2.0 / Apache-2.0** (лицензия на уровне записи с 09.2025; https://docs.overturemaps.org/attribution) | Высоты и этажность из нескольких источников | «© OpenStreetMap contributors, Overture Maps Foundation». Из Places берём только **тип** объекта, реальные названия бизнесов — никогда (§10) |
| Рельеф (fallback по всему миру) | **Copernicus DEM GLO-30** | Бесплатно, коммерческое использование не ограничено (https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf) | 30 м. **Это DSM**, крыши и деревья нужно чистить (§6.2) | Строка «produced using Copernicus WorldDEM-30 …» (§11) |
| Покрытие земли | **ESA WorldCover 10 м** | CC BY 4.0 | Маски растительности | Атрибуция |
| Уличные референсы | **Mapillary** (CC BY-SA 4.0), **Panoramax** | Открытые | Референсы, проверка тегов | Атрибуция, если кадры попадают в промо |
| Своё | Фото- и дрон-экспедиции (фотограмметрия, RTK-треки) | Наши права | Hero-споты: холм Signal Hill, развязки, причалы, перевалы | Разрешения на съёмку (§10.3) |

### 2.2. Национальные открытые данные под выбранные города

| Город | Рельеф | Здания / прочее | Лицензия |
|---|---|---|---|
| **Лос-Анджелес (флагман)** | **USGS 3DEP**: лидар-DEM 1 м, проект Los_Angeles_County_Lidar 2015–16 (https://www.sciencebase.gov/catalog/item/624e483dd34e21f82767a4f0), есть и пост-пожарный лидар 2025 года | В OSM уже импортированы контуры зданий LA County (LARIAC) с атрибутами, включая высоты (https://wiki.openstreetmap.org/wiki/Los_Angeles,_California/Buildings_Import). Свежесть высот проверяем | USGS: «All 3DEP products are public domain», ссылку на USGS просят указать (https://www.usgs.gov/3d-elevation-program/about-3dep-products-services) |
| **Манчестер + Peak District (DLC-1)** | **Environment Agency LIDAR Composite DTM / DSM 1 м**, покрытие >95 % Англии, точность исходных съёмок ±15 см RMSE (https://www.data.gov.uk/dataset/lidar-composite-dtm-2020-1m) | OSM в Великобритании одна из самых полных баз; в ней хорошо размечены `landuse=garages` | **Open Government Licence v3.0** + «© Environment Agency copyright and/or database right <год>» |
| **Варшава (DLC-2)** | **GUGiK NMT/NMPT** (лидар, 1 м) **[проверить: с 2020 года данные бесплатны, нужна точная формула атрибуции]** | OSM в Польше очень плотная (импорты BDOT) **[проверить]** | См. сайт GUGiK |
| *Рига (запас для DLC-2)* | **LĢIA** — лидар DTM/DSM | — | CC BY 4.0 (https://www.lgia.gov.lv/en/atvertie-dati) |

### 2.3. ODbL на пальцах

Опираемся на FAQ OSMF (https://osmfoundation.org/wiki/Licence/Licence_and_Legal_FAQ) и Community Guidelines (https://osmfoundation.org/wiki/Licence/Community_Guidelines). ODbL различает три вида результата:

1. **Produced Work — сама игра.** Меши, текстуры, рендер, геймплей. Лицензия на неё любая, share-alike **не действует**, нужна только атрибуция. Цитата из выдачи: share-alike «applies only to databases and not to "produced works"».
2. **Derivative Database — наш очищенный OSM-слой.** Например, граф дорог с исправленными ширинами или OSM, сведённый с Microsoft Buildings. Если такой слой стоит за публичной Produced Work, ODbL (раздел 4.6) требует **предложить эту базу или способ её получить** под ODbL.
3. **Collective Database — OSM рядом с нашими независимыми данными.** Споты, лут, сюжет лежат отдельно и с OSM не смешиваются. Наши данные остаются закрытыми (Collective Database Guideline, 2016).

**Подвох.** Наш JSON-граф дорог будет лежать в файлах игры, и из них легко вытащить существенную часть OSM. Это уже распространение производной базы. Порог «существенности» по Substantial Guideline ориентировочный: меньше 100 объектов разово, а для сложных way и relation и того меньше (https://osmfoundation.org/wiki/Community_Guidelines/Substantial_-_Guideline). Город его заведомо перекрывает.

**Что делаем:**
- Публикуем репозиторий **SIDEWAYS-OSM-derived** под ODbL: OSM-слой (GeoPackage/GeoJSON) + скрипты бейка. Конкурентам он ничего не даёт.
- Споты, лут и сюжет храним **отдельными таблицами**. С геометрией они связаны только через наши ID.
- Меши и текстуры остаются нашими как Produced Work.
- Атрибуция — §11.

---

## 3. Как это делали выпущенные игры

| Игра | Как сделан мир | Вывод для нас |
|---|---|---|
| **Microsoft Flight Simulator 2020/2024** | Снимки Bing. Фотограмметрия около 400 городов. **Blackshark.ai**: нейросеть по снимкам восстановила футпринты и этажность примерно 1,5 млрд зданий, фасады генерируются по региональным правилам. Дороги и объекты частично из OSM (https://techcrunch.com/2020/08/17/meet-the-startup-that-helped-microsoft-build-the-world-of-flight-simulator , https://community.openstreetmap.org/t/flightsim-2024-osm-data/122223) | Процедурные фасады по типологии работают. Автогенерация, по отзывам, «лучше, чем ничего, но далеко от хорошего», поэтому hero-споты делаем руками |
| **Test Drive Unlimited Solar Crown** | Гонконг-Айленд 1:1, 14 районов, 600+ км дорог. **Часть дорог шире реальных** ради драйва (https://gtplanet.net/tdusc-hong-kong-island-reveal-20230414) | Прецедент «1:1, но дороги +10–20 %». Американские улицы и так широкие, британские придётся расширять |
| **Forza Horizon 4 (2018, Великобритания)** и **FH6 (2026, Япония)** | Ручные, сжатые миры «по мотивам». В FH6 есть C1 и Харуна (https://news.xbox.com/en-us/2026/01/22/forza-horizon-6-developer-direct-breakdown-interview/) | Японию забрали FH6, Tokyo Xtreme Racer и JDM: Japanese Drift Master. Британскую сельскую местность — FH4. Наш козырь — **реальный город 1:1** и городской цикл находок, а не открыточная страна |
| **Tokyo Xtreme Racer (2025)** | Шуто «faithfully reproduced», 180+ км (https://store.steampowered.com/app/2634950/Tokyo_Xtreme_Racer) | Узнаваемая реальная дорожная сеть продаёт игру |
| **JDM: Japanese Drift Master** | Вымышленная Гунтама, собранная из реальных мест (https://store.steampowered.com/app/1153410) | Прямой конкурент по жанру. Мы уходим от Японии к LA |
| **The Crew / The Crew 2** | Вручную сжатые США около 5000 км², LA в уменьшенном виде | Сжатие страны — AAA-бюджет. Нам нужен один район 1:1 |
| **GTA V (Los Santos)** | Пародийный LA, сжатый, с вымышленными брендами | LA в играх почти всегда вымышленный или сжатый. **Реального Long Beach в масштабе 1:1 в дрифт-игре нет** |
| **Euro Truck Simulator 2 / ATS** | Масштаб примерно 1:19–1:20 | Дрифту такое сжатие не подходит |
| **BeamNG.drive (моды)** | Генераторы OSM + DEM: MapNG, TerraDrive, EarthNG (https://mapng.com , https://boxthislap.org/beamng-drive-real-world-map-generator-terradrive/) | Дороги из OSM генерируются хорошо, здания «не передают конкретные места». Значит: процедурная база + ручные hero-зоны |
| **Cities: Skylines** | Импортёры OSM (https://github.com/rdiekema/Cities-Skylines-Mapper) + heightmap | Путь OSM + DEM → игра отработан |
| **Blender BLOSM** | OSM + рельеф + (технически) Google 3D | OSM-часть подходит для превизов. Google-часть — **никогда** |
| **ArcGIS CityEngine** | Импорт OSM, правила CGA, экспорт в UE | Быстрые фасады. Лицензия CityEngine коммерческая, подложки Esri в игру не попадают |
| **Houdini (SideFX Labs)** | OSM Import / Filter / Buildings + Road Generator, HDA через Houdini Engine (https://sidefx.com/tutorials/city-building-with-osm-data) | **Наш офлайн-бейкер.** Дорогам нужен атрибут `width`; высоты берём из DEM, а не из OSM |
| **Cesium for Unreal** | Apache 2.0, стрим 3D Tiles | Только гео-якорь в редакторе с нашими тайлами. Google-тайлы не подключаем |
| **UE5 Fab** | Road Generator (OSM → Landscape Splines + PCG); Miami City Environment, собранный из OSM | Для прототипирования в UE. Финальный бейк — Houdini |

---

## 4. Архитектура пайплайна

```
 Geofabrik .osm.pbf ──osmium extract──► district.osm.pbf ─┐
 Overture / MS Buildings ──conflate──────────────────────┤
 USGS 3DEP 1 m | EA LIDAR 1 m | GUGiK | (GLO-30 fallback) ┤
 Дрон-фотограмметрия hero-спотов ────────────────────────┤
                                                         ▼
              [ GIS-стадия: Python (osmium, shapely, rasterio, osmnx) ]
              проекция, очистка тегов, граф дорог, футпринты, DTM
                                                         ▼
              [ Houdini-бейкер (HDA, детерминированный) ]
              тайлы 1×1 км: heightmap, меши дорог / перекрёстков / бордюров,
              здания по типологиям, инстансы пропсов, маски материалов
                                                         ▼
          ┌──────────────────────────────┴──────────────────────────┐
          ▼                                                         ▼
 [ UE5: World Partition, Nanite, HLOD, PCG,              [ Web-прототип: JSON 2×2 км,
   Level Instances hero-спотов,                            Three.js, тот же граф
   Physical Materials по surface ]                         и те же ширины ]
```

**Один источник правды** — версионированный снапшот OSM (дата + хэш) и правила бейка в git. Перед каждым релизом снапшот замораживается: это нужно и для атрибуции, и для share-alike.

---

## 5. Подготовка данных

1. **Снапшот.** Берём `north-america/us/california/socal-latest.osm.pbf` с https://download.geofabrik.de/ и вырезаем район:
   `osmium extract -b -118.40,33.70,-118.05,33.88 socal-latest.osm.pbf -o lb.osm.pbf`
   Формат bbox у osmium — `left,bottom,right,top`. Публичный Overpass в продакшне **не используем**. Его политика ориентирована примерно на 10 000 запросов в сутки на всё приложение, а коммерческим пользователям рекомендуют свой сервер или выгрузки (https://wiki.openstreetmap.org/wiki/Overpass_API).
2. **Проекции.** Ориджин ставим в центр района, меши держим у (0,0,0) каждого тайла.
   - LA — **EPSG:32611** (UTM 11N);
   - Манчестер — **EPSG:27700** (British National Grid, в ней же лидар EA);
   - Варшава — **EPSG:2180** (PL-1992, в ней данные GUGiK).
3. **Фильтр безопасности.** Удаляем `landuse=military` и `military=*`. Удаляем `name` / `brand` / `operator` у коммерческих объектов (§10). Убираем `addr:housenumber` у частных домов.
4. **Значения по умолчанию.** Где не хватает `lanes` / `width` / `surface` / `building:levels`, подставляем **региональные** таблицы §6.3/§6.4 и ставим флаг `_est=1`. QA по этому флагу видит, что проверять. Найденные ошибки можно вернуть в OSM.
5. **Conflation зданий.** Здание Overture/MS добавляем, только если оно пересекается с OSM-зданиями меньше чем на 30 % площади. Источник пишем в атрибут, от него зависит атрибуция.
6. **Сторона движения.** Каждому тайлу пишем `driving_side`: `right` для США и Польши, `left` для Великобритании (OSM-тег страны `driving_side=left`). От этого флага зависят ZoneGraph-полосы трафика, разметка, сторона парковки, правило «круговое по часовой / против» и спавн праворульных машин.

---

## 6. Продакшн-пайплайн UE5

### 6.1. Масштаб и размер мира

- **1:1** — главный тезис маркетинга: «проедь по реальному Long Beach». Отступления делаем точечно: переулки (`service=alley`) расширяем до 5,5–6 м, британские узкие улицы на hero-спотах — на +10–20 % (прецедент TDU SC).
- **Вертикальный срез:** Signal Hill + деловой центр Long Beach + кусок порта, около 6 км².
- **Релиз 1.0:** около 40 км² непрерывно: Long Beach, Signal Hill, Terminal Island, San Pedro, Palos Verdes. Плюс отдельный «каньонный» коридор (Angeles Crest или Mulholland, §12.2) как бесплатное обновление. Дальний город — силуэт в HLOD.

### 6.2. Рельеф

1. **Источник.** В США и Англии берём **лидарный DTM 1 м** (3DEP, EA). Это уже «голая земля»: крыш и деревьев нет, точность на уровне сантиметров. Огромное преимущество перед 30-метровым DSM.
2. **Fallback.** Где лидара нет, берём GLO-30 и превращаем DSM в DTM: маскируем футпринты и лес с буфером 5 м, заполняем дыры inpainting'ом, сглаживаем гауссом. Абсолютная точность GLO-30 — порядка < 4 м (LE90), поэтому на hero-спотах нужна дрон-съёмка.
3. **Вырезка дорог.**
   - Профиль по оси с шагом 2 м сглаживаем (Savitzky–Golay, окно 30–60 м) с лимитом уклона: ≤ 10 % для `primary`/`secondary`, ≤ 20 % для `residential`/`service`. В Signal Hill и Winnats Pass уклоны реальные, двузначные. Если есть тег `incline`, он приоритетнее.
   - Поперечный уклон (камбер) 2 % к бордюру. На серпантинах — вираж 4–7 %.
   - Рельеф прижимаем к коридору «ширина + 1 м», откосы 1:1.5–1:2.
   - Под зданием делаем площадку на min(высоты рельефа под футпринтом). На склоне получается цоколь с подпорной стенкой.
4. **UE5 Landscape.** 16-bit heightmap, 1 м на квад, секции 255×255, World Partition + Landscape Streaming Proxies. Дальние холмы — низкополигональный HLOD-меш.

### 6.3. Дороги: ширины, полосы, перекрёстки, бордюры, высоты

**Ширины по умолчанию**, если в OSM нет `width` / `width:carriageway`. Полосы берём из `lanes`, иначе из таблицы.

Региональная специфика:
- **США:** полосы 12 ft = 3.66 м на фривеях, 10–12 ft = 3.0–3.66 м на городских улицах. Жилые улицы широкие: **10–12 м от бордюра до бордюра** с парковкой по обе стороны. Для тандемов это подарок.
- **Великобритания:** полосы около 3.65 м на основных дорогах. Жилые улицы **узкие**, около 5–7 м при парковке по обе стороны — это и есть британский «челлендж».

| `highway` | Полос (по умолч.) | Полоса, м: США / UK / PL | Итого / прочее |
|---|---|---|---|
| motorway | 4–8 по `lanes`, иначе 4 | 3.66 / 3.65 / 3.75 | обочина 2.5–3.0, отбойник |
| trunk | 4 | 3.66 / 3.65 / 3.5 | обочина 1.5 |
| primary | 4 | 3.5 / 3.5 / 3.5 | — |
| secondary | 2 (США часто 4) | 3.4 / 3.25 / 3.25 | — |
| tertiary | 2 | 3.3 / 3.0 / 3.0 | — |
| residential | 2 | **итого 10.5 с парковкой** / итого 6.0 / итого 6.0 | парковка из `parking:*` или по региональному умолчанию |
| unclassified (UK — сельские дороги) | 2 | 3.0 / **итого 4.5–5.5** / 3.0 | живые изгороди и каменные стены вплотную (UK) |
| service=alley | — | итого 4.5–6.0 (LA alleys) / 3.0 (UK ginnel → игра 4.0) / 4.0 | без бордюров, бетон, мусорные баки, гаражные ворота |
| service=parking_aisle | — | итого 7.3 (США, 24 ft) / 6.0 / 6.0 | — |
| service=driveway | — | итого 3.0–3.6 | — |
| track | — | итого 3.0 | `tracktype` grade1–5 → μ и неровность |
| *_link | 1 | 4.0 | `oneway=yes` |

Модификаторы на каждую сторону:
- Парковка `parking:both|left|right` (или `parking:lane:*`): `parallel` +2.4 м, `diagonal` +4.5 м, `perpendicular` +5.5 м. На этих местах спавним припаркованные машины, часть из них — живые «находки».
- `sidewalk=*` → тротуар 1.8–2.5 м + бордюр.
- `cycleway=lane` → +1.5 м.
- `shoulder` → +1.5–3.0 м.

**Бордюры.**
- Высота по `kerb`: `raised` — **15 см** (США, 6 in) или 10–12.5 см (UK); `lowered` — 2–5 см; `flush` — 0. Если тега нет, ставим региональное умолчание везде, где есть тротуар.
- Бордюр — отдельный коллайдер с реальным профилем. В США это профиль curb & gutter: бордюр плюс бетонный лоток 45–60 см, у которого своё μ.
- Удар на скорости ломает диск, шину и геометрию подвески (связь с системой повреждений). Мягкий наезд подбрасывает колесо.

**Вертикаль.**
- `bridge=yes` + `layer=N` → дека, высота интерполируется между устоями. Пролёты — модульные меши.
- `tunnel=yes` → вырез + портал.
- Ноды с `ele` — жёсткие точки профиля.
- Крупные развязки (I-405 / I-710, мосты порта, M60 в Манчестере) — **hero-ассеты руками**, их бейк не трогает.

**Перекрёстки (алгоритм).**
1. Строим планарный граф: склеиваем узлы в радиусе 0.5 м, разрезаем по общим нодам, выкидываем микросегменты короче 2 м.
2. Для узла степени ≥ 3 строим offset-кривые всех ветвей. Соседние по углу кривые пересекаем — получаем полигон перекрёстка. Скругления: 6 м для residential, 10 м для secondary, 12–15 м для primary.
3. Режем ленты дорог по полигону, триангулируем. Высота — среднее профилей, к веткам плавный выход на 10 м.
4. Разметку ставим по `crossing`, `traffic_signals`, `stop` и `driving_side`. Американские четырёхсторонние «all-way stop» и британские мини-круговые — отдельные шаблоны.
5. ZoneGraph-полосы трафика (Mass AI, как в City Sample: https://dev.epicgames.com/documentation/unreal-engine/city-sample-quick-start-for-generating-a-city-and-freeway-in-unreal-engine-5) строим из того же графа: `lanes`, `oneway`, `turn:lanes`, `driving_side`.

**Покрытие → физика.** `surface` превращаем в Physical Material. Ниже — стартовые μ для шины Street, команда физики калибрует их под свою модель:

| `surface` | сухо | мокро | снег | лёд |
|---|---|---|---|---|
| asphalt | 1.00 | 0.70 | 0.30 | 0.10 |
| concrete (переулки LA, порт) | 0.95 | 0.70 | 0.30 | 0.10 |
| paving_stones | 0.85 | 0.55 | 0.25 | 0.08 |
| sett / cobblestone (Манчестер, Варшава-Прага) | 0.75 | 0.45 | 0.20 | 0.08 |
| compacted / gravel | 0.60 | 0.50 | 0.25 | 0.10 |
| ground / dirt | 0.55 | 0.35 | 0.20 | 0.08 |

Поверх — декали со своими μ: лужи, масло (в LA ещё и нефтепромысловые пятна), разметка (скользкая на мокром), рельсы, люки. Отдельная механика для LA: **первый дождь после засухи** поднимает масляную плёнку, и сцепление резко падает на первые 30–60 минут игрового времени. Это реальный эффект и хороший погодный ивент.

### 6.4. Здания

**Высота** — по первому доступному источнику:
1. `height` + `min_height`.
2. `building:levels` × этаж: 3.0 м жилой, 4.0 м коммерция, 5–6 м промышленность; плюс `roof:height`.
3. Overture `height` / `num_floors`. В LA есть ещё атрибуты импорта LA County.
4. Типологические умолчания по региону:

| Регион | Типология (форма футпринта / теги) | Умолчание |
|---|---|---|
| США | single-family `house` | 1–2 эт., двускатная или вальмовая крыша, гараж на 2 машины, драйвей |
| США | **«dingbat»-апартаменты** (иконичный LA: 2–3 эт. над открытыми карпортами) | `apartments` с футпринтом 15×40 м → 2 эт. + карпорт под зданием, проезд насквозь (дрифт-спот!) |
| США | strip mall (`retail`, вытянутый, перед ним парковка) | 1 эт. × 4.5 м, плоская кровля, парапет |
| США | tilt-up склад (`warehouse` / `industrial` > 2000 м²) | 9–12 м, плоская кровля, доки для фур |
| UK | terraced house (узкие футпринты ~5×10 м цепочкой) | 2 эт. + двускатная крыша, за домами переулок-«ginnel» |
| UK | мельница / пакгауз (`industrial`, красный кирпич) | 4–6 эт. × 3.5 м |
| UK | **lock-up гаражи** (`garages`) | 2.4 м, ряды боксов с подъёмными воротами |
| PL | «блок» ПНР (`apartments`, плита) | 5 или 10–11 эт. по ширине футпринта |
| PL | **«блашак»** — жестяные гаражи (`garages` / `garage`) | 2.2 м, рифлёный металл, ряды |

**Крыши:** `roof:shape` → straight skeleton. Без тега: многоквартирные дома — плоские, частные — скатные, гаражи — односкатные.

**Фасады:** модульные киты по типологиям + trim sheets. Окна ночью — рандомный эмиссив. Nanite + HISM. Коллизии — боксы.

**Hero-объекты** делаем руками по своим фото: холм Signal Hill с качалками, портовые краны и мосты, улицы трассы на Shoreline Drive. Права на объекты — §10.2.

### 6.5. Пропсы

Берём из OSM-нод и линий:
- `highway=street_lamp`; если их нет — генерируем с шагом 30–45 м;
- `traffic_signals`, `stop`, `crossing`, `bus_stop`;
- `natural=tree` / `tree_row` (в LA — пальмы по `species`/`genus`, иначе по району);
- `power=pole` / `line` (в LA характерные деревянные столбы и провода);
- `barrier=*` (chain-link заборы, бетонные Jersey-блоки);
- `man_made=petroleum_well` → **качалки** (анимированные, неломаемые);
- `man_made=crane`;
- `amenity=parking` (разметка по ориентации и `capacity`);
- `shop=storage_rental` (ворота и коридоры self-storage);
- `industrial=scrap_yard` (штабели машин-доноров).

PCG-скаттер по маскам: мусор, шины, тележки из супермаркетов, граффити (наши собственные).

**Ломаемость.** Знаки, заборы-сетки, конусы, мусорные баки, тележки ломаются. Бетон, опоры и качалки — нет. Удар о неломаемое = урон по зонам кузова.

### 6.6. Стриминг (UE5)

- **World Partition**, One File Per Actor. Две runtime-сетки:
  - `Main` для пропсов: ячейка **128 м**, loading range 384 м;
  - `Buildings`: ячейка **256 м**, loading range 768 м — примерно 10–14 с упреждения на 200 км/ч.
  - Ландшафт идёт через Streaming Proxies.
- **HLOD** — три уровня: кластер, квартал, силуэт.
- **Data Layers:** погода (мокрый асфальт, «первый дождь»), ночь, события (сходки, конусы клиппинга), сезон для DLC (снег в Peak District и Варшаве).
- **Level Instances** — по одному на hero-спот: каждым спотом владеет один левел-дизайнер.
- **Импорт из Houdini.** Манифест тайла (`tile_x_y.json`: меши, инстансы, материалы, хэш OSM) читает Python-импортёр UE. Перезапекаются только тайлы с изменившимся хэшем.
- **Стартовые бюджеты:** ≤ 2 500 draw calls, Nanite на зданиях и дорогах, VSM. Мелкие пропсы — инстансы с cull distance 150–250 м.
- **CI-проверки бейка:**
  - связность графа;
  - нет самопересечений перекрёстков;
  - уклоны в пределах лимитов;
  - ни одного здания на дороге;
  - доля `_est`-значений по тайлу;
  - корректный `driving_side`.

---

## 7. Лёгкая версия для web-прототипа (Three.js, `drift/`)

Код сейчас не трогаем. Ниже — предлагаемые пути и формат.

### 7.1. Офлайн-бейк (предложение: `drift/scripts/bake-osm.ts`)

1. Ответ Overpass (§8) → `osmtogeojson` → фильтр безопасности (§5.3).
2. Локальные метры от центра bbox (на 2 км равнопромежуточная проекция достаточно точна):
   `x = (lon − lon0) · cos(lat0) · 111 320`, `z = −(lat − lat0) · 110 574`.
3. Высоты: тайл USGS 3DEP 1 м (GeoTIFF) → `geotiff.js` → сетка **2 м** (1024×1024 на 2 км). Очистка не нужна, это уже DTM.
4. Дороги: ширины по §6.3 (регион US), упрощение Douglas–Peucker 0.5 м, шаг 2 м, сглаженный профиль.
5. Здания: высоты по §6.4, полигоны упрощаем до 0.3 м.
6. Споты: авто-кандидаты по §12.1, затем ручная правка.
7. Выход: `drift/public/maps/signal_hill.json`, ≤ 5 МБ gzip, с обязательным полем `attribution`.

### 7.2. Формат JSON

```json
{
  "meta": { "name": "Long Beach — Signal Hill", "osm_snapshot": "2026-12-19T00:00:00Z",
            "bbox": [33.790, -118.176, 33.808, -118.154], "origin": [33.799, -118.165],
            "units": "m", "y_up": true, "driving_side": "right", "region": "US", "version": 1 },
  "attribution": ["© OpenStreetMap contributors (ODbL) — openstreetmap.org/copyright",
                  "Elevation: U.S. Geological Survey, 3D Elevation Program (public domain)"],
  "terrain": { "res": 2, "w": 1024, "h": 1024, "minY": 0.0, "scale": 0.01,
               "heights_b64_int16": "..." },
  "roads": [ { "id": 123, "cls": "residential", "w": 10.5, "lanes": 2, "oneway": false,
               "surface": "asphalt", "kerb": 0.15, "gutter": 0.5, "sidewalk": [1.8, 1.8],
               "parking": ["parallel", "parallel"], "bridge": false, "layer": 0,
               "pts": [[x, y, z], ...] } ],
  "junctions": [ { "id": 9, "type": "all_way_stop", "poly": [[x, y, z], ...] } ],
  "buildings": [ { "id": 456, "kind": "dingbat", "h": 7.5, "minH": 0, "roof": "flat",
                   "carport": true, "base": 41.2, "poly": [[x, z], ...] } ],
  "areas": [ { "kind": "parking|oilfield|storage|scrapyard|industrial|park|grass",
               "surface": "asphalt", "poly": [[x, z], ...] } ],
  "props": [ { "t": "lamp|palm|pole|pumpjack|fence|dumpster|cart", "p": [x, y, z], "r": 0.0 } ],
  "spots": [ { "id": "sh_storage_01", "type": "storage_units", "tier": 1, "poly": [[x, z], ...] } ]
}
```

### 7.3. Рантайм в Three.js

- **Рельеф.** `PlaneGeometry(2048, 2048, 1023, 1023)` со смещением вершин. Высота под колесом — билинейная выборка из того же массива.
- **Дороги.** Ленты с камбером: бордюр L, кромка L, кромка R, бордюр R, плюс вертикальные грани бордюров и лоток. Склеиваем через `BufferGeometryUtils.mergeGeometries` по чанкам 256 м.
- **Здания.** `ExtrudeGeometry` со сдвигом на `base`, слияние по материалам. Окна — процедурный шейдер по высоте этажа.
- **Пропсы.** `InstancedMesh` на каждый тип; качалки анимируются шейдером.
- **Физика прототипа.** Пространственный хэш 16 м:
  - тип покрытия → μ с учётом погоды;
  - коллизия машины (OBB) с футпринтами по SAT;
  - бордюр — ступенька высотой `kerb`.
- **Чанки.** 8×8 по 256 м + frustum culling.
- **Атрибуция в UI.** Строка в углу экрана со ссылкой. Overpass в рантайме не вызывается никогда.

---

## 8. Overpass-запрос для прототипа (флагман: Long Beach / Signal Hill)

### 8.1. Почему этот квадрат

**S 33.790, W −118.176, N 33.808, E −118.154.**
- По широте: 0.018° ≈ 2.00 км.
- По долготе: 0.022° × 111.32 × cos 33.8° ≈ 2.04 км.
- Центр совпадает с опубликованными координатами Signal Hill (33.79935 N, 118.16558 W; https://en.wikipedia.org/wiki/Signal_Hill,_California).

Что внутри:
- холм с парком Hilltop Park на вершине и перепадом порядка 100 м (по топокартам максимум около 354 ft) — крутые серпантинные жилые улицы прямо в плоском городе;
- **нефтепромысел**: исторически холм не застраивали из-за добычи нефти (https://www.hmdb.org/m.asp?m=101509), поэтому есть сервисные дороги между качалками, бетонные площадки и заборы-сетки;
- кварталы Long Beach с **переулками** за домами;
- большие **парковки** торговых центров и автосалонов;
- склады и self-storage.

Для прототипа это весь цикл BRIEF: стоянки, заброшки, переулки, гаражи. Плюс серьёзный рельеф, на котором можно тестировать физику (дрифт под гору, перенос веса).

**Альтернативный квадрат — Downtown Long Beach + трасса Formula Drift на Shoreline Drive:** `33.758,-118.205,33.776,-118.183`. Внутри городская трасса, переулки центра, многоуровневые паркинги, край порта.

### 8.2. Запрос (Overpass QL)

```overpassql
/* SIDEWAYS SYNDICATE — прототип 2x2 км: Long Beach / Signal Hill (CA, USA).
   bbox: south,west,north,east */
[out:json][timeout:180][maxsize:536870912][bbox:33.790,-118.176,33.808,-118.154];
(
  // Дороги
  way["highway"];
  node["highway"~"^(street_lamp|traffic_signals|stop|give_way|crossing|bus_stop|turning_circle)$"];
  way["railway"];
  // Здания
  way["building"];
  relation["building"];
  way["building:part"];
  // Парковки, гаражи, склады, свалки, авто-сервисы
  way["amenity"~"^(parking|parking_space|fuel|car_wash)$"];
  relation["amenity"="parking"];
  way["shop"~"^(storage_rental|car_repair|tyres|car_parts|car)$"];
  node["shop"~"^(storage_rental|car_repair|tyres|car_parts|car)$"];
  way["industrial"~"^(scrap_yard|oil|warehouse|depot)$"];
  way["landuse"~"^(garages|industrial|commercial|retail|residential|construction|brownfield|grass|recreation_ground)$"];
  relation["landuse"~"^(industrial|retail|residential)$"];
  // Нефтепромысел
  node["man_made"="petroleum_well"];
  way["man_made"~"^(storage_tank|pipeline|crane|water_tower|reservoir_covered)$"];
  node["man_made"~"^(storage_tank|crane|water_tower|mast)$"];
  // Природа, парки
  way["natural"~"^(wood|scrub|grassland|bare_rock)$"];
  node["natural"~"^(tree|peak)$"];
  way["natural"="tree_row"];
  way["leisure"~"^(park|pitch|track|playground)$"];
  // Ограждения, ЛЭП
  way["barrier"];
  node["barrier"];
  node["power"~"^(pole|tower)$"];
  way["power"="line"];
);
out body geom qt;
```

Разовая отправка:

```bash
curl -sS -X POST https://overpass-api.de/api/interpreter \
  --data-urlencode "data@signal_hill.overpassql" -o signal_hill.osm.json
```

Предпочтительнее взять тот же квадрат из выгрузки Geofabrik:
`osmium extract -b -118.176,33.790,-118.154,33.808 socal-latest.osm.pbf -o signal_hill.osm.pbf`

### 8.3. Проверка перед бейком (обязательно: в нашей среде запрос не запускался)

1. Открыть запрос в https://overpass-turbo.eu. Убедиться, что в кадре вершина Signal Hill, качалки и окружающие кварталы. Если что-то не так, сдвинуть bbox, сохранив размер 0.018° × 0.022°.
2. Посчитать объекты:

   ```overpassql
   [out:json][bbox:33.790,-118.176,33.808,-118.154];
   (way["building"];); out count;
   (way["highway"];); out count;
   (way["highway"="service"]["service"="alley"];); out count;
   (node["man_made"="petroleum_well"];); out count;
   ```

   Ориентиры приёмки: ≥ 1 500 зданий, ≥ 300 way дорог, ≥ 20 переулков, ≥ 10 скважин.
3. Применить фильтр безопасности (§5.3).

---

## 9. Выбор города (только ЕС, Великобритания, США)

### 9.1. Входные данные

- **Аудитория Steam** (Steam Survey, октябрь 2026): английский — 39.0 %, упрощённый китайский — 22.0 %, русский — 10.1 %, испанский — 4.8 % (https://ixbt.games/en/news/2026/11/02/valve-nazvala-samye-populiarnye-videokarty-steam-v-oktiabre-2026-goda-i-podtverdila-vaznost-russkoi-lokalizacii.html). Самый большой платящий сегмент — англоязычный, прежде всего США.
- **Насыщенность сеттингов.**
  - Япония занята: FH6, Tokyo Xtreme Racer, JDM.
  - Британская сельская местность — FH4.
  - Майами — NFS Heat (Palm City) и Vice City в GTA VI.
  - LA в играх почти всегда пародийный или сжатый (GTA V, The Crew).
  - Реальный 1:1 **Long Beach / South Bay** в дрифт-игре **отсутствует**.
- **Дрифт-культура.**
  - Formula Drift проводит этап на улицах Long Beach с 2006 года; бетонные стены, «самая жёсткая трасса серии» (https://drivingline.com, https://news.formulad.com/2009/fd-live/live-from-round-1-streets-of-long-beach/).
  - Гранд-финал Drift Masters проходит в Варшаве на PGE Narodowy, в 2025 и 2026 годах (https://www.redbull.com/car-en/events/drift-masters-poland).
  - В Великобритании есть British Drift Championship, дрифт-трек Driftland и Japfest, «крупнейшее японское автошоу Европы» (https://en.wikipedia.org/wiki/Driftland).
  - Рига принимает Drift Masters 10 лет (https://www.liveriga.com/en/9433-drift-masters-riga-2026).
- **Правовой фон США.** В 2024 году Калифорния ужесточила законы о street takeovers. AB 2807, AB 1978 (эвакуация машин зрителей), AB 2186 (дрифт на частных парковках) и AB 3085 (https://www.gov.ca.gov/2024/09/23/governor-newsom-signs-bipartisan-bills-to-address-sideshows-and-street-takeovers/). Для маркетинга это значит: никакого прославления тейковеров, только легальная сцена (§10.4).

### 9.2. Матрица (1 — плохо, 5 — отлично)

| Город | Дрифт-культура | Узнаваемость | Рельеф / разнообразие | OSM + открытый рельеф | Свободная ниша | Риск (5 = низкий) | Цикл «найди машину» | Движение | **Итого** |
|---|---|---|---|---|---|---|---|---|---|
| **Лос-Анджелес (Long Beach / South Bay)** | **5** (FD Long Beach, тюнинг-культура SoCal) | **5** | 4 (Signal Hill, Palos Verdes, каньоны рядом) | **5** (импорт LA County + 3DEP 1 м PD) | 4 | 4 (тейковеры — только маркетинговая аккуратность) | **5** (переулки, self-storage, pick-your-part, мёртвые моллы) | правое | **37** |
| **Манчестер + Peak District** | 4 (BDC, Japfest, много JDM-импорта) | 4 | **5** (Snake Pass 8–9 %, Winnats ~11 %, Cat and Fiddle) | **5** (OSM UK + лидар EA 1 м OGL) | 3 (FH4 был в UK, но не Манчестер и не 1:1) | 5 | **5** (lock-ups, ginnels, мельницы, сараи на фермах) | **левое** | **36** |
| **Варшава** | **5** (финал Drift Masters, сильная польская сцена) | 3 | 2 (плоско; есть Висла, мосты, лес) | 4 (OSM PL + GUGiK [проверить]) | **5** | 5 | **5** (блашаки, промзоны ПНР, дворы Праги) | правое | **34** |
| Рига | 5 | 3 | 2 | 4 (+ LĢIA CC BY) | 5 | 5 | 5 (советские ГСК, аэродром Спилве) | правое | 34 |
| Бирмингем (UK) | 4 | 3 | 2 | 5 | 4 | 5 | 5 | левое | 33 |
| Детройт | 3 | 5 | 1 (плоско) | 5 | 4 | 4 | 5 (заброшенные заводы и моллы) | правое | 32 |
| Турин | 3 | 3 («Italian Job», Lingotto) | 4 (холмы, Альпы) | 4 | 5 | 5 | 3 | правое | 31 |
| Берлин (промзоны) | 2 | 5 | 1 | 5 | 4 | 5 | 3 | правое | 30 |
| Майами | 3 | 5 | 1 | 5 | **1** (NFS Heat, GTA VI) | 4 | 3 | правое | 27 |

### 9.3. Вердикт

**Флагман — Лос-Анджелес: Long Beach, Signal Hill, порт LA/LB, San Pedro и Palos Verdes.** Почему — с четырёх точек зрения:

- **Покупатель-энтузиаст.**
  - Это «Мекка» американского дрифта и JDM-тюнинга. Этап Formula Drift идёт на этих самых улицах, и игрок может прокатить их сам.
  - Цикл находок здесь самый естественный в мире: машины на драйвеях с табличкой «for sale», аукционы self-storage, свалки pick-your-part, мёртвые моллы.
- **Маркетолог.**
  - Максимальная узнаваемость. Трейлер «качалки на закате + дрифт под гору + портовые краны» сразу считывается как «настоящий LA, не Лос-Сантос».
  - Есть естественный партнёрский путь — легальная сцена (Formula Drift, трек-дни).
- **Продавец / издатель.**
  - Самый большой англоязычный сегмент Steam.
  - Минимум политических рисков.
  - Правовой режим понятный: §120(a) для зданий, тест Rogers для брендов, хотя бренды мы и так заменяем.
- **Техарт / GIS.**
  - Лучшие открытые данные в мире: лидар 1 м в public domain, импорт зданий LA County с атрибутами в OSM.
  - Широкие американские улицы почти не требуют подгонки под геймплей.
  - Связь с GDD: «Северный Порт» становится названием сюжетного **портового района / старого терминала**. Порт, промзоны, туман с моря (знаменитый «June Gloom» Южной Калифорнии) и холм над заливом на месте. Снег уходит в DLC.

**DLC-1 — Манчестер + Peak District (Великобритания).**
- **Левостороннее движение** — сильный дифференциатор и «праворульная» JDM-аутентичность.
- Британские **lock-up** гаражи, переулки за террасами, кирпичные мельницы, ретейл-парки.
- Перевалы Pennines в 30–60 минутах езды: Snake Pass A57, Cat and Fiddle A537, Winnats Pass около 11 % (https://en.wikipedia.org/wiki/Snake_Pass, https://www.rac.co.uk/drive/travel/driving-in-the-uk/driving-in-the-peak-district).
- Дождь и снег как реальная погода.
- Лидар EA под OGL.
- Технически нужен флаг `driving_side=left` (§5.6) и праворульные кокпиты.

**DLC-2 — Варшава.**
- Столица европейского дрифта по факту: Гранд-финал Drift Masters.
- Гаражи-«блашаки» и кооперативы ПНР — прямой европейский аналог наших ГСК. Сюда органично встают советские и восточноевропейские классики из ростера («Восток 07»).
- Зимний сезон, большой польский рынок Steam, низкий риск.
- **Альтернатива — Рига**: у неё сильнее открытый лидар и есть легендарная заброшка Спилве, но рынок меньше.

**Отклонены:**
- Майами — ниша занята.
- Берлин — нет дрифт-сцены, плоский рельеф.
- Детройт — плоский, а «заброшенный Детройт» — клише. Остаётся кандидатом в DLC-3 «Rust Belt».
- Турин — хорош для DLC-3 «Italian Job», но дрифт-культура там скромнее.

---

## 10. Право: бренды, здания, люди

### 10.1. Вывески, бизнесы, товарные знаки

- **По умолчанию все вывески, магазины, АЗС, моллы, операторы порта, свалки и storage-сети вымышленные.** У нас уже есть вымышленные бренды-спонсоры (GDD §13). Названия улиц, районов, холмов и бухт — факты, они остаются реальными.
- В США тест Rogers защищает художественное изображение реальной марки, если оно не вводит в заблуждение о спонсорстве. Прецеденты: E.S.S. v. Rockstar (2008, клуб в GTA: San Andreas) и **AM General v. Activision** (2020, Humvee в CoD; https://www.gamedeveloper.com/business/activision-scores-first-amendment-victory-in-humvee-trademark-lawsuit). Но после **Jack Daniel's v. VIP (2023)** Rogers не помогает, если марка используется как наш источник (мерч, логотип). Плюс суды — это дорого. Поэтому вымысел.
- **Диффамационный риск.** Реальная свалка или storage-сеть, показанная как место «серых» находок, — повод для претензии. Ещё одна причина переименовывать.
- **События и трассы.** «Formula DRIFT», «Grand Prix of Long Beach», «Drift Masters», «BDC», «Japfest» — товарные знаки. Нужна либо лицензия (это маркетинговый плюс), либо формат «по мотивам»: вымышленная лига Синдиката на тех же улицах.
- **Знаковые объекты** с собственным брендом и охраной товарного знака (например, лайнер Queen Mary в Long Beach) не становятся главным объектом кадра или маркетинга без лицензии. В фоне их можно показывать «как есть» или упрощённо [проверить у юриста США].
- **Реальные люди** (пилоты, ютуберы): в Калифорнии действует право на публичный образ (Cal. Civ. Code §3344). Без контракта ни имён, ни лиц.
- Машины — отдельная история (BRIEF: вымышленные бренды-архетипы).

### 10.2. Здания («свобода панорамы»)

- **США, 17 U.S.C. §120(a).** Изображать здания, видимые из публичных мест, можно (https://law.justia.com/codes/us/title-17/chapter-1/sec-120/). Скульптуры и муралы под это исключение не подпадают. Муралы в LA — частая основа исков, поэтому чужие не копируем, рисуем свои.
- **Великобритания, CDPA 1988 s.62.** Здания, а также скульптуры и работы художественного ремесла, постоянно стоящие в публичном месте, можно изображать, в том числе коммерчески **[проверить]**.
- **Польша.** Ст. 33 Закона об авторском праве: свобода панорамы для произведений, постоянно находящихся на общедоступных улицах и площадях **[проверить у юриста PL, включая коммерческие ограничения]**.
- **Франция и подобные юрисдикции — для будущих DLC.** Свободы панорамы может не быть совсем. Пример: подсветка Эйфелевой башни охраняется отдельно (https://petapixel.com/2017/10/14/photos-eiffel-tower-night-illegal/).

### 10.3. Люди, дома, номера, съёмка

- **Номера** — только генерированные.
  - США: формат калифорнийского номера, но серия заведомо невыданная, или вымышленный штат / «dealer plate».
  - UK: формат AB12 CDE с невыдаваемыми буквосочетаниями.
  - PL: формат WX 12345 с несуществующим кодом повята.
  - Основание: в ЕС номер и VIN могут быть персональными данными, если их можно связать с владельцем (CJEU C-319/22, 2023; https://www.twobirds.com/en/insights/2023/global/decoding-data-ecjs-verdict-on-vehicle-identification-numbers-as-personal-data). Для США дополнительно CCPA.
- **Частные дома.** Геометрию берём, номера домов и узнаваемые частные детали — нет. «Частный гараж (по слухам)» всегда вымышленный. Машины «for sale» на драйвеях — генерируемые.
- **Экспедиции.**
  - Лица и номера блюрим до попадания кадров в репозиторий.
  - Порт и промзоны снимаем только с публичных мест или по письменному разрешению.
  - Дроны в США — по правилам FAA Part 107. Порт LA/LB и аэропорт Long Beach — зоны ограничений, нужны авторизации LAANC.
  - Дроны в UK — по правилам CAA.

### 10.4. Маркетинг и уличные гонки

- Учитывая законы Калифорнии 2024 года, в маркетинге **не используем** слова «takeover» и «sideshow». Не показываем перекрытые перекрёстки с толпой.
- Синдикат — **легальная лига**: закрытые улицы на ивенты, трек-дни, судьи. В игре это и так «сообщество, не банда» (GDD).
- Дисклеймер на старте и в Steam: «Не повторяйте на дорогах общего пользования. Дрифт — на треке».

---

## 11. Атрибуция: точные тексты и места

**Где показывать.** Гайдлайн атрибуции OSMF от 25.06.2021 для игр допускает «a splash screen on application startup, in the game view, during gameplay, on the credits page, in the menu, or in another suitable location», а подробности — в легко доступном месте (https://osmfoundation.org/wiki/Licence/Attribution_Guidelines **[проверить по первоисточнику]**). Наши места:
1. Стартовый экран: короткая строка, не меньше 3 с, читаемо.
2. Миникарта и карта мира: «© OpenStreetMap» постоянно.
3. Меню «Data Licenses / Лицензии данных» в настройках и в титрах: полный текст.
4. Страница Steam: блок «Legal».
5. Web-прототип: строка в углу со ссылкой.
6. Трейлеры с картой мира: финальная плашка.

**Короткая строка:**
- EN: `Map data © OpenStreetMap contributors · Elevation: USGS 3DEP`
- RU: `Картографические данные © участники OpenStreetMap · Рельеф: USGS 3DEP`

**Полный текст (базовая игра + DLC):**

```
Map data © OpenStreetMap contributors. Available under the Open Database License (ODbL) v1.0:
https://www.openstreetmap.org/copyright
The OpenStreetMap-derived database used to build this game's world is available under the ODbL at:
<URL репозитория SIDEWAYS-OSM-derived>

Elevation (USA): U.S. Geological Survey, 3D Elevation Program (3DEP). Public domain.

Building data (where used): Overture Maps Foundation (ODbL / CDLA-Permissive-2.0);
Microsoft Global ML Building Footprints (ODbL).
Fallback elevation (where used): produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and
© Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA;
all rights reserved.
Land cover: © ESA WorldCover project, contains modified Copernicus Sentinel data (CC BY 4.0).

[DLC Manchester & Peak District]
Contains public sector information licensed under the Open Government Licence v3.0.
LIDAR: © Environment Agency copyright and/or database right <год версии>. All rights reserved.

[DLC Warsaw]  Elevation: Główny Urząd Geodezji i Kartografii (GUGiK) — <формулировка по условиям GUGiK, проверить>.
[If Riga]     Elevation: © Latvijas Ģeotelpiskās informācijas aģentūra (LĢIA), CC BY 4.0.

All shop names, brands, companies and events in the game are fictional unless stated otherwise.
Any resemblance to real businesses is coincidental.
```

> Годы в строках Copernicus и EA сверяем с конкретной скачанной версией: https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf и карточка датасета на data.gov.uk.

---

## 12. Споты для цикла «найди машину» — EU/US-эквиваленты

### 12.1. Соответствие типов локаций BRIEF реалиям США, Великобритании и ЕС

| Тип в BRIEF | США | Великобритания | Польша / Восточная Европа | Как искать в OSM |
|---|---|---|---|---|
| **Обычная стоянка** | Парковка стрип-молла или big-box, многоуровневый паркинг, ночные «Cars & Coffee» | Ретейл-парк, многоуровневый паркинг | Парковка гипермаркета, стоянки блоков | `amenity=parking` + `parking=surface\|multi-storey`, площадь > 3 000 м² |
| **Заброшенная стоянка** | **Мёртвый молл (dead mall)**, закрытый big-box, старый drive-in | Закрытый ретейл-парк, бывший аэродром времён Второй мировой | Заброшенный завод ПНР, бывший аэродром | `disused:shop=mall`, `abandoned:*`, `landuse=brownfield`, `aeroway=runway` + `disused=yes` |
| **Переулок** | **Alley** за домами и стрип-моллами (бетон, мусорные баки, гаражные ворота) | **Ginnel / back alley** за террасами, мощёные «setts» | Дворы-колодцы кам'яниц, проезды между блоками | `highway=service` + `service=alley\|driveway` |
| **Гаражный кооператив** | **Self-storage** (ряды боксов, аукционы брошенных юнитов) | **Lock-up гаражи** у муниципальных кварталов | **«Блашаки»** и гаражные кооперативы | `shop=storage_rental`; `landuse=garages`, `building=garages` |
| **Частный гараж (по слухам)** | **Barn find** на ранчо, драйвей с «for sale», estate sale | Сарай на ферме в Pennines, «project car» с объявления | Стодола в деревне Мазовии | Вымышленный объект; `building=barn` / `farm_auxiliary` для окружения |
| *Новый тип (предложение): Свалка / разборка* | **Pick-your-part / junkyard**: детали + редкие доноры | **Scrapyard / breaker's yard** | Szrot / autozłom | `industrial=scrap_yard` |
| *Новый тип (предложение): Аукцион* | Аукцион штрафстоянки / storage unit auction | Police auction | Licytacja komornicza | Механика аукциона, привязана к стоянке или складу |

**Правила авто-поиска кандидатов при бейке:**
- «серпантин»: ≥ 3 поворота радиусом < 30 м на каждые 500 м;
- «под гору»: уклон > 8 % в поворотах;
- «промзона»: пустые петли `service` внутри `landuse=industrial`;
- «мёртвый молл»: `shop=mall` с признаками `disused` или парковка > 20 000 м² при почти нулевой плотности POI.

### 12.2. Лос-Анджелес / Long Beach (флагман)

1. **Signal Hill.** Крутые жилые улицы с поворотами на холме, сервисные дороги нефтепромысла между качалками. Дрифт под гору, виды на порт и даунтаун. Hero-спот трейлера.
2. **Терминалы порта LA/LB и Terminal Island** (вымышленные операторы). Огромный ровный бетон, краны, контейнеры как динамические стены, рельсы. Сюжетная арка «Северный Порт»: старый терминал. Порт LA — самый загруженный контейнерный порт Западного полушария (https://www.portoflosangeles.org).
3. **Промзоны Wilmington / Carson / Harbor Gateway.** Tilt-up склады, площадки фур, ж/д ветки. Типы «переулок» и «заброшка».
4. **Pick-your-part свалки** (вымышленная сеть). Детали, доноры, слухи о редких машинах.
5. **Self-storage.** Коридоры между рядами боксов — тесная джимхана. Аукционы брошенных юнитов — главный способ находок в США.
6. **Переулки Long Beach и LA.** Бетон, мусорные баки, гаражные ворота, проезды под dingbat-карпортами. Тандемы на узком.
7. **Мёртвые моллы и закрытые big-box.** Гигантские пустые парковки, трещины, плохая разметка — классическая «заброшенная стоянка».
8. **Downtown Long Beach: Shoreline Drive** (улицы этапа FD, формат «по мотивам» без бренда). Бетонные стены на ивентах лиги Синдиката.
9. **Palos Verdes.** Прибрежные виражи над океаном. **Реальная деталь [проверить]:** в оползневой зоне Portuguese Bend дорога постоянно деформируется. Это реалистичный «живой» асфальт с волнами — уникальная фича для физики подвески.
10. **Бетонный канал реки Лос-Анджелес** (культовая кино-локация). Только как организованный ивент: в реальности въезд запрещён.
11. **Каньонный коридор** (отдельная карта / бесплатное обновление): Angeles Crest Highway или Mulholland. Горные «тоге»-заезды, американский ответ Харуне.

### 12.3. Манчестер + Peak District (DLC-1)

1. **Lock-up гаражи** муниципальных кварталов: британский ГСК, хаб находок.
2. **Ginnels и переулки за викторианскими террасами:** брусчатка (низкое μ на мокром), узко, парковка вдоль домов.
3. **Trafford Park и промзоны** (вымышленные операторы): склады, доки канала, рельсы.
4. **Salford Quays / доки** — бетон у воды, ночные заезды.
5. **Snake Pass (A57):** перевал через Pennines, высота около 510 м, длинные связки поворотов.
6. **Cat and Fiddle (A537):** знаменитая и опасная дорога. В реальности там камеры средней скорости, в игре это хорошая тема для ивента «по правилам».
7. **Winnats Pass:** известняковое ущелье, уклон около 11 %, дрифт под гору на мокром.
8. **Бывшие аэродромы** (тип): в Великобритании на таких проходят реальные drift-дни.
9. **Многоуровневые паркинги и ретейл-парки** (вымышленные сети): спирали пандусов, джимхана.
10. **Сараи на фермах Pennines:** barn finds британской классики и праворульных JDM-импортов.

### 12.4. Варшава (DLC-2)

1. **Ряды «блашаков»** у блоков (Брудно, Урсынов, Таргувек): европейский ГСК, хаб находок.
2. **Бывшая автомобильная промзона на Жерани** (без исторического бренда завода): цеха, рельсы, пустыри.
3. **Дворы и проезды Праги-Пулноц:** кирпичные кам'яницы, брусчатка, арки.
4. **Речные порты Висли** (Порт Праски, Жерань): бетонные набережные.
5. **Огромные парковки спальных районов и гипермаркетов** (вымышленные сети).
6. **Офисный «Мордор» на Служевце:** пустые ночные паркинги и развязки.
7. **Стадионная арена финала** (вымышленный стадион, формат «по мотивам» финала Drift Masters): соревновательная кульминация DLC.
8. **Зимние лесные дороги Мазовии:** снег, свободный дрифт с погодным множителем. Реальный Кампиносский национальный парк не используем.
9. **Деревенские стодолы:** barn finds польской и советской классики.
10. **Мосты и развязки Вислострады:** ночные тандемы.

---

## 13. План работ

| Шаг | Кто | Срок | Результат |
|---|---|---|---|
| Прогнать запрос §8 в overpass-turbo, при необходимости поправить bbox | GIS | 0.5 дня | Утверждённый bbox |
| Скачать тайл USGS 3DEP 1 м под Signal Hill, написать бейк-скрипт JSON (§7) | GIS + программист прототипа | 1–2 нед. | `signal_hill.json` + экран атрибуции |
| Публичный репозиторий SIDEWAYS-OSM-derived (ODbL) | GIS + юрист | к первому публичному билду | Share-alike выполнен |
| Экспедиция в Long Beach: Signal Hill, порт с публичных точек, переулки, storage, Palos Verdes | Техарт + продюсер | до вертикального среза | Свои референсы и фотограмметрия hero-спотов |
| Houdini HDA: дороги / перекрёстки / здания / пропсы с региональными таблицами и `driving_side` | Техарт | вертикальный срез | Детерминированный бейк около 6 км² |
| Юр-проверка: товарные знаки событий (FD, Drift Masters), Queen Mary и hero-объекты, §3344, CDPA s.62, ст. 33 PL, лицензия GUGiK, форматы номеров, дроны (FAA/CAA) | Юрист | до анонса страницы Steam | Заключение |
| Переговоры о партнёрстве с легальной сценой (Formula Drift / местные трек-дни) | Маркетинг | до анонса | Лицензия или формат «по мотивам» |

---

## Приложение A. Почему Владивосток был сильным кандидатом и почему отложен

По культуре это лучший кандидат в мире вне Японии: праворульные японские машины с 1990-х, ледовый дрифт, RDS-Восток на Primring (https://visit-primorye.ru/en/news/drift-i-avtosport-vo-vladivostoke). Рельеф уникальный: сопки, Золотой и Русский мосты. Сеттинг почти дословно совпадает с «Северным Портом» из GDD.

Отложен по решению клиента: первыми идут рынки ЕС и США. Против него также играют:
- низкая глобальная узнаваемость;
- репутационный риск российского сеттинга для западных продаж (прецедент — кампания вокруг Atomic Heart, 2023: https://www.pcgamer.com/ukraine-wants-valve-microsoft-and-sony-to-stop-selling-atomic-heart-in-the-country);
- слабая монетизация RU-сегмента Steam из-за платёжных ограничений (https://dtf.ru/howto/4737491-popolnenie-steam-v-2026-godu).

Возможен как поздний DLC, если издатель будет вне РФ, контент — полностью вне политики, а военных объектов не будет. Наработки по нему сохраняются: bbox Чуркин / Золотой мост `43.090,131.888,43.108,131.913`.

---

## 14. Источники

- Google Maps Platform ToS §3.2.3 — https://cloud.google.com/maps-platform/terms ; Service Specific Terms — https://cloud.google.com/maps-platform/terms/maps-service-terms ; Map Tiles API Policies — https://developers.google.com/maps/documentation/tile/policies ; биллинг с 03.2025 — https://developers.google.com/maps/billing-and-pricing/march-2025
- Google Earth Additional Terms — https://www.google.com/help/terms_maps-earth/ ; Google Maps Additional Terms — https://www.google.com/help/terms_maps/
- Cesium: ToS / Terms for Google / Attribution guide — https://cesium.com/legal/terms-of-service/ , https://cesium.com/legal/terms-for-google/ , https://cesium.com/learn/ion/content-usage-and-attribution-guide/
- OSM: https://www.openstreetmap.org/copyright ; Attribution Guidelines — https://osmfoundation.org/wiki/Licence/Attribution_Guidelines ; Legal FAQ — https://osmfoundation.org/wiki/Licence/Licence_and_Legal_FAQ ; Substantial — https://osmfoundation.org/wiki/Community_Guidelines/Substantial_-_Guideline ; Community Guidelines — https://osmfoundation.org/wiki/Community_Guidelines ; Produced Work — https://wiki.openstreetmap.org/wiki/Open_Data_License/Produced_Work_-_Guideline ; Overpass — https://wiki.openstreetmap.org/wiki/Overpass_API ; Geofabrik — https://download.geofabrik.de/
- LA County Buildings Import в OSM — https://wiki.openstreetmap.org/wiki/Los_Angeles,_California/Buildings_Import , https://github.com/osmlab/labuildings
- USGS 3DEP (public domain) — https://www.usgs.gov/3d-elevation-program/about-3dep-products-services ; LA County Lidar — https://www.sciencebase.gov/catalog/item/624e483dd34e21f82767a4f0 ; каталог 1 м — https://catalog.data.gov/dataset/1-meter-digital-elevation-models-dems-usgs-national-map-3dep-downloadable-data-collection
- Environment Agency LIDAR Composite DTM (OGL) — https://www.data.gov.uk/dataset/lidar-composite-dtm-2020-1m , https://environment.data.gov.uk/dataset/9ba4d5ac-d596-445a-9056-dae3ddec0178
- LĢIA open data — https://www.lgia.gov.lv/en/atvertie-dati
- Overture — https://docs.overturemaps.org/attribution ; Microsoft Buildings — https://github.com/microsoft/globalmlbuildingfootprints ; Google Open Buildings — https://sites.research.google/open-buildings/
- Copernicus DEM — https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM ; лицензия — https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf
- Игры: MSFS / Blackshark — https://techcrunch.com/2020/08/17/meet-the-startup-that-helped-microsoft-build-the-world-of-flight-simulator ; FS2024 и OSM — https://community.openstreetmap.org/t/flightsim-2024-osm-data/122223 ; TDU SC — https://gtplanet.net/tdusc-hong-kong-island-reveal-20230414 ; TXR — https://store.steampowered.com/app/2634950/Tokyo_Xtreme_Racer ; FH6 — https://news.xbox.com/en-us/2026/01/22/forza-horizon-6-developer-direct-breakdown-interview/ ; JDM — https://store.steampowered.com/app/1153410 ; BeamNG-генераторы — https://mapng.com , https://boxthislap.org/beamng-drive-real-world-map-generator-terradrive/ ; Blosm — https://github.com/vvoovv/blosm ; Houdini OSM — https://sidefx.com/tutorials/city-building-with-osm-data ; UE City Sample — https://dev.epicgames.com/documentation/unreal-engine/city-sample-quick-start-for-generating-a-city-and-freeway-in-unreal-engine-5 ; World Partition — https://dev.epicgames.com/documentation/unreal-engine/world-partition-in-unreal-engine
- Дрифт-сцена: FD Long Beach — https://news.formulad.com/2009/fd-live/live-from-round-1-streets-of-long-beach/ , https://racer.com/2025/04/06/aasbo-wins-formula-drift-long-beach-opener/ ; Drift Masters Warsaw — https://www.redbull.com/car-en/events/drift-masters-poland ; Driftland / BDC — https://en.wikipedia.org/wiki/Driftland , https://en.wikipedia.org/wiki/British_Drift_Championship ; Riga — https://www.liveriga.com/en/9433-drift-masters-riga-2026
- География: Signal Hill — https://en.wikipedia.org/wiki/Signal_Hill,_California , https://www.hmdb.org/m.asp?m=101509 ; Port of LA — https://www.portoflosangeles.org ; Snake Pass — https://en.wikipedia.org/wiki/Snake_Pass ; Peak District — https://www.rac.co.uk/drive/travel/driving-in-the-uk/driving-in-the-peak-district ; Winnats Pass — https://en.wikipedia.org/wiki/Winnats_Pass
- Рынок: Steam Survey окт. 2026 — https://ixbt.games/en/news/2026/11/02/valve-nazvala-samye-populiarnye-videokarty-steam-v-oktiabre-2026-goda-i-podtverdila-vaznost-russkoi-lokalizacii.html
- Право: законы Калифорнии о takeovers (2024) — https://www.gov.ca.gov/2024/09/23/governor-newsom-signs-bipartisan-bills-to-address-sideshows-and-street-takeovers/ ; AM General v. Activision — https://www.gamedeveloper.com/business/activision-scores-first-amendment-victory-in-humvee-trademark-lawsuit ; 17 U.S.C. §120 — https://law.justia.com/codes/us/title-17/chapter-1/sec-120/ ; Эйфелева башня — https://petapixel.com/2017/10/14/photos-eiffel-tower-night-illegal/ ; CJEU C-319/22 — https://www.twobirds.com/en/insights/2023/global/decoding-data-ecjs-verdict-on-vehicle-identification-numbers-as-personal-data
