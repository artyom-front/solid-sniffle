// Аудит SCORESBOX по лучшим практикам 2026 — генератор .docx
// Навык docx: R2 (Double-Rule Frame, консалтинг-палитра Terracotta),
// 3 секции (обложка / оглавление Roman / тело Arabic), TOC + postcheck.
import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, PageNumber, NumberFormat, AlignmentType, HeadingLevel,
  WidthType, BorderStyle, ShadingType, SectionType, TableOfContents, PageBreak,
  TableLayoutType,
} from "docx";
import fs from "fs";

// ---------- палитра: Terracotta (консалтинг) ----------
const PAL = {
  primary: "241E1A", body: "000000", secondary: "68605A",
  accent: "B08050", surface: "FDFBF9",
  cover: { bg: "241E1A", title: "FBF9F7", subtitle: "C8BFB6", meta: "A89F94", footer: "8A8178", accent: "B08050" },
};
const FONT = { ascii: "Times New Roman", hAnsi: "Times New Roman", eastAsia: "Times New Roman" };
const HFONT = { ascii: "Arial", hAnsi: "Arial", eastAsia: "Arial" };

const allNoBorders = {
  top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE },
  left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
  insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE },
};
const noBorders = {
  top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE },
  left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
};

// ---------- обложка R2 (см. design-system.md, рецепт R2) ----------
function splitTitleLines(title, charsPerLine) {
  if (title.length <= charsPerLine) return [title];
  const breakAfter = new Set([..."，。、；：！？", ..."-_—–·/", ..." \t"]);
  const lines = [];
  let remaining = title;
  while (remaining.length > charsPerLine) {
    let breakAt = -1;
    for (let i = charsPerLine; i >= Math.floor(charsPerLine * 0.6); i--) {
      if (i < remaining.length && breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
    }
    if (breakAt === -1) {
      const limit = Math.min(remaining.length, Math.ceil(charsPerLine * 1.3));
      for (let i = charsPerLine + 1; i < limit; i++) {
        if (breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
      }
    }
    if (breakAt === -1) breakAt = charsPerLine;
    lines.push(remaining.slice(0, breakAt).trim());
    remaining = remaining.slice(breakAt).trim();
  }
  if (remaining) lines.push(remaining);
  if (lines.length > 1 && lines[lines.length - 1].length <= 2) {
    const last = lines.pop();
    lines[lines.length - 1] += last;
  }
  return lines;
}
function calcTitleLayout(title, maxWidthTwips, preferredPt = 40, minPt = 24) {
  // кириллица ~0.55 ширины CJK-иероглифа при том же кегле
  const charWidth = (pt) => pt * 11;
  const charsPerLine = (pt) => Math.floor(maxWidthTwips / charWidth(pt));
  let titlePt = preferredPt, lines;
  while (titlePt >= minPt) {
    const cpl = charsPerLine(titlePt);
    if (cpl < 2) { titlePt -= 2; continue; }
    lines = splitTitleLines(title, cpl);
    if (lines.length <= 3) break;
    titlePt -= 2;
  }
  if (!lines || lines.length > 3) { lines = splitTitleLines(title, charsPerLine(minPt)); titlePt = minPt; }
  return { titlePt, titleLines: lines };
}
function buildCoverR2(config) {
  const P = config.palette;
  const padL = 1400, padR = 1400;
  const { titlePt, titleLines } = calcTitleLayout(config.title, 11906 - padL - padR, 40, 24);
  const titleSize = titlePt * 2;
  const thickBorder = { style: BorderStyle.SINGLE, size: 18, color: P.accent, space: 20 };
  const children = [];
  children.push(new Paragraph({
    indent: { left: padL - 400, right: padR - 400 }, spacing: { before: 1200, after: 200 },
    border: { top: thickBorder }, children: [],
  }));
  children.push(new Paragraph({ spacing: { before: 1800 } }));
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { after: 500 },
    children: [new TextRun({ text: config.englishLabel.split("").join("  "), size: 18, color: P.accent, font: { ascii: "Calibri" }, characterSpacing: 40 })],
  }));
  for (let i = 0; i < titleLines.length; i++) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: i < titleLines.length - 1 ? 80 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: titleLines[i], size: titleSize, bold: true, color: P.title, font: HFONT })],
    }));
  }
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { after: 400 },
    children: [new TextRun({ text: config.subtitle, size: 24, color: P.subtitle, font: HFONT })],
  }));
  children.push(new Paragraph({ spacing: { before: 1200 } }));
  for (const line of (config.metaLines || [])) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100, line: Math.ceil(18 * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: line, size: 36, color: P.meta, font: HFONT })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: 2000 } }));
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    indent: { left: padL - 400, right: padR - 400 }, spacing: { before: 200 },
    border: { bottom: thickBorder },
    children: [new TextRun({ text: config.footerRight || "", size: 18, color: P.footer, font: { ascii: "Arial" } })],
  }));
  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows: [new TableRow({
      height: { value: 16838, rule: "exact" },
      children: [new TableCell({
        shading: { type: ShadingType.CLEAR, fill: P.bg }, borders: noBorders,
        children,
      })],
    })],
  })];
}

