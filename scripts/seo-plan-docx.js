// SEO-план SCORESBOX v1.0 — docx generator (route: Create, scene: report/proposal)
// R1 cover (DS-1 Deep Sea), Profile A (formal), TOC 3-секции, RU language.
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, PageNumber, NumberFormat, AlignmentType, HeadingLevel,
  WidthType, BorderStyle, ShadingType, TableOfContents, PageBreak,
} = require("docx");
const fs = require("fs");

// ---------- Палитра DS-1 (Deep Sea) из design-system ----------
const P = {
  bg: "FFFFFF", titleColor: "0A1628", subtitleColor: "3D4F66",
  metaColor: "5B6B7D", accent: "1B6998", footerColor: "8A94A6",
  primary: "0A1628", body: "1C2A3D", secondary: "5B6B7D",
  surface: "F4F8FC", tableHeaderBg: "0A1628", tableHeaderText: "FFFFFF",
  zebra: "F4F8FC", innerLine: "D7E0EA",
};

// ---------- Cover helpers (design-system, скопированы как требует скилл) ----------
function splitTitleLines(title, charsPerLine) {
  if (title.length <= charsPerLine) return [title];
  const breakAfter = new Set([..."\uFF0C\u3002\u3001\uFF1B\uFF1A\uFF01\uFF1F", ..."\u2014\u2013\u00B7/_-", ..." \t"]);
  const lines = []; let remaining = title;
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
  return lines;
}
function calcTitleLayout(title, maxWidthTwips, preferredPt = 40, minPt = 24) {
  const charsPerLine = (pt) => Math.floor(maxWidthTwips / (pt * 20));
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
function calcCoverSpacing(params) {
  const { titleLineCount = 1, titlePt = 36, hasSubtitle = false, hasEnglishLabel = false,
    metaLineCount = 0, fixedHeight = 800, pageHeight = 16838 } = params;
  const SAFETY = 1200;
  const usableHeight = pageHeight - SAFETY;
  const titleHeight = titleLineCount * (titlePt * 23 + 200);
  const subtitleHeight = hasSubtitle ? (12 * 23 + 600) : 0;
  const englishLabelHeight = hasEnglishLabel ? (9 * 23 + 600) : 0;
  const metaHeight = metaLineCount * (10 * 23 + 100);
  const implicitParaHeight = 3 * 300;
  const contentHeight = titleHeight + subtitleHeight + englishLabelHeight + metaHeight + fixedHeight + implicitParaHeight;
  const safeRemaining = Math.max(usableHeight - contentHeight, 400);
  const FOOTER_MIN = 800;
  const rawTop = Math.floor(safeRemaining * 0.45), rawBottom = Math.floor(safeRemaining * 0.45);
  const bottomSpacing = Math.max(rawBottom, FOOTER_MIN);
  const topSpacing = Math.max(rawTop - Math.max(0, FOOTER_MIN - rawBottom), 400);
  return { topSpacing, bottomSpacing };
}

// ---------- Конструктор обложки R1 ----------
function buildCoverR1(config) {
  const padL = 1200, padR = 800;
  const availableWidth = 11906 - padL - padR - 300;
  const { titlePt, titleLines } = calcTitleLayout(config.title, availableWidth, 40, 24);
  const spacing = calcCoverSpacing({
    titleLineCount: titleLines.length, titlePt,
    hasSubtitle: !!config.subtitle, hasEnglishLabel: !!config.englishLabel,
    metaLineCount: (config.metaLines || []).length, fixedHeight: 400,
  });
  const accentLeft = { style: BorderStyle.SINGLE, size: 8, color: P.accent, space: 12 };
  const children = [];
  children.push(new Paragraph({ spacing: { before: spacing.topSpacing } }));
  if (config.englishLabel) {
    children.push(new Paragraph({
      indent: { left: padL, right: padR }, spacing: { after: 500 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: P.accent, space: 8 } },
      children: [new TextRun({ text: config.englishLabel.split("").join("  "), size: 18, color: P.accent, font: { ascii: "Calibri", eastAsia: "Arial" }, characterSpacing: 40 })],
    }));
  }
  for (let i = 0; i < titleLines.length; i++) {
    children.push(new Paragraph({
      indent: { left: padL },
      spacing: { after: i < titleLines.length - 1 ? 100 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: titleLines[i], size: titlePt * 2, bold: true, color: P.titleColor, font: { eastAsia: "Arial", ascii: "Arial" } })],
    }));
  }
  if (config.subtitle) {
    children.push(new Paragraph({
      indent: { left: padL }, spacing: { after: 800 },
      children: [new TextRun({ text: config.subtitle, size: 24, color: P.subtitleColor, font: { eastAsia: "Arial", ascii: "Arial" } })],
    }));
  }
  for (const line of (config.metaLines || [])) {
    children.push(new Paragraph({
      indent: { left: padL + 200 }, spacing: { after: 80 },
      border: { left: accentLeft },
      children: [new TextRun({ text: line, size: 24, color: P.metaColor, font: { eastAsia: "Arial", ascii: "Arial" } })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: spacing.bottomSpacing } }));
  children.push(new Paragraph({
    indent: { left: padL, right: padR },
    border: { top: { style: BorderStyle.SINGLE, size: 2, color: P.accent, space: 8 } },
    spacing: { before: 200 },
    children: [
      new TextRun({ text: config.footerLeft || "", size: 16, color: P.footerColor, font: { ascii: "Arial" } }),
      new TextRun({ text: "                                        " }),
      new TextRun({ text: config.footerRight || "", size: 16, color: P.footerColor, font: { ascii: "Arial" } }),
    ],
  }));
  return children;
}

