// SCORESBOX — документ передачи проекта (handoff), 28.12.2026
// Русскоязычный технический runbook: R1 cover (DM-1) + TOC + 11 глав.
// Запуск: cd /home/z/my-project && bun scripts/handoff93-docx.mjs
import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, PageNumber, NumberFormat, AlignmentType, HeadingLevel,
  WidthType, BorderStyle, ShadingType, SectionType, TableOfContents,
  TableLayoutType, LevelFormat,
} from "docx";
import fs from "fs";
import path from "path";

const OUT_DIR = "/home/z/my-project/download";
const OUT = path.join(OUT_DIR, "scoresbox-2026-12-28-project-handoff.docx");
fs.mkdirSync(OUT_DIR, { recursive: true });

// ── Палитра DM-1 (Deep Cyan — tech) ──
const P = {
  bg: "162235", accent: "37DCF2",
  titleColor: "FFFFFF", subtitleColor: "B0B8C0", metaColor: "90989F", footerColor: "9AA2AA",
  head: "0B2942", body: "1A1A1A", secondary: "4A5A68",
  tHeaderBg: "1B6B7A", tHeaderText: "FFFFFF", tAccentLine: "1B6B7A", tInnerLine: "C8DDE2", tSurface: "EDF3F5",
};
const FONT_H = "Arial";      // заголовки
const FONT_B = "Calibri";    // основной текст
const FONT_M = "Courier New"; // код (Windows — родной, LibreOffice — Liberation Mono, моноширинный)

const noBorders = {
  top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE },
  left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
};
const allNoBorders = { ...noBorders, insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE } };

// ── Обложка R1: width-aware раскладка заголовка (кириллица, не CJK) ──
function estimateTextWidth(text, pt) {
  let width = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0);
    const isCJK = (code >= 0x4E00 && code <= 0x9FFF) || (code >= 0x3400 && code <= 0x4DBF) ||
      (code >= 0x3000 && code <= 0x303F) || (code >= 0xFF00 && code <= 0xFFEF) ||
      (code >= 0x2E80 && code <= 0x2EFF);
    width += isCJK ? pt * 20 : pt * 11;
  }
  return width;
}
function splitByWidth(title, maxW, pt) {
  const words = title.split(/\s+/);
  const lines = []; let cur = "";
  for (const w of words) {
    const cand = cur ? cur + " " + w : w;
    if (estimateTextWidth(cand, pt) <= maxW) cur = cand;
    else { if (cur) lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > 1 && lines[lines.length - 1].length <= 2) {
    const last = lines.pop(); lines[lines.length - 1] += " " + last;
  }
  return lines;
}
function calcTitleLayout(title, maxWidthTwips, preferredPt = 40, minPt = 24) {
  let titlePt = preferredPt, lines;
  while (titlePt >= minPt) {
    lines = splitByWidth(title, maxWidthTwips, titlePt);
    if (lines.length <= 3) return { titlePt, titleLines: lines };
    titlePt -= 2;
  }
  return { titlePt: minPt, titleLines: splitByWidth(title, maxWidthTwips, minPt) };
}
function calcCoverSpacing(params) {
  const {
    titleLineCount = 1, titlePt = 36, hasSubtitle = false,
    hasEnglishLabel = false, metaLineCount = 0,
    fixedHeight = 800, pageHeight = 16838, marginTop = 0, marginBottom = 0,
  } = params;
  const SAFETY = 1200;
  const usableHeight = pageHeight - marginTop - marginBottom - SAFETY;
  const titleHeight = titleLineCount * (titlePt * 23 + 200);
  const subtitleHeight = hasSubtitle ? (12 * 23 + 600) : 0;
  const englishLabelHeight = hasEnglishLabel ? (9 * 23 + 600) : 0;
  const metaHeight = metaLineCount * (10 * 23 + 100);
  const implicitParaHeight = 3 * 300;
  const contentHeight = titleHeight + subtitleHeight + englishLabelHeight + metaHeight + fixedHeight + implicitParaHeight;
  const remainingSpace = usableHeight - contentHeight;
  const safeRemaining = Math.max(remainingSpace, 400);
  const FOOTER_MIN = 800;
  const rawTop = Math.floor(safeRemaining * 0.45);
  const rawBottom = Math.floor(safeRemaining * 0.45);
  const bottomSpacing = Math.max(rawBottom, FOOTER_MIN);
  const topSpacing = Math.max(rawTop - Math.max(0, FOOTER_MIN - rawBottom), 400);
  const midSpacing = Math.max(safeRemaining - topSpacing - bottomSpacing, 0);
  return { topSpacing, midSpacing, bottomSpacing };
}
function buildCoverR1(config) {
  const PAL = config.palette;
  const padL = 1200, padR = 800;
  const availableWidth = 11906 - padL - padR - 300;
  const { titlePt, titleLines } = calcTitleLayout(config.title, availableWidth, 40, 24);
  const titleSize = titlePt * 2;
  const spacing = calcCoverSpacing({
    titleLineCount: titleLines.length, titlePt,
    hasSubtitle: !!config.subtitle, hasEnglishLabel: !!config.englishLabel,
    metaLineCount: (config.metaLines || []).length,
    fixedHeight: 400,
  });
  const accentLeft = { style: BorderStyle.SINGLE, size: 8, color: PAL.accent, space: 12 };
  const children = [];
  children.push(new Paragraph({ spacing: { before: spacing.topSpacing } }));
  if (config.englishLabel) {
    children.push(new Paragraph({
      indent: { left: padL, right: padR }, spacing: { after: 500 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: PAL.accent, space: 8 } },
      children: [new TextRun({ text: config.englishLabel.split("").join("  "),
        size: 18, color: PAL.accent, font: FONT_B, characterSpacing: 40 })],
    }));
  }
  for (let i = 0; i < titleLines.length; i++) {
    children.push(new Paragraph({
      indent: { left: padL },
      spacing: { after: i < titleLines.length - 1 ? 100 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: titleLines[i], size: titleSize, bold: true,
        color: PAL.titleColor, font: FONT_H })],
    }));
  }
  if (config.subtitle) {
    children.push(new Paragraph({
      indent: { left: padL }, spacing: { after: 800 },
      children: [new TextRun({ text: config.subtitle, size: 24, color: PAL.subtitleColor, font: FONT_B })],
    }));
  }
  for (const line of (config.metaLines || [])) {
    children.push(new Paragraph({
      indent: { left: padL + 200 }, spacing: { after: 80 },
      border: { left: accentLeft },
      children: [new TextRun({ text: line, size: 24, color: PAL.metaColor, font: FONT_B })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: spacing.bottomSpacing } }));
  children.push(new Paragraph({
    indent: { left: padL, right: padR },
    border: { top: { style: BorderStyle.SINGLE, size: 2, color: PAL.accent, space: 8 } },
    spacing: { before: 200 },
    children: [
      new TextRun({ text: config.footerLeft || "", size: 16, color: PAL.footerColor, font: FONT_B }),
      new TextRun({ text: "                                        " }),
      new TextRun({ text: config.footerRight || "", size: 16, color: PAL.footerColor, font: FONT_B }),
    ],
  }));
  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows: [new TableRow({
      height: { value: 16838, rule: "exact" },
      children: [new TableCell({
        shading: { type: ShadingType.CLEAR, fill: PAL.bg }, borders: noBorders,
        children,
      })],
    })],
  })];
}

