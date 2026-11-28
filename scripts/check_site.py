#!/usr/bin/env python3
"""check_site.py: the built-site gate. Checks a built static site folder (dist) before it ships.

Usage:
  check_site.py DIST [--claims claims.json | --no-claims] [--redirects vercel.json] [--forbid GLOB ...]
                [--allow PATH ...] [--skip-dir NAME ...] [--no-canonical PAGE ...] [--trailing-slash always|never] [--json]

Wire it into the build script so a failure fails the deploy, not just a local run. For Astro:
  "build": "astro build && node scripts/write-claims.mjs && python3 scripts/check_site.py dist
            --claims claims.json --redirects vercel.json"

Checks, on every .html file in DIST:
  links     every href, src, poster and srcset candidate that points into the site resolves to a file in the
            build: a path ending in / means its index.html, and /x also accepts x/index.html or x.html (clean
            URLs). Names match case-sensitively, as on a Linux host, even on a case-insensitive macOS disk.
            Root-relative and bare relative paths are both checked. A bare path resolves against the URL the
            browser shows: with --trailing-slash always (the default, Astro trailingSlash: 'always') the page
            docs/intro/index.html is /docs/intro/ and models.html means /docs/intro/models.html; with
            --trailing-slash never (Astro 'never', Vercel cleanUrls) it is /docs/intro and models.html means
            /docs/models.html. The first <base href> on a page replaces that base for its relative URLs and
            fragments, as in a browser (a base on another host: the page's relative links are skipped with a
            note). A path that climbs out of the build fails. External URLs, mailto:, tel:, data: and
            javascript: are not checked.
  fragments every #fragment, on the same page or on another built page, names an id (or <a name>) on that
            page. "#" and "#top" are exempt: browsers scroll to the top for both.
  meta      every page has a <title> (an <svg><title> does not count), a meta description and a canonical
            link; 404.html needs no canonical (--no-canonical adds more pages).
  forbidden no file in DIST is named SKILL.md or matches a --forbid glob (matched against the file name and the
            path inside DIST). SKILL.md is always forbidden, because npm packages ship their own SKILL.md files
            and a copied one gets picked up as a skill; --forbid adds patterns to it. --allow PATH exempts one
            file by its exact path inside DIST (a skill the site publishes on purpose, such as
            .well-known/agent-skills/NAME/SKILL.md); an allowed path missing from the build is a note.
  claims    with --claims FILE (JSON, {"kind": expected}): every element with data-claim="kind" states the
            expected value. A number expected: the first whole number in the element's text, as a numeral
            ("53", "1,200") or words ("eight", "fifty-three"). A decimal ("2.5x") is not a whole number and
            fails a number claim; give it as a string ("2.5"). A string expected: the text contains it as a
            whole token (a version may carry a leading v). A data-claim kind missing from FILE is a finding,
            and so is a FILE kind that no element on any page carries. An element's text runs to its end tag
            or to the tag that ends it implicitly in HTML ("<li>52<li>", "<p>52<div>", "</ul>"). Text without
            data-claim is never a claim, so old release notes may quote old counts. Pages that carry
            data-claim with no --claims FILE are a usage error (exit 2); --no-claims skips the check on
            purpose.
  redirects with --redirects FILE (vercel.json, or a JSON list of {source, destination}): each internal
            destination lands on a page. Destinations with :params or wildcards are skipped with a note, and so
            is a vercel.json with no redirects list.

Standard library only. Exit codes: 0 clean, 1 findings (printed one per line, each naming the file),
2 usage error, DIST missing or holding no HTML pages, an unreadable or non-object --claims file, an unreadable
--redirects file, or data-claim elements with neither --claims nor --no-claims.
"""
import argparse
import fnmatch
import json
import os
import re
import sys
from dataclasses import dataclass, field
from html.parser import HTMLParser
from urllib.parse import unquote, urljoin, urlsplit

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
        "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"]
TENS = {"twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80,
        "ninety": 90}
_WORD = "|".join(sorted(ONES + list(TENS), key=len, reverse=True))
# a numeral (not the integer part of a decimal), a tens word with an optional unit ("fifty-three"), or one word
NUMBER = re.compile(r"(?<![\w.])(\d+(?!\.\d)|(?:%s)(?:[- ](?:%s))?|(?:%s))(?![\w])"
                    % ("|".join(TENS), "|".join(ONES[1:10]), _WORD), re.I)
