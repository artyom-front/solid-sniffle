// ============================================================
// Наградион (nagradion.ru): типы протокола матча.
//
// Источник — публичный JSON-API платформы: страница матча любого
// инстанса (*.nagradion.ru) — Nuxt-SPA, а данные тянет из
// /api/v2/pages/match/{id} (базовый URL объявлен в конфиге Накста).
// Поэтому импорт работает по чистому JSON: HTML не парсим вовсе.
//
// DTO ниже — результат разбора (см. parse.ts). Единственный контракт
// между парсером, панелью импорта и адаптером БД (apply.ts).
// ============================================================

import { hasRefereeCorpsRole, SYSTEM_ROLE_CODES, isCustomRoleCode } from "@/lib/roles";
import { normalizeTeamName } from "@/lib/text";

/** Ссылка на человека в событиях/таймлайне Наградиона */
export interface NagradionPersonRef {
  /** playerId в платформе (стабилен между матчами турнира) */
  playerId?: number;
  memberId?: number;
  name: string;
  number?: number | null;
  captain?: boolean;
  goalkeeper?: boolean;
}

/** Игрок протокола (состав) */
export interface NagradionPlayer extends NagradionPersonRef {
  /** 0 — основной состав, 1 — запасной */
  bench: 0 | 1;
  /** События из блока «Составы»: goals / substitutionOut / … (минута «78′») */
  lineupEvents: { type: string; minute: string }[];
  /**
   * Сквозная заявка: игрок играет за эту команду, но заявлен за ДРУГУЮ
   * (на Наградионе помечается буквой «ф», labels[].tooltip = «Из заявки
   * X, Y»). В_SCORESBOX отображается международной меткой «*» со сноской.
   */
  crossRegistration?: { sourceTeam: string; sourceTournament: string } | null;
}

/** Представитель штаба команды на матч (тренер, администратор, врач…) */
export interface NagradionTeamOfficial {
  officialId?: number;
  fullName: string;
  /** «Главный тренер», «Администратор команды», «Президент»… */
  role: string;
  /**
   * Роль штаба (v1.0.90, feedback90 — «ФИО — Роль», включать всех):
   *   • код из STAFF_ROLE_CODES (COACH и т.п.) — протокол + заявка сезона;
   *   • "c:<customRoleId>" — существующая специальность из каталога
   *     (протокол не включает, пишется на карточку персоны);
   *   • "new" — специальность из поля role создаётся автоматически
   *     и добавляется в базу ролей;
   *   • "" — «не включать»: персона импортируется без ролей.
   * Отсутствует — автомаппинг: системная роль по названию должности →
   * специальность из каталога → создание новой из должности.
   */
  roleCode?: string;
}

export interface NagradionTeamBlock {
  /** id команды в турнире Наградиона (внешний ключ, для отчёта) */
  externalId?: number;
  clubId?: number;
  name: string;
  city?: string;
  logoSrc?: string;
  /** Цвета формы: «Футболки» — Зелёные, «Гетры», «Форма вратаря» */
  kit: { title: string; value: string }[];
  /** Основной состав (type="main") + запасные (type="dropdown") */
  players: NagradionPlayer[];
  officials: NagradionTeamOfficial[];
}

/** Событие протокола из вкладки «События матча» */
export interface NagradionMatchEvent {
  /** goal | penalty | autogoal | yellow | red | substitution | … */
  icon: string;
  team: "home" | "away";
  minute: number;
  /** stoppage-минута: 45+3 → minute=45, stoppage=3 */
  stoppage?: number | null;
  /** Автор (гол/карточка) или оба участника замены */
  author?: NagradionPersonRef;
  subIn?: NagradionPersonRef;
  subOut?: NagradionPersonRef;
  /** Промежуточный счёт по данным источника */
  scores?: { home: number; away: number } | null;
  text?: string;
}