// ── Помощники тела документа ──
function h1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    keepNext: true,
    spacing: { before: 400, after: 160, line: 312 },
    children: [new TextRun({ text, bold: true, size: 32, color: P.head, font: FONT_H })],
  });
}
function h2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    keepNext: true,
    spacing: { before: 280, after: 120, line: 312 },
    children: [new TextRun({ text, bold: true, size: 26, color: P.head, font: FONT_H })],
  });
}
function r(text, opts = {}) {
  return new TextRun({ text, size: opts.size || 24, color: opts.color || P.body,
    bold: !!opts.bold, italics: !!opts.italics, font: opts.mono ? FONT_M : FONT_B });
}
function para(children, opts = {}) {
  const runs = Array.isArray(children) ? children : [r(children)];
  return new Paragraph({
    alignment: opts.align || AlignmentType.JUSTIFIED,
    spacing: { line: 312, after: opts.after !== undefined ? opts.after : 140, before: opts.before || 0 },
    keepNext: !!opts.keepNext,
    children: runs,
  });
}
let tableNo = 0;
function caption(text) {
  tableNo += 1;
  return new Paragraph({
    keepNext: true, spacing: { before: 120, after: 80, line: 312 },
    children: [new TextRun({ text: "Таблица " + tableNo + ". " + text, bold: true, size: 21, color: P.head, font: FONT_B })],
  });
}
function cellPara(content, opts = {}) {
  const items = Array.isArray(content) ? content : [content];
  const runs = items.map(it => {
    if (it instanceof TextRun) return it;
    if (typeof it === "object" && it !== null && it.mono !== undefined) {
      return new TextRun({ text: it.text, size: 15, color: it.color || "16324A", font: FONT_M });
    }
    const o = typeof it === "object" && it !== null ? it : { text: String(it) };
    return new TextRun({ text: o.text, size: o.size || 21, bold: !!o.bold,
      color: o.color || P.body, font: o.mono ? FONT_M : FONT_B });
  });
  return new Paragraph({ alignment: opts.align || AlignmentType.LEFT, spacing: { line: 312 }, children: runs });
}
function tbl(widths, headerCells, rows) {
  const headerRow = new TableRow({
    tableHeader: true, cantSplit: true,
    children: headerCells.map((t, i) => new TableCell({
      children: [cellPara([ { text: t, bold: true, color: P.tHeaderText } ])],
      shading: { type: ShadingType.CLEAR, fill: P.tHeaderBg },
      margins: { top: 80, bottom: 80, left: 120, right: 120 },
      width: { size: widths[i], type: WidthType.PERCENTAGE },
    })),
  });
  const dataRows = rows.map((row, ri) => new TableRow({
    cantSplit: true,
    children: row.map((cell, i) => new TableCell({
      children: [cellPara(cell)],
      shading: ri % 2 === 0
        ? { type: ShadingType.CLEAR, fill: "FFFFFF" }
        : { type: ShadingType.CLEAR, fill: P.tSurface },
      margins: { top: 80, bottom: 80, left: 120, right: 120 },
      width: { size: widths[i], type: WidthType.PERCENTAGE },
    })),
  }));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: P.tAccentLine },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: P.tAccentLine },
      left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: P.tInnerLine },
      insideVertical: { style: BorderStyle.NONE },
    },
    rows: [headerRow, ...dataRows],
  });
}
function codeBlock(lines) {
  return lines.map((ln, i) => new Paragraph({
    shading: { type: ShadingType.CLEAR, fill: "F3F6F9" },
    border: { left: { style: BorderStyle.SINGLE, size: 12, color: P.tHeaderBg, space: 8 } },
    spacing: { line: 312, before: i === 0 ? 120 : 0, after: i === lines.length - 1 ? 200 : 0 },
    indent: { left: 240, right: 120 },
    keepNext: i < lines.length - 1,
    keepLines: true,
    children: [new TextRun({ text: ln.length ? ln : " ", size: 17, color: "16324A", font: FONT_M })],
  }));
}
function numItem(reference, runs) {
  return new Paragraph({
    numbering: { reference, level: 0 },
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 312, after: 100 },
    children: runs,
  });
}
function bulletItem(runs) {
  return new Paragraph({
    bullet: { level: 0 },
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 312, after: 100 },
    children: runs,
  });
}

// ── Содержимое глав ──
const body = [];

// Глава 1
body.push(h1("1. Резюме: проект и статус передачи"));
body.push(para([
  r("SCORESBOX — портал футбольной статистики, работающий в продакшене по адресу "),
  r("scoresbox.ru", { bold: true }),
  r(". Сайт включает календарь и LIVE-матчи, турнирные таблицы, профили команд, игроков, судей и стадионов, а также закрытую админ-панель: CRUD-управление справочниками, протоколы матчей, дисциплины, аудит действий и двухфакторная аутентификация по TOTP. Данные матчей импортируются из внешнего источника Nagradion. Разработка ведётся в песочнице-источнике (Linux-среда, каталог /home/z/my-project), а готовые изменения доставляются на прод через git-бандлы, Windows-машину пользователя и GitHub Actions."),
]));
body.push(para([
  r("Этот документ — полная передача проекта новому исполнителю, не знакомому с историей переписки. В нём собраны: инфраструктура и все стороны процесса (глава 2), технологический стек и гейты качества (глава 3), пошаговый пайплайн поставки (глава 4), конвенции (глава 5), точное состояние репозиториев на 28.12.2026 (глава 6), разбор единственного открытого инцидента — повреждение бандла v1093 при передаче, с диагнозом и решением (глава 7), домен и история последних релизов (глава 8), справочник внутренней документации (глава 9) и чек-листы (глава 10). Все цифры и хэши взяты из репозитория песочницы (git log, worklog.md, панель public/download) и переписки с пользователем."),
]));
body.push(para([
  r("Текущий статус: прод работает на "),
  r("v1.0.92 (коммит 77ccc94)", { bold: true }),
  r(". Релиз "),
  r("v1.0.93", { bold: true }),
  r(" (коммит 03640a7, тема «штаб не игроки» по практикам Flashscore) полностью готов: гейты зелёные — lint 0, tsc 0, unit 209/209, build, смоук 12/12 — и упакован в инкремент-бандл v1093. Поставка застряла на последнем шаге: файл бандла приходил пользователю повреждённым (глава 7). Сам бандл в песочнице проверен и корректен, код и гейты переделывать не нужно."),
]));
body.push(para([r("Что сделать в первую очередь:")], { after: 60, keepNext: true }));
body.push(numItem("steps-first", [
  r("Завершить поставку v1.0.93 по главе 7", { bold: true }),
  r(": скачать инкремент-бандл бинарно-безопасным способом (curl.exe), сверить SHA256 и выполнить стандартный деплой из главы 4."),
]));
body.push(numItem("steps-first", [
  r("Убедиться, что прод обновлён", { bold: true }),
  r(": /api/health отдаёт version 1.0.93; на странице матча cmvfbns4l00a1mn01mio12tnu (ФК Локомотив) секция «Штаб» без номеров, а представители не попадают в «Запасные»."),
]));
body.push(numItem("steps-first", [
  r("Зафиксировать завершение Task 100 в worklog.md", { bold: true }),
  r(" и продолжать цикл feedback94 по пайплайну главы 4."),
]));

