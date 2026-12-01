"""トップの「メニューの左」の写真の後ろに敷く背景（img/〜-bg.jpg）を作る。
背景は、写真とまったく同じ絵（同じ鮮明さ・同じ色）を左に置き、その外側へ絵をのばしたもの。
縦から 20° の斜めの線を境に、線から離れるほど少しずつぼかし、帯の紺に寄せる。
サイトでは、写真は右端に届く前に、同じ斜めでこの背景に入れ替わる。線の手前では写真と背景が同じ絵なので、
入れ替わりも写真の右端も見えず、ぼかしは斜めの線からだけ始まる。
決まり事（css/style.css の .hero__slide.is-collage が、この決まり事で背景を写真にぴったり重ねる）:
  背景の縦横は写真の 1.5 倍。写真は背景の左の端から、上から 1/6 の所に、背景の幅の 2/3 の大きさで置く。
python -X utf8 背景を作る.py <写真> [<写真> ...] [--line 40]          … 〜.jpg の横に 〜-bg.jpg を書く
python -X utf8 背景を作る.py <静止画> --out <背景の名前> [--line 40]  … 動画は、最初のコマと同じ静止画から作り、名前を「動画の名前-bg.jpg」にする
--line は、斜めの線が写真の右端を通る高さ（写真の上の端から何%）。右端の近くに人の顔があるときは、その顔の下の端の高さにする
（それより上では、線は写真の外にあるので、顔はぼけない）。書かなければ、今ある写真は下の LINES の値、ほかは 0（右上の角を通る）。
要るもの: Python の numpy と Pillow。"""
import math, os, sys
import numpy as np
from PIL import Image, ImageFilter

LINES = {'top-03': 40, 'top-11': 20, 'top-08': 18, 'top-07': 24}   # 今ある写真の --line（右端の近くに顔や文字があるもの）
LINE = 0
WB = 1232           # 背景の中の写真の幅（画面の拡大が 125% でも、写真と同じ鮮明さに見える大きさ）
REF = 986           # 写真が帯の上で描かれる幅の目安。下の長さは、この幅のときの画面の px
ANGLE = 20          # 斜めの線の傾き（縦から。右のメニューのガラスのぼかしと同じ）
STRIP = 26          # 写真の右の外側は、縁のこの幅だけを鏡のように折り返してのばす（顔が写り込まないよう、狭くする）
R_MAX, D_BLUR = 44, 170    # ぼかしの強さの最大と、最大になるまでの線からの距離
DARK, D_DARK = .5, 380     # 紺を混ぜる割合の最大と、最大になるまでの線からの距離
NAVY = np.array([7, 22, 54], np.float32)   # 帯の地の色（.hero__slides の紺）に寄せる


