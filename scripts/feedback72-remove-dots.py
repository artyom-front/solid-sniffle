#!/usr/bin/env python3
"""feedback72: убрать точки-разделители «·» между данными в публичных
компонентах (заменой на пробел / скобку / запятую по смыслу)."""

from collections import defaultdict

edits = [
    # PlayerPage
    ('src/components/portal/PlayerPage.tsx', '· {t.count}', '{t.count}'),
    ('src/components/portal/PlayerPage.tsx', '{s.season.league} · {s.season.name}</td>', '{s.season.league} {s.season.name}</td>'),
    ('src/components/portal/PlayerPage.tsx', '{r.season.league} · {r.season.name}', '{r.season.league} {r.season.name}'),
    ('src/components/portal/PlayerPage.tsx', '>Лига · сезон</th>', '>Лига, сезон</th>'),
    ('src/components/portal/PlayerPage.tsx', '` · пен ${s.stats.penalties}`', '`, пен ${s.stats.penalties}`'),
    ('src/components/portal/PlayerPage.tsx', '` · А ${s.stats.assists}`', '`, А ${s.stats.assists}`'),
    ('src/components/portal/PlayerPage.tsx', '` · ЖК ${s.stats.yellowCards}`', '`, ЖК ${s.stats.yellowCards}`'),
    ('src/components/portal/PlayerPage.tsx', '` · КК ${s.stats.redCards}`', '`, КК ${s.stats.redCards}`'),
    ('src/components/portal/PlayerPage.tsx', '{s.season.league} · {s.season.name}\n', '{s.season.league} {s.season.name}\n'),
    # TeamPage
    ('src/components/portal/TeamPage.tsx', '{current.season.league.name} · {FORMAT_LABELS', '{current.season.league.name} {FORMAT_LABELS'),
    ('src/components/portal/TeamPage.tsx', '</span> место · <span', '</span> место <span'),
    ('src/components/portal/TeamPage.tsx', '{top.topScorer.name} · {top.topScorer.goals}', '{top.topScorer.name} ({top.topScorer.goals})'),
    ('src/components/portal/TeamPage.tsx', 'Состав · {current.season.name}', 'Состав {current.season.name}'),
    ('src/components/portal/TeamPage.tsx', '{res ?? "·"}', '{res ?? "—"}'),
    # CalendarView
    ('src/components/portal/CalendarView.tsx', '{dateShort} · {time}', '{dateShort} {time}'),
    # DisciplineView
    ('src/components/portal/DisciplineView.tsx', 'Активные дисквалификации · {active.length}', 'Активные дисквалификации ({active.length})'),
    ('src/components/portal/DisciplineView.tsx', 'Отбытые · {history.length}', 'Отбытые ({history.length})'),
    ('src/components/portal/DisciplineView.tsx', '{s.team?.name ?? "—"} · {fmtShortDate(s.createdAt)}', '{s.team?.name ?? "—"}, {fmtShortDate(s.createdAt)}'),
    # RefereesView
    ('src/components/portal/RefereesView.tsx', 'обслуженных матчей · профиль →', 'обслуженных матчей — профиль →'),
    # TeamsView
    ('src/components/portal/TeamsView.tsx', '` · ${t.city}`', '`, ${t.city}`'),
    # MatchLineupsTab
    ('src/components/portal/MatchLineupsTab.tsx', '"Состав · заявка"', '"Состав (заявка)"'),
    # RightRail
    ('src/components/portal/RightRail.tsx', '{l.shortName ?? l.name} · {formatLabel(l.format, overview)}', '{l.shortName ?? l.name} {formatLabel(l.format, overview)}'),
    ('src/components/portal/RightRail.tsx', '<span>·</span>', ''),
    # SearchDialog
    ('src/components/portal/SearchDialog.tsx', 'выбрать · перейти в профиль', 'выбрать, перейти в профиль'),
    # SiteShell
    ('src/components/portal/SiteShell.tsx', 'Лиги · таблицы · избранное', 'Лиги, таблицы, избранное'),
    ('src/components/portal/SiteShell.tsx', '© {year} · {BRAND.domain}', '© {year} {BRAND.domain}'),
    ('src/components/portal/SiteShell.tsx', 'Матчи · турниры · таблицы · протоколы', 'Матчи, турниры, таблицы, протоколы'),
    # Lightbox
    ('src/components/portal/Lightbox.tsx', 'закрыть · ←/→', 'закрыть; ←/→'),
    ('src/components/portal/Lightbox.tsx', '" · фото можно двигать"', '"; фото можно двигать"'),
    # visuals
    ('src/components/portal/visuals.tsx', '"Большой футбол · 11 игроков × 11 игроков"', '"Большой футбол, 11 игроков × 11 игроков"'),
    ('src/components/portal/visuals.tsx', '"Мини-футбол (футзал) · 5×5 в зале"', '"Мини-футбол (футзал), 5×5 в зале"'),
]

byfile = defaultdict(list)
for f, old, new in edits:
    byfile[f].append((old, new))

for f, pairs in byfile.items():
    s = open(f).read()
    for old, new in pairs:
        if old in s:
            s = s.replace(old, new)
        else:
            print(f'NOT FOUND in {f}: {old[:50]}')
    open(f, 'w').write(s)
print('done: files =', len(byfile))