// Глава 2
body.push(h1("2. Стороны и инфраструктура"));
body.push(para([
  r("Проект распределён между несколькими средами. Код рождается в песочке-источнике, пользователю передаётся через панель поставок на превью-сервере, а деплой на VPS выполняет GitHub Actions после push пользователя. Таблица ниже перечисляет все стороны процесса и их роли."),
]));
body.push(caption("Стороны процесса и их роли"));
body.push(tbl([22, 30, 48],
  ["Компонент", "Что это", "Ключевые детали"],
  [
    ["Песочница-источник", "Среда разработки в чат-платформе (Linux)",
     "Каталог /home/z/my-project — git-репозиторий проекта, «источник истины» кода; git 2.47.3; dev-сервер: bun dev, порт 3000. Файлы сохраняются между сессиями, запущенные процессы — нет: после перезапуска песочницы сервер поднимается заново."],
    ["Превью-сервер чата", "Канал выдачи файлов пользователю",
     "https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai — отдаёт содержимое public/; папка public/download — «панель поставок» (бандлы, справочники, README с инструкцией). На 28.12.2026 домен отвечает ошибкой 403: приложение не запущено, его нужно поднять (bun dev)."],
    ["Windows пользователя", "Машина владельца (Windows 11)",
     "PowerShell 5.1, Git 2.47.0.windows.2. Репозиторий с прод-состоянием: D:\\project\\scoresbox_bundle (по логам пользователя HEAD = 77ccc94 = v1.0.92 = origin/main); сюда же скачиваются бандлы."],
    ["GitHub", "Целевой репозиторий поставок",
     "artyom-front/solid-sniffle: пользователь делает push; на коммите работает CI, на теге — CD; образ публикуется в GHCR как ghcr.io/artyom-front/solid-sniffle."],
    ["VPS", "Продакшен-сервер",
     "/opt/scoresbox, docker compose (db + app); деплой через cd.yml по SSH, с предварительной синхронизацией deploy-скриптов; секреты — в /opt/scoresbox/.env (никогда не публиковать)."],
    ["Сайт", "Продакшен",
     "https://scoresbox.ru; проверка состояния: /api/health — в ответе версия сборки."],
  ]
));
body.push(para([
  r("Два примечания. Первое: git-remote «origin» в песочнице указывает на "),
  r("artyom-front/studious-tribble", { mono: true }),
  r(" — это исторический репозиторий раннего этапа проекта, для текущих поставок он "),
  r("не используется", { bold: true }),
  r("; целевой репозиторий — solid-sniffle. Второе: README панели называет прод-репозиторий пользователя «D:\\project\\scoresbox», однако в переписке пользователь работает в репозитории D:\\project\\scoresbox_bundle, и там HEAD равен последнему прод-коммиту. Правило простое: fetch выполняется в том репозитории, где HEAD совпадает с последним прод-коммитом, а не в папке с бандлами."),
]));

// Глава 3
body.push(h1("3. Технологический стек и гейты качества"));
body.push(para([
  r("Проект — монолитное Next.js-приложение со standalone-выходом, работающее под Bun, с PostgreSQL через Prisma. Версии ниже зафиксированы файлами package.json и bun.lock репозитория."),
]));
body.push(caption("Технологический стек"));
body.push(tbl([34, 66],
  ["Компонент", "Версия и назначение"],
  [
    ["Next.js", "16.4.6, App Router, standalone-выход (bun .next/standalone/server.js)"],
    ["React / TypeScript", "React 19.2.3, TypeScript 5.9.3"],
    ["Bun", "Среда выполнения и пакетный менеджер; в CI зафиксирована версия 1.3.14 — окружение не должно дрейфовать"],
    ["Prisma + PostgreSQL", "Prisma 6.19.2, PostgreSQL 16; миграции в prisma/migrations, сид — prisma/seed.ts"],
    ["UI", "Tailwind CSS 4, shadcn/ui (Radix), lucide-react, sonner"],
    ["Специальные пакеты", "docx 9.16.2 — генерация файлов протоколов; nodemailer — почта и приглашения; qrcode + TOTP — двухфакторная аутентификация; sharp — обработка изображений"],
    ["Инфраструктура", "Docker (multi-stage), nginx + certbot, GitHub Actions, GHCR"],
  ]
));
body.push(para([
  r("Гейты качества перед каждой поставкой", { bold: true }),
  r(" — команда "),
  r("bun run verify", { mono: true }),
  r(", которая последовательно запускает lint ("),
  r("eslint .", { mono: true }),
  r("), typecheck ("),
  r("tsc --noEmit", { mono: true }),
  r(") и юнит-тесты ("),
  r("bun test tests/unit", { mono: true }),
  r("). Дополнительно выполняются "),
  r("bun run build", { mono: true }),
  r(" (прод-сборка standalone) и смоук-тест по матчу из фидбека — сценарий "),
  r("scripts/smokeNN.mjs", { mono: true }),
  r(", где NN — номер фидбека. Эталонные значения последнего релиза v1.0.93: lint 0, tsc 0, unit 209/209, build успешно, смоук 12/12. Количество тестов растёт вместе с фичами, поэтому сверять ожидания нужно с текстом последнего коммита, а не с фиксированным числом."),
]));
body.push(para([
  r("CI ("),
  r(".github/workflows/ci.yml", { mono: true }),
  r(", запускается на каждый push и PR в main) содержит четыре джобы: quality — lint, typecheck, аудит импортов (scripts/check-deps.py) и юнит-тесты; integration — поднимает service-контейнер PostgreSQL 16, выполняет миграции и сид, собирает прод-версию, стартует сервер на порту 3100 и прогоняет интеграционные тесты и SMTP-сценарии приглашений на мок-почте; docker — сборка прод-образа; audit — "),
  r("bun audit --audit-level=critical", { mono: true }),
  r(", критичные уязвимости останавливают конвейер."),
]));
body.push(para([
  r("CD ("),
  r(".github/workflows/cd.yml", { mono: true }),
  r(", запускается по тегу v*) собирает образ и публикует его в GHCR с двумя тегами (sha и версия), затем деплоит на VPS по SSH: перед деплоем на сервер синхронизируются актуальные deploy.sh, rollback.sh и docker-compose.prod.yml, применяются миграции ("),
  r("prisma migrate deploy", { mono: true }),
  r("), выполняется health-check; при его неудаче срабатывает авто-откат на предыдущий тег. Раннеры закреплены на ubuntu-24.04. Ручной откат на сервере: "),
  r("scripts/rollback.sh", { mono: true }),
  r("."),
]));