/** Судья матча (сайдбар «Матч обслуживают») */
export interface NagradionReferee {
  /** «Главный судья» | «Первый помощник» | «Второй помощник» | «Инспектор» | «Резервный судья»… */
  role: string;
  fullName: string;
  city?: string;
  /** Категория судьи («СПФ», «РФС»…) */
  category?: string;
  age?: number | null;
  /** Дата рождения (для точного сопоставления тёзок) */
  birthDate?: string | null;
  /** Выбор администратора в превью: код MatchOfficial.role либо "" — пропуск */
  roleCode?: string;
}

/** Итог разбора страницы матча: всё, что нужно для импорта протокола */
export interface NagradionProtocol {
  matchId: number;
  /** Исходная ссылка на страницу матча */
  url: string;
  fetchedAt: string;
  tournamentName: string;
  /** «1 тур» → 1; не распознано — null */
  round: number | null;
  /** ISO с поясом (+03:00); не распознано — null */
  kickoff: string | null;
  /** end — сыгран; иначе исходная строка статуса */
  status: "ended" | "other";
  statusRaw: string;
  spectators?: number | null;
  lighting?: string | null;
  score: { home: number; away: number } | null;
  stadium: { name: string | null; city?: string | null; address?: string | null };
  teams: { home: NagradionTeamBlock; away: NagradionTeamBlock };
  events: NagradionMatchEvent[];
  referees: NagradionReferee[];
  /** Некритичные проблемы источника (показываются в превью импорта) */
  warnings: { code: string; message: string }[];
  /**
   * v1.0.65: выбор профиля для ТЁЗКИ, сделанный администратором в форме
   * (инцидент «Кураков Роман»: 2 профиля в базе → гол и автогол не
   * сопоставились → матч завершился 1:5 вместо 2:6). Ключ — ФИО строки
   * протокола в нормализованном виде (personPickKey), значение — id
   * существующей персоны (одна из кандидатов) либо NEW_PERSON_PICK
   * («это другой человек — создать новый профиль»). Merge для этого не
   * обязателен: тёзки могут быть разными людьми.
   */
  personPicks?: Record<string, string>;
  /**
   * v1.0.87 (feedback87 · «ФК Рубин» задублировался): выбор команды,
   * сделанный администратором в превью. Ключ — teamPickKey(название
   * команды из Наградиона), значение — id существующей команды либо
   * NEW_TEAM_PICK («создать новую»). Причины: точный мэтчинг ловил не
   * все варианты написания, а fuzzy 0.72–0.85 молчаливо подменял одну
   * команду другой — теперь «серая зона» подтверждается человеком.
   */
  teamPicks?: Record<string, string>;
  /**
   * v1.0.85 (feedback85 №3): явная роль для СОЗДАВАЕМОЙ персоны или
   * дописываемая существующему профилю без ролей. Ключ — тот же
   * personPickKey; значение — код роли (PLAYER, COACH, REFEREE…) либо
   * NEW_PERSON_ROLELESS («создать без ролей»). Раньше новые игроки
   * молча получали PLAYER, а «человек без роли» не создавался вовсе —
   * никого не упускаем: строка запишется и без роли.
   */
  personRoleCodes?: Record<string, string>;
}

/**
 * Значение personPicks: «ни один из тёзок не подходит — создать новый
 * профиль». Заводим константу, чтобы она не совпала с реальным id.
 */
export const NEW_PERSON_PICK = "__new__";

/** v1.0.87: значение teamPicks — «создать новую команду» (не связывать) */
export const NEW_TEAM_PICK = "__new__";

/** Ключ выбора команды: нормализованное название (см. lib/text.ts) */
export function teamPickKey(name: string): string {
  return normalizeTeamName(name);
}

/**
 * v1.0.87: похожая команда-кандидат для выбора в превью импорта.
 * score — доля совпадения (0…1), округлённая до сотых.
 */
export interface NagradionTeamSuggestion {
  id: string;
  name: string;
  city: string | null;
  score: number;
}