// ---------- Утилиты контента ----------
function h1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 180, line: 312 },
    children: [new TextRun({ text, bold: true, size: 32, color: P.primary, font: { ascii: "Arial", eastAsia: "Arial" } })],
  });
}
function h2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2, spacing: { before: 280, after: 140, line: 312 },
    children: [new TextRun({ text, bold: true, size: 28, color: P.primary, font: { ascii: "Arial", eastAsia: "Arial" } })],
  });
}
function p(runs, opts = {}) {
  const items = Array.isArray(runs) ? runs : [new TextRun({ text: runs, size: 24, color: P.body, font: { ascii: "Arial", eastAsia: "Arial" } })];
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED, spacing: { after: 120, line: 312 },
    ...opts, children: items,
  });
}
function r(text, o = {}) { return new TextRun({ text, size: 24, color: P.body, bold: o.bold || false, italics: o.i || false, font: { ascii: "Arial", eastAsia: "Arial" }, ...(o.color ? { color: o.color } : {}) }); }
function bullet(text, opts = {}) {
  return new Paragraph({
    spacing: { after: 80, line: 312 }, indent: { left: 360, hanging: 180 },
    children: [new TextRun({ text: "\u2022  ", size: 24, color: P.accent, bold: true }), ...(Array.isArray(text) ? text : [new TextRun({ text, size: 24, color: P.body, font: { ascii: "Arial" } })])],
  });
}
function tblHeader(text) {
  return new TableCell({
    children: [new Paragraph({ children: [new TextRun({ text, bold: true, size: 20, color: P.tableHeaderText, font: { ascii: "Arial" } })] })],
    shading: { type: ShadingType.CLEAR, fill: P.tableHeaderBg },
    margins: { top: 60, bottom: 60, left: 120, right: 120 },
  });
}
function cell(text, o = {}) {
  return new TableCell({
    children: [new Paragraph({ children: [new TextRun({ text, size: 20, color: o.bold ? P.primary : P.body, bold: o.bold || false, font: { ascii: "Arial" } })] })],
    shading: o.zebra ? { type: ShadingType.CLEAR, fill: P.zebra } : undefined,
    margins: { top: 60, bottom: 60, left: 120, right: 120 },
  });
}
function makeTable(headers, rows, widths) {
  const borders = {
    top: { style: BorderStyle.SINGLE, size: 2, color: "9AA6B2" },
    bottom: { style: BorderStyle.SINGLE, size: 2, color: "9AA6B2" },
    left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: P.innerLine },
    insideVertical: { style: BorderStyle.NONE },
  };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE }, borders,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: headers.map(h => tblHeader(h)) }),
      ...rows.map((row, ri) => new TableRow({
        cantSplit: true,
        children: row.map((c, ci) => {
          const tc = typeof c === "object" ? c : { text: c };
          return cell(tc.text, { bold: tc.bold, zebra: ri % 2 === 1 });
        }),
      })),
    ],
  });
}
function caption(text) {
  return new Paragraph({
    keepNext: true, spacing: { before: 160, after: 80 },
    children: [new TextRun({ text, bold: true, size: 21, color: P.secondary, font: { ascii: "Arial" } })],
  });
}
function srcNote(text) {
  return new Paragraph({
    spacing: { after: 160, line: 312 },
    children: [new TextRun({ text, italics: true, size: 18, color: P.secondary, font: { ascii: "Arial" } })],
  });
}