// Глава 4
body.push(h1("4. Пайплайн поставки: от фидбека до прода"));
body.push(para([
  r("Жизненный цикл одного фидбека проходит десять шагов. Нумерация фидбеков сквозная: последний завершённый — feedback92 (v1.0.92), следующий застрявший — feedback93 (v1.0.93). Ниже — вся цепочка; ручная часть на стороне пользователя занимает несколько минут."),
]));
body.push(numItem("steps-pipeline", [r("Пользователь пишет фидбек в чат", { bold: true }), r(" — описание проблемы или желаемого изменения поведения сайта (обычно по конкретному матчу и вкладке).")]));
body.push(numItem("steps-pipeline", [r("Реализация в песочнице", { bold: true }), r(": правки кода в /home/z/my-project, проверка на dev-сервере (bun dev, порт 3000) на реальных данных матча.")]));
body.push(numItem("steps-pipeline", [r("Гейты", { bold: true }), r(": bun run verify, затем bun run build и смоук scripts/smokeNN.mjs. Любой красный результат — повод переделывать, поставка не формируется.")]));
body.push(numItem("steps-pipeline", [r("Коммит фичи и журналирование", { bold: true }), r(": сообщение по формату главы 5; в worklog.md добавляется раздел «Task N» с диагнозом и деталями; версия в package.json поднимается до 1.0.NN.")]));
body.push(numItem("steps-pipeline", [r("Якорь поставки", { bold: true }), r(" — коммит «якорь поставки v1.0.NN», который кладёт в public/download инкремент-бандл, скрипт разбиения и README панели с инструкцией деплоя для пользователя.")]));
body.push(numItem("steps-pipeline", [r("Бандлы", { bold: true }), r(": инкремент scoresbox-YYYY-MM-DD-feedbackNN-inc-v10NN.git-bundle (только разница от прод-коммита, ~450 КБ) и полный бандл, разрезанный ровно на 15 частей по ~1 МБ — на случай подъёма репозитория с нуля.")]));
body.push(numItem("steps-pipeline", [r("Скачивание пользователем", { bold: true }), r(" с превью-сервера (панель public/download) — бинарно-безопасным способом (curl.exe) с обязательной сверкой SHA256: см. главу 7.")]));
body.push(numItem("steps-pipeline", [r("Применение на Windows", { bold: true }), r(": fetch бандла в репозиторий с прод-состоянием, проверка FETCH_HEAD, reset, тег, push — команды ниже.")]));
body.push(numItem("steps-pipeline", [r("CI/CD на GitHub", { bold: true }), r(": CI проверяет коммит, CD по тегу деплоит на VPS; прогон наблюдается на github.com/artyom-front/solid-sniffle/actions; при красном прогоне — откат.")]));
body.push(numItem("steps-pipeline", [r("Проверка прода", { bold: true }), r(": /api/health отдаёт новую версию, затем визуально проверяются фичи из фидбека на реальном матче.")]));
body.push(para([r("Команды деплоя на Windows (PowerShell, дословно):")], { after: 60, keepNext: true }));
body.push(...codeBlock([
  'cd D:\\project\\scoresbox_bundle      # репозиторий с прод-состоянием',
  '$B = "D:\\project\\scoresbox_bundle\\scoresbox-2026-12-24-feedback93-inc-v1093.git-bundle"',
  'git fetch $B main',
  'git log --oneline -1 FETCH_HEAD   # -> feedback93: v1.0.93',
  'git reset --hard FETCH_HEAD',
  'git tag v1.0.93',
  'git push origin main --force',
  'git push origin v1.0.93',
]));
body.push(para([
  r("Три предостережения. Во-первых, fetch выполняется в репозитории с прод-состоянием, а не в папке с бандлами: панель README отдельно предупреждает об этой ошибке (симптом — «Repository lacks these prerequisite commits» или неожиданное содержимое). Во-вторых, после fetch обязательно сверить сообщение FETCH_HEAD с ожидаемым («SCORESBOX … feedbackNN: v1.0.NN …») и только потом делать reset --hard. В-третьих, перед fetch сверить SHA256 скачанного файла (глава 7): повреждённый бандл падает с ошибкой index-pack."),
]));
body.push(para([
  r("Откат", { bold: true }),
  r(": если CI или CD красные, на Windows выполняется "),
  r("git reset --hard <прежний HEAD> и git push --force origin main", { mono: true }),
  r(", на сервере — "),
  r("bash scripts/rollback.sh", { mono: true }),
  r(" (или повторный прогон CD с прежним тегом). История деплоев хранится на сервере; откатывать нечего только на самом первом деплое."),
]));

