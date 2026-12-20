#!/usr/bin/env python3
"""Mechanical check for motivation scripts. Usage: python3 check.py [file.txt ...]"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MIN_WORDS, MAX_WORDS, MAX_LINE_WORDS, MIN_PARAS, WPM = 1950, 2400, 40, 12, 180
ALLOWED = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 \n.,?!'-:;")


def check(path):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    fails = []
    words = len(text.split())
    if not MIN_WORDS <= words <= MAX_WORDS:
        fails.append("words %d outside %d-%d" % (words, MIN_WORDS, MAX_WORDS))
    long_lines = [i for i, l in enumerate(text.split("\n"), 1) if len(l.split()) > MAX_LINE_WORDS]
    if long_lines:
        fails.append("lines over %d words: %s" % (MAX_LINE_WORDS, long_lines[:10]))
    bad = sorted({c for c in text if c not in ALLOWED})
    if bad:
        fails.append("bad characters: %s" % " ".join(repr(c) for c in bad[:10]))
    if re.search(r"\n[ \t]*\n[ \t]*\n", text):
        fails.append("more than one consecutive blank line")
    paras = [p for p in re.split(r"\n\s*\n", text) if p.strip()]
    if len(paras) < MIN_PARAS:
        fails.append("paragraphs %d < %d" % (len(paras), MIN_PARAS))
    return words, fails


def main():
    names = sys.argv[1:]
    if not names:
        names = sorted(n for n in os.listdir(HERE) if n.endswith(".txt") and os.path.isfile(os.path.join(HERE, n)))
    bad = False
    for n in names:
        p = n if os.path.isabs(n) else os.path.join(HERE, n)
        try:
            words, fails = check(p)
        except OSError as e:
            print("%s: ERROR %s" % (n, e))
            bad = True
            continue
        status = "PASS" if not fails else "FAIL: " + "; ".join(fails)
        print("%s: %d words, %.1f min, %s" % (n, words, words / WPM, status))
        bad = bad or bool(fails)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
