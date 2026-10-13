# SEO и локализованные маршруты Typica

Базовая SEO-реализация есть в коде: локализованные маршруты, статический HTML, метаданные, sitemap, robots, постоянные редиректы и настоящие HTTP 404. Этот документ описывает текущее устройство приложения; настройка публичного домена и подтверждение внешних сервисов проверяются отдельно по [production.md](docs/production.md) и [analytics.md](docs/analytics.md).

## Маршруты

| Экран         | URL                   | Индексация на публичном production |
| ------------- | --------------------- | ---------------------------------- |
| Главная       | `/<locale>/`          | Разрешена                          |
| Практика      | `/<locale>/practice/` | Разрешена                          |
| Тест на время | `/<locale>/test/`     | Разрешена                          |
| История       | `/<locale>/history/`  | `noindex`, вне sitemap и hreflang  |
| Аккаунт       | `/<locale>/account/`  | `noindex`, вне sitemap и hreflang  |

Главная предлагает два перехода: Practice и Typing Test. Практика находится на отдельном адресе `/practice/`, а не в корне локали. Всего есть **24 публичные страницы**: восемь языков × три экрана. С учётом истории и аккаунта сборка создаёт 40 локализованных HTML-оболочек и отдельный `404.html`.

| Интерфейс            | Внутренний код | Префикс URL | `html.lang` / `hreflang` |
| -------------------- | -------------- | ----------- | ------------------------ |
| English              | `en`           | `/en/`      | `en`                     |
| Español              | `es`           | `/es/`      | `es`                     |
| Português (Brasil)   | `pt`           | `/pt-br/`   | `pt-BR`                  |
| Português (Portugal) | `pt-PT`        | `/pt-pt/`   | `pt-PT`                  |
| Italiano             | `it`           | `/it/`      | `it`                     |
| Deutsch              | `de`           | `/de/`      | `de`                     |
| Français             | `fr`           | `/fr/`      | `fr`                     |
| Русский              | `ru`           | `/ru/`      | `ru`                     |

Соответствия локалей, порядок языков, публичные/персональные экраны и тексты страниц заданы в [site-data.json](apps/web/src/app/routing/site-data.json). Бразильский и европейский португальский — отдельные локали; русский находится в конце списка. Типизированные функции разбора и формирования адресов — в [site-routes.ts](apps/web/src/app/routing/site-routes.ts).

## Клиентская навигация

[RouteService](apps/web/src/app/routing/route.service.ts) управляет маршрутом через History API; Angular Router не используется. Прямой локализованный URL имеет приоритет над сохранённым языком интерфейса. Смена языка сохраняет текущий экран, например `/ru/test/` → `/de/test/`.

Язык интерфейса, язык упражнения и раскладка экранной клавиатуры независимы. Смена локали адреса не меняет упражнение или его языковые настройки. Практика после первого открытия остаётся смонтированной при переходах, скрывается и получает `inert`; уход с экрана приостанавливает тренировку, возврат сохраняет ввод и выбранный текст.

Навигация, выбор языка и логотип используют настоящие `<a href>`: работают открытие в новой вкладке и обычные модифицированные клики. `popstate` восстанавливает экран и локаль при переходах назад/вперёд. [PageMetadataService](apps/web/src/app/routing/page-metadata.service.ts) обновляет head вслед за маршрутом, в том числе снимает `noindex` при возврате с персонального экрана на публичный, если сборка допускает индексацию.

## Статический HTML и метаданные

Frontend build запускает [scripts/prerender.mjs](scripts/prerender.mjs) после Angular build. Генератор читает общий файл данных и готовый шаблон `index.html`, затем создаёт локализованные страницы в `apps/web/dist/typica/browser/`.

Это детерминированная генерация HTML-оболочек: Angular не запускается при prerender, runtime SSR и hydration нет. В исходном HTML уже есть локализованный заголовок, описание и доступные ссылки; браузерный bootstrap заменяет оболочку интерактивным приложением. PostgreSQL, API, авторизация, аналитика и пользовательское хранилище для генерации не нужны. Персональная история, собственные тексты, отображаемое имя и токены в статические файлы не попадают. Персональный заголовок главной добавляется только в браузере после загрузки сессии; title, description, canonical и hreflang остаются общими для локали.

При заданном `PUBLIC_ORIGIN` каждая публичная страница получает:

- Один локализованный title, description и `html.lang`; тексты главной, практики и теста различаются.
- Абсолютный self-canonical без query/hash и URL состояния.
- Взаимные hreflang для того же экрана на всех восьми языках и `x-default` на английскую версию этого экрана.
- Open Graph и Twitter-метаданные с общей карточкой `/social-card.png` и текстовым alt.