// ---------- Документ ----------
const doc = new Document({
  styles: {
    default: { document: { run: { font: "Arial", size: 24, color: P.body } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 32, bold: true, color: P.primary }, paragraph: { spacing: { before: 360, after: 180, line: 312 } } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 28, bold: true, color: P.primary }, paragraph: { spacing: { before: 280, after: 140, line: 312 } } },
    ],
  },
  sections: [
    // ===== Секция 1: обложка =====
    {
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
      children: [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE }, insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE } },
          rows: [new TableRow({ children: [new TableCell({ margins: { top: 0, bottom: 0, left: 0, right: 0 }, children: buildCoverR1({
            title: "SEO-план портала SCORESBOX",
            subtitle: "Как получить органический трафик из Яндекса на футбольные данные Чувашии",
            englishLabel: "SEO ROADMAP 2026",
            metaLines: [
              "Проект: SCORESBOX \u2014 футбол Чувашии онлайн (scoresbox.ru)",
              "Аудит кода: v1.0.79, 15 декабря 2026 г.",
              "Фокус: Яндекс, геозависимые запросы \u00ABфутбол Чувашии\u00BB",
              "Горизонт: дорожная карта 30/60/90 дней",
            ],
            footerLeft: "SCORESBOX v1.0.79", footerRight: "Чебоксары \u00B7 2026",
          }) })] })],
        }),
      ],
    },
    // ===== Секция 2: TOC (римская нумерация) =====
    {
      properties: {
        page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 } },
        pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN },
      },
      footers: { default: new Footer({ children: [new Paragraph({ children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: P.secondary })] })] }) },
      children: [
        new Paragraph({ children: [new TextRun({ text: "\u0421\u043E\u0434\u0435\u0440\u0436\u0430\u043D\u0438\u0435", bold: true, size: 32, color: P.primary })], spacing: { after: 240 } }),
        new TableOfContents("\u0421\u043E\u0434\u0435\u0440\u0436\u0430\u043D\u0438\u0435", { hyperlink: true, headingStyleRange: "1-2" }),
        new Paragraph({
          spacing: { before: 200 },
          children: [new TextRun({ text: "Примечание: оглавление построено на полевых кодах Word. После правок документа кликните по нему правой кнопкой и выберите «Обновить поле», чтобы обновить номера страниц.", italics: true, size: 18, color: "888888" })],
        }),
        new Paragraph({ children: [new PageBreak()] }),
      ],
    },
    // ===== Секция 3: тело (арабская нумерация с 1) =====
    {
      properties: {
        page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 } },
        pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL },
      },
      headers: { default: new Header({ children: [new Paragraph({ children: [new TextRun({ text: "SEO-план SCORESBOX \u00B7 v1.0 \u00B7 декабрь 2026", size: 16, color: P.secondary })], border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: P.innerLine, space: 4 } } })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: P.secondary })] })] }) },
      children: body(),
    },
  ],
});