THOUSANDS = re.compile(r"(?<=\d),(?=\d{3}\b)")
SKIP_SCHEMES = re.compile(r"^(?:[a-z][a-z0-9+.-]*:|//)", re.I)


class UsageError(Exception):
    pass


# HTML ends an open element when certain tags start ("<li>a<li>b", "<p>a<div>"); html.parser never does
P_CLOSERS = {"address", "article", "aside", "blockquote", "details", "dialog", "div", "dl", "dd", "dt",
             "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header",
             "hgroup", "hr", "li", "main", "menu", "nav", "ol", "p", "pre", "section", "table", "td", "th", "tr",
             "ul"}
IMPLICIT = {"li": {"li"}, "dt": {"dt", "dd"}, "dd": {"dt", "dd"}, "td": {"td", "th", "tr"},
            "th": {"td", "th", "tr"}, "tr": {"tr"}, "option": {"option", "optgroup"}, "optgroup": {"optgroup"},
            "p": P_CLOSERS}


@dataclass
class Open:
    tag: str
    claim: str = None
    parts: list = field(default_factory=list)


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title = None
        self.description = None
        self.canonical = None
        self.base = None
        self.urls = []
        self.ids = set()
        self.claims = []
        self._stack = []
        self._svg = 0
        self._title = None

    def handle_starttag(self, tag, attrs):
        a = {k: (v or "") for k, v in attrs}
        while self._stack and tag in IMPLICIT.get(self._stack[-1].tag, ()):
            self._pop()
        if tag == "base":
            if self.base is None and a.get("href", "").strip():
                self.base = a["href"].strip()
        else:
            for key in ("href", "src", "poster"):
                if a.get(key):
                    self.urls.append((key, a[key].strip()))
        for key in ("srcset", "imagesrcset"):
            for candidate in a.get(key, "").split(","):
                url = candidate.strip().split()[0] if candidate.strip() else ""
                if url:
                    self.urls.append((key, url))
        if a.get("id"):
            self.ids.add(a["id"])
        if tag == "a" and a.get("name"):
            self.ids.add(a["name"])
        if tag == "svg":
            self._svg += 1
        elif tag == "title" and not self._svg and self.title is None:
            self._title = []
        elif tag == "meta" and a.get("name", "").lower() == "description" and self.description is None:
            self.description = a.get("content", "")
        elif tag == "link" and "canonical" in a.get("rel", "").lower().split() and self.canonical is None:
            self.canonical = a.get("href", "")
        if tag not in VOID:
            self._stack.append(Open(tag, a.get("data-claim")))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        # an end tag closes its element and every element still open inside it; a stray one changes nothing
        for i in range(len(self._stack) - 1, -1, -1):
            if self._stack[i].tag == tag:
                while len(self._stack) > i:
                    self._pop()
                return

    def _pop(self):
        el = self._stack.pop()
        if el.tag == "svg" and self._svg:
            self._svg -= 1
        elif el.tag == "title" and self._title is not None:
            self.title, self._title = "".join(self._title), None
        if el.claim is not None:
            self.claims.append((el.claim, " ".join(" ".join(el.parts).split())))

    def handle_data(self, data):
        if self._title is not None:
            self._title.append(data)
        for el in self._stack:
            if el.claim is not None:
                el.parts.append(data)

    def close(self):
        super().close()
        while self._stack:
            self._pop()


def first_number(text):
    m = NUMBER.search(THOUSANDS.sub("", text))
    if not m:
        return None
    word = m.group(1).lower()
    if word.isdigit():
        return int(word)
    parts = re.split(r"[- ]", word)
    value = lambda w: TENS[w] if w in TENS else ONES.index(w)
    return sum(value(p) for p in parts)


def check_claim(rel, kind, text, claims):
    if kind not in claims:
        return '%s: data-claim="%s" is not a kind in the claims file (%s)' % (rel, kind, ", ".join(sorted(claims)))
    expected = claims[kind]
    if isinstance(expected, bool) or not isinstance(expected, (int, str)):
        return '%s: the claims file gives "%s" a %s; use a number or a string' % (rel, kind, type(expected).__name__)
    if isinstance(expected, int):
        found = first_number(text)
        if found != expected:
            return "%s: data-claim=\"%s\" says '%s', expected %d" % (rel, kind, text, expected)
        return None
    want = expected[1:] if re.fullmatch(r"v\d.*", expected) else expected
    # a pre-release or build suffix ("1.2.3-beta") is a different version
    if not re.search(r"(?<![\w.])v?%s(?![\w-]|\.\w)" % re.escape(want), text):
        return "%s: data-claim=\"%s\" says '%s', expected %s" % (rel, kind, text, expected)
    return None