// Глава 5
body.push(h1("5. Конвенции проекта"));
body.push(para([
  r("Конвенции держат поставки предсказуемыми: по имени файла и сообщению коммита восстановимо всё — от версии до содержимого изменений. Нарушать их не стоит: команды в README панели генерируются из тех же шаблонов."),
]));
body.push(caption("Конвенции: объекты и правила"));
body.push(tbl([24, 76],
  ["Объект", "Правило"],
  [
    ["Версия", "v1.0.NN, где NN — номер фидбека; хранится в package.json (поле version) и отдаётся /api/health. Номера версий и тегов не переиспользовать, движение только вперёд."],
    ["Инкремент-бандл", "scoresbox-YYYY-MM-DD-feedbackNN-inc-v10NN.git-bundle (v10NN = 1000 + NN: v1092 — feedback92, v1093 — feedback93). Вариант без дельт — суффикс -nodelta. Пререквизив — прод-коммит."],
    ["Полный бандл", "scoresbox-YYYY-MM-DD-feedbackNN.git-bundle, разрезается ровно на 15 частей part01–part15 по ~1 МБ; склейка на Windows: cmd /c copy /b, далее git clone -b main. Контроль — sha256."],
    ["Коммит фичи", "«SCORESBOX YYYY-MM-DD feedbackNN: v1.0.NN — <суть>: (1) …; (2) …; Гейты: lint 0, tsc 0, unit 209/209, build; смоук N/N» — по-русски, с деталями."],
    ["Якорь поставки", "«якорь поставки v1.0.NN: инк-бандл v10NN в git (прод на <sha> → v1.0.NN, <размер> КБ, tip = <sha> в цепочке main), скрипт разбиения feedbackNN (ровно 15 частей, имя YYYY-MM-DD); E2E ветки …: verify lint 0 / typecheck 0 / unit 209/209»."],
    ["Теги", "В песочнице теги созданы до v1.0.79; дальнейшие версии фиксируются в сообщениях коммитов и README панели. Тег v1.0.NN создаёт пользователь на своей стороне при деплое (git tag + git push тега)."],
    ["Журнал", "worklog.md, разделы «## Task N — дата · название». Task 98 = feedback91, Task 99 = feedback92, Task 100 = feedback93 (поставка открыта, закрыть после деплоя)."],
    ["Смоук", "scripts/smokeNN.mjs по номеру фидбека; результаты записываются в коммит-сообщение."],
    ["Секреты", ".env никогда не коммитить и не публиковать в чате; значения переменных — только в .env.example (имена, не значения)."],
  ]
));
body.push(para([
  r("Панель public/download — часть репозитория", { bold: true }),
  r(": якорные коммиты складывают туда бандлы и README, поэтому она путешествует вместе с историей. После успешной поставки предыдущие бандлы из панели убираются (в истории уже встречается «бандлы feedback90 из панели убраны»). Служебные «платформенные» коммиты (мусорные, с UUID-сообщениями вроде a028991) не должны попадать в прод-цепочку: инкременты собираются с чистой цепочки, такие коммиты в истории уже вырезали."),
]));

// Глава 6
body.push(h1("6. Текущее состояние репозиториев (28.12.2026)"));
body.push(para([
  r("Состояние зафиксировано диагностикой от 28.12.2026: git log песочницы, верификация бандлов и переписка с пользователем. Прод, репозиторий пользователя и GitHub синхронны на v1.0.92; песочница ушла вперёд на готовый v1.0.93."),
]));
body.push(caption("Состояние сторон"));
body.push(tbl([30, 70],
  ["Сторона", "Состояние"],
  [
    ["Прод (scoresbox.ru)", "v1.0.92, коммит 77ccc94 — поставка feedback92 завершена 24.12.2026"],
    ["Репозиторий пользователя (Windows)", "HEAD = 77ccc94 = v1.0.92 = origin/main"],
    ["GitHub artyom-front/solid-sniffle", "main = 77ccc94"],
    ["Песочница, ветка main", "a028991 (платформенный коммит с частями бандлов); содержит готовый v1.0.93"],
    ["Готовый релиз v1.0.93", "Фича 03640a7 + якорь поставки 653c3b6; гейты: lint 0, tsc 0, unit 209/209, build, смоук 12/12"],
    ["Бандл v1093", "Сформирован (инкремент 465 371 байт и nodelta-вариант 1 128 413 байт), передача пользователю застряла — глава 7"],
  ]
));
body.push(caption("Ключевые хэши (SHA-1, полный формат)"));
body.push(tbl([50, 50],
  ["Хэш", "Что это"],
  [
    [{ text: "77ccc94fa13315ee94b25d020e85d682fc721c94", mono: true }, "v1.0.92 — прод и пререквизив инкремента v1093"],
    [{ text: "03640a798b77f36122de0c760754142ecf42055c", mono: true }, "фича v1.0.93 (feedback93), tip инкремента v1093"],
    [{ text: "653c3b65712d23112088157a7a1b64a336d4a8ea", mono: true }, "якорь поставки v1.0.93, tip nodelta-бандла"],
    [{ text: "a0289916ffc29efc4dbb0e50db85c6073414aead", mono: true }, "текущий HEAD main в песочнице (платформенный коммит)"],
  ]
));
body.push(para([
  r("Начиная следующий фидбек, помните: базой инкремента всегда остаётся последний "),
  r("доставленный", { bold: true }),
  r(" прод-коммит. Пока v1.0.93 не доставлен, новый инкремент feedback94 должен строиться от 77ccc94, а не от локального HEAD песочницы."),
]));

