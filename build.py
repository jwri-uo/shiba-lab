#!/usr/bin/env python3
"""サイトの共通部分と一覧を作り直す。

  python build.py            確かめるだけ（書き込まない）
  python build.py --apply    実際に書き込む

push すると GitHub が自動で --apply を実行するので、ふだんは手元で流す必要はない。

各ページで人が書くのは <main> … </main> の中だけ。その外側（ヘッダー・上の帯・フッター）は _frame/frame.html から、
上の帯と左のメニューの項目は _frame/menu.txt から、トップの写真と動画は _frame/top.txt から作り直す。<head> の中で、そのページだけで読み込むもの（js など）は
<!-- この下は、このページだけの行 --> より下に書く（上は枠の行なので作り直される）。<main> の中でも、次の目印で挟まれた所は自動で作り直す
（目印の間を手で直しても、次の実行で元に戻る）:

  <!-- 自動:メニュー -->       左のメニュー
  <!-- 自動:ページ一覧 -->     トップの写真の上の一覧
  <!-- 自動:トップの写真 -->   トップの写真と動画（_frame/top.txt の並び）
  <!-- 自動:新着 -->           トップのお知らせ（新しい6件）
  <!-- 自動:お知らせ一覧 -->   お知らせの一覧（年ごと）
  <!-- 自動:前後の記事 -->     お知らせの記事の下の「新しい記事／一覧へ／古い記事」
  <!-- 自動:関連 言葉|言葉 --> 研究テーマのページの、関連するページとお知らせ（題名にその言葉を含むもの。言葉は | で区切り、記号もそのままの文字として探す）

お知らせは news-〜.html という名前のページ全部（〜は半角の小文字・数字・ハイフン）。日付・分類・題名は、そのページの中から読む。

ホームページ・ビルダーで足したものを、次のように自動で直す（直したことは Actions の画面に青で出る）:
  - お知らせの形（news__date・news__title）なのに名前が決まりに合わないページ（「- コピー」、.html.html、大文字、.htm、日本語、news20261202.html など）は、
    記事の日付から news-年月日.html（同じ日の2本目からは b、c…）に付け替える。ひな形 hinagata-news.html に記事を書いて保存したときは、
    記事として付け替えてから、ひな形を元の見本に戻す。書きかけ（見本の文が残っているなど）と、ほかの記事を写しただけのものは、直す所として出す
  - 1MB を超える写真（いちばん上のフォルダと img。トップの写真の帯の写真は除く）は、長い辺を 1600 ピクセルに縮め、向きの情報どおりに回す。
    撮った場所（位置情報）などの撮影情報は、小さい写真からも外す
  - 本文の写真の名前の、大文字と小文字だけの違いは本当の名前に、パソコンの中の場所（file:///C:/…）は、同じ名前の写真がサイトにあればそこに直す
  - Shift_JIS で保存されたページ（charset に Shift_JIS と書いてあるもの）は UTF-8 に直す
一覧とトップの小さな画像（img/ns-〜.jpg、img/nt-〜.jpg）は、記事の最初の写真から自動で作る。写真が替われば作り直し、
使われなくなったものは消す。この2つの頭の文字（ns-、nt-）は、ほかの画像の名前に使わない。
お知らせの本文の写真と、top.txt の写真や動画の場所は、\\ で区切っても / と同じに読む（公開先の GitHub は / しか区切りと読まない）。

終了コード（GitHub の Actions はこれを見て、反映するかと、赤い印にするかを決める）:
  0  問題なし
  2  直す必要のある所があった。ファイル名と直し方を出す。そのページは前のままにし、ほかは作り直す。
     お知らせに問題があるあいだは、記事が一覧から消えないように、お知らせの一覧・新着・前後の記事・関連も前のままにする
     お知らせの本文の写真が見つからないとき（名前の打ち間違い、大文字と小文字の違い、入れ忘れ）だけは、記事を作り直して一覧にも入れ、写真の名前を出す
     _frame/top.txt に問題があるあいだ（無い・壊れた写真や動画を含む）は、トップの写真の帯を前のままにする
  1  枠（_frame/frame.html）やメニュー（_frame/menu.txt）の問題か、思わぬエラー。何も書かずに止まる（思わぬエラーは、そのとき読んでいたファイルを出す）
"""
import datetime, hashlib, html, io, os, re, subprocess, sys, traceback, unicodedata, urllib.parse

ROOT = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)
APPLY = '--apply' in sys.argv
IN_ACTIONS = os.environ.get('GITHUB_ACTIONS') == 'true'
NL = '\n'
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(errors='replace')

SUFFIX = '｜柴原研究室｜大阪大学 接合科学研究所'                               # タブに出る題名の後ろに付ける文字
SITE_URL = 'https://jwri-uo.github.io/shiba-lab/'                           # サイトの場所。別のサーバーや独自ドメインへ移したら、ここを直す
SEARCH = False                                                              # 検索に出すか。False の間は、全ページに検索よけを付ける。True にすると外れ、サイトマップも作る
DESCRIPTION = '大阪大学 接合科学研究所 柴原研究室のホームページです。'           # 本文の無いページの説明文
PEOPLE = {'member.html', 'ob.html', 'presentations.html', 'awards.html', 'themes.html', 'photos.html', 'cooperation.html', 'papers.html'}   # 人の名前や写真が中心のページと、頭に発明者・著者の名前が並ぶページ。共有したときの説明文に名前が出ないよう、決まった文にする
SKIP = ('hinagata-',)                                                       # ひな形。お知らせの一覧などには入れない
ANCHORS = ('fem.html', 'facility.html')                                     # 小見出しも「関連するページ」の候補にするページ
NO_RELATED = {'index.html', 'research.html', 'news.html', 'access.html'}    # 「関連するページ」の候補にしないページ
FUTURE = datetime.timedelta(days=366)                                       # これより先の日付のお知らせは、打ち間違いとして止める
FILE_DATE_LAG = datetime.timedelta(days=183)                                # ファイル名の日付が本文の日付よりこれだけ後までなら、注意しない
THUMB_STYLE = ('v1', 82)                                                    # 小さな画像の作り方の版と画質。変えると全部作り直される
TEMPLATE_WORDS = ('ここに題名を書きます', 'ここに本文を書きます', '写真は img フォルダに入れて', 'alt="写真の説明"')   # ひな形の見本の文
TEMPLATE_NEWS = 'hinagata-news.html'                                        # お知らせのひな形。記事を書き込んで保存してしまったときは、記事として載せてから元に戻す
TEMPLATE_BODY = ('<p class="news__date">年.月.日<span class="cards__cat">報告</span></p>\n'   # 元に戻すときの、ひな形の記事の部分（hinagata-news.html の見本を直したら、ここも同じに直す）
                 '<h2 class="news__title">ここに題名を書きます</h2>\n'
                 '<p>ここに本文を書きます。段落ごとに分けて書けます。</p>\n'
                 '<p>写真は img フォルダに入れて、下のように書きます。最初の写真が、一覧とトップの小さな画像にもなります。'
                 '中見出しを付けるときは &lt;h3&gt;中見出し&lt;/h3&gt; と書きます。</p>\n'
                 '<p><img src="img/tile-alt-torch.jpg" alt="写真の説明" width="600"></p>\n')
PHOTO_EXT = ('.jpg', '.jpeg', '.png', '.webp')                              # 自動で縮めたり、位置情報を外したりする写真
PHOTO_DIRS = ('.', 'img')                                                   # その写真を探すフォルダ（files/ の元の写真や動画は触らない）
PHOTO_LIMIT = 1_000_000                                                     # これより大きい（バイト）写真を縮める。2026-12 時点の写真は最大 0.7MB なので、新しく入れた写真だけが対象
PHOTO_MAX = 1600                                                            # 縮めるときの、長い辺のピクセル数
PHOTO_QUALITY = 85                                                          # 縮めるときの JPEG と WebP の画質
HEAD_MARK = '<!-- この下は、このページだけの行 -->'                           # 枠の <head> の中で、これより下がページごとの行
REGIONS = ('メニュー', 'ページ一覧', 'トップの写真', '新着', 'お知らせ一覧', '前後の記事', '関連')
NEWS_REGIONS = ('新着', 'お知らせ一覧', '前後の記事', '関連')                # お知らせから作る所。お知らせに問題があるあいだは前のまま
PLACEHOLDERS = ('{{題名}}', '{{自動の行}}', '{{このページだけの行}}', '{{帯}}', '{{本文}}')

NEWS_NAME = re.compile(r'news-[0-9a-z]+(?:-[0-9a-z]+)*\.html')             # お知らせのファイル名の決まり
LOOKS_NEWS = re.compile(r'(?i)news[-_ 　]')                             # お知らせのつもりらしい名前
NEWS_FORM = re.compile(r'\bnews__(?:date|title)\b')                         # お知らせの形のページ（日付か題名の行がある）
IMG_SRC = re.compile(r'<img\b[^>]*?(?<![\w-])src\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'>]+))', re.I)   # 本文の写真の場所
THUMB_NAME = re.compile(r'n[st]-[^/\\]+\.jpg')                             # 自動で作る小さな画像の名前
DATE_RX = re.compile(r'<p\b[^>]*\bclass\s*=\s*["\']?[^"\'>]*?\bnews__date\b[^>]*>(?:\s|&nbsp;|<(?!/p\b)[^>]*>)*'
                     r'(\d{4})\s*[.．/／\-－年]\s*(\d{1,2})\s*[.．/／\-－月]\s*(\d{1,2})', re.I)