// ---------- компоненты тела ----------
function h1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 360, after: 160, line: 312 },
    children: [new TextRun({ text, bold: true, size: 32, color: PAL.primary, font: HFONT })],
  });
}
function h2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 260, after: 120, line: 312 },
    children: [new TextRun({ text, bold: true, size: 28, color: PAL.primary, font: HFONT })],
  });
}
/** абзац: 3+ предложения; | жирные метки */
function p(runsOrText, opts = {}) {
  const runs = typeof runsOrText === "string"
    ? [new TextRun({ text: runsOrText, size: 24, color: PAL.body, font: FONT })]
    : runsOrText;
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    indent: { firstLine: 480 },
    spacing: { line: 312, after: 80, ...(opts.spacing || {}) },
    children: runs,
  });
}
const t = (text, extra = {}) => new TextRun({ text, size: 24, color: PAL.body, font: FONT, ...extra });
const b = (text) => t(text, { bold: true });

/** таблица: шапка + строки; ширины в % */
function tbl(widths, headerCells, rows, caption) {
  const mk = (text, isHeader, w) => new TableCell({
    width: { size: w, type: WidthType.PERCENTAGE },
    margins: { top: 60, bottom: 60, left: 120, right: 120 },
    shading: isHeader ? { type: ShadingType.CLEAR, fill: "F1EAE2" } : undefined,
    children: String(text).split("\n").map((line) => new Paragraph({
      spacing: { line: 276 },
      children: [new TextRun({ text: line, bold: isHeader, size: 21, color: isHeader ? PAL.primary : PAL.body, font: FONT })],
    })),
  });
  const out = [];
  if (caption) {
    out.push(new Paragraph({
      keepNext: true, spacing: { before: 160, after: 80 },
      children: [new TextRun({ text: caption, bold: true, size: 21, color: PAL.secondary, font: FONT })],
    }));
  }
  out.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 2, color: PAL.accent },
      bottom: { style: BorderStyle.SINGLE, size: 2, color: PAL.accent },
      left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "D8D2CA" },
      insideVertical: { style: BorderStyle.NONE },
    },
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: headerCells.map((c, i) => mk(c, true, widths[i])) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => mk(c, false, widths[i])) })),
    ],
  }));
  return out;
}
const pageNumFooter = () => new Footer({
  children: [new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "808080", font: FONT })],
  })],
});
const docHeader = new Header({
  children: [new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: "Аудит лучших практик 2026 · SCORESBOX v1.0.87", size: 18, color: "808080", font: FONT })],
  })],
});

// ============================================================
// ТЕЛО ДОКУМЕНТА
// ============================================================
const body = [];