// Глава 7
body.push(h1("7. Инцидент v1093: диагноз и решение"));
body.push(h2("7.1. Симптом и факты"));
body.push(para([
  r("Обе попытки применить бандл feedback93 на Windows заканчиваются одной и той же ошибкой (Git 2.47.0.windows.2, PowerShell 5.1):"),
]));
body.push(...codeBlock([
  'git fetch "D:\\project\\scoresbox_bundle\\scoresbox-2026-12-24-feedback93-inc-v1093-nodelta.git-bundle" main',
  'fatal: pack has bad object at offset 12: delta base offset is out of bound',
  'error: index-pack died',
]));
body.push(para([
  r("Ошибка повторилась и с исходным бандлом inc-v1093, и с перегенерированным без дельт (nodelta). При этом "),
  r("git bundle verify", { mono: true }),
  r(" на файле пользователя проходит успешно («bundle is okay»): бандл требует пререквизив 77ccc94, который в репозитории есть."),
]));
body.push(caption("Сравнение файлов: копия пользователя и оригиналы песочницы"));
body.push(tbl([64, 36],
  ["Файл", "Размер, байт"],
  [
    ["Копия у пользователя (nodelta-вариант)", "2 042 978"],
    ["Оригинал в песочнице (nodelta-вариант)", "1 128 413"],
    ["Оригинал в песочнице (inc-v1093, основной)", "465 371"],
  ]
));
body.push(para([r("SHA256 этих файлов (эталон — строки песочницы):")], { after: 60, keepNext: true }));
body.push(...codeBlock([
  '# копия у пользователя (nodelta) — повреждена при передаче:',
  'EA7B2596FE1B3B5EAA1D51CB298531D5C47D0F6523DDE55C790C58D9341F661C',
  '# оригинал в песочнице (nodelta):',
  'f79c9ac563f60b7fc40eba3a747dcc6636898646c3c9d6f7ce4bd0cdf2f2fa4d',
  '# оригинал в песочнице (inc-v1093):',
  '9f3f9310beab2610e4a220bc9203200010a3deede12fec2a192f964109cf95a4',
]));
body.push(h2("7.2. Диагноз"));
body.push(para([
  r("Файлы различаются и по размеру, и по хэшу — значит, пользователь получил не те байты, которые были созданы в песочнице. Объём вырос в 1,81 раза (с 1 128 413 до 2 042 978 байт) — это характерный след пере-кодировки бинарных байтов в двухбайтовые UTF-8-последовательности, то есть бинарный файл где-то по пути открыли как текст и сохранили в UTF-8. Текстовый заголовок бандла от такой перекодировки не страдает, поэтому "),
  r("git bundle verify", { mono: true }),
  r(" проходит; а бинарная pack-секция сдвигается и раздувается, и index-pack падает уже на первом объекте (смещение 12 внутри pack — сразу после 12-байтового заголовка PACK)."),
]));
body.push(para([
  r("Сам бандл корректен: в песочнице 28.12.2026 выполнены "),
  r("git bundle verify", { mono: true }),
  r(" (окей) и контрольный fetch в чистый клон с базой 77ccc94 —(fetch прошёл успешно, FETCH_HEAD указал на якорь 653c3b6). Следовательно, код и бандл переделывать не нужно; чинить нужно только способ передачи файла. Наиболее вероятная точка искажения — сохранение файла «как текст» (браузер открыл содержимое по ссылке и сохранил через «Сохранить как») либо обработка вложения каналом передачи; поставка v1.0.92 тем же маршрутом дошла целиком, поэтому канал в целом рабочий, сбой возникает на шаге сохранения."),
]));
body.push(h2("7.3. Пошаговое решение"));
body.push(numItem("steps-fix", [r("Удалить повреждённые копии", { bold: true }), r(" бандла feedback93 на Windows (файлы, у которых размер не совпадает с таблицей выше).")]));
body.push(numItem("steps-fix", [r("Скачать заново бинарно-безопасно", { bold: true }), r(" — через curl.exe (именно curl.exe, а не алиас curl в PowerShell 5.1), командой ниже.")]));
body.push(numItem("steps-fix", [r("Сверить размер и SHA256", { bold: true }), r(" с таблицей выше; не совпало — повторить скачивание curl.exe (не через «Сохранить как» в браузере).")]));
body.push(numItem("steps-fix", [r("Выполнить деплой", { bold: true }), r(" по стандартным командам главы 4 (fetch, проверка FETCH_HEAD, reset, тег, push).")]));
body.push(para([r("Команды скачивания и проверки (PowerShell 5.1, дословно):")], { after: 60, keepNext: true }));
body.push(...codeBlock([
  '$U = "https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-24-feedback93-inc-v1093.git-bundle"',
  '$B = "D:\\project\\scoresbox_bundle\\scoresbox-2026-12-24-feedback93-inc-v1093.git-bundle"',
  'curl.exe -L -o $B $U',
  '(Get-Item $B).Length                          # -> 465371',
  '(Get-FileHash $B -Algorithm SHA256).Hash      # -> 9F3F...F95A4 (см. блок выше)',
  'git bundle verify $B                          # -> bundle is okay',
]));
body.push(para([
  r("Если curl.exe возвращает 403 или 404 — превью-приложение песочницы не запущено (28.12.2026 домен отвечает 403). Попросите исполнителя поднять сервер ("),
  r("bun dev", { mono: true }),
  r(" в песочнице, при необходимости — через scripts/dev-restart.sh) и повторить скачивание. Если канал упорно искажает файл, существует запасной маршрут: полный бандл из 15 частей (части part01–09 сейчас отсутствуют в панели — их нужно пересобрать скриптом scripts/feedback93-split-bundle.sh) либо передача бандла в base64-контейнере через чат с проверкой хэша после декодирования."),
]));
body.push(h2("7.4. Правило на будущее"));
body.push(para([
  r("Каждый скачанный бандл проверяется по SHA256 до fetch — размер и хэш публикуются в README панели каждой поставки. Бинарные файлы из панели скачиваются curl.exe; «Сохранить как» в браузере допустимо только если файл не открывается как текст. Одна сверка хэша занимает секунды и полностью исключает повторение инцидента, который стоил двух безуспешных попыток доставки."),
]));

// Глава 8
body.push(h1("8. Продукт: домен и последние изменения"));
body.push(h2("8.1. Глоссарий"));
body.push(para([
  r("Домен проекта специфичен: в центре — матчи и их протоколы, а кадровые сущности (игроки, штатный персонал) разделены осознанно. Термины ниже встречаются во всех коммит-сообщениях и в worklog, без них историю фидбеков не понять."),
]));
body.push(caption("Глоссарий домена"));
body.push(tbl([26, 74],
  ["Термин", "Значение"],
  [
    ["Протокол матча", "Официальный состав и события матча: старт, запас, события, судейская бригада; редактируется в админ-панели, генерируется в файл (пакет docx)"],
    ["Состав", "Строки состава на вкладке матча: старт и запас (гуттер с номером игрока)"],
    ["Заявка (на сезон)", "Регистрация персоны в составе команды на сезон; даёт права на протокол и статистику"],
    ["Штаб", "Персонал команды и матча: тренер, представители, врачи, начальники — персона с должностью, без номеров и игровой атрибутики"],
    ["Персона", "Человек в базе (профиль); может быть игроком, судьёй, сотрудником — одновременно или в разных матчах"],
    ["Тёзки", "Люди с одинаковыми ФИО в базе и в импорте; разрешаются один раз в блоке «Тёзки» панели импорта"],
    ["Системные роли", "SYSTEM_ROLES (COACH, REPRESENTATIVE «Официальный представитель», TEAM_MANAGER и другие): пишут персону в протокол и заявку сезона"],
    ["Специальности (c:<id>)", "Должности каталога, создаваемые админом; ссылаются кодом c:<id>; пишут должность на карточку персоны, а не в протокол"],
    ["Играющий сотрудник", "Игрок состава, одновременно имеющий должность (например, начальник команды № 97): номер — только в составе, в штабе он персона с должностью"],
    ["LineupEntry", "Сущность БД: строка протокола; с v1.0.92 пишется для каждой строки штаба, не только для системных ролей"],
    ["regRole", "Роль строки в DTO: PLAYER, системная роль или null (штаб без заявки — с v1.0.93 не фолбэчится в PLAYER)"],
    ["Nagradion", "Внешний источник протоколов; панель импорта, автомаппинг ролей и тёзок, защита от повторного импорта"],
    ["Flashscore", "Эталон UX: «штаб — персона клуба без номеров», по его практикам сделан v1.0.93"],
  ]
));
body.push(h2("8.2. История последних релизов"));
body.push(caption("Релизы feedback90-93 (полная история — worklog.md)"));
body.push(tbl([12, 16, 52, 20],
  ["Версия", "Коммит", "Суть", "Гейты"],
  [
    ["v1.0.90", "a5acda1", "Импорт штаба «ФИО — Роль»: один селект (системные роли + специальности + «создать»), автомаппинг, roleCode = пусто | системная | c:<id> | new; инвариант «судья не может быть игроком или представителем в чемпионате» с предупреждениями REFEREE_CONFLICT", "unit 209/209, смоук 11/11"],
    ["v1.0.91", "6b26465", "Системная роль «Официальный представитель» с автомаппингом; понятные группы селекта ролей; селект тёзок «в БД» / «новый профиль»; карточка тёзки с датой заведения", "unit 209/209, смоук 8/8"],
    ["v1.0.92 (на проде)", "77ccc94", "Каждая строка штаба пишет персону в протокол; системная роль даёт заявку сезона, специальность — карточку; плоский список должностей; тёзка решается один раз, бейдж в строке; редактор протокола и API принимают c:<id>", "unit 209/209, смоук 14/14"],
    ["v1.0.93 (готов)", "03640a7", "Штаб без заявки не попадает в «Запасные» (regRole null); секция «Штаб» без номеров; персонал заявки — отдельная группа «Штаб» на странице команды, в списке игроков только PLAYER", "unit 209/209, смоук 12/12"],
  ]
));
body.push(para([
  r("Важная деталь для проверки релиза v1.0.93: строки штаба в базе корректны начиная с v1.0.92, а v1.0.93 — это правки отображения; переимпортировать матч не нужно. Полная история всех ста задач — в worklog.md; ранние этапы (репозиторий studious-tribble, эпоха деплоя composefix) описаны в GUIDE-START-HERE.md."),
]));