TITLE_RX = re.compile(r'<h2\b[^>]*\bclass\s*=\s*["\']?[^"\'>]*?\bnews__title\b[^>]*>(.*?)</h2\s*>', re.S | re.I)
H1_RX = re.compile(r'<h1\b[^>]*\bclass\s*=\s*["\']?[^"\'>]*?\bphero__ttl\b[^>]*>(.*?)</h1\s*>', re.S | re.I)
OPEN_RX = re.compile(r'<!-- 自動:(\S+?)(?: ([^>]*?))? -->')
CLOSE_RX = re.compile(r'<!-- /自動:(\S+) -->')
SEQ_RX = re.compile(r'<!-- (/?)自動:(\S+?)(?: [^>]*?)? -->')
LOOSE_RX = re.compile(r'<!--\s*/?\s*自動\s*[:：]')
AUTO_LINE = re.compile(r'\s*(?:</|<(?:li|ul|h2|nav|aside|details|summary|section|div|a|figure)\b|<p class="news__nav">|<p>関連するお知らせは|<p>新しい15件)')   # 自動で作る行の頭
AUTO_RX = re.compile(r'<meta\b[^>]*\b(?:name\s*=\s*["\']?(?:description|robots|twitter:[\w:]*)|property\s*=\s*["\']?og:)|<base\b', re.I)   # 自動で付け直す行
DROP_HEAD = re.compile(r'<meta\s+(?:charset|name=["\']?(?:generator|viewport)\b|http-equiv=["\']?content-type)', re.I)   # 枠にある行や、ホームページ・ビルダーが足すことのある行は捨てる

ASK = '分からなければ向井に知らせてください。'   # 直し方の表示の最後に付ける連絡先

PROBLEMS = []        # (ファイル, 何が起きたか, どう直すか)
WARNINGS = []        # (ファイル, 何が起きたか)
LISTING = {}         # フォルダ → その中のファイル名（大文字と小文字を区別して確かめるため）
THUMBS = {}          # (記事, 頭の文字) → 小さな画像の名前
DROPPED = {}         # <head> の印より上にあって枠に無かったので消した行 → そのページ
NO_PICTURE = set()   # 本文の写真が見つからない、という問題の (ファイル, 何が起きたか)。この問題だけなら、記事は作り直して一覧に入れる
NOTES = []           # 自動で直したこと (ファイル, 内容)。Actions の画面に青で出る
ALIAS = {}           # 確かめるだけのとき、付け替えたことにした名前 → 元の名前（--apply のときは本当に付け替えるので空）
TEXT = {}            # 読んだページの中身（自動で直した後のもの）。何度も読まないように覚えておく
HELD = set()         # 名前を付け替えられなかったお知らせ（直す所として、もう出したもの）
NOW = ''             # 読んでいるファイル（思わぬエラーで止まったときに出す）


class Stop(Exception):
    """全ページに響く問題。何も書かずに止める"""


def problem(f, what, how):
    """直す必要のある所を覚えておく（同じものは1回だけ）。最後にまとめて出し、終了コード 2 にする"""
    if any(p[0] == f and p[1] == what for p in PROBLEMS):
        return
    PROBLEMS.append((f, what, how))
    if IN_ACTIONS:
        print(f'::error file={f}::{what} {how}')


def warn(f, what):
    """止めるほどではない注意。Actions の画面に黄色で出る"""
    if any(w == (f, what) for w in WARNINGS):
        return
    WARNINGS.append((f, what))
    print(f'::warning file={f}::{what}' if IN_ACTIONS else f'  注意 {f}: {what}')


def note(f, what):
    """自動で直したこと。Actions の画面に青で出る（直す必要はない）"""
    if (f, what) in NOTES:
        return
    NOTES.append((f, what))
    print(f'::notice file={f}::{what}' if IN_ACTIONS else f'  {"直した" if APPLY else "直す"} {f}: {what}')


def did(done, todo):
    """--apply のときは「〜しました」、確かめるだけのときは「〜します」"""
    return done if APPLY else todo


def exists(path):
    """ファイルがあるか。Windows でも大文字と小文字を区別する（公開先の GitHub は区別するため。IMG/ と img/ のようなフォルダの名前も）"""
    d, b = os.path.split(path)
    d = d or '.'
    if d not in LISTING:
        LISTING[d] = set(os.listdir(d)) if os.path.isdir(d) and folder_ok(d) else set()
    return b in LISTING[d] and os.path.isfile(path)


def folder_ok(d):
    """フォルダの名前が、大文字と小文字まで合っているか（上のフォルダから順に確かめる）"""
    up, name = os.path.split(d)
    if name in ('', '.', '..'):
        return True
    up = up or '.'
    if up not in LISTING:
        LISTING[up] = set(os.listdir(up)) if os.path.isdir(up) and folder_ok(up) else set()
    return name in LISTING[up]


def in_git(path):
    """手元に無くても、リポジトリには入っているか（Actions では files/ を取ってこないため）"""
    try:
        r = subprocess.run(['git', '-c', 'core.quotepath=false', 'ls-tree', '--name-only', 'HEAD', '--', path], capture_output=True, text=True, encoding='utf-8')   # 日本語の名前も、そのままの字で返させる
        return r.returncode == 0 and r.stdout.strip() == path
    except OSError:
        return False


def disk(f):
    """ファイルの、手元での本当の名前（確かめるだけのときは、付け替える前の名前のまま）"""
    return ALIAS.get(f, f)


def read(f):
    """UTF-8 のファイルを読む。改行は LF にそろえる。ページは1回だけ読んで覚えておく（自動で直した中身もここに入る）。
    Shift_JIS と書いてあり Shift_JIS で読めるページ（ホームページ・ビルダーの設定が Shift_JIS のまま保存したもの）は、UTF-8 に直す。
    どちらでもなければ問題として覚えて None"""
    if f in TEXT:
        return TEXT[f]
    try:
        b = open(disk(f), 'rb').read()
    except OSError as e:
        problem(f, f'読めません（{e}）。', 'ファイルが開かれたままになっていないか確かめてください。')
        return None
    try:
        s = b.decode('utf-8')
    except UnicodeDecodeError:
        s = None
        if f.lower().endswith(('.html', '.htm')) and re.search(rb'charset\s*=\s*["\']?\s*(?:shift[_-]?jis|x-sjis|sjis|cp932|ms932|windows-31j)\b', b, re.I):
            try:
                s = b.decode('cp932')
                note(f, did('Shift_JIS で保存されていたので、UTF-8 に直しました。', 'Shift_JIS で保存されているので、UTF-8 に直します。'))
            except UnicodeDecodeError:
                s = None
        if s is None:
            problem(f, 'UTF-8 で保存されていません。', 'ホームページ・ビルダーやエディタで、文字コードを UTF-8 にして保存し直してください。')
            return None
    s = s.lstrip('﻿').replace('\r\n', NL).replace('\r', NL)
    if f.endswith('.html'):
        TEXT[f] = s
    return s


def masked(s):
    """コメントの中身を同じ長さの空白にした写し。コメントに書かれた <main> などに惑わされないように、位置はそのまま"""
    return re.sub(r'<!--.*?-->', lambda m: ' ' * len(m.group(0)), s, flags=re.S)


def find_main(s):
    """<main ...> と </main> の位置。コメントの中は見ない。1組でなければ None"""
    m = masked(s)
    opens = list(re.finditer(r'<main\b[^>]*>', m, re.I))
    closes = list(re.finditer(r'</main\s*>', m, re.I))
    if len(opens) != 1 or len(closes) != 1 or closes[0].start() < opens[0].end():
        return None
    return opens[0], closes[0]


def norm(line):
    return re.sub(r'\s+', ' ', line.strip()).lower()