История и аккаунт содержат только безопасные оболочки с `meta robots="noindex, follow"`, без canonical и hreflang. Страница 404 также имеет `noindex`. Подготовлены `/favicon.svg`, `/apple-touch-icon.png`, `/social-card.png` и фоновые SVG главной.

Из той же таблицы маршрутов создаются `route-manifest.json`, `/sitemap.xml` и `/robots.txt`. При заданном origin sitemap содержит 24 публичных канонических URL; без origin он пуст. История, аккаунт, редиректы, 404, API и dev-preview туда не входят. `lastmod` не подставляется. При разрешённой индексации robots допускает публичные страницы и ресурсы, запрещает `/api/` и содержит ссылку на sitemap.

## Origin и preview

Для production-сборки обязателен явный `PUBLIC_ORIGIN`: публичный HTTPS origin без пути, credentials, query и fragment. Неподходящие локальные и placeholder-домены отклоняются. Основной origin в конфигурации проекта — `https://typica.run`; прежний generated domain Railway отключён 13 октября 2026 года. Правила для отдельно созданных preview описаны в [production.md](docs/production.md).

`PUBLIC_ORIGIN` задаётся при сборке, `WEB_ORIGIN` — при запуске API. В production они должны совпадать: сервер проверяет origin в manifest и наличие сгенерированных файлов. Смена домена или политики индексации требует пересборки frontend.

`INDEXING_ENABLED=false` запрещает индексацию preview: HTML получает `noindex`, HTTP — `X-Robots-Tag: noindex, nofollow`, robots — `Disallow: /`. Если origin задан, публичные canonical, hreflang и sitemap всё равно генерируются для этого origin; разрешение индексации управляется отдельно. Локальная сборка без origin тоже остаётся `noindex` и не придумывает публичный домен.

## HTTP-ответы

[static-web.ts](apps/api/src/static-web.ts) уже реализует production-отдачу по manifest:

- `/api` и `/api/*` передаются API; неизвестный API endpoint не становится страницей frontend.
- `/` перенаправляет на `/en/`; `/practice`, `/test`, `/history`, `/account` и их формы с завершающим `/` — на соответствующие английские страницы.
- Известные локализованные адреса без завершающего `/` получают однократный HTTP 308 на нормализованный адрес. Query сохраняется при редиректе, а canonical остаётся без параметров.
- Известные страницы отвечают 200 собственным HTML. История и аккаунт дополнительно получают `X-Robots-Tag: noindex, nofollow` и `Cache-Control: no-store`.
- Неизвестные маршруты отвечают настоящим HTTP 404 с безопасной страницей. Внутренние `.html`, manifest и `/prototypes/` не являются публичными endpoints.
- Хешированные JS/CSS кешируются как immutable; HTML публичных страниц требует ревалидации. Иконки, карточка, robots и sitemap доступны напрямую.

Dev-preview `/__dev/results` работает только в development. Production-конфигурация исключает его компонент и каталог прототипов из публичной сборки. Angular dev-server не подтверждает production HTTP-правила: их проверяет API-сервер.

## PostHog

PostHog подключён в [analytics/](apps/web/src/app/analytics/). В конфигурации уже заданы публичный project token, европейский ingest host и `allowedHosts: ['typica.run']`. SDK загружается только в production на этом точном hostname; локальная разработка и другие preview-домены не отправляют события.

Просмотрами управляет один механизм SDK — `capture_pageview: 'history_change'`; отдельный ручной `$pageview` не добавлен. Подключены `$pageleave`, `practice_started` и `practice_completed`. Пользовательские события передают только режим, язык упражнения и источник текста. Autocapture и запись сессий отключены; prerender не отправляет события. Стандартные URL/referrer/UTM могут входить в аналитику, поэтому собственные тексты и персональные данные не должны появляться в адресах. Подробнее — в [analytics.md](docs/analytics.md).

Наличие интеграции в коде не подтверждает поступление событий в аккаунт: это проверяется на опубликованном разрешённом hostname.

## Проверки реализации

Проверки в репозитории покрывают разные слои:

- [scripts/test-prerender.mjs](scripts/test-prerender.mjs) проверяет исходный HTML всех 40 оболочек, 24 публичных URL при заданном origin, title/description/lang, canonical, взаимные hreflang, sitemap, приватный `noindex`, отсутствие токенов и наличие ресурсов.
- [static-web.test.mjs](apps/api/test/static-web.test.mjs) проверяет серверные редиректы, headers, кеширование, приватные страницы и настоящие 404.
- [scripts/test-production-http.mjs](scripts/test-production-http.mjs) проверяет собранное приложение с API: readiness, все страницы и редиректы manifest, ресурсы, персональный `noindex` и неизвестные маршруты.
- [routes-seo.spec.ts](apps/web/e2e/routes-seo.spec.ts) проверяет прямые ссылки и приоритет языка URL, переключение локалей, сохранение практики, back/forward, reload, логотип и открытие новой вкладки.