def s3(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def s5(t):
    """0〜1 をなめらかに（始まりと終わりの傾きが0。段に見えない）"""
    t = np.clip(t, 0, 1)
    return t * t * t * (t * (6 * t - 15) + 10)


def css_filter(a):
    """サイトの写真にかかっている filter: saturate(.95) brightness(1.04) と同じ計算（背景にはかからないので、ここでかける）"""
    s = .95
    m = np.array([[.213 + .787 * s, .715 - .715 * s, .072 - .072 * s],
                  [.213 - .213 * s, .715 + .285 * s, .072 - .072 * s],
                  [.213 - .213 * s, .715 - .715 * s, .072 + .928 * s]], np.float32)
    return np.clip(np.clip(a @ m.T, 0, 255) * 1.04, 0, 255)


def fold(i, n, s):
    """写真の外の位置を、縁から s の幅の中で行ったり来たりする位置に直す"""
    def tri(t):
        t = t % (2 * s)
        return np.where(t > s, 2 * s - t, t)
    return np.where(i >= n, n - 1 - tri(i - (n - 1)), np.where(i < 0, tri(-i), i))


def make(src, out, line=None):
    if line is None:
        line = LINES.get(os.path.basename(out).replace('-bg.jpg', ''), LINE)
    im = Image.open(src).convert('RGB')
    w, h = im.size
    Hp = 4 * round(WB * h / w / 4)          # 4で割り切れる高さにして、写真の置き場所を決まり事とちょうど同じにする（1画素のずれも、二重に見える）
    W, H, oy = WB * 3 // 2, Hp * 3 // 2, Hp // 4
    k = WB / REF
    P = css_filter(np.asarray(im.resize((WB, Hp), Image.LANCZOS), np.float32))
    s = round(STRIP * k)
    m = math.ceil(3 * WB / w) + 1           # 元の写真の端の2〜3画素には、細い白い線が入っていることがあるので、使わない
    edge = round(8 * k)                     # 上下の外側（「全体」の写真だけで見える）は、縁の近くの色をならして、そのままのばす（折り返すと横のしまが出る）
    Q = np.concatenate([np.repeat(P[m:m + edge].mean(0, keepdims=True), oy + m, 0), P[m:Hp - m],
                        np.repeat(P[Hp - m - edge:Hp - m].mean(0, keepdims=True), H - oy - Hp + m, 0)])
    x = np.arange(W)
    cols = fold(x, WB - m, s)
    up = .6 * 60 * k * (1 - np.exp(-np.maximum(0, x - (WB - m - 1)) / (60 * k)))   # 折り返した絵は、右へ行くほど少しずつ上へずらす（左右対称の模様に見えないように）
    r = np.minimum(np.arange(H)[:, None] + up[None, :], H - 1)
    r0 = np.floor(r).astype(int)
    fr = (r - r0)[..., None].astype(np.float32)
    E = Q[r0, cols[None, :]] * (1 - fr) + Q[np.minimum(r0 + 1, H - 1), cols[None, :]] * fr
    # 斜めの線からの距離（線より左は 0）と、写真の上下の外側の距離（横に長い「全体」の写真では、ここも見える）
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    yp = yy - oy
    T = math.tan(math.radians(ANGLE))
    dd = (xx + yp * T - (WB - 1 + line / 100 * Hp * T)) * math.cos(math.radians(ANGLE))
    dy = np.maximum(0, np.maximum(-yp, yp - (Hp - 1)))
    inner = 24 * k if w / h >= 2.4 else 0   # 「全体」の写真は、サイトで写真の上下の端が 24px かけて消えるので、背景はその内側からぼかし始める（横の線を出さない）
    dyb = np.maximum(0, np.maximum(inner - yp, yp - (Hp - 1 - inner)))
    dd = np.maximum(0, dd)
    d = np.hypot(dd, dy) / k
    sig = R_MAX * k * s3(np.hypot(dd, 2.2 * dyb) / k / D_BLUR)
    if w / h < 2.4:   # 左の方は、いつも写真の下で見えない。ファイルを軽くするためにぼかしておく（「全体」の写真は上下が見えるので、ぼかさない）
        sig = np.maximum(sig, 6 * k * (1 - s3((xx / WB - .42) / .12)))
    levels = np.concatenate([[0], np.geomspace(.6, R_MAX * k, 15)])
    base = Image.fromarray(np.clip(E + .5, 0, 255).astype(np.uint8))
    stack = [np.asarray(base)] + [np.asarray(base.filter(ImageFilter.GaussianBlur(v))) for v in levels[1:]]
    f = np.interp(sig, levels, np.arange(len(levels)))
    n = np.minimum(np.floor(f).astype(int), len(levels) - 2)
    t = (f - n)[..., None]
    res = np.zeros((H, W, 3), np.float32)
    for j in range(len(levels) - 1):   # 段の間を混ぜる（1段ずつ）
        m = n == j
        res[m] = stack[j][m] * (1 - t[m]) + stack[j + 1][m] * t[m]
    a = (DARK * s5(d / D_DARK))[..., None]
    res = res * (1 - a) + NAVY * a
    res += np.random.default_rng(1).uniform(-.5, .5, res.shape) * (sig > 1)[..., None]   # ぼけた所に段（バンディング）が出ないよう、ごく小さなゆらぎを足す
    Image.fromarray(np.clip(res + .5, 0, 255).astype(np.uint8)).save(out, 'JPEG', quality=84, progressive=True, optimize=True)
    print(out, (W, H), '写真', (WB, Hp), '線は右端の', line, '% の高さ', os.path.getsize(out) // 1024, 'KB')


if __name__ == '__main__':   # 組み直し.py からも make を使う
    args, opt = sys.argv[1:], {}
    for key in ('--out', '--line'):
        if key in args:
            i = args.index(key)
            opt[key] = args[i + 1]
            del args[i:i + 2]
    line = float(opt['--line']) if '--line' in opt else None
    if '--out' in opt:
        make(args[0], opt['--out'], line)
    else:
        for p in args:
            make(p, os.path.splitext(p)[0] + '-bg.jpg', line)