// ---------- 1. Резюме ----------
body.push(h1("1. Резюме для руководителя"));
body.push(p([
  t("В декабре 2026 года при импорте матчей с платформы «Наградион» в таблице лиги "),
  b("задублировалась команда «ФК Рубин-Ядринмолоко»"),
  t(" и появилась лишняя «ФК Рубин»: часть матчей уехала на дубли, и турнирная таблица перестала отражать реальность. Причина — не ошибка данных источника, а логика сопоставления названий: импорт сравнивал названия только по точному написанию и регистра вариантов, а любое расхождение (кавычки, дефисы, буква «ё», сокращения) молча приводило к созданию новой команды."),
]));
body.push(p([
  t("В версии "), b("v1.0.87"), t(" инцидент закрыт системно. Названия теперь сравниваются по нормализованному ключу, уверенные совпадения связываются автоматически с предупреждением в отчёте, а «серая зона» похожести 72–85% — случаи, когда метрика не отличает «ФК Рубин» от «ФК Рубин-Ядринмолоко» и одновременно «Рубин» от «Рубин-2», — требует одного решения человека в превью импорта. Добавлен сканер дублей, который находит уже накопившиеся пары и сливает их в один клик, а админ-панель переведена на мобильный стандарт 2026 года: нижняя навигация, поиск на телефоне и тач-зоны не менее 44 пикселей."),
]));
body.push(p([
  t("Ответ на стратегический вопрос владельца: "), b("да — при живом импорте с Наградиона не создавайте команды, составы и события вручную"),
  t(". Источник ведёт первичные данные, SCORESBOX — турнирную структуру и публикацию; вмешательство человека нужно только там, где совпадение неоднозначно. Качество изменений подтверждено проверками: 209 из 209 юнит-тестов, смоук 20 из 20, включая точное воспроизведение инцидента «Рубин» на живом сервере (дубль не создаётся, серая зона блокируется, повторный импорт идемпотентен)."),
]));

// ---------- 2. Инцидент ----------
body.push(h1("2. Инцидент «ФК Рубин»: причина и исправление"));
body.push(h2("2.1. Что произошло"));
body.push(p([
  t("Владелец заранее создал команду «ФК Рубин-Ядринмолоко» в справочнике и импортировал матчи с Наградиона. Протоколы источника называют команду по-разному: в одних матчах — с типографскими кавычками и через дефис, в других — коротко «ФК Рубин». Точное сравнение не распознало «ФК «Рубин-Ядринмолоко»» как ту же команду, что уже есть в базе, и импорт молча создал второй экземпляр; короткое написание «ФК Рубин» вообще не совпало ни с чем и дало третью запись. Результат: в таблице лиги три строки вместо одной-двух, голы и заявки размазаны по дублям."),
]));
body.push(h2("2.2. Корневая причина"));
body.push(p([
  t("Импорт искал команду тремя способами: точное совпадение названия (с вариантами регистра), затем нечёткий поиск по похожести с порогом 72%. У этой схемы было два слабых места. Первое — точный шаг не нормализовал написание: кавычки, длинное тире, неразрывный дефис, буква «ё» и лишние пробелы делали «одну и ту же» команду разной для сравнения. Второе — нечёткий шаг при похожести выше порога молча подменял одну команду другой: на уровне 72–85% метрика не различает «ту же команду с спонсорским суффиксом» и «вторую команду того же клуба», поэтому автоматическая привязка была опасна, а автоматическое создание — порождало дубли. Массовый импорт из таблиц усугублял проблему: сравнение с учётом регистра не работает на базах данных с коллацией C (известная особенность контейнерного PostgreSQL), поэтому дубль мог создаваться даже при полностью совпадающем написании."),
]));
body.push(h2("2.3. Как теперь работает сопоставление (v1.0.87)"));
body.push(p([
  t("Сопоставление команд стало трёхступенчатым, и ни одно действие больше не выполняется молча. Ниже — полосы уверенности и правило для каждой из них; та же логика применена к массовому импорту из таблиц, где неоднозначная строка не записывается, а возвращается в отчёт с объяснением."),
]));
body.push(...tbl(
  [22, 44, 34],
  ["Полоса совпадения", "Правило импорта", "Пример"],
  [
    ["Точное название\n(любой регистр)", "Привязка к существующей команде без вопросов", "«Чебоксары» = «ЧЕБОКСАРЫ»"],
    ["Тот же нормализованный ключ", "Привязка; в отчёте — «другое написание, дубль не создан»", "«ФК «Рубин-Ядринмолоко»» → «ФК Рубин-Ядринмолоко»"],
    ["Похожесть 85% и выше", "Автосвязь с видимым предупреждением в отчёте", "Разное написание одной команды с опечаткой"],
    ["Похожесть 72–85%\n(«серая зона»)", "Импорт останавливается; человек выбирает в превью: связать или создать", "«ФК Рубин» ↔ «ФК Рубин-Ядринмолоко» (73%) — возможно, это «Рубин-2»"],
    ["Похожесть ниже 72%", "Создаётся новая команда (или выбор «создать» в превью)", "Новая команда, не похожая на существующие"],
  ],
  "Таблица 1. Полосы уверенности сопоставления команд при импорте"
));
body.push(p([
  t("Дополнительно импорт отказывается записывать матч, если обе стороны привели к одной команде (защита от «Рубин» против «Рубин-Ядринмолоко» после неверного выбора), а повторный импорт того же матча обновляет протокол, а не создаёт копию. Выбор человека запоминается в рамках одного импорта по той же схеме, что и выбор профилей тёзок, — это уже знакомый механике владельца сценарий инцидента «Кураков Роман» (v1.0.65)."),
]));