// ---------- Тело документа ----------
function body() {
  const out = [];

  // ===== 1. Резюме =====
  out.push(h1("1. Резюме: что важно понять до любых правок"));
  out.push(p([
    r("SCORESBOX решает задачу, которую Яндекс сам не решит: живые данные по футболу Чувашии \u2014 матчи, таблицы, бомбардиры, судьи. Поиск умеет ранжировать только то, что уже нашёл и понял. Значит, работа делится на две части: ", {}),
    r("техническую", { bold: true }),
    r(" \u2014 чтобы робот мог зайти, прочитать и понять каждую страницу (у вас база для этого уже крепкая), и ", {}),
    r("семантическую", { bold: true }),
    r(" \u2014 чтобы под конкретные запросы жителей Чувашии существовали страницы с релевантным контентом. Наплыв пользователей не появится из одного только факта запуска: первые позиции в Яндексе по геозависимым запросам обычно занимают проект и массив страниц, а растут они месяцами, не днями.", {}),
  ]));
  out.push(p([
    r("Ключевой вывод аудита: ", {}),
    r("портал технически готов к индексации на ~80%", { bold: true }),
    r(" \u2014 уже реализованы sitemap (74 КБ, ~2 тыс. URL), robots.txt с правильным host, канонические ссылки, серверный рендер (ISR) с HTML для робота, микроразметка JSON-LD на главных типах страниц и осмысленные уникальные title. Оставшиеся 20% \u2014 это h1 на страницах матчей, счётчик Метрики, текстовый контент под поисковые запросы и внешние сигналы (Вебмастер, справочники, ссылки).", {}),
  ]));
  out.push(p([
    r("Реалистичное ожидание: ", {}),
    r("заявки «первая страница через неделю» \u2014 признак манипулятивных методов, которые Яндекс наказывает фильтрами", { bold: true }),
    r(". Честная траектория для регионального проекта: 2\u20134 недели \u2014 индексация и первые показы по брендовым запросам («scoresbox»); 1\u20132 месяца \u2014 топ-10 по узким нишевым запросам («результаты матча Спартак-ЧЕ», «бомбардиры Премьер-лиги Чувашии»); 3\u20136 месяцев \u2014 топ-10 по жирным гео-запросам («футбол Чувашии», «турнирная таблица чемпионата Чувашии») при условии системной работы из дорожной карты ниже.", {}),
  ]));

  // ===== 2. Аудит =====
  out.push(h1("2. Аудит портала: что уже сделано и чего не хватает"));
  out.push(p([
    r("Аудит проведён по кодовой базе v1.0.79 и живым HTTP-ответам dev-сервера (title, canonical, JSON-LD, OG сверены в реальном HTML). Ниже \u2014 баланс: что уже работает на вас и что требует доработок с приоритетами.", {}),
  ]));
  out.push(caption("Таблица 1. Технический аудит SEO: готовность по пунктам"));
  out.push(makeTable(
    ["Область", "Статус", "Что обнаружено и что делать"],
    [
      ["Серверный рендер (ISR)", { text: "Готово", bold: true }, "Страницы лиг/матчей/команд отдаются HTML с полным контентом (revalidate 30\u2013300 с). Робот видит счёт и состав \u2014 критично, т.к. Яндекс доиндексирует не быстрее обхода."],
      ["Sitemap + robots.txt", { text: "Готово", bold: true }, "sitemap.xml \u2014 200 OK, 74 КБ, до 2 000 URL (матчи, лиги, команды, персоны, стадионы), с отказоустойчивостью при падении БД; robots закрывает /admin и /api, указывает host. Добавить в Яндекс.Вебмастер вручную."],
      ["Канонические URL", { text: "Готово", bold: true }, "rel=canonical на всех типах страниц; metadataBase = SITE_URL. В HTML матча проверен: указывает на себя \u2014 дубли не размывают индекс."],
      ["Title страниц", { text: "Готово", bold: true }, "Уникальные, с именем лиги/команд/счётом: «Спартак-ЧЕ \u2014 Волга-ЧЕ 1:3 \u00B7 Премьер-лига ФФ Чувашии \u00B7 SCORESBOX» \u2014 отличный образец."],
      ["Микроразметка JSON-LD", { text: "Готово (частично)", bold: true }, "Organization, WebSite, SportsEvent, Team, BreadcrumbList уже на страницах. Добавить Person для игроков/судей и ImageObject \u2014 усиливает сниппеты."],
      ["OG/Twitter-карточки", { text: "Готово", bold: true }, "og:title/og:description подставляются из данных матча; og:image управляется из админки \u2014 мессенджеры покажут красивую карточку при шере."],
      ["Заголовок h1 на матче", { text: "ДЫРА", bold: true }, "На странице матча нет тега h1 \u2014 есть только title и хлебные крошки. Робот лишается главного заголовка страницы. Добавить h1 = командам и счёту (как минимум в MatchPage)."],
      ["Счётчик Яндекс.Метрики", { text: "ДЫРА", bold: true }, "Метрики нет в коде. Без неё вы не видите поисковые запросы, поведение и конверсию, а Яндекс не получает поведенческие сигналы с вашего сайта. Внедрить счётчик \u2014 приоритет №1."],
      ["Текстовый контент", { text: "ДЫРА", bold: true }, "Таблицы и цифры есть, релевантных текстов почти нет: главная \u2014 2\u20133 баннера, описания лиг краткие. Поисковые запросы («расписание матчей Чувашии») не подкреплены текстом."],
      ["Человекопонятные URL", { text: "Улучшение", bold: true }, "URL вида /match/cmxooe62\u2026 \u2014 роботу и людям нечитаемы. Не критично, но slug-URL (/match/spartak-volga-2026) укрепляет релевантность и CTR в выдаче. Средний приоритет."],
      ["Дубли вкладок лиги", { text: "Риск", bold: true }, "Вкладки /table, /scorers каноникализованы на свои URL \u2014 размножения нет, но и веса почти нет: короткие title без приращений. Дать каждой вкладке свой расширенный title+описание."],
    ],
  ));
  out.push(srcNote("Проверено по живым ответам dev-сервера v1.0.79 и исходникам src/app (sitemap.ts, robots.ts, generateMetadata, seo.tsx) 15.12.2026."));

  // ===== 3. Как устроен Яндекс =====
  out.push(h1("3. Что важно знать про Яндекс: 5 фактов, которые определяют стратегию"));
  out.push(h2("3.1. Выдача геозависимая \u2014 и это ваш главный козырь"));
  out.push(p([
    r("Значительная часть запросов в Яндексе геозависима: по «футбол», «турнирная таблица», «результаты матчей» пользователь из Чебоксар увидит другие сайты, чем пользователь из Казани. Ваша аудитория \u2014 Чувашия, и вы конкурируете не со всей рунетом, а с локальными площадками: сайтами федерации, пабликами ВК, местными СМИ. Это в разы более слабая конкуренция, чем «футбол России» \u2014 и именно на неё надо целиться.", {}),
  ]));
  out.push(h2("3.2. ИКС \u2014 индекс качества сайта"));
  out.push(p([
    r("ИКС \u2014 метрика Яндекса, агрегирующая полезность сайта для пользователей: аудитория, её поведение, удовлетворённость, данные Вебмастера. Прямого «ИКС = позиция» нет, но у региональных лидеров он стабильно выше, чем у однодневных сайтов. ИКС растёт от того же, что и позиции: контент, трафик, поведение. В Вебмастере он отображается на карточке сайта \u2014 заведите его как KPI и следите раз в месяц.", {}),
  ]));
  out.push(h2("3.3. Вебмастер + Метрика \u2014 ваш приборный щит"));
  out.push(p([
    r("Яндекс.Вебмастер \u2014 кабинет владельца сайта: здесь вы добавляете сайт, подтверждаете права (мета-тег или DNS), смотрите индексацию, ошибки обхода, находите «Исключённые страницы». Яндекс.Метрика \u2014 счётчик аналитики: поисковые запросы, по которым вас находят, поведение на страницах, Вебвизор. Без этих двух инструментов SEO \u2014 работа вслепую; с ними \u2014 ежедневная обратная связь: что нашлось, что спрашивают, где теряете.", {}),
  ]));
  out.push(h2("3.4. Индексация идёт месяцами \u2014 ускоряем IndexNow и обновляемостью"));
  out.push(p([
    r("Новые сайты Яндекс индексирует медленно: обход \u2014 очередь, II\u2014 переде индексации \u2014 неделями. Ускорить нельзя, но можно не тормозить: держать sitemap свежей, отдавать Last-Modified, и внедрить ", {}),
    r("IndexNow", { bold: true }),
    r(" \u2014 протокол прямой отправки изменённых URL (Яндекс его поддерживает): новая страница матча/таблица обновилась \u2014 POST на api.indexnow.org, робот узнаёт сразу, без ожидания обхода. Для сайта с десятками обновлений в день (счёт, протоколы) это самый дешёвый способ быстро вносить изменения в индекс.", {}),
  ]));
  out.push(h2("3.5. ВЧ-запросы уйдут агрегаторам \u2014 ваше поле СЧ/НЧ"));
  out.push(p([
    r("По «футбол сегодня» первую страницу в Чувашии могут занимать национальные агрегаторы и СМИ. Не воюйте за них в лоб: их контент по вашим матчам слабый/автоматический. Ваши победные поля \u2014 СЧ и НЧ-запросы с точной локальной привязкой: «Премьер-лига Чувашии таблица», «Спартак-ЧЕ расписание», «бомбардиры чемпионата Чувашии 2026», «судья Иванов Борис»). Точность данных \u2014 ваше главное преимущество перед агрегаторами.", {}),
  ]));

  // ===== 4. Семантика =====
  out.push(h1("4. Семантическое ядро: под какие запросы жителей Чувашии оптимизируем"));
  out.push(p([
    r("Ядро построено вокруг трёх групп страниц: клубные/лиговые (ВЧ/СЧ), событийные (СЧ по матчам) и профильные (НЧ по персонам/командам). Частотности указаны как порядок величины по Вордстат (точные цифры \u2014 при составлении плана контента через API Вебмастера/Вордстат).", {}),
  ]));
  out.push(caption("Таблица 2. Ядро запросов и целевые страницы"));
  out.push(makeTable(
    ["Группа", "Примеры запросов (Чувашия)", "Целевая страница"],
    [
      ["Брендовые", "scoresbox, scoresbox.ru, скорсбокс", "Главная"],
      ["Лига-ВЧ/СЧ", "футбол Чувашии, чемпионат Чувашии по футболу, мини-футбол Чувашии", "Главная + страницы лиг (текст-описание)"],
      ["Таблица-СЧ", "турнирная таблица чемпионата Чувашии, Премьер-лига Чувашии таблица, высшая лига Чувашии", "Вкладка лиги /table (текст + таблица)"],
      ["Матч-СЧ", "Спартак-ЧЕ Волга-ЧЕ смотреть, матч [дата] счёт, Спартак-ЧЕ расписание", "Страница матча (title+h1+описание)"],
      ["Команда-СЧ/НЧ", "Волга-ЧЕ состав, ФК Энергия Чебоксары", "Страница команды (текст, состав, история)"],
      ["Персоны-НЧ", "бомбардиры чемпионата Чувашии, [фамилия] футболист Чувашии, судьи Чувашии", "Бомбардиры + профили игроков/судей"],
      ["Стадионы-НЧ", "стадион [название] Чебоксары, где играют матчи чемпионата Чувашии", "Страницы стадионов (текст, фото, как добраться)"],
    ],
  ));
  out.push(p([
    r("Правило распределения: ", {}),
    r("один запрос \u2192 одна страница", { bold: true }),
    r(". Не гоните «таблицу» и «расписание» на одну вкладку: расписание \u2014 отдельная сущность с отдельным URL (у вас вкладки уже есть \u2014 им нужны только тексты и заголовки). Запросы с упоминанием конкретной команды всегда сильнее общих \u2014 страниц-команд у вас десятки, это ваш массовый охват НЧ.", {}),
  ]));

  // ===== 5. Контент-план =====
  out.push(h1("5. Что именно сделать в коде и контенте (по приоритетам)"));
  out.push(h2("5.1. Приоритет 1 \u2014 «неделя починки» (эффект за дни)"));
  out.push(bullet([r("Счётчик Метрики (сниппет кода в app/layout.tsx) \u2014 без него нет ни аналитики, ни поведенческих сигналов. Создать счётчик \u2192 вставить \u2192 проверить в режиме онлайна.", {})]));
  out.push(bullet([r("h1 на страницу матча (MatchPage): «Спартак-ЧЕ \u2014 Волга-ЧЕ 1:3» \u2014 главный заголовок, которого сейчас нет вообще. Заодно \u2014 h1 на вкладках лиги.", {})]));
  out.push(bullet([r("Регистрация сайта в Яндекс.Вебмастере: подтвердить права (мета-тег \u2014 удобно прямо в robots/layout), добавить https://scoresbox.ru/sitemap.xml, запросить переобход главной и 10\u201315 ключевых страниц.", {})]));
  out.push(bullet([r("Текст-описание лиг (200\u2013300 слов на каждую): «Премьер-лига ФФ Чувашии \u2014 высший дивизион чемпионата республики, [N] команд, формат 11\u00D711\u2026» \u2014 это то, чего нет ни у одного агрегатора.", {})]));
  out.push(h2("5.2. Приоритет 2 \u2014 «месяц фундамента» (эффект за недели)"));
  out.push(bullet([r("Индексация структурой: во вкладках лиги (\u0442able/scorers) уникальные title и 150\u2013200-словные тексты под каждую вкладку \u2014 сейчас там только цифры.", {})]));
  out.push(bullet([r("Человекопонятные URL (slug) для команд и игроков: /team/volga-che \u2014 читаемость, CTR в выдаче, ключ в URL. Для матчей \u2014 составной slug с датой.", {})]));
  out.push(bullet([r("IndexNow: после обновления счёта/протокола POST изменённого URL на IndexNow API \u2014 robot узнаёт мгновенно (в Next.js \u2014 в route-обработчике admin-мутаций).", {})]));
  out.push(bullet([r("Расширенные сниппеты: Person-разметка для игроков (имя, позиция, команда, номер) и судей \u2014 ваша россыпь НЧ-страниц получит шансы на «колдунщики» и расширенные представления.", {})]));
  out.push(h2("5.3. Приоритет 3 \u2014 «квартал роста» (эффект за месяцы)"));
  out.push(bullet([r("Лендинги под каждый турнир: сезон \u2192 регулярка \u2192 плей-офф \u2192 кубок, с текстами, статистикой лидеров и архивом сезонов \u2014 национальные агрегаторы такое не пишут.", {})]));
  out.push(bullet([r("Пресс-партнёрство с ФФ Чувашии и клубами: ссылки с их сайтов/соцстраниц (org \u2192 вы) \u2014 для Яндекса региональные ссылки-сигналы значимы. В обмен \u2014 виджет/данные.", {})]));
  out.push(bullet([r("Блог/новости: 1\u20132 материала в неделю (обзоры туров, интервью) \u2014 свежесть, поведение, ссылаемость на страницы данных.", {})]));
  out.push(bullet([r(" Яндекс.Бизнес (справочник): карточка организации с сайтом \u2014 дополнительная точка входа в гео-выдаче и на картах.", {})]));

  // ===== 6. Дорожная карта =====
  out.push(h1("6. Дорожная карта 30/60/90 дней"));
  out.push(caption("Таблица 3. План с контрольными точками и метриками"));
  out.push(makeTable(
    ["Период", "Работы", "Метрика успеха (на конец периода)"],
    [
      ["Дни 1\u201330", "Метрика; h1 матча; Вебмастер + sitemap; тексты 3 лиг; переобход ключевых страниц; базовые описания вкладок", "Сайт в Вебмастере, 0 критических ошибок; индексировано \u2265 50% sitemap; первые показы по бренду в Метрике"],
      ["Дни 31\u201360", "Slug-URL команд/игроков; IndexNow на мутациях; Person JSON-LD; тексты всех вкладок; карточка в Яндекс.Бизнес", "Топ-10 по 5\u201310 СЧ-запросам (таблица, бомбардиры, расписание команд); показы \u2265 30 тыс./мес; клики растут"],
      ["Дни 61\u201390", "Лендинги турниров; пресс-ссылки от федерации/клубов; блог-раздел (2\u20134 обзора); аудит сниппетов и title", "Топ-10 по 15\u201320 запросам включая гео-ВЧ; органический трафик \u00D7 2\u20133 от старта; ИКС > 10\u201320"],
    ],
  ));
  out.push(srcNote("Численные цели \u2014 ориентиры для регионального проекта без закупки ссылок; корректируются после первого месяца факт-данных из Метрики."));

  // ===== 7. Анти-паттерны =====
  out.push(h1("7. Чего НЕ делать: анти-паттерны, за которые Яндекс наказывает"));
  out.push(bullet([r("Не покупайте ссылки пачками на биржах: Яндекс распознаёт ссылочные взрывы и понижает (текстовые ссылки «ссеем оптом» \u2014 минус в ИКС).", {})]));
  out.push(bullet([r("Не генерируйте тысячи пустых страниц под запросы («матч 1000 команд», «счёт 2020 г.») без контента \u2014 это классический дорвей-паттерн, страница без пользы = кандидат на исключение.", {})]));
  out.push(bullet([r("Не дублируйте title/description между страницами и вкладками \u2014 «Страница 1», «Страница 2» одинаково плохи как для пользователя, так и для индексации.", {})]));
  out.push(bullet([r("Не прячьте текст от пользователей (в т.ч. белый на белом, клоакинг) \u2014 текст для робота должен видеть пользователь.", {})]));
  out.push(bullet([r("Не гонитесь за «продвижением за 5 дней в топ» \u2014 это либо обман, либо методы под фильтр, вылетающие из индекса целиком.", {})]));

  // ===== 8. Чек-лист =====
  out.push(h1("8. Чек-лист внедрения (для работы по коду)"));
  out.push(caption("Таблица 4. Конкретные задачи для разработчика с путями в кодовой базе"));
  out.push(makeTable(
    ["№", "Задача", "Где в коде / куда", "Приоритет"],
    [
      ["1", "Счётчик Метрики (ym counter)", "app/layout.tsx \u2014 <Script> в head после получения № счётчика", { text: "Критично", bold: true }],
      ["2", "h1 на странице матча", "components/portal/MatchPage.tsx (заголовок с составом счёта)", { text: "Критично", bold: true }],
      ["3", "Подтверждение прав + sitemap в Вебмастере", "внешний кабинет, метатег рядом с robots.ts", { text: "Критично", bold: true }],
      ["4", "Тексты лиг (200\u2013300 слов)", "новое поле/модель, отдаётся в generateMetadata лиги", "Высокий"],
      ["5", "Slug-URL команд/игроков", "route: /team/[id] \u2192 /team/[slug] + 301 со старых", "Высокий"],
      ["6", "IndexNow при мутациях", "api/admin route после успешного апдейта матча", "Высокий"],
      ["7", "Person JSON-LD", "lib/seo.tsx + player/[id]/page.tsx", "Средний"],
      ["8", "Тексты вкладок лиг", "league/[id]/[[...tab]]/page.tsx", "Средний"],
      ["9", "Карточка Яндекс.Бизнес", "внешний справочник", "Средний"],
      ["10", "Блог/новости", "новый раздел + раздел sitemap.ts", "Поздний"],
    ],
  ));

  out.push(p([
    r("Итог: у проекта правильная архитектура для SEO \u2014 серверный рендер, чистые URL, уникальные title и JSON-LD уже в коде. Добирать осталось контент-слой (тексты под запросы), Метрику и внешние сигналы. Последовательная работа по дорожной карте в 30/60/90 дней выведет портал в топ региональной выдачи по ядро-запросам; всё, что для этого нужно, перечислено в таблицах 3\u20134 выше.", {}),
  ]));

  return out;
}

// ---------- Экспорт ----------
Packer.toBuffer(doc).then((buf) => {
  fs.mkdirSync("/home/z/my-project/download", { recursive: true });
  fs.writeFileSync("/home/z/my-project/download/SEO-план-SCORESBOX.docx", buf);
  console.log("OK: /home/z/my-project/download/SEO-план-SCORESBOX.docx, bytes=" + buf.length);
});
