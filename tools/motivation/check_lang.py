#!/usr/bin/env python3
import os
import re
import sys

BASE = os.path.dirname(os.path.abspath(__file__))
IDS = ["start", "failed", "morning", "burnout", "bigday",
       "compare", "grind", "low", "money", "consistency"]
LATIN = re.compile(r"[A-Za-z]")
TELUGU = re.compile(r"[\u0C00-\u0C7F]")
TAMIL = re.compile(r"[\u0B80-\u0BFF]")
MAX_WORDS = 40


def read_lines(path):
    with open(path, encoding="utf-8") as f:
        return f.read().split("\n")


def counts(lines):
    nonempty = sum(1 for l in lines if l.strip())
    paras = 0
    inside = False
    for l in lines:
        if l.strip():
            if not inside:
                paras += 1
                inside = True
        else:
            inside = False
    return nonempty, paras


def main():
    violations = []
    for i in IDS:
        en_path = os.path.join(BASE, i + ".txt")
        en_n = en_p = None
        if os.path.isfile(en_path):
            en_n, en_p = counts(read_lines(en_path))
        else:
            violations.append("%s: English file missing" % en_path)
        for lang, own, other, own_name in (("te", TELUGU, TAMIL, "Telugu"),
                                           ("ta", TAMIL, TELUGU, "Tamil")):
            path = os.path.join(BASE, lang, i + ".txt")
            rel = "%s/%s.txt" % (lang, i)
            if not os.path.isfile(path):
                print("%-18s MISSING   (en lines=%s paras=%s)" % (rel, en_n, en_p))
                violations.append("%s: file missing" % rel)
                continue
            lines = read_lines(path)
            n, p = counts(lines)
            print("%-18s lines=%-4d paras=%-3d | en lines=%s paras=%s" % (rel, n, p, en_n, en_p))
            text = "\n".join(lines)
            for ln, l in enumerate(lines, 1):
                if LATIN.search(l):
                    violations.append("%s:%d: contains Latin letters" % (rel, ln))
                if other.search(l):
                    violations.append("%s:%d: contains %s script" % (rel, ln, "Tamil" if lang == "te" else "Telugu"))
                w = len(l.split())
                if w > MAX_WORDS:
                    violations.append("%s:%d: %d words (max %d)" % (rel, ln, w, MAX_WORDS))
            if not own.search(text):
                violations.append("%s: no %s script found" % (rel, own_name))
            if en_p is not None and p != en_p:
                violations.append("%s: paragraph count %d != English %d" % (rel, p, en_p))
    print()
    if violations:
        print("VIOLATIONS (%d):" % len(violations))
        for v in violations:
            print("  " + v)
        return 1
    print("OK: no violations")
    return 0


if __name__ == "__main__":
    sys.exit(main())