/**
 * v1.0.87: план импорта по команде — что импорт сделал (или сделает в
 * dryRun) с каждой стороной матча. resolved:
 *  • exact    — точное совпадение названия (варианты регистра);
 *  • variant  — то же название в ДРУГОМ написании (нормализация: кавычки,
 *               дефисы, «ё» — прежняя причина дублей);
 *  • auto     — нечёткое совпадение ≥ TEAM_AUTO_LINK_THRESHOLD (85%),
 *               связана автоматически, в отчёте предупреждение;
 *  • picked   — выбрана администратором в превью (teamPicks);
 *  • created  — будет создана/создана новая команда;
 *  • review   — ПОХОЖАЯ команда есть (72–85%), но без решения человека
 *               импорт не подменяет — панель показывает выбор.
 */
export interface NagradionTeamMapping {
  incoming: string;
  resolved: "exact" | "variant" | "auto" | "picked" | "created" | "review";
  teamId?: string;
  teamName?: string;
  score?: number;
  candidates: NagradionTeamSuggestion[];
}

/**
 * v1.0.85 (feedback85 №3): значение personRoleCodes — «создать/оставить
 * БЕЗ ролей». Никого не упускаем: человек без роли тоже записывается
 * в состав/бригаду, роль можно дописать позже в карточке.
 */
export const NEW_PERSON_ROLELESS = "__roleless__";