def plain(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()


def join_lines(s):
    """題名の途中の改行を詰める。日本語の字の間は詰め、それ以外は空白1つにする"""
    s = re.sub(r'(?<=[^\x00-\x7f])[ \t]*\n\s*(?=[^\x00-\x7f])', '', s)
    return re.sub(r'\s*\n\s*', ' ', s)


def text_of(s):
    """題名などの文字だけを取り出して、HTML に入れられる形にする（<br> を改行にしてタグを外し、改行を詰める）"""
    s = re.sub(r'<br\b[^>]*>', NL, s, flags=re.I)
    return html.escape(re.sub(r'[ \t]+', ' ', html.unescape(re.sub(r'<[^>]+>', '', join_lines(s)))).strip(), quote=False)


def short(s, n):
    """n 字より長い文を、n 字に収まるよう切って「…」を付ける"""
    return s if len(s) <= n else s[:n - 1].rstrip() + '…'


def fold(s):
    """関連の言葉と題名を比べるときの形（全角と半角、部首の字などをそろえる）"""
    return unicodedata.normalize('NFKC', html.unescape(s))


def words_of(w):
    """関連の言葉を「言葉|言葉」の形にそろえる（| の両側の空白を外す）"""
    return '|'.join(x.strip() for x in w.strip().split('|'))


# ---- 枠とメニュー（問題があれば Stop）

def read_frame():
    s = read('_frame/frame.html')
    if s is None:
        raise Stop('_frame/frame.html が UTF-8 で保存されていません。')
    for p in PLACEHOLDERS:
        if s.count(p) != 1:
            raise Stop(f'_frame/frame.html の {p} が {s.count(p)} 個あります（ちょうど1個必要）。消したり増やしたりした所を元に戻してください。')
    mm = find_main(s)
    if not mm or mm[0].group(0) != '<main>' or s[mm[0].end():mm[1].start()] != '\n{{本文}}\n':
        raise Stop('_frame/frame.html の <main>、{{本文}}、</main> は、この3行をそのまま並べてください。<main> と </main> はほかに書かず、<main> に何も足さないでください。')
    hm = re.search(r'<head>(.*?)</head>', s, re.S)
    if not hm:
        raise Stop('_frame/frame.html に <head> … </head> が見つかりません。')
    if hm.group(1).count(HEAD_MARK) != 1 or HEAD_MARK + NL + '{{このページだけの行}}' not in hm.group(1):
        raise Stop(f'_frame/frame.html の <head> の中の {{{{このページだけの行}}}} のすぐ上に、{HEAD_MARK} の行を1つだけ置いてください。')
    return s, {norm(l) for l in hm.group(1).split(NL) if l.strip()}


def read_menu():
    """_frame/menu.txt を読む。戻り値は (上の帯の項目, [(分類の名前, 項目の並び)])"""
    s = read('_frame/menu.txt')
    if s is None:
        raise Stop('_frame/menu.txt が UTF-8 で保存されていません。')
    bar, groups, cur = [], [], None
    for no, line in enumerate(s.split(NL), 1):
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        m = re.fullmatch(r'\[(.+)\]', line)
        if m:
            cur = m.group(1).strip()
            if cur != '帯':
                groups.append((cur, []))
            continue
        p = [x.strip() for x in line.split('|')]
        if cur is None or len(p) < 3 or not all(p[:3]):
            raise Stop(f'_frame/menu.txt の {no} 行目が読めません:「{line}」。「題名 | ファイル名 | アイコン」の順に書き、上に [分類の名前] の行を置いてください。')
        target = p[1].split('#', 1)[0]
        if not re.match(r'[A-Za-z][A-Za-z0-9+.-]*:', p[1]) and target and not exists(target) and not in_git(target):
            raise Stop(f'_frame/menu.txt の {no} 行目のファイル「{p[1]}」がありません。ファイル名の打ち間違い（大文字と小文字も区別されます）か、ファイルを足し忘れていないか確かめてください。')
        item = {'title': p[0], 'file': p[1], 'icon': p[2], 'flag': p[3] if len(p) > 3 else ''}
        (bar if cur == '帯' else groups[-1][1]).append(item)
    if not bar or not groups:
        raise Stop('_frame/menu.txt に [帯] の項目か、左のメニューの分類がありません。')
    return bar, groups


def bar_current(name):
    """上の帯で印を付ける項目。お知らせの記事は「お知らせ」、研究テーマは「研究内容」"""
    if name.startswith('news-'):
        return 'news.html'
    if name.startswith('theme-'):
        return 'research.html'
    return name


def side_current(name):
    """左のメニューで印を付ける項目。研究動画の下位ページは「研究動画」、OB・OGリストは「メンバー紹介」"""
    if name.startswith('movies-'):
        return 'movies.html'
    return {'ob.html': 'member.html'}.get(name, name)


def side_open(name):
    """左のメニューに無いページで、開いておく分類"""
    return '研究' if name in ('research.html', 'lineheat.html') or name.startswith('theme-') else None


def link(it):
    return f'<a href="{it["file"]}"><i class="fa {it["icon"]}"></i>{it["title"]}</a>'


def bar_html(name):
    cur = bar_current(name)
    li = ''.join(f'      <li{" class=" + chr(34) + "is-current" + chr(34) if it["file"] == cur else ""}>{link(it)}</li>' + NL for it in BAR)
    return '<nav class="gn">\n    <ul>\n' + li + '    </ul>\n  </nav>'


def side_html(name):
    cur, opened = side_current(name), side_open(name)
    if opened is None and not any(it['file'] == cur for _, its in GROUPS for it in its):   # どの分類にも無いページ（お知らせなど）では、最初の分類を開いておく
        opened = GROUPS[0][0]
    out = '<aside class="side" id="pages" aria-label="ページの一覧">\n'
    for title, items in GROUPS:
        is_open = title == opened or any(it['file'] == cur for it in items)
        out += f'      <details class="side__grp" name="side"{" open" if is_open else ""}><summary>{title}</summary>\n        <ul>\n'
        for it in items:
            a = link(it).replace('">', '" class="is-current" aria-current="page">', 1) if it['file'] == cur else link(it)
            out += f'          <li>{a}</li>\n'
        out += '        </ul>\n      </details>\n'
    return out + '    </aside>\n    <div class="skip-to" id="honbun" tabindex="-1"></div>'   # 枠の「本文へ移動」の飛び先（メニューの後ろ）


def top_list_html():
    """トップの写真の上の一覧（タイルで出しているページと「下層のみ」のページは除く）"""
    items = [it for _, its in GROUPS for it in its if not it['flag']]
    return '<ul>\n' + ''.join(f'        <li>{link(it)}</li>\n' for it in items) + '      </ul>'


TOP_FILE = '_frame/top.txt'
TOP_PICTURE = ('.jpg', '.jpeg', '.png', '.webp', '.gif')
TOP_VIDEO = ('.mp4', '.webm')


def read_top():
    """_frame/top.txt（トップの写真と動画の並び）を読み、写真の帯の中身を作る。
    読めない行や無いファイルがあれば、問題として覚えて None を返す（トップの写真の帯は前のままにする）"""
    if not exists(TOP_FILE):
        return None
    s = read(TOP_FILE)
    if s is None:
        return None
    how = '1行に1つ、「ファイルの名前 | 説明」の順に半角の | で区切って書きます。3つ目からは「位置 50% 40%」「スマホ 30% 50%」「10秒」「メニューの左」「全体」を書けます（無くても構いません）。'
    items = []
    for no, line in enumerate(s.split(NL), 1):
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        p = [x.strip() for x in line.replace('｜', '|').split('|')]   # 全角の｜も区切りとして読む
        if len(p) < 2 or not p[0] or not p[1]:
            problem(TOP_FILE, f'{no} 行目が読めません:「{line}」。', how)
            return None
        path = p[0].replace('\\', '/')   # img\top-12.jpg も img/top-12.jpg と読む（手元の Windows では通っても、GitHub では見つからないため）
        if not path.lower().endswith(TOP_PICTURE + TOP_VIDEO):
            problem(TOP_FILE, f'{no} 行目の「{path}」は、写真（.jpg .png .webp .gif）か動画（.mp4 .webm）のファイルではありません。', how)
            return None
        if not exists(path) and not in_git(path):
            problem(TOP_FILE, f'{no} 行目のファイル「{path}」がありません。', 'img フォルダに入れたか、名前の打ち間違い（大文字と小文字も区別されます）がないか確かめてください。')
            return None
        why = broken(path)
        if why:
            problem(TOP_FILE, f'{no} 行目の「{path}」は、{why}。', '写真や動画をもう一度書き出して、同じ名前で img フォルダに入れ直してください。')
            return None
        opt = {'pos': '', 'sp': '', 'sec': '', 'bg': '', 'whole': False}
        for o in p[2:]:
            o = re.sub(r'[ 　]+', ' ', unicodedata.normalize('NFKC', o))   # 全角の数字や％も半角にそろえて読む（そろえないと、サイトでは効かない）
            m = re.fullmatch(r'(位置|スマホ) (\d{1,3})% ?(\d{1,3})%', o)
            if m and int(m.group(2)) <= 100 and int(m.group(3)) <= 100:
                opt['pos' if m.group(1) == '位置' else 'sp'] = f'{m.group(2)}% {m.group(3)}%'
                continue
            m = re.fullmatch(r'(\d{1,3}(?:\.\d)?) ?秒', o)
            if m and 1 <= float(m.group(1)) <= 120:
                opt['sec'] = m.group(1)
                continue
            if o == 'メニューの左':   # PC では写真を右のメニューの左に収め、帯いっぱいにはぼかした背景を敷く（右のメニューに顔や写真がかからない）
                bg = re.sub(r'\.[^./]+$', '-bg.jpg', path)
                if not exists(bg) and not in_git(bg):
                    problem(TOP_FILE, f'{no} 行目は「メニューの左」ですが、ぼかした背景「{bg}」がありません。', '8:3 で作った写真なら「メニューの左」と「全体」を消します（ぼかした背景は、つないだ画像や前からある集合写真のためのものです）。')
                    return None
                why = broken(bg)
                if why:
                    problem(TOP_FILE, f'{no} 行目の、ぼかした背景「{bg}」は、{why}。', '_guide の 背景を作る.py で背景を作り直して、img フォルダに入れ直してください。')
                    return None
                if exists(path) and not media_size(path):   # 縦横が分からないと、背景を写真に重ねる位置が決まらない
                    problem(TOP_FILE, f'{no} 行目は「メニューの左」ですが、「{path}」の縦横の大きさが読めません。', '写真は JPEG・PNG・WebP、動画は MP4 で書き出し直してください（8:3 で作ったものなら「メニューの左」と「全体」を消します）。')
                    return None
                opt['bg'] = bg
                continue
            if o == '全体':   # 「メニューの左」の範囲に、写真の全部を入れる（横に長い集合写真など。上下はぼかした背景）
                opt['whole'] = True
                continue
            if o:
                problem(TOP_FILE, f'{no} 行目の「{o}」が読めません。', how)
                return None
        items.append((path, p[1], opt))
    if not items:
        problem(TOP_FILE, '写真が1つもありません。', '「ファイルの名前 | 説明」の行を1つ以上書いてください。')
        return None
    return top_html(items)


def broken(path):
    """写真や動画のファイルが壊れていれば、そのわけを返す。手元に無いファイル（Actions では取ってこない files/ など）は確かめない"""
    if not exists(path):
        return None
    if os.path.getsize(path) == 0:
        return '中身が空のファイルです'
    if path.lower().endswith(TOP_PICTURE):
        try:
            with Image.open(path) as im:
                im.load()   # 最後まで読んでみる（途中で切れた写真は、ここで分かる）
        except Exception:
            return '写真として開けません（壊れているか、途中で切れています）'
    return None


def media_size(path):
    """写真（JPEG・PNG・GIF・WebP）か動画（MP4）の縦横の画素。読めなければ None（縦か横が 0 のときも）"""
    try:
        with open(path, 'rb') as f:
            b = f.read(4 << 20)
            tail = b''
            if len(b) == 4 << 20 and b'tkhd' not in b:   # 目次（moov）が後ろにある MP4 は、最後の 4MB も見る
                f.seek(-(4 << 20), os.SEEK_END)
                tail = f.read()
    except OSError:
        return None

    def ok(w, h):
        return (w, h) if w > 0 and h > 0 else None

    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return ok(int.from_bytes(b[16:20], 'big'), int.from_bytes(b[20:24], 'big'))
    if b[:6] in (b'GIF87a', b'GIF89a'):
        return ok(int.from_bytes(b[6:8], 'little'), int.from_bytes(b[8:10], 'little'))
    if b[:4] == b'RIFF' and b[8:12] == b'WEBP':   # WebP: 中の種類（VP8X・VP8L・VP8）ごとに、縦横の書き方が違う
        if len(b) < 30:
            return None
        if b[12:16] == b'VP8X':
            return ok(int.from_bytes(b[24:27], 'little') + 1, int.from_bytes(b[27:30], 'little') + 1)
        if b[12:16] == b'VP8L' and b[20] == 0x2F:
            v = int.from_bytes(b[21:25], 'little')
            return ok((v & 0x3FFF) + 1, (v >> 14 & 0x3FFF) + 1)
        if b[12:16] == b'VP8 ' and b[23:26] == b'\x9d\x01\x2a':
            return ok(int.from_bytes(b[26:28], 'little') & 0x3FFF, int.from_bytes(b[28:30], 'little') & 0x3FFF)
        return None
    if b[:2] == b'\xff\xd8':   # JPEG: SOF の印を探す
        i = 2
        while i + 9 < len(b):
            if b[i] != 0xFF:
                i += 1
                continue
            m = b[i + 1]
            if m in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                return ok(int.from_bytes(b[i + 7:i + 9], 'big'), int.from_bytes(b[i + 5:i + 7], 'big'))
            if m in (0xD8, 0x01) or 0xD0 <= m <= 0xD7:
                i += 2
                continue
            i += 2 + int.from_bytes(b[i + 2:i + 4], 'big')
        return None
    for part in (b, tail):   # MP4: 映像のトラックの tkhd の最後の8バイトが、幅と高さ（16.16 の固定小数点）
        j = part.find(b'tkhd')
        while j >= 4:
            size = int.from_bytes(part[j - 4:j], 'big')
            if size in (92, 104) and j - 4 + size <= len(part):   # tkhd の箱の大きさは決まっている（92 か 104）。途中で切れていない箱だけ読む
                w, h = int.from_bytes(part[j - 4 + size - 8:j - 4 + size - 4], 'big') >> 16, int.from_bytes(part[j - 4 + size - 4:j - 4 + size], 'big') >> 16
                if w and h:
                    return w, h
            j = part.find(b'tkhd', j + 4)
    return None


def top_html(items):
    """トップの写真の帯の中身。1つ目はすぐ読む（ほかは fx.js がページを読み終えてから読む）"""
    out = []
    for i, (path, alt, opt) in enumerate(items):
        cls = 'hero__slide' + (' is-on' if i == 0 else '') + (' is-collage' if opt['bg'] else '') + (' is-whole' if opt['whole'] else '')
        fig = f'<figure class="{cls}"'
        if opt['bg']:
            # PC では、ぼかした背景（背景を作る.py の決まり事で作ったもの）を写真にぴったり重ねる。そのための写真の縦横比と見せる位置
            size = media_size(path)
            px, py = (int(v) / 100 for v in re.findall(r'\d+', opt['pos'])) if opt['pos'] else (.5, .5)
            fit = [f'--ar: {size[0] / size[1]:.4f}', f'--bx: {px:g}', f'--by: {py:g}'] if size else []
            if i == 0:   # 1つ目の背景だけすぐ読む（ほかは fx.js が、PC の幅のときだけ data-bg を読む）
                fit.insert(0, f'background-image: url({opt["bg"]})')
            else:
                fig += f' data-bg="{opt["bg"]}"'
            fig += f' style="{"; ".join(fit)}"' if fit else ''
        if opt['sec']:
            fig += f' data-sec="{opt["sec"]}"'
        style = '; '.join(x for x in (f'--pos: {opt["pos"]}' if opt['pos'] else '', f'--sp: {opt["sp"]}' if opt['sp'] else '') if x)
        st = f' style="{style}"' if style else ''
        src = ('src' if i == 0 else 'data-src') + '="' + html.escape(path) + '"'
        a = html.escape(alt)
        if path.lower().endswith(TOP_VIDEO):
            pre = 'auto' if i == 0 else 'none'
            media = f'<video {src} muted loop playsinline preload="{pre}" aria-label="{a}"{st}></video>'
        else:
            first = ' fetchpriority="high"' if i == 0 else ''
            media = f'<img {src} alt="{a}"{st}{first}>'
        out.append(f'      {fig}>{media}</figure>')
    return NL.join(out)


# ---- お知らせ

def local_path(m):
    """本文の <img src="…"> の場所を、サイトの中のファイルの名前にする（\\ は / と読む）。ほかのサイトの写真などは None"""
    p = urllib.parse.unquote(html.unescape(next(g for g in m.groups() if g is not None).strip())).replace('\\', '/')
    p = re.split(r'[?#]', p, maxsplit=1)[0]
    if not p or p.startswith('/') or re.match(r'[A-Za-z][A-Za-z0-9+.-]*:', p):
        return None
    return p[2:] if p.startswith('./') else p


def names_in(d):
    """フォルダの中のファイルの名前（大文字と小文字はそのまま）"""
    d = d or '.'
    if d not in LISTING:
        LISTING[d] = set(os.listdir(d)) if os.path.isdir(d) and folder_ok(d) else set()
    return LISTING[d]


def true_path(path):
    """大文字と小文字だけが違う場所（IMG/Photo.JPG と img/photo.jpg など。フォルダの名前も）なら、本当の名前の場所。違わなければ None"""
    cur, out = '.', []
    for p in path.split('/'):
        if p in ('', '.'):
            continue
        here = set(os.listdir(cur)) if os.path.isdir(cur) else set()
        hit = p if p in here else next((x for x in sorted(here) if x.lower() == p.lower()), None)
        if p == '..' or hit is None:
            return None
        out.append(hit)
        cur = os.path.join(cur, hit)
    return '/'.join(out) if os.path.isfile(cur) else None


def outside(v):
    """パソコンの中の場所（file:///C:/… や C:\\… や \\\\サーバー\\…）を指す src なら、そのファイルの名前。ほかは None"""
    if not re.match(r'(?i)file:|[A-Za-z]:[\\/]|\\\\', v):
        return None
    return re.split(r'[\\/]', urllib.parse.unquote(re.split(r'[?#]', v, maxsplit=1)[0]).rstrip('\\/'))[-1] or None


def fix_pictures(f, s):
    """本文の写真の場所を確かめて、直せる所は直した中身を返す（コメントの中は見ない）。
    大文字と小文字だけの違いは本当の名前に、パソコンの中の場所（ホームページ・ビルダーで素材をコピーせずに保存したとき）は、
    同じ名前の写真が img かいちばん上のフォルダにあればそこに直す。見つからない写真は直す所として出す（ページは作り直す）"""
    out, last = [], 0
    for m in IMG_SRC.finditer(masked(s)):
        g = next(i for i in (1, 2, 3) if m.group(i) is not None)
        value = html.unescape(s[m.start(g):m.end(g)]).strip()
        new, name = None, outside(value)
        if name is not None:
            hits = [f'img/{x}' for x in sorted(names_in('img')) if x.lower() == name.lower()] + \
                   [x for x in sorted(names_in('.')) if x.lower() == name.lower() and os.path.isfile(x)]
            if hits:
                new = hits[0]
                note(f, did(f'写真の場所がパソコンの中（{short(value, 50)}）になっていたので、サイトのフォルダの {new} に直しました。',
                            f'写真の場所がパソコンの中（{short(value, 50)}）なので、サイトのフォルダの {new} に直します。'))
            else:
                what = f'本文の写真の場所が、パソコンの中（{short(value, 60)}）になっています（サイトでは、この写真が出ません）。'
                problem(f, what, 'ホームページ・ビルダーで保存するときに出る［素材ファイルをコピーして保存］で、［保存場所にファイルをコピーする］を'
                                 'オンにして保存し直してください（保存場所は img フォルダがおすすめです）。')
                NO_PICTURE.add((f, what))
        else:
            path = local_path(m)
            if path is None:
                continue
            if path.lower().endswith(('.heic', '.heif')):   # ファイルがあっても、多くのブラウザでは出ない
                what = f'本文の写真「{path}」は HEIC という形式で、多くのブラウザでは出ません。'
                problem(f, what, 'JPEG に書き出して入れ直してください（iPhone は 設定 → カメラ → フォーマット を「互換性優先」にすると、初めから JPEG で撮れます）。')
                NO_PICTURE.add((f, what))
                continue
            if exists(path) or in_git(path):
                continue
            new = true_path(path)
            if new:
                note(f, did(f'写真の名前「{path}」を、大文字と小文字まで本当の名前「{new}」にそろえました。',
                            f'写真の名前「{path}」を、大文字と小文字まで本当の名前「{new}」にそろえます。'))
            else:
                what = f'本文の写真「{path}」が見つかりません（このままでは、サイトでこの写真が出ません）。'
                problem(f, what, '写真をサイトのフォルダ（img など）に入れたか、名前の打ち間違いがないか確かめてください。')
                NO_PICTURE.add((f, what))
        if new is not None:
            v = urllib.parse.quote(new, safe='/') if re.search(r'[^A-Za-z0-9/._~()-]', new) else new
            out.append(s[last:m.start(g)] + (f'"{v}"' if g == 3 else html.escape(v)))
            last = m.end(g)
    return ''.join(out) + s[last:] if out else s


def top_files():
    """_frame/top.txt に書いてある写真と動画（トップの帯は形を決めて作ってあるので、自動では縮めない）"""
    s = read(TOP_FILE) if os.path.isfile(TOP_FILE) else None
    lines = [l.strip() for l in (s or '').split(NL)]
    return {l.replace('｜', '|').split('|')[0].strip().replace('\\', '/') for l in lines if l and not l.startswith('#')}


def strip_exif(data):
    """JPEG から撮影情報の区画（Exif と XMP。撮った場所が入っていることがある）だけを外す。画質は変わらない。読めない形なら None"""
    if data[:2] != b'\xff\xd8':
        return None
    out, i = bytearray(data[:2]), 2
    while i < len(data):
        if data[i] != 0xFF:
            return None
        while i < len(data) and data[i] == 0xFF:   # 区画の前の詰め物
            i += 1
        if i >= len(data):
            return None
        mk = data[i]
        i += 1
        if mk in (0xDA, 0xD9):   # 画像の本体が始まる。ここから後はそのまま
            return bytes(out + bytes((0xFF, mk)) + data[i:])
        if 0xD0 <= mk <= 0xD7 or mk == 0x01:   # 長さの無い印
            out += bytes((0xFF, mk))
            continue
        n = int.from_bytes(data[i:i + 2], 'big')
        if n < 2 or i + n > len(data):
            return None
        if not (mk == 0xE1 and data[i + 2:i + n].startswith((b'Exif\0', b'http://ns.adobe.com/xap/'))):
            out += bytes((0xFF, mk)) + data[i:i + n]
        i += n
    return None


def encode(im, fmt, icc, quality):
    """写真を元と同じ形式で書き出した中身。撮影情報は付けず、色の情報（ICC）は残す"""
    buf, kw = io.BytesIO(), ({'icc_profile': icc} if icc else {})
    if fmt == 'PNG':
        im.save(buf, 'PNG', optimize=True, **kw)
    elif fmt == 'WEBP':
        im.save(buf, 'WEBP', quality=quality, method=6, **kw)
    else:
        im = im if im.mode in ('RGB', 'L', 'CMYK') else im.convert('RGB')
        im.save(buf, 'JPEG', quality=quality, optimize=True, progressive=True, **kw)
    return buf.getvalue()


def tidy_photos():
    """スマホやカメラの写真を、そのまま入れても軽く安全にする。1MB を超える写真は長い辺を 1600 ピクセルに縮め、
    向きの情報どおりに回し、撮った場所（位置情報）などの撮影情報を外す。小さい写真でも、位置情報や向きの情報があれば直す。
    いちばん上のフォルダと img だけを見る（files/ と、トップの写真の帯の写真 top.txt・top-〜 は触らない）"""
    keep = top_files()
    for d in PHOTO_DIRS:
        for b in sorted(os.listdir(d)) if os.path.isdir(d) else []:
            p = b if d == '.' else f'{d}/{b}'
            if not b.lower().endswith(PHOTO_EXT) or THUMB_NAME.fullmatch(b) or b.startswith('top-') or p in keep or not os.path.isfile(p):
                continue
            size = os.path.getsize(p)
            try:
                with Image.open(p) as im:
                    if getattr(im, 'is_animated', False) and im.format != 'MPO':   # 動く画像は触らない（MPO はカメラの JPEG）
                        continue
                    ex = im.getexif()
                    gps, turn, big = bool(ex.get_ifd(0x8825)), ex.get(0x0112, 1) not in (0, 1), size > PHOTO_LIMIT
                    if not (big or gps or turn):
                        continue
                    w, h = im.size
                    data = strip_exif(open(p, 'rb').read()) if im.format == 'JPEG' and not (big or turn) else None
                    nw, nh = w, h
                    if data is None:
                        icc = im.info.get('icc_profile')
                        im2 = ImageOps.exif_transpose(im)
                        if max(im2.size) > PHOTO_MAX:
                            im2.thumbnail((PHOTO_MAX, PHOTO_MAX), Image.Resampling.LANCZOS)
                        nw, nh = im2.size
                        data = encode(im2, im.format, icc, PHOTO_QUALITY if big else 92)
            except Exception as e:
                warn(p, f'写真を開けなかったので、縮めたり位置情報を外したりしていません（{type(e).__name__}: {e}）。')
                continue
            if big and not (gps or turn) and len(data) >= size:
                warn(p, f'写真が {size / 1e6:.1f}MB あり、自動では小さくできませんでした。JPEG で書き出し直すと軽くなります。')
                continue
            if APPLY:
                with open(p, 'wb') as fh:
                    fh.write(data)
            if big:
                what = did('大きい写真なので縮めました', '大きい写真なので縮めます') + f'（{w}×{h}・{size / 1e6:.1f}MB → {nw}×{nh}・{len(data) / 1e6:.2f}MB）。撮影情報も外し' + did('ました。', 'ます。')
            elif gps:
                what = '撮った場所（位置情報）などの撮影情報が入って' + did('いたので、外しました', 'いるので、外します') + ('（向きの情報どおりに回しました）。' if turn else '（画質はそのまま）。')
            else:
                what = '向きの情報どおりに、写真そのものを回し' + did('ました。', 'ます。')
            note(p, what)


def article_issue(s):
    """お知らせとして載せられない理由（無ければ None）と、読めた日付"""
    sc = re.sub(r'<!--(?!\s*/?\s*自動\s*[:：]).*?-->', '', s, flags=re.S)   # コメントにして隠した所は見ない
    d, t = DATE_RX.search(sc), TITLE_RX.search(sc)
    if not d:
        return '日付が読めません（2026.11.20 の形で書きます）。', None
    try:
        date = datetime.date(*(int(x) for x in d.groups()))
    except ValueError:
        return f'日付 {".".join(d.groups())} は、ありえない日付です。', None
    if date > datetime.date.today() + FUTURE:
        return f'日付 {date:%Y.%m.%d} が1年以上先になっています。', None
    if not t or not plain(t.group(1)):
        return '題名が読めません。', date
    mm = find_main(sc)
    if not mm:
        return '<main> と </main> が1組になっていません。', date
    left = [w for w in TEMPLATE_WORDS if w in sc[mm[0].end():mm[1].start()]]
    if left:
        return f'ひな形の見本（「{left[0]}」など）が残っています。', date
    return None, date


def body_key(s):
    """写しただけの記事を見分けるための本文（自動で作る所と、空白の違いは見ない）"""
    mm = find_main(s)
    t = s[mm[0].end():mm[1].start()] if mm else s
    return re.sub(r'\s+', ' ', re.sub(r'<!-- 自動:(\S+?)(?: [^>]*?)? -->.*?<!-- /自動:\1 -->', '', t, flags=re.S)).strip()


def blank_template(s):
    """記事を書き込んで保存されたひな形を、元の見本に戻した中身。記事の部分が見つからなければ None"""
    m = re.search(r'(<article\b[^>]*\bclass\s*=\s*["\']?doc\b[^>]*>[ \t]*\n?)(.*?)([ \t]*<!--\s*自動\s*[:：]\s*前後の記事)', s, re.S | re.I)
    return s[:m.end(1)] + TEMPLATE_BODY + s[m.start(3):] if m else None


def rename_news(names):
    """お知らせの形なのに名前が決まりに合わないページ（「- コピー」「.html.html」、大文字・空白・日本語、.htm、news20261203 など）と、
    記事を書き込んで保存したひな形を、記事の日付から news-年月日.html（同じ日の2本目からは b、c…）に付け替える（ひな形は元に戻す）。
    書きかけ（見本の文が残っている、日付が読めないなど）と、ほかの記事を写しただけのものは付け替えず、直す所として出す。
    付け替えた後の名前の並びを返す"""
    global NOW
    taken, keys, out = {f.lower() for f in names}, None, list(names)   # Windows は大文字と小文字を区別しないので、小文字でそろえて比べる
    for f in names:
        if not re.search(r'\.html?$', f, re.I) or NEWS_NAME.fullmatch(f) or f in ('hinagata-page.html', '404.html'):
            continue
        NOW = f
        s = read(f)
        if s is None or not NEWS_FORM.search(masked(s)):
            continue
        template = f == TEMPLATE_NEWS
        if template and '年.月.日' in s and 'ここに題名を書きます' in s:   # ひな形のまま
            continue
        why, date = article_issue(s)
        if why:
            problem(f, (f'ひな形に記事が書き込まれていますが、' if template else 'お知らせの形のページですが、') + why + 'まだ載せていません。',
                    '直して保存し、Push すると、記事の日付から news-年月日.html の名前に付け替えて載せます' + ('（ひな形は元に戻します）。' if template else '。'))
            HELD.add(f)
            continue
        if keys is None:
            keys = {}
            for g in names:
                t = read(g) if NEWS_NAME.fullmatch(g) else None
                if t is not None:
                    keys.setdefault(body_key(t), g)
        same = keys.get(body_key(s))
        if same:
            problem(f, f'{same} と中身が同じです（写しただけのように見えます）。まだ載せていません。',
                    '新しい記事にするなら、日付・題名・本文を書き換えて保存し直してください。要らなければ、このファイルを消してください。')
            HELD.add(f)
            continue
        restored = blank_template(s) if template else None
        if template and restored is None:
            problem(f, 'ひな形に記事が書き込まれていますが、記事の部分が見つからないので、記事として載せられません。',
                    'ホームページ・ビルダーの［名前を付けて保存］で、news-20261203.html のような名前を付けて保存し直してください。' + ASK)
            HELD.add(f)
            continue
        taken.discard(f.lower())   # 大文字を小文字にするだけの付け替えなら、同じ名前を使える
        base = f'news-{date:%Y%m%d}'
        new = next(n for n in [f'{base}.html'] + [f'{base}{c}.html' for c in 'bcdefghijklmnopqrstuvwxyz'] + [f'{base}-{i}.html' for i in range(2, 1000)]
                   if n not in taken)
        taken.add(new)
        if template:
            taken.add(f.lower())
        if APPLY:
            os.rename(f, new)
            if template:
                open(f, 'w', encoding='utf-8', newline=NL).write(restored)
        else:
            ALIAS[new] = f
        TEXT[new] = s
        if template:
            TEXT[f] = restored
        else:
            TEXT.pop(f, None)
            out.remove(f)
        out.append(new)
        keys[body_key(s)] = new
        note(new, did(f'「{f}」を、記事の日付から {new} という名前に付け替えました' + ('（ひな形は元の見本に戻しました）' if template else '') + '。',
                      f'「{f}」を、記事の日付から {new} という名前に付け替えます' + ('（ひな形は元の見本に戻します）' if template else '') + '。'))
    NOW = ''
    LISTING.clear()
    return sorted(out)


def first_picture(f, seg):
    """記事の本文から、小さな画像の元にする写真を選ぶ。サイトの中の、小さすぎない最初の写真（見つからない写真は fix_pictures が知らせる）"""
    for m in IMG_SRC.finditer(seg):
        path = local_path(m)
        if not path or path.startswith('files/'):
            continue
        w = re.search(r'\bwidth\s*=\s*["\']?(\d+)', m.group(0), re.I)
        if w and int(w.group(1)) < 64:
            continue
        if not exists(path):
            continue
        try:
            with Image.open(path) as im:
                if min(im.size) < 100:   # 絵文字や小さな印は飛ばす
                    continue
        except Exception:
            warn(f, f'本文の写真 {path} を画像として開けません。')
            continue
        return path
    return None


def read_news(pages):
    """news-〜.html を全部読んで、新しい順に並べる。戻り値は (記事の並び, 問題のあった記事の名前)"""
    global NOW
    out, bad = [], set()
    for f in pages:
        NOW = f
        if f.startswith(SKIP) or f in HELD or not LOOKS_NEWS.match(f):   # 名前の崩れたお知らせは、rename_news が付け替えたか、直す所として出してある
            continue
        if not NEWS_NAME.fullmatch(f):   # お知らせの形でないのに news で始まる名前（news_about.html など）
            problem(f, 'news で始まる名前は、お知らせの記事に使う名前です。',
                    'お知らせでないページなら名前を news 以外にしてください。お知らせなら、_お知らせを書く.bat か hinagata-news.html から作ってください。')
            bad.add(f)
            continue
        s = read(f)
        if s is None:
            bad.add(f)
            continue
        sc = re.sub(r'<!--(?!\s*/?\s*自動\s*[:：]).*?-->', '', s, flags=re.S)   # コメントにして隠した所は見ない
        d, t = DATE_RX.search(sc), TITLE_RX.search(sc)
        if not d and not t:
            problem(f, 'news- で始まる名前は、お知らせの記事に使う名前です。', 'お知らせでないページなら名前を news- 以外にし、お知らせなら hinagata-news.html を写して作ってください。')
            bad.add(f)
            continue
        if not d:
            problem(f, '日付が読めません。', '<p class="news__date">2026.11.20<span class="cards__cat">報告</span></p> のように、数字と点は半角で、年.月.日 の形で書いてください。')
            bad.add(f)
            continue
        if not t or not plain(t.group(1)):
            problem(f, '題名が読めません。', '<h2 class="news__title">題名</h2> の行を書いてください。')
            bad.add(f)
            continue
        try:
            date = datetime.date(*(int(x) for x in d.groups()))
        except ValueError:
            problem(f, f'日付 {".".join(d.groups())} は、ありえない日付です。', '月と日を確かめてください。')
            bad.add(f)
            continue
        if date > datetime.date.today() + FUTURE:
            problem(f, f'日付 {date:%Y.%m.%d} が1年以上先になっています。', '年の打ち間違いがないか確かめてください。')
            bad.add(f)
            continue
        mm = find_main(sc)
        if not mm:   # 本文の範囲が分からないと、見本の文を頭の説明文の中に見つけてしまい、違う原因を出すことになる
            problem(f, '<main> と </main> が1組になっていません（どちらかの行を消したか、2組以上あります）。',
                    'hinagata-news.html と見比べて、<main> の行と </main> の行を1つずつにしてください。本文は、この2行の間に書きます。')
            bad.add(f)
            continue
        main_text = sc[mm[0].end():mm[1].start()]   # 頭の説明文の行には古い文が残っていることがあるので、本文だけを見る
        left = [w for w in TEMPLATE_WORDS if w in main_text]
        if left:
            problem(f, f'ひな形の見本（「{left[0]}」など）が残っています。', '日付・題名・本文を書き換えてください。写真を使うときは src を自分の写真に、alt="写真の説明" を写真の説明に書き換え、使わないときは見本の写真の行を消してください。')
            bad.add(f)
            continue
        fm = re.fullmatch(r'news-(\d{4})(\d{2})(\d{2})(?:[a-z]|-\d+)?\.html', f)
        try:
            fdate = datetime.date(*map(int, fm.groups())) if fm else None
        except ValueError:
            fdate = None
        # _お知らせを書く.bat は作った日の名前を付けるので、前の日の出来事の記事では、名前の日付のほうが後になる
        if fdate and not date <= fdate <= date + FILE_DATE_LAG:
            warn(f, f'ファイル名の日付 {fdate:%Y.%m.%d} と本文の日付 {date:%Y.%m.%d} が違います。どちらかの打ち間違いではないか確かめてください。')
        pm = re.compile(r'</p\s*>', re.I).search(sc, d.end())
        cats = re.findall(r'<span\b[^>]*\bclass\s*=\s*["\']?cards__cat\b[^>]*>(.*?)</span\s*>', sc[d.start():pm.start() if pm else d.end()], re.S | re.I)
        raw = join_lines(t.group(1).strip())
        if re.search('[⺀-⿟]', raw):
            warn(f, '題名に部首の字（⻄、⽀ など）が混ざっています。ふつうの字（西、支）に直すと、検索や関連の一覧で見つかりやすくなります。')
        end = sc.find('<p class="doc__src">', t.end())
        out.append({'file': f, 'key': f[5:-5], 'date': date, 'title': raw if '<' not in raw else text_of(raw),
                    'plain': plain(raw), 'cats': cats, 'first': first_picture(f, sc[t.end():end if end > 0 else len(sc)])})
    out.sort(key=lambda n: (n['date'], n['file'][:-5]), reverse=True)
    seen = {}
    for n in out:
        k = (n['date'], n['plain'])
        if k in seen:
            warn(n['file'], f'{seen[k]} と日付も題名も同じです。同じ記事が2つ載っていないか確かめてください。')
        seen.setdefault(k, n['file'])
    NOW = ''
    return out, bad


def cut(n, prefix, size):
    """記事の最初の写真から、決まった大きさの小さな画像を作って名前を返す。
    名前に、元の写真の中身と作り方から作った印（8文字）を入れるので、どちらかが変われば別の名前で作り直される。図の無い記事は None"""
    if not n['first']:
        return None
    k = (n['file'], prefix)
    if k not in THUMBS:
        name = None
        try:
            data = open(n['first'], 'rb').read()
            name = f'img/{prefix}{n["key"]}-{hashlib.md5(data + repr((size, THUMB_STYLE)).encode()).hexdigest()[:8]}.jpg'
            if not exists(name):
                im = Image.open(io.BytesIO(data))
                im.draft('RGB', (size[0] * 2, size[1] * 2))
                im = ImageOps.exif_transpose(im)
                if im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info):
                    im = im.convert('RGBA')
                    bg = Image.new('RGB', im.size, 'white')
                    bg.paste(im, mask=im.split()[3])
                    im = bg
                im = ImageOps.fit(im.convert('RGB'), size, centering=(0.5, 0.35))
                if APPLY:
                    im.save(name, 'JPEG', quality=THUMB_STYLE[1])
                    LISTING['img'].add(os.path.basename(name))
        except Exception as e:
            warn(n['file'], f'小さな画像を作れませんでした（{e}）。一覧には書類の印を出します。')
            name = None
        THUMBS[k] = name
    return THUMBS[k]


