#!/usr/bin/env python3
"""v1.0.81 preflight: замер веса страницы как в браузере (HTML + все
JS/CSS из HTML + API-запросы первой секунды). Инструментальная оценка
«тяжёлый ли сайт» для ответа на пункт 2 фидбека."""
import json
import re
import sys
import urllib.request

BASE = "http://localhost:3100"
HTML = "/tmp/home.html"


def fetch_size(url):
    req = urllib.request.Request(url, method="HEAD")
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return int(r.headers.get("Content-Length", 0)), r.headers.get("Content-Type", "")
    except Exception as e:
        return None, str(e)


def main():
    html = open(HTML, encoding="utf-8", errors="ignore").read()
    assets = sorted(set(re.findall(r"/_next/static/[^\"'\\\s]+", html)))
    total = 0
    rows = []
    for a in assets:
        size, ct = fetch_size(BASE + a)
        if size:
            total += size
            rows.append((size, a.split("/")[-1]))
    html_size = len(html.encode())
    print(f"HTML: {html_size/1024:.1f} КБ ({len(assets)} ссылок на статику)")
    print(f"JS+CSS (по HEAD Content-Length): {total/1024:.1f} КБ")
    rows.sort(reverse=True)
    for size, name in rows[:10]:
        print(f"  {size/1024:8.1f} КБ  {name}")
    # главные API-запросы клиента (MatchDayView + SiteShell)
    apis = ["/api/public/overview", "/api/public/matches/day", "/api/public/site-config"]
    for api in apis:
        try:
            with urllib.request.urlopen(BASE + api, timeout=15) as r:
                body = r.read()
                print(f"API {api}: {len(body)/1024:.1f} КБ")
        except Exception as e:
            print(f"API {api}: ERR {e}")
    print(f"ИТОГО первая загрузка ~{(html_size + total) / 1024:.0f} КБ статика + API")


if __name__ == "__main__":
    sys.exit(main())