/** Ключ выбора профиля: ФИО без лишних пробелов, в нижнем регистре */
export function personPickKey(fullName: string): string {
  return fullName.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * v1.0.85 (feedback85 №1а — «Мингалеев»): группа роли кандидата для
 * решения, можно ли сливать двух тёзок. Судейский корпус (officials)
 * в федеративной практике — ОТДЕЛЬНЫЙ профиль от клубного (team) и
 * врачебного (medicine): судья в одной лиге и представитель/игрок
 * клуба в другой — это разные сущности. Сливать профили РАЗНЫХ групп
 * нельзя; внутри группы (игрок+тренер, президент+администратор) — можно.
 * Чистая (custom) роль без группы — «unknown»: сливать с кем угодно,
 * кроме пары с официальным corps-кандидатом (защита от «судья×клуб»,
 * у которых корпусная роль вычищена).
 */
export function roleGroupOf(roles: string[]): "officials" | "team" | "medicine" | "unknown" {
  if (hasRefereeCorpsRole(roles)) return "officials";
  if (roles.some((r) => r === "DOCTOR")) return "medicine";
  // все оставшиеся системные роли — командные (PLAYER, COACH, …)
  if (roles.some((r) => SYSTEM_ROLE_CODES.has(r))) return "team";
  if (roles.some((r) => isCustomRoleCode(r))) return "unknown";
  return "unknown";
}

/**
 * v1.0.85 (feedback85 №1а): можно ли сливать двух кандидатов-тёзок.
 * Обобщение кейса «Мингалеев» (судья × представитель клуба): любые
 * ДВЕ РАЗНЫЕ группы ролей — несельяемая пара (merge спрятан в UI,
 * apply ничего про это не знает — это чисто карточное решение админа).
 * unknown (без ролей / кастомные) сливаем с кем угодно.
 */
export function mergeGroupsConflict(a: NagradionMergeCandidate, b: NagradionMergeCandidate): boolean {
  const ga = roleGroupOf(a.roles);
  const gb = roleGroupOf(b.roles);
  if (ga === "unknown" || gb === "unknown") {
    // защита «судья × клуб» остаётся и с unknown-кандидатом
    return (ga === "officials" || gb === "officials") && ga !== gb;
  }
  return ga !== gb;
}

/** Коды → MatchEvent.type нашего движка (см. apply.ts / протокол) */
export const NAGRADION_EVENT_ICON_MAP: Record<string, string> = {
  goal: "GOAL",
  penalty: "PENALTY",
  autogoal: "OWN_GOAL",
  yellow: "YELLOW_CARD",
  yellowred: "RED_CARD",
  red: "RED_CARD",
  redcard: "RED_CARD",
  substitution: "SUBSTITUTION",
};

/** Должность штаба Наградиона → код роли заявки (lib/registration-roles.ts) */
export const NAGRADION_STAFF_ROLE_MAP: Record<string, string> = {
  "главный тренер": "COACH",
  "старший тренер": "COACH",
  тренер: "COACH",
  "ассистент тренера": "ASSISTANT_COACH",
  "помощник тренера": "ASSISTANT_COACH",
  "тренер вратарей": "GOALKEEPER_COACH",
  "администратор команды": "ADMINISTRATOR",
  администратор: "ADMINISTRATOR",
  "начальник команды": "TEAM_MANAGER",
  директор: "DIRECTOR",
  // v1.0.91 (feedback91): точное совпадение с текстом протокола Наградиона —
  // в селекте импорта предвыбирается роль с тем же названием, «создавать
  // специальность» для неё не нужно
  "официальный представитель": "REPRESENTATIVE",
  "представитель команды": "REPRESENTATIVE",
  "представитель клуба": "REPRESENTATIVE",
  представитель: "REPRESENTATIVE",
  врач: "DOCTOR",
  массажист: "MASSEUR",
};

/** Должность судейской бригады Наградиона → MatchOfficial.role */
export const NAGRADION_REFEREE_ROLE_MAP: Record<string, string> = {
  "главный судья": "REFEREE",
  судья: "REFEREE",
  "первый помощник": "ASSISTANT_REFEREE",
  "второй помощник": "ASSISTANT_REFEREE",
  "помощник судьи": "ASSISTANT_REFEREE",
  "резервный судья": "FOURTH_OFFICIAL",
  резервный: "FOURTH_OFFICIAL",
  инспектор: "INSPECTOR",
  делегат: "DELEGATE",
};

/** Коды ролей судейской бригады (для валидации и списков в превью) */
export const NAGRADION_REFEREE_ROLE_CODES = [
  "REFEREE",
  "ASSISTANT_REFEREE",
  "FOURTH_OFFICIAL",
  "INSPECTOR",
  "DELEGATE",
] as const;

/**
 * Кандидат на Merge профилей: тёзка, из-за которого строка протокола не
 * сопоставилась однозначно (2+ персоны с тем же ФИО в базе).
 * v1.0.85 (feedback85 №1б): в карточке видно не только «кто есть в базе»,
 * но и «что произойдёт с этим профилем в ДАННОМ импорте» (will) и где
 * именно его ФИО встречается в протоколе (protocol appearances).
 */
export interface NagradionMergeCandidate {
  id: string;
  name: string;
  /** команды по актуальным заявкам (до 3 последних) */
  teams: string[];
  /** роли в базе: PLAYER / REFEREE / … */
  roles: string[];
  /** дата рождения (ISO) — главный признак, различающий тёзок */
  birthDate?: string | null;
  /** v1.0.91 (feedback91): когда профиль заведён (ISO-дата) — виден и в
   *  селекте, и в карточке: два «пустых» тёзки различаются хотя бы датой */
  createdAt?: string | null;
  /** сколько событий протоколов (голы, карточки…) записано на профиль */
  events?: number;
  /** в скольких матчевых составах числится профиль */
  lineups?: number;
  /**
   * Что импорт СДЕЛАЕТ с этим профилем, если его выберут (или не выберут).
   * Заполняется в apply/suggest по строкам протокола с этим ФИО.
   * Пример: «запишется в состав хозяев №10 (старт) + 2 события (гол, ЖК),
   * будет создана заявка за “Спартак” (PLAYER)». null — в этом протоколе
   * ФИО не встречается (кандидат из базы найден по ФИО строки, которая
   * была переименована).
   */
  will?: {
    /** строки протокола с этим ФИО: «состав: Спартак (игрок №10, старт)», «штаб: Спартак — Тренер», «судейская бригада — Главный судья» */
    appearances: string[];
    /** события, которые запишутся на профиль (голы/карточки/замены) */
    eventNotes: string[];
    /** будет ли создана заявка за команду (какая роль) */
    registration?: { team: string; role: string } | null;
    /** роль, которая будет ДОБАВЛЕНА профилю (судья без REFEREE и т.п.) */
    roleAdded?: string | null;
  } | null;
}

/** Группа тёзок для сравнения в результатах импорта (v1.0.64) */
export interface NagradionMergeSuggestion {
  /** ФИО из протокола, которое не сопоставилось однозначно */
  who: string;
  candidates: NagradionMergeCandidate[];
}