def meta(n):
    return n['date'].strftime('%Y.%m.%d') + ''.join(f'<span class="cards__cat">{x}</span>' for x in n['cats'])


def row(n):
    """お知らせの一覧の1行（左に小さな画像。図の無い記事は書類の印）"""
    pic = cut(n, 'ns-', (320, 180))
    img = (f'<img class="newslist__pic" src="{pic}" alt="" loading="lazy" width="160" height="90">' if pic
           else '<span class="newslist__pic newslist__pic--none"><i class="fa fa-file-text-o"></i></span>')
    return f'<li><a href="{n["file"]}">{img}<span class="newslist__meta">{meta(n)}</span><span class="newslist__ttl">{n["title"]}</span></a></li>\n'


def latest_html(news):
    out = ''
    for n in news[:6]:
        pic = cut(n, 'nt-', (800, 380)) or 'img/tile-alt-torch.jpg'
        out += (f'      <li><a href="{n["file"]}"><img src="{pic}" alt="" loading="lazy" decoding="async"><div class="cards__body"><p class="cards__meta">{meta(n)}</p>'
                f'<p class="cards__ttl">{n["title"]}</p></div></a></li>\n')
    return out.rstrip(NL)


def list_html(news):
    years = sorted({n['date'].year for n in news}, reverse=True)
    out = '<nav class="doc__toc" aria-label="年ごとの目次"><ul>' + ''.join(f'<li><a href="#y{y}">{y}年</a></li>' for y in years) + '</ul></nav>\n'
    for y in years:
        items = [n for n in news if n['date'].year == y]
        out += f'<h2 id="y{y}">{y}年<small>（{len(items)}件）</small></h2>\n<ul class="newslist">\n' + ''.join(row(n) for n in items) + '</ul>\n'
    return out.rstrip(NL)