// ---------- 3. Стратегия ----------
body.push(h1("3. Стратегия импорта: доверять источнику, корректировать исключения"));
body.push(h2("3.1. Рекомендуемая модель работы"));
body.push(p([
  b("Держите первичные данные в Наградионе и не дублируйте их руками. "),
  t("Если чемпионат ведётся на Наградионе, пусть команды, составы, судьи и события приходят только оттуда: ручное создание «на всякий случай» и стало источником дублей — заранее созданная запись и пришедшая из источника не совпадали написанием. В SCORESBOX вручную управляются турнирная структура (лиги, сезоны, этапы, расписание), публикация (баннеры, стат-карточки, брендинг) и гигиена данных (слияние дублей, переименования). Если команда всё же создана заранее — импорт либо привяжет её по нормализованному ключу, либо покажет кандидатов на подтверждение; в обоих случаях дубль не создаётся."),
]));
body.push(h2("3.2. Правила, защищающие от дублей"));
body.push(p([
  t("Идемпотентность — ключевое свойство импорта: повторная запись тех же данных обновляет существующее, а не создаёт новое. В таблице ниже сведены ключи дедупликации по сущностям; каждый ключ проверен автоматическими тестами."),
]));
body.push(...tbl(
  [20, 44, 36],
  ["Сущность", "Ключ дедупликации", "Защита"],
  [
    ["Команда", "Нормализованное название (регистр, ё→е, кавычки, дефисы, «ФК»/«СШ» и пр.)", "Серая зона 72–85% — только выбор человека"],
    ["Игрок / штаб", "ФИО + дата рождения; тёзки — выбор профиля или Merge", "Новый профиль создаётся только по явному решению"],
    ["Матч", "Команда × команда + (тур или дата ±36 часов)", "Повторный импорт — обновление протокола"],
    ["Заявка на сезон", "Человек + команда + сезон", "Активная заявка за другую команду закрывается днём раньше — трансфер"],
    ["События матча", "Протокол матча перезаписывается целиком", "Счёт в отчёте — по записанным событиям"],
  ],
  "Таблица 2. Ключи дедупликации при импорте"
));
body.push(h2("3.3. Как убрать уже накопившиеся дубли"));
body.push(p([
  t("Раздел «Дубли и слияние» (ранее назывался «Merge профилей» — переименован, чтобы находиться по смыслу) содержит сканер: кнопка «Проверить базу» находит пары команд с одинаковым нормализованным ключом (почти наверняка дубль) и пары с похожестью от 72% (проверить глазами). Для каждой пары — слияние в один клик: дубль удаляется, вся история (матчи, заявки, события протоколов) переезжает правопреемнику, операция пишется в журнал аудита. Рекомендуемый порядок: сначала слить одноимённые пары, затем похожие, сверяя город и историю, после чего таблица лиги пересчитается автоматически."),
]));