class Site:
    def __init__(self, dist, skip_dirs, trailing_slash="always"):
        self.dist = dist
        self.trailing_slash = trailing_slash
        self.files = []
        for root, dirs, names in os.walk(dist):
            dirs.sort()
            for name in sorted(names):
                path = os.path.join(root, name)
                self.files.append(os.path.relpath(path, dist).replace(os.sep, "/"))
        # names as stored on disk; os.path.isfile would accept /About/ for about/ on a macOS disk
        self.fileset = set(self.files)
        self.pages = {}
        for rel in self.files:
            if rel.endswith(".html") and rel.split("/", 1)[0] not in skip_dirs:
                page = Page()
                with open(os.path.join(dist, rel), encoding="utf-8", errors="replace") as fh:
                    page.feed(fh.read())
                page.close()
                self.pages[rel] = page

    def served_file(self, path):
        clean = os.path.normpath(path.lstrip("/")) if path.strip("/") else ""
        if clean.startswith("..") or os.path.isabs(clean):
            return None
        clean = clean.replace(os.sep, "/")
        if clean in ("", "."):
            candidates = ["index.html"]
        elif path.endswith("/"):
            candidates = [clean + "/index.html"]
        else:
            candidates = [clean, clean + "/index.html", clean + ".html"]
        for c in candidates:
            if c in self.fileset:
                return c
        return None

    def browser_url(self, rel):
        if self.trailing_slash == "never" and rel.endswith("/index.html"):
            return "/" + rel[:-len("/index.html")]
        return "/" + rel


def needs_id(frag):
    return frag and frag.lower() != "top"


def check_links(site, rel, page, findings):
    reported = set()
    # the first <base href> moves the base for every relative URL and fragment on the page
    base = urljoin(site.browser_url(rel), page.base) if page.base else site.browser_url(rel)
    if SKIP_SCHEMES.match(base):
        print('note: %s: <base href="%s"> points off the site; its relative links are not checked'
              % (rel, page.base), file=sys.stderr)
    for attr, value in page.urls:
        if SKIP_SCHEMES.match(value):
            continue
        if value.startswith("#") and page.base is None:
            frag = unquote(value[1:])
            if needs_id(frag) and frag not in page.ids and value not in reported:
                reported.add(value)
                findings.append('%s: %s="%s" names no id on the page' % (rel, attr, value))
            continue
        key = (attr, value)
        if key in reported:
            continue
        reported.add(key)
        if SKIP_SCHEMES.match(base):
            continue
        parts = urlsplit(urljoin(base, value))
        served = site.served_file(unquote(parts.path))
        if served is None:
            findings.append('%s: %s="%s" has no file in the build' % (rel, attr, value))
            continue
        frag = unquote(parts.fragment)
        if needs_id(frag) and served in site.pages and frag not in site.pages[served].ids:
            findings.append('%s: %s="%s" names no id "%s" on %s' % (rel, attr, value, frag, served))


def check_meta(rel, page, no_canonical, findings):
    if not (page.title or "").strip():
        findings.append("%s: no title" % rel)
    if not (page.description or "").strip():
        findings.append("%s: no meta description" % rel)
    if rel not in no_canonical and not (page.canonical or "").strip():
        findings.append("%s: no canonical link" % rel)


def check_forbidden(site, globs, allowed, findings):
    for path in sorted(allowed - site.fileset):
        print("note: --allow %s names no file in the build" % path, file=sys.stderr)
    for rel in site.files:
        if rel in allowed:
            continue
        name = rel.rsplit("/", 1)[-1]
        hit = next((g for g in globs if fnmatch.fnmatchcase(name, g) or fnmatch.fnmatchcase(rel, g)), None)
        if hit:
            findings.append("%s: matches the forbidden pattern %s; keep it out of the build" % (rel, hit))


