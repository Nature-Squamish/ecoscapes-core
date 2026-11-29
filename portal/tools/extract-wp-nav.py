#!/usr/bin/env python3
"""In short: lifts the WordPress site's header (logo and both menus) out of a saved copy of
its home page, with just the Astra theme rules that style it, so /home/
can wear the same nav. Writes <portal>/header/wp-nav.html and <portal>/header/wp-nav.css.

    python3 portal/tools/extract-wp-nav.py "~/Desktop/Home - EcoScapes.html"

The theme's stylesheets are fetched from the live site (the saved page only links
them); the inline ones come from the saved page itself."""
import re, sys, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'shared/tools'))
from portal import PORTAL

here = PORTAL / 'header'
src = Path(sys.argv[1]).expanduser().read_text()

# ---- the markup: <header id="masthead"> ... </header> --------------------------
m = re.search(r'<header\s+class="site-header.*?</header>', src, re.S)
html = m.group(0)
# The saved page is a snapshot; nothing in the header needs the page's scripts.
html = re.sub(r'<script.*?</script>', '', html, flags=re.S)
# Saved from any page: the menu's mark for the page it was saved on taken
# off, as here it's another page.
html = re.sub(r'\s*\b(?:current-menu-item|current_page_item|current-menu-ancestor|current-menu-parent|current_page_parent|current_page_ancestor)\b', '', html)
html = re.sub(r'\s*aria-current="page"', '', html)
body_class = re.search(r'<body[^>]*class="([^"]*)"', src).group(1)

# ---- the styles ----------------------------------------------------------------
def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})).read().decode()

sheets = []
for sid in ('astra-theme-css-css', 'astra-addon-css-css'):
    sheets.append(fetch(re.search(rf"id='{sid}' href='([^']+)'", src).group(1).replace('&#038;', '&')))
for sid in ('astra-theme-css-inline-css', 'astra-addon-css-inline-css', 'wp-custom-css'):
    sheets.append(re.search(rf'<style[^>]*id=[\'"]{sid}[\'"][^>]*>(.*?)</style>', src, re.S).group(1))
sheets.append(fetch(re.search(r"id='wpmi-frontend-css' href='([^']+)'", src).group(1)))

def split_rules(css):
    """Top-level rules as (prelude, body) pairs, braces and strings respected."""
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    out, depth, start, i, quote = [], 0, 0, 0, None
    pre = ''
    while i < len(css):
        c = css[i]
        if quote:
            if c == '\\': i += 1
            elif c == quote: quote = None
        elif c in '"\'': quote = c
        elif c == '{':
            if depth == 0: pre = css[start:i].strip(); start = i + 1
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                out.append((pre, css[start:i])); start = i + 1
        elif c == ';' and depth == 0:
            start = i + 1  # @import / @charset
        i += 1
    return out

# A selector belongs to the header when it names the header, either menu, the logo
# or the theme's own header classes.
WANT = re.compile(r'(site-header|masthead|main-header|ast-builder|ast-primary-header|ast-mobile-header|'
                  r'ast-desktop-header|ast-header|header-main|site-branding|site-logo|custom-logo|'
                  r'ast-main-header|menu-item|sub-menu|ast-menu|ast-nav-menu|dropdown-menu|'
                  r'ast-mobile-menu|menu-toggle|menu-link|main-navigation|site-navigation|'
                  r'ast-hb-divider|ast-divider|skip-link|screen-reader-text|ast-icon|ast-arrow|'
                  r'ast-mobile-popup|ast-mobile-svg|ast-button-wrap|ast-inline-flex|ast-flex|'
                  r'ast-grid-right|ast-grid-left|site-header-section|ast-container|ast-site-identity|'
                  r'ast-header-break-point|ast-hfb-header|wpmi|ahfb|ast-sticky|ast-transparent|'
                  r'ast-theme-transparent-header|ast-primary-sticky|ast-above-header|ast-below-header|'
                  r'ast-sticky-active|ast-header-sticked|ast-sticky-shrunk)')
# Not the page's own content styles that happen to share an ast- name.
SKIP = re.compile(r'(comment|widget|entry|post-|wp-block|woocommerce|\.search|footer|sidebar|'
                  r'ast-site-footer|elementor|ast-single|ast-archive|ast-pagination|ast-separate-container|'
                  r'ast-plain-container|ast-page-builder|ast-article|blog|ast-scroll-top|gutenberg|'
                  r'ast-nav-menu-toggle)')

def keep_selector(sel):
    return bool(WANT.search(sel)) and not SKIP.search(sel)

def filt(rules):
    out = []
    for pre, body in rules:
        if pre.startswith('@media') or pre.startswith('@supports'):
            inner = filt(split_rules(body))
            if inner: out.append(f'{pre}{{{"".join(inner)}}}')
        elif pre.startswith('@'):
            if pre.startswith(('@font-face', '@keyframes')): continue
        else:
            sels = [s.strip() for s in re.split(r',(?![^(]*\))', pre)]
            keep = [s for s in sels if keep_selector(s)]
            if keep: out.append(f'{",".join(keep)}{{{body}}}')
    return out

css = '\n'.join(r for s in sheets for r in filt(split_rules(s)))
# :root custom properties the theme's rules read (colours, sizes, fonts).
roots = []
for s in sheets:
    for pre, body in split_rules(s):
        if pre.strip() == ':root': roots.append(body)

(here / 'wp-nav.html').write_text(html)
# Ours, not WordPress's, added after its rules each time.
OURS = '''/* Ours, not WordPress's: its theme keeps an image's height to its width
   (img { height: auto }) in a sheet not copied here, so on a phone, where the
   logo is made 100px wide, it kept its 49px height and was squashed. */
#masthead .site-logo-img img { height: auto; }
'''
(here / 'wp-nav.css').write_text('/* Generated by portal/tools/extract-wp-nav.py from the WordPress site. Do not edit. */\n'
    f':root{{{"".join(roots)}}}\n' + css + '\n' + OURS)
(here / 'wp-body-class.txt').write_text(body_class)
print(len(html), 'bytes of markup,', len(css), 'bytes of css;', len(roots), ':root blocks')