// ---------- 4. UX ----------
body.push(h1("4. Админ-панель: мобильный стандарт 2026"));
body.push(h2("4.1. Что изменено в v1.0.87"));
body.push(p([
  t("Панель управлялась через боковое меню, которое на телефоне пряталось в «гамбургер»: до любого раздела — два нажатия, поиск был вообще недоступен, а мелкие кнопки требовали точности. Теперь на экранах уже 1024 пикселей внизу закреплена навигация с четырьмя разделами по роли (для администратора лиги — Обзор, Матчи, Протоколы, Импорт) и кнопкой «Ещё», открывающей полный список; частые действия лежат в зоне большого пальца. Поиск доступен с любого экрана отдельной иконкой в шапке, элементы навигации и списков имеют тач-зону не менее 44 пикселей по требованиям Apple HIG и Material Design, а нижняя панель учитывает безопасную зону iPhone (не перекрывается жестом «домой»). Названия разделов переписаны с жаргона на язык результата: «Merge профилей» стал «Дубли и слияние»."),
]));
body.push(h2("4.2. Чек-лист стандарта 2026 и статус SCORESBOX"));
body.push(...tbl(
  [30, 40, 30],
  ["Принцип 2026", "Что это значит", "Статус в SCORESBOX"],
  [
    ["Навигация в зоне пальца", "Основные разделы — в нижнем таб-баре, до «Ещё» — один тап", "Сделано в v1.0.87"],
    ["Тач-зоны ≥ 44 px", "Кнопки и строки списков попадают под палец, а не под курсор", "Сделано в v1.0.87"],
    ["Понятность новичку", "Названия по результату, подсказки, пустые состояния с действием", "Частично; продолжать переименования"],
    ["Доступность (WCAG 2.2 AA)", "Контраст, фокус-стили, работа с клавиатуры, reduced-motion", "Клавиатура и контраст есть; фокус-стили — в план"],
    ["Отмена вместо подтверждений", "Разрушительные действия обратимы (Merge, откат импорта)", "Merge есть; откат импорта — в планах"],
    ["Скорость как функция", "Core Web Vitals: LCP < 2,5 с, INP < 200 мс", "Измерить на проде (см. раздел 5)"],
    ["Работа «в одно касание»", "Правка события — из списка, без вложенных меню", "Протокол — из списка матчей; ускорители — в планах"],
  ],
  "Таблица 3. UX-чек-лист 2026 года"
));