// Глава 9
body.push(h1("9. Документация внутри репозитория"));
body.push(para([
  r("Проект самодокументирован: практически каждый этап оставил после себя markdown-справочник в корне или в панели. Новому исполнителю достаточно этого списка, чтобы не искать по чату."),
]));
body.push(caption("Справочник документации"));
body.push(tbl([32, 68],
  ["Файл", "Что внутри"],
  [
    ["README.md", "Обзор проекта, стек, структура каталогов, локальный запуск (bun install, docker compose db, prisma db push, bun dev)"],
    ["worklog.md", "Полный журнал работ: 5194 строк, разделы Task 1–Task 100 с диагнозами и решениями; читать с хвоста"],
    ["DEPLOY.md", "Эксплуатация: домен, nginx, мониторинг, логи, бэкапы, откат, смена домена"],
    ["RECOVERY.md", "Процедуры восстановления после сбоев"],
    ["RELEASE-CHECKLIST.md", "Чек-лист релиза"],
    ["ANALYTICS.md / SETTINGS.md / TUTORIAL.md", "Аналитика продукта, настройки, обучающий материал"],
    [".env.example", "Имена всех переменных окружения: POSTGRES_PASSWORD, AUTH_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, SITE_URL, SHOW_DEMO_ACCOUNTS, SMTP_*"],
    ["public/download/README.md", "Инструкция ТЕКУЩЕЙ поставки: таблица выбора инкремента по версии прода, команды деплоя, контрольные суммы; обновляется с каждым релизом"],
    ["public/download/DEPLOY-PLAYBOOK.md", "Полный путь деплоя Next.js + Prisma + PostgreSQL на VPS с нуля, с разделом «Грабли»"],
    ["public/download/ADMIN-GUIDE.md", "База знаний администратора: роли, доступы, жизненный цикл турниров, безопасность"],
    ["public/download/git-bundle-autodeploy-guide.docx/.pdf", "Как настроить авторазворачивание git-бандлов"],
    ["public/download/scoresbox-audit-2026.docx/.pdf", "Аудит по лучшим практикам 2026 года: стратегия импорта, UX-стандарт, дорожная карта I квартала 2027"],
    ["GUIDE-START-HERE.md", "Исторический гайд эпохи v1.0.10: пример выдачи бандлов по прямым ссылкам превью-сервера, таблица ошибок деплоя"],
  ]
));
body.push(para([
  r("Порядок чтения для быстрого старта: сначала public/download/README.md (текущая поставка), затем хвост worklog.md (последние задачи), затем DEPLOY.md. Остальное — по мере надобности."),
]));

// Глава 10
body.push(h1("10. Чек-лист нового исполнителя"));
body.push(h2("10.1. Первые шаги"));
body.push(numItem("steps-day1", [r("Проверить песочницу", { bold: true }), r(": git log --oneline -5 показывает a028991; панель public/download на месте; файлы бандлов соответствуют хэшам главы 11; при необходимости поднять bun dev.")]));
body.push(numItem("steps-day1", [r("Завершить поставку v1093", { bold: true }), r(" по главе 7: curl.exe, сверка SHA256, деплой по главе 4; убедиться, что /api/health отдаёт 1.0.93, а матч cmvfbns4l00a1mn01mio12tnu выглядит по-новому (штаб без номеров, представители не в «Запасных»).")]));
body.push(numItem("steps-day1", [r("Закрыть Task 100 в worklog.md", { bold: true }), r(" — записать факт поставки и результат проверки прода.")]));
body.push(numItem("steps-day1", [r("Продолжить цикл", { bold: true }), r(": следующий фидбек обрабатывается по пайплайну главы 4, с инкрементом от доставленного 03640a7.")]));
body.push(h2("10.2. Правила и опасности"));
body.push(para([
  r("Ниже — правила, выработанные инцидентами проекта; каждое обошлось минимум в один красный прогон или потерянную поставку."),
]));
body.push(bulletItem([r("Панель public/download — часть git: якорные коммиты кладут туда бандлы; части part01–09 полного бандла feedback93 сейчас отсутствуют в панели — если нужен маршрут «с нуля», пересоберите их скриптом scripts/feedback93-split-bundle.sh.", { size: 24 })]));
body.push(bulletItem([r("Платформенные коммиты (мусорные, с UUID-сообщениями) не должны попадать в прод-цепочку — инкременты собираются с чистой цепочки; в истории такие коммиты уже вырезали.", { size: 24 })]));
body.push(bulletItem([r("Гейты обязательны: красный любой из lint / tsc / unit / build / смоук — поставка не формируется; коды выхода тестов проверяются напрямую (инцидент 25.12: tail -1 маскировал падение).", { size: 24 })]));
body.push(bulletItem([r("SHA256 каждого скачанного бандла сверяется до fetch (глава 7); скачивание — curl.exe.", { size: 24 })]));
body.push(bulletItem([r("fetch выполняется в репозитории с прод-состоянием; сообщение FETCH_HEAD сверяется до reset --hard.", { size: 24 })]));
body.push(bulletItem([r(".env и секреты не коммитятся и не публикуются в чате; доступы к серверу проверяются grep-ом наличия переменных, без вывода значений.", { size: 24 })]));
body.push(bulletItem([r("Теги и номера версий не переиспользуются; версия поднимается в package.json одновременно с коммитом фичи.", { size: 24 })]));