def nav_html(news, name):
    k = next((i for i, n in enumerate(news) if n['file'] == name), None)
    if k is None:
        return '<p class="news__nav"><span></span><a href="news.html">一覧へ</a><span></span></p>'
    newer = f'<a href="{news[k - 1]["file"]}"><i class="fa fa-chevron-left"></i>新しい記事</a>' if k else '<span></span>'
    older = f'<a href="{news[k + 1]["file"]}">古い記事<i class="fa fa-chevron-right"></i></a>' if k + 1 < len(news) else '<span></span>'
    return f'<p class="news__nav">{newer}<a href="news.html">一覧へ</a>{older}</p>'


def related_html(news, spots, words):
    rx = word_rx(words)
    rel = [(h, t) for h, t in spots if rx.search(fold(t))]
    hit = [n for n in news if rx.search(fold(n['title']))]
    out = ''
    if rel:
        out += '<h2>関連するページ</h2>\n<ul class="newslist">\n' + ''.join(f'<li><a href="{h}"><span class="newslist__ttl">{html.escape(t, quote=False)}</span></a></li>\n' for h, t in rel) + '</ul>\n'
    out += f'<h2>関連するお知らせ<small>（題名から自動で集めたもの。{len(hit)}件）</small></h2>\n'
    if not hit:
        return out + '<p>関連するお知らせは、まだありません。</p>'
    out += '<ul class="newslist">\n' + ''.join(row(n) for n in hit[:15]) + '</ul>'
    if len(hit) > 15:
        out += '\n<p>新しい15件を表示しています。すべてのお知らせは<a href="news.html">一覧</a>から見られます。</p>'
    return out