// ---------- 5. Gap-анализ ----------
body.push(h1("5. Что вы могли упустить: разрывы и приоритеты"));
body.push(h2("5.1. Что уже сделано хорошо"));
body.push(p([
  t("Честный аудит начинается с сильных сторон, и их у платформы достаточно: двухфакторная аутентификация (TOTP) с резервными кодами, журнал аудита всех изменений с автором и старым значением, ограничение частоты запросов, раздельные роли с ограничением по лиге и клубу, идемпотентный импорт с сухим прогоном, слияние сущностей без потери истории, восстановление позиции после перезагрузки страницы, deep-ссылки на матчи и карточки, SEO-разметка и карта сайта, набор автоматических проверок перед каждой поставкой. Это уровень зрелого продукта, а не любительского проекта."),
]));
body.push(h2("5.2. Десять упущений по убыванию приоритета"));
body.push(...tbl(
  [6, 30, 44, 20],
  ["№", "Упущение", "Зачем и что сделать", "Приоритет"],
  [
    ["1", "Внешние ID Наградиона не сохраняются", "Парсер получает teamId и playerId источника, но в базе их нет; колонка nagradionId в Team и Person даст 100% идемпотентность без угадывания по названиям", "Высокий"],
    ["2", "Нет бэкапа перед массовым импортом", "Автоматический снимок (pg_dump) и «отменить импорт» по пакету: страховка от ошибки источника и человеческой ошибки", "Высокий"],
    ["3", "Нет централизованного сбора ошибок", "Sentry или аналог: ошибки продакшена видны сразу, а не по жалобам пользователей", "Высокий"],
    ["4", "Алиасы названий не запоминаются", "Подтверждённая связка «Рубин» = «Рубин-Ядринмолоко» должна сохраняться и применяться дальше автоматически", "Средний"],
    ["5", "Уникальность ключей не enforced базой", "Индексы на нормализованный ключ команды в самой БД — защита на случай обхода приложения", "Средний"],
    ["6", "E2E-тесты не в CI", "Смоук-скрипты запускаются вручную; гейт в CI не даст регрессии дойти до прода", "Средний"],
    ["7", "Оффлайн-устойчивость протокола", "PWA и локальные черновики протокола — судья на стадионе без сети не теряет ввод", "Средний"],
    ["8", "Регламент первоисточника", "Правило «при расхождении Наградион↔SCORESBOX прав источник» и порядок корректировок", "Средний"],
    ["9", "Тёмная тема и reduced-motion", "Предпочтения системы (prefers-color-scheme, prefers-reduced-motion) для комфорта", "Низкий"],
    ["10", "Метрики производительности", "RUM-мониторинг Core Web Vitals на реальных пользователях и бюджет сборки", "Низкий"],
  ],
  "Таблица 4. Разрывы относительно лучших практик 2026 года"
));

// ---------- 6. Дорожная карта ----------
body.push(h1("6. Дорожная карта на первый квартал 2027"));
body.push(p([
  t("План сгруппирован так, чтобы сначала закрыть риски потери данных, затем удобство и наблюдаемость. Сроки указаны для одного разработчика при текущем темпе поставок; каждая задача укладывается в один-два релиза с привычными гейтами (типизация, линтер, юнит- и смоук-проверки)."),
]));
body.push(...tbl(
  [16, 44, 40],
  ["Срок", "Задача", "Ожидаемый эффект"],
  [
    ["Январь", "Хранение nagradionId для команд и персон + таблица алиасов названий", "Импорт повторных матчей проходит без вопросов; подтверждения нужны один раз"],
    ["Январь", "Бэкап-снимок перед импортом и кнопка «отменить импорт»", "Любая ошибка источника обратима в один шаг"],
    ["Февраль", "Уникальные индексы нормализованных ключей + CI с e2e-гейтом", "Дубли невозможны на уровне базы; регрессии не доходят до прода"],
    ["Февраль", "Интеграция Sentry", "Ошибки видны в момент возникновения, с контекстом пользователя"],
    ["Март", "Локальные черновики протокола (PWA), фокус-стили WCAG", "Протокол не теряется без сети; панель доступна с клавиатуры"],
    ["Март", "RUM-метрики Core Web Vitals + регламент первоисточника", "Скорость измеряется на реальных пользователях; споры о данных решаются по правилу"],
  ],
  "Таблица 5. План работ"
));