Для проверки сгенерированного HTML:

```sh
PUBLIC_ORIGIN=https://typica.run INDEXING_ENABLED=true npm run build:production
npm run test:seo
```

После запуска локальной БД, миграций и загрузки каталога можно выполнить `npm run test:production`. Браузерные сценарии запускаются через `npm run test:e2e -- apps/web/e2e/routes-seo.spec.ts`; release-сценарии с подготовленной тестовой БД — через `npm run test:e2e:ci`. Команды описывают воспроизводимые проверки; результаты конкретного запуска фиксируются отдельно.

## Проверка Railway и Search Console 13 октября 2026 года

Во внешних аккаунтах выполнены и проверены следующие действия:

- Из Railway Public Networking удалён `typica-production.up.railway.app`; единственным публичным доменом сервиса оставлен `typica.run` (target port `3000`). Прежний адрес отвечает HTTP 404; `https://typica.run/` и `/en/` доступны по HTTP 200. Изменения кода в этой проверке не публиковались.
- В существующем свойстве Search Console `sc-domain:typica.run` повторно отправлен `https://typica.run/sitemap.xml`. Подтверждены успешная отправка, итоговый статус `Success`, 24 обнаруженных URL и дата чтения 13 октября. Сам файл возвращает HTTP 200 с XML; `robots.txt` доступен и ссылается на этот sitemap.
- URL Inspection для `/en/`, `/ru/` и `/fr/` показывает `Page is indexed`, успешную загрузку Googlebot Smartphone и разрешённую индексацию. Последнее сканирование указано 12 октября. Для каждой страницы user-declared canonical соответствует URL страницы, а Google-selected canonical — `Inspected URL`.
- В публичном HTML этих трёх страниц проверены self-canonical, `index, follow`, взаимные hreflang всех восьми локалей и `x-default` на `/en/`; запрещающий `X-Robots-Tag` отсутствует.

Ошибка `Couldn't fetch`, записанная после отправки sitemap 12 октября, уже исчезла к началу проверки: до повторной отправки Search Console показывал `Success` и 24 URL. Поэтому точная прежняя причина ошибки не подтверждена. В блоке обнаружения URL для `/en/` ещё отображалось `Temporary processing error`, хотя сама страница индексирована; это отдельное сообщение URL Inspection.

Отчёт Performance на момент проверки показывал `Processing data`, без доступных запросов, страниц и показов. Причина появления французской версии по запросу `typica.run` и видимость по `Typica typing test` по этим данным не установлены. После появления данных нужно сверить запросы, страницы и показы; целевые запросы не являются доказанными позициями в поиске. Этот пункт оставлен открытым в [плане](docs/development-plan.md).

## Внешние шаги до завершения публикации и индексации

Состояние DNS, Railway, доставки писем, Search Console и реальных событий PostHog нельзя определить по наличию файлов в репозитории. Для публичного запуска нужно проверить:

1. Основной домен, DNS и HTTPS; одинаковые `PUBLIC_ORIGIN`/`WEB_ORIGIN`, `INDEXING_ENABLED=true` на основном домене и `false` на preview. Настройка Railway и режим аккаунтов описаны в [production.md](docs/production.md), credentials и доставка писем — в [authentication.md](docs/authentication.md).
2. Реальные HTTP-ответы на опубликованном домене: прямые локализованные URL, 308, 404, private `noindex`, canonical, hreflang, sitemap, robots, иконки и социальная карточка.
3. Подтверждение владения доменом в Search Console реальным токеном из аккаунта владельца, отправку `/sitemap.xml` и URL Inspection для главной, практики, теста и обоих португальских вариантов; исключение истории и аккаунта.
4. Поступление реальных событий PostHog: один просмотр на переход и корректные события начала/завершения без текста пользователя. Дашборд и retention настраиваются в аккаунте отдельно.

Подготовленные HTML, sitemap и тесты не означают успешную публикацию или индексацию. Подтверждённый объём внешней проверки 13 октября описан выше; почта, OAuth, PostHog и остальные URL требуют своей проверки.

Справочные материалы: [Google о ссылках в JavaScript-приложениях](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics), [локализованных версиях](https://developers.google.com/search/docs/specialty/international/localized-versions) и [noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing). Выбранная в Typica генерация HTML описана выше; она не использует [Angular SSR](https://angular.dev/guide/ssr).