def word_rx(words):
    """関連の言葉から、題名を探す式を作る。言葉は記号も含めてそのままの文字として探す。
    (? で始まる言葉だけは式として使う（theme-04 の「前後が英字でない AI」など。その中には | を書かない）"""
    return re.compile('|'.join(w if w.startswith('(?') else re.escape(w) for w in fold(words).split('|')))


def check_words(f, words, news):
    """研究テーマの「関連」の言葉が使えるか。だめなら問題として覚えて False"""
    if not words or any(not w for w in fold(words).split('|')):
        problem(f, '目印 <!-- 自動:関連 … --> の言葉が空です。', '「溶接|接合」のように、言葉を半角の | で区切って書いてください。')
        return False
    try:
        rx = word_rx(words)
    except re.error:
        problem(f, f'目印 <!-- 自動:関連 … --> の言葉「{words}」の、(? で始まる式が読めません。', '式を使わずに、言葉だけを | で区切って書いてください。')
        return False
    if len(news) >= 20 and sum(1 for n in news if rx.search(fold(n['title']))) >= 0.9 * len(news):
        problem(f, f'目印 <!-- 自動:関連 … --> の言葉「{words}」が、ほとんど全部のお知らせに当てはまります。', '言葉が短すぎないか、(? で始まる式が何にでも当てはまらないか確かめてください。')
        return False
    return True