// Глава 11
body.push(h1("11. Приложение: контрольные суммы и команды"));
body.push(para([
  r("Контрольные суммы всех бандлов, находящихся в панели песочницы (public/download) на 28.12.2026. Эти значения — эталон для сверки после любого скачивания."),
]));
body.push(caption("Бандлы в панели песочницы"));
body.push(tbl([64, 36],
  ["Файл", "Размер, байт"],
  [
    ["scoresbox-2026-12-24-feedback91-inc-v1091.git-bundle", "431 586"],
    ["scoresbox-2026-12-24-feedback92-inc-v1092.git-bundle", "449 442"],
    ["scoresbox-2026-12-24-feedback93-inc-v1093.git-bundle", "465 371"],
    ["scoresbox-2026-12-24-feedback93-inc-v1093-nodelta.git-bundle", "1 128 413"],
    ["Полный бандл feedback93, части part10–part15 (part01–09 отсутствуют — пересобрать при необходимости)", "по ~1 078 754"],
  ]
));
body.push(para([r("SHA256 бандлов (для сверки после скачивания):")], { after: 60, keepNext: true }));
body.push(...codeBlock([
  '# feedback91-inc-v1091:',
  '4f1c71879b538e45670db4ffacbf488d4ed5aa2dc3ae42ca91b9d0d83c70d0be',
  '# feedback92-inc-v1092:',
  'dae55341355fc804d21d808ad3e8b08fbefcfb8dd10b59eb5e0b80d057529b7b',
  '# feedback93-inc-v1093:',
  '9f3f9310beab2610e4a220bc9203200010a3deede12fec2a192f964109cf95a4',
  '# feedback93-inc-v1093-nodelta:',
  'f79c9ac563f60b7fc40eba3a747dcc6636898646c3c9d6f7ce4bd0cdf2f2fa4d',
]));
body.push(para([
  r("У инкремента v1093 пререквизив — 77ccc94 (прод), ref main — 03640a7 (фича v1.0.93). Nodelta-вариант тяжелее: он захватывает и якорный коммит 653c3b6 (внутри которого лежит сам бандл) — для обычного деплоя достаточно инкремента."),
]));
body.push(para([r("Команды проверки файла на Windows (PowerShell 5.1, совместимы со старым Format-Hex):")], { after: 60, keepNext: true }));
body.push(...codeBlock([
  '$B = "D:\\project\\scoresbox_bundle\\<имя файла>"',
  '(Get-Item $B).Length',
  '(Get-FileHash $B -Algorithm SHA256).Hash',
  '# первые 32 байта файла:',
  '$fs = [System.IO.File]::OpenRead($B)',
  '$buf = New-Object byte[] 32',
  '$fs.Read($buf, 0, 32) | Out-Null',
  '$fs.Close()',
  '($buf | ForEach-Object { $_.ToString("X2") }) -join " "',
  'git bundle verify $B',
]));
body.push(para([
  r("Панель поставок: "),
  r("https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/", { mono: true }),
  r(" — файлы из public/download песочницы; если домен отвечает 403, приложение не запущено и его нужно поднять (bun dev). Состояние CI: "),
  r("https://github.com/artyom-front/solid-sniffle/actions", { mono: true }),
  r("."),
]));

// ── Сборка документа ──
const numberingConfig = ["steps-first", "steps-pipeline", "steps-fix", "steps-day1"].map(ref => ({
  reference: ref,
  levels: [{
    level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 620, hanging: 360 } } },
  }],
}));

const pageSize = { width: 11906, height: 16838 };
const pageMargin = { top: 1440, bottom: 1440, left: 1701, right: 1417 };

const runningHeader = new Header({
  children: [new Paragraph({
    alignment: AlignmentType.RIGHT,
    border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: P.tInnerLine, space: 4 } },
    spacing: { after: 0, line: 240 },
    children: [new TextRun({ text: "SCORESBOX · Передача проекта · 28.12.2026", size: 18, color: "808080", font: FONT_B })],
  })],
});
const pageFooter = new Footer({
  children: [new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { line: 240 },
    children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "808080", font: FONT_B })],
  })],
});

const doc = new Document({
  creator: "SCORESBOX source sandbox",
  title: "SCORESBOX — передача проекта (28.12.2026)",
  styles: {
    default: {
      document: {
        run: { font: FONT_B, size: 24, color: P.body },
        paragraph: { spacing: { line: 312 } },
      },
      heading1: {
        run: { font: FONT_H, size: 32, bold: true, color: P.head },
        paragraph: { spacing: { before: 400, after: 160, line: 312 } },
      },
      heading2: {
        run: { font: FONT_H, size: 26, bold: true, color: P.head },
        paragraph: { spacing: { before: 280, after: 120, line: 312 } },
      },
    },
  },
  numbering: { config: numberingConfig },
  sections: [
    { // 1. Обложка — поля 0, без колонтитулов
      properties: {
        page: { size: pageSize, margin: { top: 0, bottom: 0, left: 0, right: 0 } },
      },
      children: buildCoverR1({
        title: "Передача проекта SCORESBOX",
        subtitle: "Полное досье для нового исполнителя",
        englishLabel: "PROJECT HANDOFF",
        metaLines: [
          "Проект: портал футбольной статистики — scoresbox.ru",
          "Прод: v1.0.92 (77ccc94) · Готов к поставке: v1.0.93 (03640a7)",
          "Стек: Next.js 16 · Bun · Prisma · PostgreSQL 16",
          "Дата составления: 28 декабря 2026",
        ],
        footerLeft: "SCORESBOX · внутренний документ",
        footerRight: "28.12.2026",
        palette: P,
      }),
    },
    { // 2. Содержание — своя секция, без колонтитулов
      properties: { type: SectionType.NEXT_PAGE, page: { size: pageSize, margin: pageMargin } },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 480, after: 360, line: 312 },
          children: [new TextRun({ text: "Содержание", bold: true, size: 32, color: P.head, font: FONT_H })],
        }),
        new TableOfContents("Содержание", { hyperlink: true, headingStyleRange: "1-2" }),
        new Paragraph({
          spacing: { before: 200, line: 312 },
          children: [new TextRun({
            text: "Примечание: оглавление построено на кодах полей. После открытия документа щёлкните по оглавлению правой кнопкой мыши и выберите «Обновить поле», чтобы обновить номера страниц.",
            italics: true, size: 18, color: "888888", font: FONT_B })],
        }),
      ],
    },
    { // 3. Тело — арабская нумерация с 1
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pageSize, margin: pageMargin, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } },
      },
      headers: { default: runningHeader },
      footers: { default: pageFooter },
      children: body,
    },
  ],
});

Packer.toBuffer(doc).then(buf => {
  fs.writeFileSync(OUT, buf);
  console.log("WROTE " + OUT + " (" + buf.length + " bytes)");
});