// ---------- 7. Заключение ----------
body.push(h1("7. Заключение"));
body.push(p([
  t("Инцидент «ФК Рубин» — не единичная ошибка, а следствие стратегии «угадать совпадение и молча записать». Версия v1.0.87 заменяет её на практику «доверяй, но подтверждай неоднозначное»: нормализованные ключи устраняют дубли по написанию, уверенные совпадения связываются автоматически и видимо, а решения в серой зоне принимает человек — один раз и осознанно. Вместе со сканером дублей это и закрывает текущий инцидент, и предотвращает будущие."),
]));
body.push(p([
  t("Стратегическая рекомендация остаётся прежней: ведите первичные данные в Наградионе и доверяйте импорту от начала до конца — вмешательство человека сводится к подтверждению неоднозначных совпадений и гигиене базы. Дорожная карта первого квартала доводит этот принцип до конца: внешние идентификаторы и алиасы уберут даже обоснованные вопросы, а бэкапы и наблюдаемость сделают процесс безопасным по умолчанию. Поставка v1.0.87 собирается инкрементом под текущий прод; инструкция по развёртыванию — в README панели поставки."),
]));

// ============================================================
// СБОРКА: обложка / оглавление / тело
// ============================================================
const doc = new Document({
  styles: {
    default: {
      document: {
        run: { font: FONT, size: 24, color: PAL.body },
        paragraph: { spacing: { line: 312 } },
      },
      heading1: { run: { font: HFONT, size: 32, bold: true, color: PAL.primary }, paragraph: { spacing: { before: 360, after: 160, line: 312 } } },
      heading2: { run: { font: HFONT, size: 28, bold: true, color: PAL.primary }, paragraph: { spacing: { before: 260, after: 120, line: 312 } } },
    },
  },
  sections: [
    // --- Секция 1: обложка (поля 0, без колонтитулов) ---
    {
      properties: {
        page: { size: { width: 11906, height: 16838 }, margin: { top: 0, bottom: 0, left: 0, right: 0 } },
      },
      children: buildCoverR2({
        palette: PAL.cover,
        englishLabel: "SCORESBOX · AUDIT 2026",
        title: "Аудит лучших практик 2026",
        subtitle: "Импорт без дублей, мобильный UX админ-панели и стратегия доверия источнику",
        metaLines: [
          "Версия продукта: v1.0.87 (feedback87)",
          "Основание: инцидент дублирования команд при импорте",
          "Дата аудита: 22 декабря 2026 года",
        ],
        footerRight: "SCORESBOX · консультационный аудит",
      }),
    },
    // --- Секция 2: оглавление (римские номера) ---
    {
      properties: {
        type: SectionType.NEXT_PAGE,
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 },
          pageNumbers: { start: 1, formatType: NumberFormat.UPPER_ROMAN },
        },
      },
      footers: { default: pageNumFooter() },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 480, after: 360 },
          children: [new TextRun({ text: "Оглавление", bold: true, size: 32, color: PAL.primary, font: HFONT })],
        }),
        new TableOfContents("Оглавление", { hyperlink: true, headingStyleRange: "1-2" }),
        new Paragraph({
          spacing: { before: 200 },
          children: [new TextRun({
            text: "Примечание: оглавление построено на кодах полей. После правок обновите его: правый клик по оглавлению → «Обновить поле».",
            italics: true, size: 18, color: "888888", font: FONT,
          })],
        }),
        // разрыв страницы не нужен: тело — отдельная секция (NEXT_PAGE),
        // PageBreak здесь дал бы пустую страницу (postcheck blank-pages)
      ],
    },
    // --- Секция 3: тело (арабские с 1) ---
    {
      properties: {
        type: SectionType.NEXT_PAGE,
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 },
          pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL },
        },
      },
      headers: { default: docHeader },
      footers: { default: pageNumFooter() },
      children: body,
    },
  ],
});

const OUT = "/home/z/my-project/download/scoresbox-audit-2026.docx";
Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(OUT, buf);
  console.log("OK " + OUT + " " + buf.length + " bytes");
});