# ---- ページ

def region(body, name, new):
    """<!-- 自動:name --> と <!-- /自動:name --> の間を new に差し替える。目印が無いページでは何もしない"""
    return re.sub(r'(<!-- 自動:' + name + r' -->)\n?.*?\n?([ \t]*<!-- /自動:' + name + ' -->)', lambda m: m.group(1) + NL + new + NL + m.group(2), body, flags=re.S)


def check_marks(f, body):
    """目印の書き方と、開く側・閉じる側の組と順番を確かめる。問題があれば覚えて False"""
    seq = SEQ_RX.findall(body)
    if len(LOOSE_RX.findall(body)) != len(seq):
        problem(f, '自動の目印の書き方が崩れている所があります。', '<!-- 自動:メニュー --> のように、空白と半角の「:」もそのまま書いてください（目印は消したり変えたりしない）。')
        return False
    for slash, name in seq:
        if name not in REGIONS:
            problem(f, f'知らない目印「{name}」があります。', f'使える目印は {"・".join(REGIONS)} です。')
            return False
    for i in range(0, len(seq), 2):
        if seq[i][0] or i + 1 >= len(seq) or seq[i + 1] != ('/', seq[i][1]):
            problem(f, '自動の目印の順番が崩れています。', '<!-- 自動:名前 --> の次の目印は、同じ名前の <!-- /自動:名前 --> にしてください（消してしまった目印を戻すか、重なった目印を1つにする）。')
            return False
    for name in REGIONS:
        n = sum(1 for slash, x in seq if x == name and not slash)
        if n > 1 and name != '関連':
            problem(f, f'目印「{name}」が {n} 組あります（1組だけにする）。', '重なった目印を1つにしてください。')
            return False
    return True


def keep_writing(f, body, name):
    """目印の間に、自動では作らない形の行があれば、消えることを知らせる"""
    for m in re.finditer(r'<!-- 自動:' + name + r'(?: [^>]*?)? -->\n?(.*?)\n?[ \t]*<!-- /自動:' + name + ' -->', body, re.S):
        for l in m.group(1).split(NL):
            if l.strip() and not AUTO_LINE.match(l):
                warn(f, f'自動の目印「{name}」の間に書いた文「{plain(l)[:40]}」は、{"作り直したので消えました" if APPLY else "作り直すと消えます"}。'
                        '残したい文は目印の外に書いてください（消える前の版は GitHub の履歴に残っています）。')
                break


def read_spots():
    """「関連するページ」の候補: メニューにあるページの題名、研究動画の下位ページの題名、ANCHORS のページの小見出し"""
    spots = [(it['file'], it['title']) for it in BAR + [i for _, its in GROUPS for i in its] if it['file'] not in NO_RELATED and not re.match(r'[A-Za-z][A-Za-z0-9+.-]*:', it['file'])]
    for f in sorted(x for x in os.listdir('.') if re.fullmatch(r'movies-[0-9a-z-]+\.html', x)):
        t = H1_RX.search(read(f) or '')
        if t:
            spots.append((f, plain(re.sub(r'<small\b.*?</small>', '', t.group(1), flags=re.S | re.I))))
    for f in ANCHORS:
        if exists(f):
            spots += [(f + '#' + i, plain(h)) for i, h in re.findall(r'<h3\b[^>]*\bid=["\']?(t\d+)["\']?[^>]*>(.*?)</h3\s*>', read(f) or '', re.S | re.I)]
    return spots


def describe(name, body):
    """検索や共有のときに出る説明文。本文の頭の100字ほど。本文が無いページと、人が中心のページは決まった文"""
    if name in PEOPLE:
        return DESCRIPTION
    body = re.sub(r'<!-- 自動:(\S+?)(?: [^>]*?)? -->.*?<!-- /自動:\1 -->', ' ', body, flags=re.S)   # 自動で作った一覧は説明文にしない
    art = re.search(r'<article class="doc[^"]*">(.*?)</article>', body, re.S)
    if art:
        t = re.sub(r'<nav class="doc__toc".*?</nav>|<summary>.*?</summary>|<p class="(?:doc__lead|news__date|news__nav|doc__src)">.*?</p>'
                   r'|<h2 class="news__title">.*?</h2>|<!--.*?-->', ' ', art.group(1), flags=re.S)
        t = plain(t)
        if len(t) >= 20:
            return t[:100] + ('…' if len(t) > 100 else '')
    return DESCRIPTION


def auto_head(name, title, body, by_file):
    """<head> の中の、自動で付ける行（説明文、共有したときの題名・画像、検索よけなど）"""
    n = by_file.get(name)
    desc = html.escape(describe(name, body), quote=True)
    pic = n['first'] if n and n['first'] else 'img/ogp.jpg'
    lines = []
    if name == '404.html':   # どの場所から開かれても部品を読めるように、サイトの場所を基準にする
        lines.append(f'<base href="{SITE_URL}">')
    lines += [f'<meta name="description" content="{desc}">',
              f'<meta property="og:title" content="{html.escape(html.unescape(title), quote=True)}">',
              f'<meta property="og:description" content="{desc}">',
              f'<meta property="og:type" content="{"article" if n else "website"}">',
              f'<meta property="og:url" content="{SITE_URL}{"" if name == "index.html" else name}">',
              f'<meta property="og:image" content="{SITE_URL}{html.escape(urllib.parse.quote(pic, safe="/"), quote=True)}">',   # 空白や日本語の名前の写真も、正しい URL にする
              f'<meta property="og:site_name" content="{SUFFIX.lstrip("｜")}">',
              '<meta name="twitter:card" content="summary_large_image">']
    if SEARCH and name != '404.html' and not name.startswith(SKIP):
        lines.append(f'<link rel="canonical" href="{SITE_URL}{"" if name == "index.html" else name}">')
    else:
        lines.append('<meta name="robots" content="noindex">')
    return ''.join(l + NL for l in lines)


def rebuild(name, s, ctx):
    """1ページを作り直して返す。<main> の中の人が書いた所と、そのページだけの読み込みは、そのまま残す。
    問題があれば覚えて None（そのページは前のまま）"""
    hm = re.search(r'<head\b[^>]*>(.*?)</head\s*>', s, re.S | re.I)
    if not hm:
        problem(name, '<head> … </head> が見つかりません。', 'ひな形（hinagata-page.html）を見て、<head> の行を戻してください。')
        return None
    mm = find_main(s)
    if not mm:
        problem(name, '<main> … </main> が見つからないか、2組以上あります。', '本文を <main> と </main> の間に1組だけ置いてください（コメントの中は数えません）。')
        return None
    body = re.sub(r'\n[ \t]*\Z', '', re.sub(r'\A[ \t]*\n', '', s[mm[0].end():mm[1].start()]))
    if not check_marks(name, body):
        return None
    for w in OPEN_RX.findall(body):
        if w[0] == '関連' and not check_words(name, words_of(w[1] or ''), ctx['news']):
            return None
    have = {x for _, x in SEQ_RX.findall(body)}
    if name not in ('index.html', '404.html') and not name.startswith(SKIP) and 'メニュー' not in have:
        warn(name, '左のメニューの目印 <!-- 自動:メニュー --> が無いので、このページのメニューは作り直されません。')
    if NEWS_NAME.fullmatch(name) and '前後の記事' not in have:
        warn(name, '目印 <!-- 自動:前後の記事 --> が無いので、記事の下の前後のリンクは作り直されません。')
    head = hm.group(1)
    tm = re.search(r'<title\b[^>]*>(.*?)</title\s*>', head, re.S | re.I)
    title = text_of(tm.group(1)) if tm else SUFFIX.lstrip('｜')
    head = re.sub(r'<title\b.*?</title\s*>', '', head, flags=re.S | re.I)
    head = re.sub(r'<(?:meta|link|base|script)\b[^>]*>', lambda m: ' '.join(m.group(0).split()), head, flags=re.I)   # 途中で改行したタグは1行に
    if HEAD_MARK in head:   # 印より下が、このページだけの行。上は枠の行なので捨てる（枠から外した行がページに残らないように）
        above, head = head.split(HEAD_MARK, 1)
        for l in above.split(NL):
            l = l.strip()
            if l and norm(l) not in ctx['frame_head'] and not DROP_HEAD.match(l) and not AUTO_RX.match(l):
                DROPPED.setdefault(l, []).append(name)
    extra = []
    for line in head.split(NL):
        l = line.strip()
        if not l or norm(l) in ctx['frame_head'] or DROP_HEAD.match(l) or AUTO_RX.match(l):
            continue
        if SEARCH and re.match(r'<link\b[^>]*\brel=["\']?canonical', l, re.I):   # 検索に出すときは、正本の場所をこのサイト自身にする
            continue
        if l in extra and re.match(r'<(?:link|meta|base)\b|<script\b[^>]*\bsrc\s*=', l, re.I):   # 同じ読み込みが2回あれば1つにする
            continue
        extra.append(l if l.startswith('<') else line.rstrip())   # <style> などの中身は字下げを残す
    # タブに出る題名は、ページの見出しから付ける（お知らせは記事の題名、ほかは大きな見出し）。見出しの無いページは今の題名のまま
    art = TITLE_RX.search(body) if name.startswith('news-') else None
    h1 = H1_RX.search(body)
    h1_text = text_of(re.sub(r'<small\b.*?</small>', '', h1.group(1), flags=re.S | re.I)) if h1 else ''
    if art and text_of(art.group(1)):
        title = html.escape(short(html.unescape(text_of(art.group(1))), 60), quote=False) + SUFFIX   # 文字に戻してから切る（&amp; の途中で切らない）
    elif h1_text:
        title = h1_text + SUFFIX
    for name_r in REGIONS:
        keep_writing(name, body, name_r)
    body = region(body, 'メニュー', '    ' + side_html(name))
    body = region(body, 'ページ一覧', ctx['top_list'])
    if ctx['top'] is not None:
        body = region(body, 'トップの写真', ctx['top'])
    if not ctx['frozen']:
        body = region(body, '新着', ctx['latest'])
        body = region(body, 'お知らせ一覧', ctx['list'])
        body = region(body, '前後の記事', nav_html(ctx['news'], name))
        body = re.sub(r'(<!-- 自動:関連 (.*?) -->)\n?.*?\n?([ \t]*<!-- /自動:関連 -->)',
                      lambda r: r.group(1) + NL + ctx['related'](words_of(r.group(2))) + NL + r.group(3), body, flags=re.S)
    vals = {'{{題名}}': title, '{{自動の行}}': auto_head(name, title, body, ctx['by_file']).rstrip(NL),
            '{{このページだけの行}}': ''.join(l + NL for l in extra), '{{帯}}': bar_html(name), '{{本文}}': body}
    out = re.sub(r'\{\{(?:題名|自動の行|このページだけの行|帯|本文)\}\}', lambda m: vals[m.group(0)], ctx['frame'])   # 1回で置き換える（題名に {{本文}} と書いてあっても広がらない）
    if name == '404.html':   # 404 は <base> でサイトの頭を基準にしているので、#honbun がトップへの移動になる。本文へ移動のリンクは外す
        out = re.sub(r'<a class="skip"[^\n]*\n', '', out, count=1)
    return out


