#!/usr/bin/env python3
"""scripts/nagradion/json-scan.py — обзор JSON-ответов Наградиона.

  python3 -I scripts/nagradion/json-scan.py outline <file> [maxdepth]
      дерево компонентов (component | title | ключи data)
  python3 -I scripts/nagradion/json-scan.py grep <file> <substring> [max]
      пути строк, содержащих подстроку
"""
import json
import sys


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def outline(node, depth=0, maxdepth=6, out=None):
    if out is None:
        out = []
    if depth > maxdepth:
        return out
    if isinstance(node, dict):
        if "component" in node:
            data = node.get("data")
            keys = ", ".join(list(data.keys())[:14]) if isinstance(data, dict) else type(data).__name__
            title = data.get("title") if isinstance(data, dict) else ""
            out.append(f"{'  ' * depth}{node.get('component')} | {title} | {keys}")
        for v in node.values():
            outline(v, depth + 1, maxdepth, out)
    elif isinstance(node, list):
        for v in node:
            outline(v, depth, maxdepth, out)
    return out


def walk(node, needle, path="", out=None):
    if out is None:
        out = []
    if isinstance(node, dict):
        for k, v in node.items():
            walk(v, needle, f"{path}.{k}", out)
    elif isinstance(node, list):
        for i, v in enumerate(node):
            walk(v, needle, f"{path}[{i}]", out)
    elif isinstance(node, str) and needle in node:
        out.append(f"{path} => {node[:200]}")
    return out


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    mode, path = sys.argv[1], sys.argv[2]
    data = load(path)
    if mode == "outline":
        maxdepth = int(sys.argv[3]) if len(sys.argv) > 3 else 6
        print("\n".join(outline(data, 0, maxdepth)))
    elif mode == "grep":
        limit = int(sys.argv[4]) if len(sys.argv) > 4 else 40
        for line in walk(data, sys.argv[3])[:limit]:
            print(line)
    else:
        print(__doc__)
        sys.exit(2)


if __name__ == "__main__":
    main()