def check_redirects(site, path, findings):
    data = load_json(path, "--redirects")
    if isinstance(data, dict) and "redirects" not in data:
        print("note: %s has no redirects list; no redirect checked" % path, file=sys.stderr)
    rules = data.get("redirects", []) if isinstance(data, dict) else data
    if not isinstance(rules, list):
        raise UsageError("%s: no redirects list" % path)
    name = os.path.basename(path)
    for rule in rules:
        if not isinstance(rule, dict) or "destination" not in rule:
            raise UsageError("%s: each redirect needs a destination" % path)
        dest = rule["destination"]
        if SKIP_SCHEMES.match(dest):
            continue
        if re.search(r"[:*()$]", dest):
            print("note: %s: redirect %s -> %s has parameters; not checked" % (name, rule.get("source"), dest),
                  file=sys.stderr)
            continue
        if site.served_file(unquote(urlsplit(dest).path)) is None:
            findings.append("%s: the redirect from %s goes to %s, which has no page in the build"
                            % (name, rule.get("source"), dest))


def load_json(path, flag):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError) as exc:
        raise UsageError("%s %s: cannot read (%s)" % (flag, path, getattr(exc, "strerror", None) or exc))


def run(args):
    dist = os.path.abspath(args.dist)
    if not os.path.isdir(dist):
        raise UsageError("%s: no build folder; run the site build first" % dist)
    if args.claims and args.no_claims:
        raise UsageError("--claims and --no-claims contradict each other; pass one")
    claims = load_json(args.claims, "--claims") if args.claims else None
    if claims is not None and not isinstance(claims, dict):
        raise UsageError("--claims %s: expected a JSON object of kind: value" % args.claims)
    site = Site(dist, set(args.skip_dir), args.trailing_slash)
    if not site.pages:
        raise UsageError("%s: no HTML pages; refusing to pass an empty build" % dist)
    findings = []
    no_canonical = set(args.no_canonical)
    seen_kinds = set()
    for rel, page in site.pages.items():
        check_links(site, rel, page, findings)
        check_meta(rel, page, no_canonical, findings)
        for kind, text in page.claims:
            seen_kinds.add(kind)
            if claims is not None:
                problem = check_claim(rel, kind, text, claims)
                if problem:
                    findings.append(problem)
    if claims is None and seen_kinds and not args.no_claims:
        raise UsageError("pages carry data-claim (%s) but no --claims file was given; pass --claims FILE, or "
                         "--no-claims to skip the check on purpose" % ", ".join(sorted(seen_kinds)))
    if claims is not None:
        for kind in sorted(set(claims) - seen_kinds):
            findings.append('no page has an element with data-claim="%s" (the claims file expects %s)'
                            % (kind, json.dumps(claims[kind])))
    allowed = {path.replace(os.sep, "/").lstrip("/") for path in args.allow}
    check_forbidden(site, ["SKILL.md"] + args.forbid, allowed, findings)
    if args.redirects:
        check_redirects(site, args.redirects, findings)
    return len(site.pages), findings


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0],
                                 formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    ap.add_argument("dist", help="the built site folder")
    ap.add_argument("--claims", help='JSON object {"kind": expected value} for data-claim elements')
    ap.add_argument("--no-claims", action="store_true",
                    help="skip the data-claim check on purpose (without it, data-claim and no --claims is exit 2)")
    ap.add_argument("--redirects", help="vercel.json (or a JSON list of {source, destination})")
    ap.add_argument("--forbid", action="append", default=[], metavar="GLOB",
                    help="a file pattern that must not ship (repeatable; added to SKILL.md, which never ships)")
    ap.add_argument("--allow", action="append", default=[], metavar="PATH",
                    help="the exact path inside DIST of a file the forbidden patterns let through (repeatable)")
    ap.add_argument("--skip-dir", action="append", default=[], metavar="NAME",
                    help="a top-level folder whose HTML files are not pages (repeatable)")
    ap.add_argument("--no-canonical", action="append", default=["404.html"], metavar="PAGE",
                    help="a page that needs no canonical link (repeatable; 404.html always)")
    ap.add_argument("--trailing-slash", choices=["always", "never"], default="always",
                    help="how the host serves folder pages, which sets the base for bare relative links "
                         "(default always)")
    ap.add_argument("--json", action="store_true", help="print JSON: {pages, findings}")
    args = ap.parse_args(argv)
    try:
        pages, findings = run(args)
    except UsageError as exc:
        print("check_site: %s" % exc, file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps({"pages": pages, "findings": findings}, indent=2))
    else:
        for f in findings:
            print(f)
        print("check_site: %s (%d pages, %d finding%s)" % ("FAIL" if findings else "ok", pages, len(findings),
                                                          "" if len(findings) == 1 else "s"), file=sys.stderr)
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