def cell(x):
    """表の1つの欄に入れる形（タグは文字のまま見せ、| と改行で表が崩れないようにする）"""
    return html.escape(str(x), quote=False).replace('|', '&#124;').replace(NL, ' ')


def step_summary():
    """Actions の実行の画面の最初に、問題の一覧を表で出す"""
    path = os.environ.get('GITHUB_STEP_SUMMARY')
    if not path or not (PROBLEMS or WARNINGS or NOTES):
        return
    with open(path, 'a', encoding='utf-8') as fh:
        if NOTES:
            fh.write('### 自動で直したこと（直す必要はありません）\n\n| ファイル | 内容 |\n|---|---|\n')
            fh.writelines(f'| {cell(f)} | {cell(w)} |\n' for f, w in NOTES)
            fh.write('\n')
        if PROBLEMS:
            fh.write('### 直す必要のある所\n\n| ファイル | 何が起きたか | どう直すか |\n|---|---|---|\n')
            fh.writelines(f'| {cell(f)} | {cell(w)} | {cell(h)} |\n' for f, w, h in PROBLEMS)
        if WARNINGS:
            fh.write('\n### 注意（止めてはいない）\n\n| ファイル | 内容 |\n|---|---|\n')
            fh.writelines(f'| {cell(f)} | {cell(w)} |\n' for f, w in WARNINGS)


def main():
    global BAR, GROUPS, Image, ImageOps, NOW
    try:   # 枠とメニューが読めなければ、名前の付け替えや写真の縮小も含めて何も書かずに止める
        frame, frame_head = read_frame()
        BAR, GROUPS = read_menu()
        try:
            from PIL import Image, ImageOps
        except ImportError:
            raise Stop('Pillow（画像を扱う部品）が入っていません。pip install pillow で入れてから、もう一度流してください。')
    except Stop as e:
        print('止めました（何も書き換えていません）: ' + str(e))
        if IN_ACTIONS:
            print('::error::' + str(e))
        PROBLEMS.append(('_frame', str(e), ''))
        step_summary()
        sys.exit(1)

    names = rename_news(sorted(f for f in os.listdir('.') if os.path.isfile(f)))   # 名前の崩れたお知らせを、記事の日付の名前に付け替える
    tidy_photos()                                                                   # 大きい写真を縮め、位置情報を外す（小さな画像を作る前に）
    for f in names:
        if re.search(r'\.html?$', f, re.I) and not f.endswith('.html') and f not in HELD:
            problem(f, '拡張子が小文字の .html ではありません。', 'ファイル名の最後を .html にしてください。')
    pages = [f for f in names if f.endswith('.html') and not re.fullmatch(r'(?:google[0-9a-f]+|yandex_[0-9a-f]+)\.html', f)]
    for f in pages:
        if re.search(r'[^A-Za-z0-9._-]', f) and not LOOKS_NEWS.match(f) and f not in HELD:
            problem(f, 'ファイル名に空白や日本語などがあります。', '半角の英数字とハイフンだけの名前に付け直してください（リンクの書き方も合わせて直す）。')
    for f in pages:   # 本文の写真の場所を確かめ、直せる所は直す（お知らせの小さな画像の元を選ぶ前に）
        NOW = f
        s = read(f)
        if s is not None:
            TEXT[f] = fix_pictures(f, s)
    NOW = ''

    news, bad = read_news(pages)
    by_file = {n['file']: n for n in news}
    frozen = bool(bad)
    spots = read_spots()
    related_cache = {}
    try:
        top = read_top()
    except Exception as e:   # 思わぬエラーでも全体は止めず、トップの写真の帯だけ前のままにする
        problem(TOP_FILE, f'読んでいる途中で止まりました（{type(e).__name__}: {e}）。', 'top.txt で直した行と、そこに書いた写真や動画を確かめてください。' + ASK)
        top = None
    ctx = {'frame': frame, 'frame_head': frame_head, 'news': news, 'by_file': by_file, 'frozen': frozen,
           'top_list': '      ' + top_list_html(), 'top': top,
           'latest': '' if frozen else latest_html(news), 'list': '' if frozen else list_html(news),
           'related': lambda w: related_cache.setdefault(w, related_html(news, spots, w))}
    pending, final = {}, {}
    for f in pages:
        NOW = f
        raw = open(disk(f), 'rb').read()
        s = read(f)
        if s is None:
            final[f] = raw.decode('utf-8', 'replace')   # 前のままのページが使う小さな画像を消さないように覚えておく
            continue
        final[f] = s
        if f in bad or f in HELD:
            continue
        if not find_main(s) and 'class="hd"' not in s:
            warn(f, '共通の枠を使っていないページなので、作り直しません。')
            continue
        try:
            new = rebuild(f, s, ctx)
        except Exception as e:
            problem(f, f'作り直しの途中で止まりました（{type(e).__name__}: {e}）。', 'このページの書き方が崩れている所がないか確かめ、' + ASK)
            new = None
        if new is not None:
            final[f] = new
            if new.encode('utf-8') != raw:   # 改行コードや BOM だけが違うファイルも、そろえて書き直す
                pending[f] = new
    for l, fs in DROPPED.items():   # 枠から外した行なら全ページに出るので、行ごとに1回だけ知らせる
        warn(fs[0], f'<head> の「{l[:60]}」は {HEAD_MARK} より上にあったので消しました（{len(fs)} ページ）。'
                    '枠から外した行ならそのままでよく、このページだけで使う行なら印より下に書いてください。')
    if APPLY:   # 書き込みは全部のページを作り終えてから、まとめて行う
        for f, new in pending.items():
            NOW = f
            open(f, 'w', encoding='utf-8', newline=NL).write(new)
    NOW = ''

    # 使われなくなった小さな画像を消す（どのページからも参照されていない ns-・nt- の画像だけ。お知らせに問題があるあいだは消さない）
    removed = []
    if APPLY and not frozen:
        used = set()
        for text in final.values():
            used |= set(re.findall(r'img/(n[st]-[^"\'\s>]+\.jpg)', text))
        for b in sorted(os.listdir('img')):
            if THUMB_NAME.fullmatch(b) and b not in used:
                os.remove(os.path.join('img', b))
                removed.append(b)

    if SEARCH:   # 検索に出すときだけ、検索エンジン向けのページ一覧（サイトマップ）を作る
        ok = [f for f in pages if f != '404.html' and not f.startswith(SKIP) and not re.search(r'[^A-Za-z0-9._-]', f)]
        urls = [SITE_URL + ('' if f == 'index.html' else urllib.parse.quote(f)) for f in ok]
        xml = '<?xml version="1.0" encoding="UTF-8"?>' + NL + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + NL
        xml += ''.join(f'  <url><loc>{u}</loc></url>' + NL for u in urls) + '</urlset>' + NL
        if APPLY:
            open('sitemap.xml', 'w', encoding='utf-8', newline=NL).write(xml)
        print(f'サイトマップ {len(urls)} 件')

    print(f'ページ {len(pages)} / お知らせ {len(news)} 本 / {"書き直した" if APPLY else "書き直す必要がある"}ページ {len(pending)}'
          + (f' / 消した小さな画像 {len(removed)}' if removed else ''))
    if pending:
        print('  ', ', '.join(list(pending)[:12]) + (' ほか' if len(pending) > 12 else ''))
    if pending and not APPLY:
        print('実際に書き込むには: python build.py --apply')
    if NOTES:
        print(f'自動で{did("直した", "直す")}所 {len(NOTES)} か所（名前の付け替え、写真の縮小・位置情報、写真の場所など。上の「直した」「直す」の行）')
    step_summary()
    if PROBLEMS:
        print(f'\n直す必要のある所が {len(PROBLEMS)} か所あります。'
              + ('問題のあるページは前のままにしました。' if any((f, w) not in NO_PICTURE for f, w, _ in PROBLEMS) else '')
              + (('本文の写真が見つからないだけのページは、作り直しました（お知らせは一覧にも載せました。その写真は出ません）。' if APPLY else
                  '本文の写真が見つからないだけのページは、--apply のときは作り直します（お知らせは一覧にも載せます。その写真は出ません）。') if NO_PICTURE and not frozen else '')
              + ('お知らせに問題があるので、お知らせの一覧・トップの新着・前後の記事・関連も前のままです。' if frozen else ''))
        for f, what, how in PROBLEMS:
            print(f'  - {f}: {what} {how}')
        sys.exit(2)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:   # 思わぬエラー。Python のエラーの表示だけで終わらせず、直し方の表に、読んでいたファイルと連絡先を出す
        what = f'思わぬエラーで止まりました（{type(e).__name__}: {e}）。' + (f'{NOW} を読んでいるときです。' if NOW else '')
        print('\n' + what + 'サイトへの反映はしていません。')
        traceback.print_exc()
        if IN_ACTIONS:
            print(f'::error file={NOW}::{what}' if NOW else '::error::' + what)
        PROBLEMS.append((NOW or 'build.py', what, 'このファイルの書き方が崩れている所がないか確かめてください。' + ASK if NOW else ASK))
        step_summary()
        sys.exit(1)
