# Рынок: площадка авто-объявлений в Испании

Дата исследования: 26.12.2026.

**Как читать.** Сами сайты открыть не удалось (сетевой доступ среды закрыт), поэтому факты взяты из выдержек веб-поиска по указанным URL, а не из полного текста страниц.

- ✅ — в выдержке из официального источника
- 🟡 — вторичный источник или один источник
- ❓ — не подтверждено: старые данные, противоречие или общее знание рынка

Перед запуском всё с 🟡 и ❓ нужно сверить. С 1 января 2027 могут измениться пошлины DGT и таблицы стоимости Hacienda: держать их в конфиге с датой и ссылкой, не в коде.

## 1. Функции AUTO.RIA

| Блок | Что есть | Статус |
|---|---|---|
| Проверки VIN | Сверка с госреестрами, базами производителей, дилеров, страховых; пробег, число владельцев; авто из-за рубежа до ~8 ч | ✅ [about-checks](https://auto.ria.com/uk/about-checks/), [check-car](https://auto.ria.com/uk/check-car/) |
| Осмотр | Проверка на СТО-партнёрах; выездная проверка с мая 2025 | ✅ [technicalcheck](https://auto.ria.com/technicalcheck/kalush/), 🟡 [thepage.ua](https://thepage.ua/ua/news/finansuvannya-ta-perevirki-yak-autoria-zminila-kupivlyu-avto-u-2025-roci) |
| Средняя цена | Страницы статистики по городу, марке, кузову | ✅ [price](https://auto.ria.com/uk/legkovie/price/) |
| Публикация | 3 бесплатные публикации после подтверждения данных | ✅ [add_auto](https://auto.ria.com/uk/add_auto.html) |
| Пакеты | Пакет публикаций дешевле поштучной до 42% | ✅ [top-optom](https://auto.ria.com/uk/help/top-optom) |
| Тарифы дилеров | Пакеты с включёнными публикациями (30…300) и скидкой на ТОП (0…15%) | ✅ [dealer](https://auto.ria.com/company/add/dealer/); цены не найдены |
| Финансирование | Заявки онлайн, с сентября 2022 | 🟡 thepage.ua, выше |
| Чат, видеозвонок, расширенный поиск, новые авто | Приложение | ✅ [App Store](https://apps.apple.com/us/app/-/id1083363297) |
| API | Публичный API б/у авто | ✅ [docs](https://docs-developers.ria.com/en/used-cars/parameters/how_to_work_with_parameters) |
| Сравнение, избранное, сохранённый поиск с уведомлениями, обмен, аукцион, отзывы, новости, кабинет дилера | Поиском не подтверждены | ❓ сверить вручную |

## 2. Конкуренты в Испании

### Цены

| Площадка | Частник | Дилер | Источник |
|---|---|---|---|
| coches.net | Бесплатно; 60 дней, до 15 фото (возраст данных неизвестен); продвижение платное, **цена не найдена** | Не найдено | 🟡 [Mapfre](https://www.motor.mapfre.es/consejos-practicos/consejos-para-ahorrar/donde-vender-coche-usado/), [Motorpasión](https://www.motorpasion.com/otros/vender-el-coche-por-internet-las-mejores-paginas-en-espana-y-sus-trucos/amp) |
| Milanuncios | Бесплатно с лимитами; есть платные объявления, кредиты, destacados; **цифры не найдены** | Не найдено | 🟡 [llms-full.txt](https://www.milanuncios.com/llms-full.txt) |
| Wallapop | Опция механической защиты от 69 € | **Pro Coches от 65 €/мес**; Advanced (>20 авто, до 50 фото) по запросу | ✅ [Wallapop Pro](https://es.wallapop.com/wallapop-pro-cars), 🟡 [Autofácil](https://www.autofacil.es/wallapop-garantias-taller-coches-vendidos-particulares/) |
| AutoScout24.es | Бесплатно, 18 недель | Не найдено | 🟡 агрегировано поиском, проверить |
| Motor.es | Бесплатно | Не найдено | ✅ [Motor.es](https://www.motor.es/vender-coche) |
| coches.com, Autocasión | Не проверено | Не найдено | ❓ |

Вывод: бесплатная публикация для частника — стандарт рынка. Брать с него деньги за вход нельзя.

### Жалобы

| Жалоба | Подтверждение |
|---|---|
| Не дозвониться и не дописаться до поддержки | coches.net: ~3,1/5, 911 отзывов, [Trustpilot](https://ca.trustpilot.com/review/coches.net) 🟡 |
| Авто сломалось сразу после покупки, документы не отдали | Отдельный отзыв там же 🟡 |
| Мошенники под видом покупателей: поддельные банковские квитанции; «проверенный» профиль уводит в WhatsApp | Milanuncios, [OCU 2023](https://www.ocu.org/reclamar/lista-reclamaciones-publicas/estafa-venta-de-producto-en-m/CPTES01924949-81) 🟡 |
| Площадка отвечает ссылкой на правила и не действует | Milanuncios, [OCU 2021](https://www.ocu.org/reclamar/lista-reclamaciones-publicas/v-C3-ADctima-de-estafa/CPTES01288158-95), [OCU 2026](https://www.ocu.org/reclamar/lista-reclamaciones-publicas/compras-enga-C3-B1osas/97bdec8925eebca430) 🟡 |
| Деньги зависли во внутреннем кошельке | Milanuncios Express, [OCU](https://www.ocu.org/reclamar/empresas/milanuncios-com/BE128C2B-D8C168147) 🟡 |
| Фишинг от имени служб доставки | [Maldita](https://maldita.es/malditobulo/20230405/milanuncios-gls-timo-estafa-correo/) 🟡 |

Часть жалоб на Milanuncios — не про авто. Жалоб именно на авторазделы Wallapop, AutoScout24, Autocasión, coches.com, Motor.es **не найдено**, как и жалоб дилеров на цены. Утверждать про них что-либо публично нельзя.

**Скрученный пробег** — проблема рынка, а не одной площадки. Оценки: 3,3% проверенных авто (carVertical, 2023–24) и 5–12% в других публикациях; среднее завышение цены 26,1% ([Diariomotor](https://www.diariomotor.com/noticia/coches-kilometraje-trucado/), [Híbridos y Eléctricos](https://www.hibridosyelectricos.com/coches/fraude-cuentakilometros-hace-pagues-hasta-4000-mas-por-coche-usado-en-espana_88236_102.html)). Выборка carVertical смещена к подозрительным авто, это отмечает [Autofácil](https://www.autofacil.es/fraudes-km-coches-precios/).

## 3. Испанская специфика

### DGT, 2026

| Услуга | Цена |
|---|---|
| Cambio de titularidad (tasa 1.5) | **55,70 €** 🟡 [RACE](https://www.race.es/pago-tasas-dgt), [Autonoción](https://www.autonocion.com/motornocion/tasas-dgt-2026-carnet-conducir/). Practicatest пишет 55,15 € — расхождение |
| Informe detallado (tasa 4.1) | **8,67 €** ✅ [DGT](https://sede.dgt.gob.es/gl/vehiculos/transferencias-de-vehiculos/cambio-de-titularidad/index.html) |
| Informe reducido | Бесплатно ✅ [DGT](https://www.dgt.es/nuestros-servicios/tu-vehiculo/vas-a-comprar-o-vender-un-vehiculo-de-segunda-mano/) |

### ITV (легковые)

До 4 лет не нужна, с 4 до 10 — раз в 2 года, старше 10 — ежегодно ✅ [administracion.gob.es](https://administracion.gob.es/pag_Home/Tu-espacio-europeo/derechos-obligaciones/ciudadanos/vehiculos/itv).

### Etiqueta DGT и ZBE

- Метки: 0, ECO, C, B, без метки. Единого государственного запрета для B нет, решает муниципалитет 🟡 [elDiario](https://www.eldiario.es/motor/etiqueta-b-entra-nueva-fase-cambia-2026-ley-movilidad-zbe-madrid-barcelona_1_12946843.html).
- Мадрид: с 1.01.2026 закончилась отсрочка для авто без метки; B ездит, но с ограничениями в центре 🟡 [carwow](https://www.carwow.es/noticias/6443/madrid-2026-restricciones-etiquetas-fin-moratoria).
- Барселона: B ограничена в эпизоды загрязнения, полный запрет заявлен с 2028. Бильбао: B закрыт въезд с 15.06.2025 🟡 [Híbridos y Eléctricos](https://www.hibridosyelectricos.com/coches/cambia-situacion-coches-con-etiqueta-b-considerados-el-mal-menor-en-cuanto-contaminacion-afecta-nueva-ley_84110_102.html). Точные зоны и исключения сверять с мэриями.

### ITP: б/у авто между частниками

Платит покупатель по месту своего налогового домициля, формы 620/621. База — большее из цены сделки и значения по таблицам Hacienda (на 2026 — Orden HAC/1501/2025) 🟡 [gestoria247](https://gestoria247.com/herramientas/calculadora-itp-coche). У покупки у дилера ITP обычно нет: цена идёт с IVA или REBU ❓.

| Сообщество | Ставка | Исключения | Статус, источник |
|---|---|---|---|
| Andalucía | 4% | 8% при >15 CVf | ✅ [Junta, 2024](https://www.juntadeandalucia.es/sites/default/files/2024-07/ATRIAN_GUIA_ITPAJD.pdf) |
| Aragón | 4% | Старше 10 лет: 0 € до 1.000 cc; 20 € до 1.500; 30 € до 2.000 | ✅ [Aragón](https://www.aragon.es/-/transmisiones-patrimoniales-onerosas) |
| Asturias | 4% | 8% при >15 CVf | ❓ [C] |
| Baleares | 4% | 8% при >15 CVf | ❓ [C] |
| Canarias | 5,5% | Старше 10 лет: фикс, 40 € до 1.000 cc; прочие суммы не найдены | ❓ [C] |
| Cantabria | 8% | — | ❓ [C], [Autohero](https://www.autohero.com/es/consejos/comprar/normativa/impuestos-coche-segunda-mano/) |
| Castilla-La Mancha | 6% | — | ✅ [JCCM, 03.2026](https://portaltributario.jccm.es/files/documentos/pdf/20260330/36-2026_itpajd_tpo.pdf) |
| Castilla y León | 5% | 8% при >15 CVf | ✅ [JCyL](https://tributos.jcyl.es/web/es/preguntas-frecuentes/compra-vehiculo-usado.html) |
| Cataluña | 5% | 0% для нулевых выбросов; от 10 лет форму 620 не подают, кроме исторических и стоивших новыми ≥40.000 € | 🟡 [gestoria247](https://gestoria247.com/blog/itp-transferencia-vehiculo-cataluna) |
| C. Valenciana | 6% | 8%: до 5 лет и >2.000 cc, либо стоимость ≥20.000 €. Старше 5 лет и <20.000 €: фикс 10–280 € | 🟡 [gestoria247](https://gestoria247.com/blog/itp-transferencia-vehiculo-comunidad-valenciana). Есть источник с 4%; в июне 2026 ставки ITP менялись — сверить с ATV |
| Extremadura | 6% | Льготные 4–5% | 🟡 [TaxDown](https://taxdown.es/informacion-impuestos/itp-extremadura); Autohero пишет до 8% |
| Galicia | 3% | 0% для нулевых выбросов; 0% от 15 лет и ≤1.599 cc | ✅ [ATRIGA, 2026](https://www.atriga.gal/documents/20632401/20633327/MK620-instrucciones-es-13042026.pdf/). Во многих таблицах устаревшие 8% |
| La Rioja | 4% | Autohero: 4–6% | ❓ [C] |
| Madrid | 4% | Надбавки за мощность нет | 🟡 [gestoria247](https://gestoria247.com/blog/itp-transferencia-vehiculo-madrid) |
| Murcia | 4% | Старше 12 лет: фикс, суммы не найдены | 🟡 [gestoria247](https://gestoria247.com/blog/itp-transferencia-vehiculo-murcia) |
| Navarra | 4% | — | ❓ [C], своя налоговая система |
| País Vasco | 4% | — | ❓ [C], три провинции со своими нормами |
| Ceuta, Melilla | 4% | Бонификация не проверена | ❓ вывод из общегосударственной ставки 4% ([AEAT, 620](https://www3.agenciatributaria.gob.es/static_files/Sede/Procedimiento_ayuda/GC12/620/instrucciones620.pdf)) |

[C] — [El Cronista](https://www.cronista.com/espana/actualidad-es/atencion-conductores-estos-son-los-impuestos-que-deberan-pagar-los-coches-usados), статье около 3 лет, и для Андалусии и Галисии она расходится с официальными данными.

В калькуляторе: подпись «ориентировочно», дата, ссылка на налоговую сообщества.

## 4. Имя

**Это предварительная веб-проверка, а не заключение о чистоте по OEPM или EUIPO.** По одному запросу на имя (по победителю два). Реестры, домены и магазины приложений напрямую не проверялись. «Ничего не найдено» не значит «свободно».

| Имя | Идея | Найдено | Оценка |
|---|---|---|---|
| **Rodavo** | от *rodar* | Точных совпадений нет. Похоже: заявка ЕС [RODAVIA](https://www.trademarkelite.com/europe/trademark/trademark-detail/019247017/RODAVIA) (химия, пестициды). По памяти есть сеть шин и сервиса Rodi — проверить сходство | **Победитель**: коротко, вымышленное, легко читается по-испански |
| Kochea | фонетика *coche* | Совпадений нет | Запасной №1; «к» придётся диктовать |
| Marchalo | *marcha* | Совпадений нет; похоже на город Marchamalo | Запасной №2 |
| Volanteo | *volante* | Совпадений нет | Ассоциация с раздачей листовок |
| Cocherío | «куча машин» | Совпадений нет | Описательное, диакритика, слабый знак |
| Embraga | «выжми сцепление» | Совпадений нет; тонет в выдаче по *embrague* | Слабое SEO |

До запуска: поиск у поверенного по OEPM, EUIPO и WIPO (классы 9, 35, 36, 38, 42), домены .es и .com, Registro Mercantil.

## 5. Монетизация

Цены ниже — **предложение**, а не данные рынка. Единственный надёжный ориентир по дилерам — Wallapop от 65 €/мес. Проверить на 20–30 дилерах и A/B-тестом.

**Частники (с IVA).** 2 активных объявления бесплатно, 90 дней, 30 фото, бесплатное продление.

| Пакет | Цена | Состав |
|---|---|---|
| Impulso | 4,99 € | Подъём в выдаче сейчас и ещё 2 раза за 7 дней |
| Destacado | 9,99 € | 14 дней выделения и блок «Destacados» |
| Máximo | 19,99 € | 30 дней: топ, выделение, главная по провинции, еженедельный подъём |
| 3-е и далее объявление | 4,99 € | За 90 дней; отсекает скрытых перекупов |

Логика: вход бесплатный, как у всех; первая покупка дешевле 5 €; разовая оплата без автопродления.

**Дилеры (без IVA, помесячно, без годового контракта).**

| План | Цена/мес | Авто | Главное |
|---|---|---|---|
| Inicio | 0 € | 3 | Профиль, чат |
| Básico | 39 € | 15 | Статистика, 1 подъём в неделю |
| Pro | 89 € | 50 | Импорт CSV/XML, команда, 5 Destacado |
| Plus | 179 € | 150 | API, 15 Destacado, аналитика цен |
| Red | от 349 € | 150+ | Филиалы, менеджер |

Básico ниже входа Wallapop, Pro — около 1,8 € за авто. Первым 100 дилерам: 6 месяцев Pro бесплатно, потому что без наличия нет покупателей.

**Реклама (гипотеза).** CPM: баннер в выдаче 6–8 €, карточка 8–12 €, спонсор раздела от 300 €/мес за провинцию. Сначала страхование, финансирование, сервисы, гарантия. Не больше 1 блока на 10 объявлений; реклама и платные позиции всегда с пометкой «Publicidad» или «Promocionado».

**Партнёрская комиссия.** Кредит, страховка, отчёт по истории, gestoría, осмотр. Кредитное посредничество регулируется — нужен юрист.

## 6. MVP

**Must**
- Поиск: марка, модель, цена, год, км, топливо, коробка, провинция, etiqueta, продавец; сортировка, SEO-страницы
- Карточка: галерея, характеристики, ITV, etiqueta, цена против рынка, калькулятор ITP + DGT
- Публикация за несколько шагов с черновиком; кабинет, продление, «продано»
- Регистрация, подтверждение телефона, чат без раскрытия номера, избранное, сохранённый поиск с уведомлениями
- Жалоба, модерация, антифрод, админка
- Пакеты продвижения; витрина и планы дилера
- Aviso legal, условия, приватность, cookies, правила публикации; удаление аккаунта; пометка «частник / профессионал»
- PWA, адаптив, доступность; испанский

**Should**
- Сравнение, отзывы о дилерах, статистика цен, импорт CSV/XML
- Отчёт по истории через партнёра, шаблон договора, чек-лист сделки
- Catalán, английский; новости и гиды

**Later**
- Осмотр у партнёров, кредит и страховка, обмен, торги для дилеров
- Безопасная оплата через лицензированного провайдера, API, нативные приложения, мото и фургоны

**Ограничение:** отметку «проверено» показывать только при реальной проверке и писать, что именно проверено. Пока нет договора с поставщиком данных — только ссылка на официальный informe DGT.

### 5 отличий

| Отличие | На какую жалобу отвечает |
|---|---|
| 1. Поддержка с человеком и публичным сроком ответа, статус обращения в кабинете | Не достучаться; отписки |
| 2. Защита в чате: предупреждение о WhatsApp, ссылках и «квитанциях», скрытый номер, жалоба в 1 клик | Фальшивые квитанции, фишинг |
| 3. Честные значки: отдельно телефон, личность, документы, пробег, с датой | «Проверенный» профиль оказался мошенником |
| 4. История пробега и цены на карточке: км по ITV от продавца, флаг нестыковок, все изменения цены | Скрученный пробег |
| 5. Полная цена и сделка по шагам: ITP + DGT, доступ в ZBE, договор, чек-лист документов; деньги не держим | Документы не отдали; зависший кошелёк |
