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
   * Выбор администратора в редактируемом превью (v1.0.64): код роли из
   * STAFF_ROLE_CODES либо "" — осознанный пропуск («Президент» — клубная
   * должность, в матчевом протоколе её нет). Отсутствует — автомаппинг
   * по названию должности (NAGRADION_STAFF_ROLE_MAP).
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
}

/**
 * Значение personPicks: «ни один из тёзок не подходит — создать новый
 * профиль». Заводим константу, чтобы она не совпала с реальным id.
 */
export const NEW_PERSON_PICK = "__new__";

/** Ключ выбора профиля: ФИО без лишних пробелов, в нижнем регистре */
export function personPickKey(fullName: string): string {
  return fullName.trim().replace(/\s+/g, " ").toLowerCase();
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
  "официальный представитель": "DELEGATE",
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
  /** сколько событий протоколов (голы, карточки…) записано на профиль */
  events?: number;
  /** в скольких матчевых составах числится профиль */
  lineups?: number;
}

/** Группа тёзок для сравнения в результатах импорта (v1.0.64) */
export interface NagradionMergeSuggestion {
  /** ФИО из протокола, которое не сопоставилось однозначно */
  who: string;
  candidates: NagradionMergeCandidate[];
}
