# Builds learn/lessons.json: the KIM CHỈ VÀNG lessons, each with an animated
# chart "video" (candles + captions + drawings), a checklist and a "guess the
# trade" quiz. Candles are synthetic, built to show each pattern clearly.
#
#   python learn/build_lessons.py
#
# Edit the texts below (or lessons.json directly) and re-run.
import hashlib
import json
import math
import os
import random

GOLD = 3650.0


class Chart:
    """Builds a candle series step by step and remembers named points."""

    def __init__(self, seed, start=GOLD, frame='M5', warmup=0, warm_drift=0.0, warm_noise=1.4):
        self.rng = random.Random(seed)
        self.frame = frame
        self.c = []  # [o, h, l, c]
        self.marks = {}
        self.volmul = {}  # candle index -> volume multiplier
        self.last = start
        if warmup:
            self.walk(warmup, warm_drift, warm_noise)
        self.warmup = len(self.c)

    def candle(self, o, c, up=None, dn=None):
        up = abs(self.rng.gauss(0, 0.7)) if up is None else up
        dn = abs(self.rng.gauss(0, 0.7)) if dn is None else dn
        h = max(o, c) + up
        l = min(o, c) - dn
        self.c.append([round(o, 2), round(h, 2), round(l, 2), round(c, 2)])
        self.last = c
        return len(self.c) - 1

    def walk(self, n, drift, noise=1.6, wick=0.7):
        for _ in range(n):
            o = self.last + self.rng.gauss(0, 0.15)
            c = o + drift + self.rng.gauss(0, noise)
            self.candle(o, c, abs(self.rng.gauss(0, wick)), abs(self.rng.gauss(0, wick)))
        return len(self.c) - 1

    def to(self, n, target, noise=1.2, wick=0.7):
        """n candles drifting to `target`."""
        drift = (target - self.last) / n
        for k in range(n):
            o = self.last + self.rng.gauss(0, 0.15)
            remaining = n - k
            c = o + (target - o) / remaining + self.rng.gauss(0, noise if remaining > 1 else 0.2)
            self.candle(o, c, abs(self.rng.gauss(0, wick)), abs(self.rng.gauss(0, wick)))
        return len(self.c) - 1

    def i(self):
        return len(self.c) - 1

    def vol(self, i, mult):
        """Make candle i's volume `mult` times its normal level."""
        self.volmul[i] = mult
        return i


    def hi(self, a, b):
        idx = max(range(a, b + 1), key=lambda k: self.c[k][1])
        return idx, self.c[idx][1]

    def lo(self, a, b):
        idx = min(range(a, b + 1), key=lambda k: self.c[k][2])
        return idx, self.c[idx][2]


def make_volume(candles, volmul=None, seed=0):
    """Tick-volume style bars: bigger candles trade more, plus noise."""
    volmul = volmul or {}
    ranges = sorted(h - l for _, h, l, _ in candles) or [1]
    med = ranges[len(ranges) // 2] or 1
    rng = random.Random(seed or len(candles))
    out = []
    for i, (o, h, l, c) in enumerate(candles):
        v = 900 * (0.45 + 0.75 * (h - l) / med) * rng.uniform(0.8, 1.2)
        v *= volmul.get(i, volmul.get(str(i), 1))
        out.append(int(v))
    return out


def ema(values, period):
    k = 2 / (period + 1)
    out = []
    prev = None
    for v in values:
        prev = v if prev is None else v * k + prev * (1 - k)
        out.append(prev)
    return out


def video(ch, steps, emas=None, start='2026-12-01T08:00', note=''):
    return {
        'frame': ch.frame,
        'start': start,
        'candles': ch.c,
        'warmup': ch.warmup,
        'ema': emas or [],
        'volume': make_volume(ch.c, ch.volmul),
        'steps': steps,
        'note': note,
    }


def step(at, text, *marks, hold=None):
    s = {'at': at, 'text': text, 'marks': list(marks)}
    if hold:
        s['hold'] = hold
    return s


def hline(price, label='', color='#f0b90b', start=None, end=None, dash=True):
    m = {'type': 'hline', 'price': round(price, 2), 'label': label, 'color': color, 'dash': dash}
    if start is not None:
        m['start'] = start
    if end is not None:
        m['end'] = end
    return m


def zone(top, bottom, start, end=None, label='', color='#26a69a'):
    m = {'type': 'zone', 'top': round(top, 2), 'bottom': round(bottom, 2), 'start': start, 'label': label, 'color': color}
    if end is not None:
        m['end'] = end
    return m


def dot(i, price, label='', color='#f0b90b', pos='above'):
    return {'type': 'dot', 'i': i, 'price': round(price, 2), 'label': label, 'color': color, 'pos': pos}


def arrow(i, price, direction, label='', color=None):
    color = color or ('#26a69a' if direction == 'up' else '#ef5350')
    return {'type': 'arrow', 'i': i, 'price': round(price, 2), 'dir': direction, 'label': label, 'color': color}


def box(a, b, label='', color='#f0b90b'):
    return {'type': 'box', 'from': a, 'to': b, 'label': label, 'color': color}


def vbar(i, label='', color='#f0b90b'):
    """Highlight candle i's volume bar."""
    return {'type': 'vol', 'i': i, 'label': label, 'color': color}


def line(points, label='', color='#b2b5be'):
    return {'type': 'line', 'points': [[p[0], round(p[1], 2)] for p in points], 'label': label, 'color': color}


GREEN = '#26a69a'
RED = '#ef5350'
GOLDC = '#f0b90b'
BLUE = '#2962ff'


# ---------------------------------------------------------------------------
# Lesson 1: market structure
def lesson_structure():
    ch = Chart(11, warmup=6)
    a = ch.i()
    ch.to(7, GOLD + 12)
    h1 = ch.hi(a, ch.i())
    b = ch.i()
    ch.to(4, GOLD + 5)
    l1 = ch.lo(b, ch.i())
    c = ch.i()
    ch.to(7, GOLD + 21)
    h2 = ch.hi(c, ch.i())
    d = ch.i()
    ch.to(4, GOLD + 13)
    l2 = ch.lo(d, ch.i())
    e = ch.i()
    ch.to(6, GOLD + 27)
    h3 = ch.hi(e, ch.i())
    f = ch.i()
    ch.to(5, GOLD + 19)
    g = ch.i()
    ch.to(3, GOLD + 24)  # lower high
    lh = ch.hi(g, ch.i())
    k = ch.i()
    ch.to(5, l2[1] - 5)
    brk = ch.i()
    ch.to(4, l2[1] - 9)
    steps = [
        step(a, 'Cấu trúc thị trường là bộ khung của mọi phương pháp. Ta chỉ cần đọc các đỉnh và đáy.'),
        step(h1[0] + 1, 'Giá tạo một đỉnh đầu tiên.', dot(*h1, 'Đỉnh', GOLDC)),
        step(l1[0] + 1, 'Hồi về tạo đáy, rồi đi tiếp.', dot(*l1, 'Đáy', GOLDC, 'below')),
        step(h2[0] + 1, 'Đỉnh sau CAO hơn đỉnh trước: Higher High (HH).', dot(*h2, 'HH', GREEN)),
        step(l2[0] + 1, 'Đáy sau CAO hơn đáy trước: Higher Low (HL). Đỉnh cao dần, đáy cao dần là XU HƯỚNG TĂNG.', dot(*l2, 'HL', GREEN, 'below')),
        step(h3[0] + 1, 'Thêm một HH nữa. Trong xu hướng tăng, ưu tiên tìm lệnh Mua ở các nhịp hồi về HL.', dot(*h3, 'HH', GREEN)),
        step(lh[0] + 1, 'Lần này giá không vượt được đỉnh cũ: đỉnh thấp hơn (Lower High). Đây là dấu hiệu lực mua yếu đi.', dot(*lh, 'LH', RED)),
        step(brk, 'Giá ĐÓNG CỬA dưới đáy HL gần nhất: cấu trúc tăng bị phá. Ngừng mua, chờ cấu trúc giảm xác nhận.',
             hline(l2[1], 'HL bị phá', RED, start=l2[0]), arrow(brk, ch.c[brk][2], 'down', 'Phá cấu trúc')),
        step(ch.i(), 'Ghi nhớ: chỉ tính phá cấu trúc khi nến ĐÓNG CỬA qua mức, không tính râu nến chọc qua rồi rút về.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-01T08:00')

    q = Chart(12, warmup=6)
    s = q.i()
    q.to(6, GOLD + 10)
    p = q.i()
    q.to(4, GOLD + 4)
    hl = q.lo(p, q.i())
    q.to(6, GOLD + 18)
    p2 = q.i()
    q.to(4, GOLD + 11)
    stop = q.i()
    q.candle(q.last, q.last + 4.2, 0.6, 1.4)
    q.to(5, GOLD + 26)
    quiz = {
        'frame': 'M5', 'start': '2026-12-02T09:00', 'candles': q.c, 'warmup': q.warmup, 'ema': [],
        'stopAt': stop,
        'question': 'Đỉnh cao dần, đáy cao dần, giá đang hồi về gần đáy cũ và chưa phá. Bạn làm gì?',
        'answer': 'buy',
        'explain': 'Cấu trúc tăng còn nguyên (đáy mới vẫn cao hơn đáy trước). Nhịp hồi về HL là chỗ ưu tiên canh Mua, dừng lỗ dưới đáy HL.',
        'marks': [dot(*hl, 'HL', GREEN, 'below')],
    }
    return {
        'id': 'cau-truc', 'title': 'Cấu trúc thị trường', 'subtitle': 'Đỉnh, đáy và phá cấu trúc', 'frames': 'M5-H1', 'minutes': 6,
        'summary': [
            'Xu hướng tăng: đỉnh sau cao hơn đỉnh trước, đáy sau cao hơn đáy trước (HH, HL).',
            'Xu hướng giảm: đỉnh thấp dần, đáy thấp dần (LH, LL).',
            'Phá cấu trúc chỉ tính khi nến ĐÓNG CỬA qua đáy/đỉnh then chốt.',
        ],
        'sections': [
            {'heading': 'Vì sao học cấu trúc trước?', 'body': [
                'Mọi tín hiệu nến, vùng giá hay chỉ báo đều cho kết quả tốt hơn khi đi CÙNG chiều cấu trúc. Một mẫu nến Mua đẹp nằm giữa xu hướng giảm thường chỉ là nhịp hồi.',
                'Trên KIM CHỈ VÀNG, bảng Xu hướng (H4 · H1 · M15) đọc cấu trúc này tự động: khi giá đóng cửa phá đỉnh/đáy then chốt thì xu hướng đổi chiều.']},
            {'heading': 'Cách đánh dấu đỉnh, đáy', 'body': [
                'Đỉnh là điểm cao nhất trước khi giá quay xuống một nhịp rõ ràng; đáy là điểm thấp nhất trước khi giá bật lên. Bỏ qua các dao động quá nhỏ vài giá.',
                'Đáy then chốt (HL gần nhất trong xu hướng tăng) là mức quan trọng nhất: giá còn trên nó thì xu hướng tăng còn hiệu lực.']},
        ],
        'checklist': [
            'Xác định được 2 đỉnh và 2 đáy gần nhất trên khung đang xem',
            'Gọi tên được xu hướng: tăng (HH-HL), giảm (LH-LL) hay đi ngang',
            'Đánh dấu đáy/đỉnh then chốt sẽ làm gãy xu hướng',
            'Chỉ coi là phá cấu trúc khi nến đóng cửa qua mức đó',
            'Đối chiếu với bảng Xu hướng trên chart',
        ],
        'mistakes': ['Coi râu nến chọc qua đáy là phá cấu trúc.', 'Đánh dấu quá nhiều đỉnh đáy nhỏ, nhìn đâu cũng thấy đảo chiều.'],
        'video': vid, 'quiz': quiz,
    }


# ---------------------------------------------------------------------------
# Lesson 2: multi-timeframe trend
def lesson_mtf():
    ch = Chart(21, frame='M15', warmup=8, warm_drift=0.6)
    a = ch.i()
    ch.to(10, GOLD + 25)
    top = ch.hi(a, ch.i())
    b = ch.i()
    ch.to(3, GOLD + 21)
    lh1 = ch.i()
    ch.to(2, GOLD + 23)
    lhp = ch.hi(lh1 - 1, ch.i())
    ch.to(4, GOLD + 14)
    low = ch.lo(b, ch.i())
    c = ch.i()
    ch.to(2, GOLD + 19)
    ch.candle(ch.last, lhp[1] + 2.5, 0.5, 0.4)
    brk = ch.i()
    ch.to(7, GOLD + 33)
    steps = [
        step(a, 'Đây là khung M15. Khung lớn H1 và H4 đang TĂNG (xem bảng Xu hướng).', hold=4),
        step(top[0] + 1, 'Giá chạy theo xu hướng lớn và tạo đỉnh.', dot(*top, 'Đỉnh', GOLDC)),
        step(low[0], 'M15 hồi xuống, tạo đỉnh thấp dần: khung nhỏ tạm thời GIẢM, ngược khung lớn.',
             dot(*lhp, 'Đỉnh hồi', RED), line([(top[0], top[1]), (lhp[0], lhp[1])], 'M15 giảm', RED)),
        step(low[0] + 1, 'Không bán theo M15 lúc này: đây chỉ là nhịp hồi trong xu hướng tăng H1.', dot(*low, 'Đáy hồi', GREEN, 'below')),
        step(brk, 'M15 đóng cửa vượt đỉnh hồi: khung nhỏ quay lại TĂNG, đồng pha với H1 và H4. Đây là lúc canh Mua.',
             hline(lhp[1], 'Đỉnh hồi bị phá', GREEN, start=lhp[0]), arrow(brk, ch.c[brk][2], 'up', 'Đồng pha')),
        step(ch.i(), 'Quy tắc: khung lớn cho HƯỚNG, khung nhỏ cho ĐIỂM VÀO. Chỉ vào lệnh khi khung nhỏ quay về cùng chiều khung lớn.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-03T02:00')

    q = Chart(22, frame='M15', warmup=8, warm_drift=-0.6)
    q.to(9, GOLD - 22)
    p = q.i()
    q.to(5, GOLD - 12)
    stop = q.i()
    q.candle(q.last, q.last + 2.8, 0.8, 0.5)
    q.to(4, GOLD - 6)
    q.to(5, GOLD - 3)
    quiz = {
        'frame': 'M15', 'start': '2026-12-04T03:00', 'candles': q.c, 'warmup': q.warmup, 'ema': [],
        'stopAt': stop,
        'question': 'H1 và H4 đang GIẢM. M15 vừa hồi lên 5 cây nến xanh. Có nên Bán ngay không?',
        'answer': 'wait',
        'explain': 'M15 đang tăng (ngược khung lớn) và chưa có tín hiệu quay đầu giảm. Bán lúc này là đoán đỉnh. Đứng ngoài, chờ M15 phá đáy hồi để đồng pha với H1 rồi mới tính Bán.',
        'marks': [],
    }
    return {
        'id': 'da-khung', 'title': 'Xu hướng đa khung', 'subtitle': 'H4 · H1 · M15 đồng pha', 'frames': 'M15-H4', 'minutes': 6,
        'summary': [
            'Khung lớn (H4, H1) quyết định hướng ưu tiên.',
            'Khung nhỏ (M15, M5) dùng để tìm điểm vào.',
            'Vào lệnh khi khung nhỏ quay về CÙNG chiều khung lớn.',
        ],
        'sections': [
            {'heading': 'Đọc bảng Xu hướng trên chart', 'body': [
                'Bảng Xu hướng hiện H4 · H1 · M15. Mỗi khung là tăng hoặc giảm theo lần phá đỉnh/đáy gần nhất. Dòng "đảo chiều nếu đóng dưới/trên X" là mức giá làm khung đó đổi chiều.',
                'Khi cả ba cùng màu là đồng pha: tín hiệu cùng chiều có xác suất cao hơn. Khi lệch nhau, khung nhỏ thường chỉ đang hồi.']},
            {'heading': 'Nhịp hồi và nhịp đảo chiều', 'body': [
                'Khung nhỏ đi ngược khung lớn phần lớn là nhịp hồi. Đừng đánh ngược khung lớn chỉ vì khung nhỏ vừa đổi màu.',
                'Cơ hội đẹp nhất: khung nhỏ hồi xong, rồi phá lại theo chiều khung lớn.']},
        ],
        'checklist': [
            'Xem H4 và H1 đang tăng hay giảm',
            'Chỉ tìm lệnh cùng chiều khung lớn',
            'Chờ khung nhỏ hồi xong và phá lại theo chiều khung lớn',
            'Ghi lại mức "đảo chiều nếu đóng..." của khung lớn làm mốc thoát',
        ],
        'mistakes': ['Bán vì M15 đỏ trong khi H1, H4 đang tăng mạnh.', 'Nhảy khung liên tục để tìm lý do vào lệnh.'],
        'video': vid, 'quiz': quiz,
    }


# ---------------------------------------------------------------------------
# Lesson 3: EMA value zone
def pull_to_value_zone(ch, direction, max_bars=18):
    """Pull back against the trend until a close crosses EMA 34; returns the
    EMA 34 / 89 values at that bar."""
    for _ in range(max_bars):
        o = ch.last
        ch.candle(o, o - direction * (0.9 + abs(ch.rng.gauss(0, 0.4))), 0.4, 0.4)
        closes = [c[3] for c in ch.c]
        e34, e89 = ema(closes, 34)[-1], ema(closes, 89)[-1]
        if (ch.last - e34) * direction <= 0:
            return e34, e89
    return e34, e89


def lesson_ema():
    ch = Chart(31, warmup=90, warm_drift=0.42, warm_noise=0.8)
    a = ch.i()
    ch.walk(10, 1.0, 0.7)
    b = ch.i()
    e34, e89 = pull_to_value_zone(ch, 1)
    touch = ch.i()
    zt, zb = e34, e89
    o = ch.last
    rej = ch.candle(o, o + 2.4, 0.4, max(0.6, o - (e34 + e89) / 2))
    ch.walk(10, 1.1, 0.7)
    steps = [
        step(a, 'Hai đường EMA 34 (vàng) và EMA 89 (tím). Giá trên cả hai, EMA 34 trên EMA 89: xu hướng tăng.', hold=4),
        step(b, 'Giá chạy xa khỏi EMA. Mua đuổi ở đây rủi ro cao vì xa vùng giá trị.', box(a, b, 'Xa EMA', RED)),
        step(touch, 'Giá hồi về vùng giữa hai EMA: VÙNG GIÁ TRỊ. Đây mới là chỗ canh Mua.',
             zone(zt, zb, touch - 4, touch + 6, 'Vùng giá trị', GOLDC)),
        step(rej, 'Nến từ chối: râu dưới dài chạm vùng, đóng cửa xanh. Có tín hiệu thì mới vào.',
             arrow(rej, ch.c[rej][2], 'up', 'Từ chối'), dot(rej, ch.c[rej][2] - 0.6, 'SL dưới râu', RED, 'below')),
        step(ch.i(), 'Giá quay lại xu hướng. Vùng giá trị cho điểm vào gần dừng lỗ, nên tỷ lệ lời/lỗ tốt.', hold=5),
    ]
    vid = video(ch, steps, emas=[34, 89], start='2026-12-05T07:00')

    q = Chart(32, warmup=90, warm_drift=-0.42, warm_noise=0.8)
    q.walk(10, -1.0, 0.7)
    pull_to_value_zone(q, -1)
    stop = q.i()
    o = q.last
    q.candle(o, o - 2.4, 1.6, 0.4)
    q.walk(10, -1.1, 0.9)
    quiz = {
        'frame': 'M5', 'start': '2026-12-06T10:00', 'candles': q.c, 'warmup': q.warmup, 'ema': [34, 89],
        'stopAt': stop,
        'question': 'EMA 34 dưới EMA 89, giá vừa hồi lên chạm vùng giữa hai EMA. Bạn canh lệnh gì?',
        'answer': 'sell',
        'explain': 'Xu hướng giảm (EMA 34 < EMA 89, giá dưới EMA). Hồi lên vùng giá trị là chỗ canh Bán, đợi nến từ chối rồi vào, dừng lỗ trên râu.',
        'marks': [],
    }
    return {
        'id': 'ema', 'title': 'Vùng giá trị EMA', 'subtitle': 'EMA 34 / 89', 'frames': 'M5-H1', 'minutes': 7,
        'summary': [
            'EMA 34 trên EMA 89 và giá ở trên: xu hướng tăng (ngược lại là giảm).',
            'Vùng giữa hai EMA là vùng giá trị: chỗ canh vào lệnh theo xu hướng.',
            'Không mua đuổi khi giá đã chạy xa EMA.',
        ],
        'sections': [
            {'heading': 'EMA dùng để làm gì?', 'body': [
                'EMA là giá trung bình có trọng số, đi theo giá. Khi giá đi xa EMA, thị trường thường hồi về để "lấy lại cân bằng".',
                'Vùng giữa EMA 34 và EMA 89 gom được phần lớn các nhịp hồi trong xu hướng khỏe trên vàng.']},
            {'heading': 'Cách vào lệnh', 'body': [
                'Chờ giá hồi về vùng, rồi chờ một nến từ chối (râu dài, đóng cửa theo chiều xu hướng). Dừng lỗ đặt ngoài râu nến đó.',
                'Nếu giá đóng cửa xuyên qua EMA 89 và đi tiếp, xu hướng có thể đã yếu: bỏ qua.']},
        ],
        'checklist': [
            'EMA 34 và EMA 89 xếp đúng chiều xu hướng',
            'Giá hồi về vùng giữa hai EMA',
            'Có nến từ chối tại vùng',
            'Dừng lỗ ngoài râu nến từ chối',
            'Mục tiêu tối thiểu gấp đôi khoảng dừng lỗ',
        ],
        'mistakes': ['Vào lệnh chỉ vì giá chạm EMA, không chờ nến xác nhận.', 'Dùng khi EMA đi ngang, giá cắt qua lại liên tục.'],
        'video': vid, 'quiz': quiz,
    }


# ---------------------------------------------------------------------------
# Lesson 4: support / resistance, breakout and retest
def lesson_sr():
    ch = Chart(41, warmup=4)
    res = GOLD + 10
    a = ch.i()
    ch.to(5, res - 0.3)
    t1 = ch.i()
    ch.to(4, GOLD + 2)
    ch.to(4, res - 0.2)
    t2 = ch.i()
    ch.to(4, GOLD + 3)
    ch.to(4, res - 0.4)
    t3 = ch.i()
    o = ch.last
    bo = ch.candle(o, res + 5.5, 0.5, 0.3)
    ch.to(3, res + 9)
    ch.to(3, res + 1.2)
    rt = ch.i()
    o = ch.last
    conf = ch.candle(o, o + 3.4, 0.5, 1.6)
    ch.to(6, res + 16)
    steps = [
        step(t1, 'Giá chạm một mức rồi quay đầu.', dot(t1, ch.c[t1][1], '1', GOLDC)),
        step(t2, 'Lần thứ hai cũng bị chặn ở đúng mức đó.', dot(t2, ch.c[t2][1], '2', GOLDC)),
        step(t3, 'Lần thứ ba: đây là KHÁNG CỰ. Người bán chờ sẵn ở đây.',
             dot(t3, ch.c[t3][1], '3', GOLDC), hline(res, 'Kháng cự', RED, start=t1)),
        step(bo, 'Nến thân dài đóng cửa trên kháng cự: PHÁ VỠ. Chưa đuổi theo.',
             hline(res, 'Kháng cự', RED, start=t1), arrow(bo, ch.c[bo][2], 'up', 'Phá vỡ')),
        step(rt, 'Giá quay lại kiểm tra (retest). Kháng cự cũ giờ thành HỖ TRỢ.',
             hline(res, 'Kháng cự → Hỗ trợ', GREEN, start=t1)),
        step(conf, 'Nến xanh bật lên từ mức cũ: xác nhận retest. Vào Mua, dừng lỗ dưới mức.',
             hline(res, 'Hỗ trợ', GREEN, start=t1), arrow(conf, ch.c[conf][2], 'up', 'Vào')),
        step(ch.i(), 'Vào ở retest cho dừng lỗ ngắn hơn nhiều so với đuổi theo nến phá vỡ.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-07T13:00')

    q = Chart(42, warmup=4)
    sup = GOLD - 8
    q.to(5, sup + 0.3)
    q.to(4, GOLD)
    q.to(4, sup + 0.2)
    q.to(3, GOLD - 1)
    o = q.last
    q.candle(o, sup - 5, 0.3, 0.5)
    q.to(3, sup - 9)
    q.to(3, sup - 1)
    stop = q.i()
    o = q.last
    q.candle(o, o - 3.2, 1.4, 0.5)
    q.to(6, sup - 17)
    quiz = {
        'frame': 'M5', 'start': '2026-12-08T14:00', 'candles': q.c, 'warmup': q.warmup, 'ema': [],
        'stopAt': stop,
        'question': 'Hỗ trợ bị phá bằng nến đỏ thân dài, giá vừa hồi lên chạm lại mức đó từ bên dưới. Bạn làm gì?',
        'answer': 'sell',
        'explain': 'Hỗ trợ đã bị phá thì thành kháng cự. Giá hồi lên retest từ bên dưới là chỗ canh Bán, dừng lỗ trên mức.',
        'marks': [hline(sup, 'Hỗ trợ cũ', RED)],
    }
    return {
        'id': 'ho-tro-khang-cu', 'title': 'Hỗ trợ, kháng cự và retest', 'subtitle': 'Phá vỡ rồi kiểm tra lại', 'frames': 'M5-H1', 'minutes': 7,
        'summary': [
            'Mức giá bị chạm nhiều lần là hỗ trợ (dưới) hoặc kháng cự (trên).',
            'Phá vỡ thật: nến thân dài ĐÓNG CỬA qua mức.',
            'Kháng cự bị phá thành hỗ trợ và ngược lại; vào lệnh ở nhịp retest.',
        ],
        'sections': [
            {'heading': 'Vẽ mức cho đúng', 'body': [
                'Nối các đỉnh (hoặc đáy) bị chặn ở gần cùng một giá. Mức càng nhiều lần chạm, càng nhiều người nhìn thấy, càng quan trọng.',
                'Với vàng nên coi mức là một vùng vài giá chứ không phải một con số chính xác.']},
            {'heading': 'Vì sao chờ retest?', 'body': [
                'Đuổi theo nến phá vỡ thì dừng lỗ phải đặt xa (dưới cả thân nến dài). Chờ retest cho điểm vào sát mức, dừng lỗ ngắn, lời/lỗ tốt hơn.',
                'Nếu giá quay lại và đóng cửa xuyên ngược qua mức, đó là phá vỡ giả: không vào.']},
        ],
        'checklist': [
            'Mức có ít nhất 2-3 lần chạm',
            'Nến phá vỡ đóng cửa qua mức, thân dài',
            'Chờ giá quay lại retest mức',
            'Có nến xác nhận tại mức retest',
            'Dừng lỗ phía bên kia mức',
        ],
        'mistakes': ['Vẽ quá nhiều đường, đường nào cũng "quan trọng".', 'Vào ngay nến phá vỡ đầu tiên ở tin tức mạnh.'],
        'video': vid, 'quiz': quiz,
    }


# ---------------------------------------------------------------------------
# Lesson 5: RT zones (retest zones)
def lesson_rt():
    ch = Chart(51, warmup=5)
    ch.to(4, GOLD - 2)
    base = ch.candle(ch.last, ch.last - 1.1, 0.4, 0.5)
    bz_top, bz_bot = ch.c[base][0], ch.c[base][3] - 0.2
    o = ch.last
    imp = ch.candle(o, o + 7.5, 0.4, 0.2)
    ch.to(5, GOLD + 13)
    ch.to(5, bz_top + 0.5)
    o = ch.last
    react = ch.candle(o, o + 0.4, 0.5, o - bz_bot + 0.1)
    o = ch.last
    ch.candle(o, o + 3.5, 0.4, 0.3)
    ch.to(5, GOLD + 16)
    # A second zone that fails
    base2 = ch.candle(ch.last, ch.last + 1.0, 0.4, 0.4)
    s_bot, s_top = ch.c[base2][0], ch.c[base2][3] + 0.2
    o = ch.last
    ch.candle(o, o - 6.5, 0.3, 0.4)
    ch.to(4, GOLD + 6)
    ch.to(4, s_bot - 0.3)
    o = ch.last
    fail = ch.candle(o, s_top + 2.0, 0.4, 0.3)
    ch.to(3, s_top + 5)
    steps = [
        step(base, 'Một nến nhỏ (nền) ngay trước khi giá bứt lên.'),
        step(imp, 'Nến thân dài rời khỏi nền: lực mua lớn đã vào ở đây. Thân nến nền thành VÙNG RT BUY.',
             zone(bz_top, bz_bot, base, None, 'RT BUY', GREEN), arrow(imp, ch.c[imp][2], 'up', 'Rời vùng')),
        step(react - 1, 'Giá đi xa rồi quay về. Vùng RT vẫn còn hiệu lực vì chưa nến nào đóng cửa xuyên qua.',
             zone(bz_top, bz_bot, base, None, 'RT BUY', GREEN)),
        step(react, 'Giá chạm vùng và bật lên: đây là điểm canh Mua, dừng lỗ dưới vùng.',
             zone(bz_top, bz_bot, base, react, 'RT BUY', GREEN), arrow(react, ch.c[react][2], 'up', 'Phản ứng')),
        step(base2 + 1, 'Tương tự với chiều Bán: nến nền trước cú giảm mạnh tạo VÙNG RT SELL.',
             zone(bz_top, bz_bot, base, react, 'RT BUY', GREEN), zone(s_top, s_bot, base2, None, 'RT SELL', RED)),
        step(fail, 'Nhưng lần này nến ĐÓNG CỬA xuyên qua vùng: vùng hết hiệu lực, không bán nữa.',
             zone(bz_top, bz_bot, base, react, 'RT BUY', GREEN), zone(s_top, s_bot, base2, fail, 'RT SELL (hết hạn)', '#787b86'),
             arrow(fail, ch.c[fail][1], 'down', 'Đóng xuyên', '#787b86')),
        step(ch.i(), 'Trên KIM CHỈ VÀNG, bấm nút RT để hiện các vùng này. Vùng đậm là còn hiệu lực, vùng mờ là đã hết.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-09T09:00')

    q = Chart(52, warmup=5)
    q.to(3, GOLD + 4)
    b = q.candle(q.last, q.last + 1.0, 0.4, 0.4)
    s_bot, s_top = q.c[b][0], q.c[b][3] + 0.2
    o = q.last
    q.candle(o, o - 7.2, 0.3, 0.3)
    q.to(5, GOLD - 10)
    q.to(5, s_bot - 0.2)
    stop = q.i()
    o = q.last
    q.candle(o, o - 3.4, s_top - o + 0.1, 0.4)
    q.to(5, GOLD - 14)
    quiz = {
        'frame': 'M5', 'start': '2026-12-10T11:00', 'candles': q.c, 'warmup': q.warmup, 'ema': [],
        'stopAt': stop,
        'question': 'Vùng RT SELL hình thành trước cú giảm mạnh. Giá hồi lên chạm đáy vùng, chưa có nến nào đóng xuyên qua. Bạn làm gì?',
        'answer': 'sell',
        'explain': 'Vùng RT SELL còn hiệu lực và giá quay về lần đầu. Canh Bán khi có phản ứng, dừng lỗ trên đỉnh vùng.',
        'marks': [zone(s_top, s_bot, b, None, 'RT SELL', RED)],
    }
    return {
        'id': 'rt', 'title': 'Vùng RT (retest)', 'subtitle': 'Vùng nền trước cú bứt phá', 'frames': 'M5-M15', 'minutes': 7,
        'summary': [
            'Vùng RT là thân nến nền ngay trước một cú bứt phá mạnh.',
            'Giá quay lại vùng lần đầu thường có phản ứng theo chiều cú bứt phá.',
            'Nến đóng cửa xuyên qua vùng thì vùng hết hiệu lực.',
        ],
        'sections': [
            {'heading': 'Vì sao vùng nền có tác dụng?', 'body': [
                'Cú bứt phá mạnh cho thấy có lệnh lớn được khớp quanh vùng nền. Khi giá quay lại, phần lệnh chưa khớp hết thường tạo phản ứng.',
                'Lần chạm đầu tiên thường tốt nhất; càng chạm nhiều lần vùng càng yếu.']},
            {'heading': 'Dùng nút RT trên chart', 'body': [
                'Bấm RT để bật vùng RT BUY (xanh) và RT SELL (đỏ). Vùng có viền là đang hiệu lực; vùng mờ không viền là đã bị giá đóng xuyên hoặc đã dùng.',
                'Kết hợp với Xu hướng: chỉ dùng RT BUY khi xu hướng tăng, RT SELL khi xu hướng giảm.']},
        ],
        'checklist': [
            'Vùng RT còn hiệu lực (chưa bị đóng xuyên)',
            'Đây là lần chạm đầu tiên hoặc thứ hai',
            'Vùng cùng chiều bảng Xu hướng',
            'Có nến phản ứng tại vùng',
            'Dừng lỗ ngoài mép vùng',
        ],
        'mistakes': ['Bắt RT ngược xu hướng khung lớn.', 'Vẫn giao dịch vùng đã bị đóng xuyên qua.'],
        'video': vid, 'quiz': quiz,
    }


# ---------------------------------------------------------------------------
# Lesson 6: engulfing
def lesson_engulf():
    ch = Chart(61, warmup=4)
    sup = GOLD - 12
    ch.to(4, GOLD - 4)
    ch.to(3, GOLD + 1)
    ch.to(8, sup + 1.5)
    o = ch.last
    small = ch.candle(o, o - 1.6, 0.4, 0.9)
    o = ch.last
    eng = ch.candle(o - 0.2, ch.c[small][0] + 2.4, 0.4, 0.5)
    ch.to(7, GOLD + 2)
    steps = [
        step(small - 3, 'Giá giảm về vùng hỗ trợ.', hline(sup, 'Hỗ trợ', GREEN)),
        step(small, 'Một nến đỏ nhỏ: lực bán đã chậm lại.', hline(sup, 'Hỗ trợ', GREEN), box(small, small, '', RED)),
        step(eng, 'Nến xanh sau mở thấp hơn nhưng đóng cửa CAO HƠN mở cửa của nến đỏ: thân xanh "nuốt" trọn thân đỏ. Đây là NHẤN CHÌM TĂNG.',
             hline(sup, 'Hỗ trợ', GREEN), box(small, eng, 'Nhấn chìm', GREEN)),
        step(eng + 1, 'Vào Mua khi nến nhấn chìm đóng cửa, dừng lỗ dưới đáy của cặp nến.',
             hline(sup, 'Hỗ trợ', GREEN), box(small, eng, 'Nhấn chìm', GREEN),
             hline(min(ch.c[small][2], ch.c[eng][2]) - 0.5, 'SL', RED, start=small)),
        step(ch.i(), 'Nhấn chìm có giá trị khi xuất hiện Ở VÙNG (hỗ trợ, kháng cự, RT, EMA), không phải giữa đường.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-11T15:00')

    q = Chart(62, warmup=4)
    q.to(5, GOLD - 3)
    q.to(4, GOLD + 2)
    q.to(4, GOLD - 2)
    o = q.last
    s = q.candle(o, o + 1.4, 0.5, 0.4)
    stop = q.i()
    o = q.last
    q.candle(o + 0.2, q.c[s][0] - 2.0, 0.4, 0.4)
    q.to(6, GOLD - 1)
    quiz = {
        'frame': 'M5', 'start': '2026-12-12T09:30', 'candles': q.c, 'warmup': q.warmup, 'ema': [],
        'stopAt': stop + 1,
        'question': 'Giá đang đi ngang lình xình, xuất hiện một cặp nến nhấn chìm giảm ngay giữa vùng đi ngang, không gần mức nào. Bạn làm gì?',
        'answer': 'wait',
        'explain': 'Nhấn chìm giữa vùng đi ngang không có ý nghĩa vì không nằm ở mức giá quan trọng. Đứng ngoài, chờ giá tới hỗ trợ/kháng cự.',
        'marks': [],
    }
    return {
        'id': 'nhan-chim', 'title': 'Nến nhấn chìm', 'subtitle': 'Cặp nến đảo chiều tại vùng', 'frames': 'M5-H1', 'minutes': 5,
        'summary': [
            'Nhấn chìm tăng: thân nến xanh bao trọn thân nến đỏ trước đó.',
            'Nhấn chìm giảm: thân nến đỏ bao trọn thân nến xanh trước đó.',
            'Chỉ có giá trị khi xuất hiện tại vùng giá quan trọng.',
        ],
        'sections': [
            {'heading': 'Nhận diện', 'body': [
                'So sánh THÂN nến (giá mở và đóng), không so râu. Thân nến sau càng lớn so với nến trước, tín hiệu càng mạnh.',
                'Nến nhấn chìm cho thấy phe ngược chiều đã giành lại toàn bộ phần thắng của phiên trước.']},
            {'heading': 'Vào lệnh và dừng lỗ', 'body': [
                'Vào khi nến nhấn chìm đóng cửa. Dừng lỗ ngoài đỉnh/đáy của cặp nến.',
                'Lọc thêm bằng xu hướng: nhấn chìm tăng trong xu hướng tăng (ở nhịp hồi) đáng tin hơn nhấn chìm tăng bắt đáy xu hướng giảm.']},
        ],
        'checklist': [
            'Cặp nến nằm tại hỗ trợ/kháng cự, vùng RT hoặc vùng EMA',
            'Thân nến sau bao trọn thân nến trước',
            'Cùng chiều xu hướng khung lớn (ưu tiên)',
            'Dừng lỗ ngoài cả cặp nến',
        ],
        'mistakes': ['So râu nến thay vì thân nến.', 'Đánh mọi nhấn chìm, kể cả giữa vùng đi ngang.'],
        'video': vid, 'quiz': quiz,
    }


# ---------------------------------------------------------------------------
# Lesson 7: pin bar
def lesson_pin():
    ch = Chart(71, warmup=4)
    res = GOLD + 14
    ch.to(5, GOLD + 6)
    ch.to(3, GOLD + 3)
    ch.to(6, res - 1.5)
    o = ch.last
    pin = ch.candle(o, o - 0.8, res - o + 3.5, 0.4)
    o = ch.last
    ch.candle(o, o - 2.5, 0.3, 0.4)
    ch.to(6, GOLD + 2)
    h = ch.c[pin]
    steps = [
        step(pin - 2, 'Giá tăng lên vùng kháng cự.', hline(res, 'Kháng cự', RED)),
        step(pin, 'Nến chọc lên trên kháng cự rồi bị đạp xuống, đóng cửa gần đáy: râu trên dài gấp 2-3 lần thân. Đây là PIN BAR (nến rút chân).',
             hline(res, 'Kháng cự', RED), dot(pin, h[1], 'Râu dài', RED)),
        step(pin + 1, 'Râu dài cho thấy người mua đã thử đẩy giá lên nhưng thất bại. Vào Bán khi nến sau phá đáy pin bar, dừng lỗ trên râu.',
             hline(res, 'Kháng cự', RED), hline(h[2], 'Đáy pin', GOLDC, start=pin), hline(h[1] + 0.5, 'SL', RED, start=pin)),
        step(ch.i(), 'Râu càng dài so với thân, và càng nằm đúng ở vùng, tín hiệu càng mạnh.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-13T10:00')

    q = Chart(72, warmup=4)
    sup = GOLD - 14
    q.to(5, GOLD - 6)
    q.to(3, GOLD - 3)
    q.to(6, sup + 1.5)
    stop = q.i()
    o = q.last
    q.candle(o, o + 0.8, 0.4, o - sup + 3.6)
    q.candle(q.last, q.last + 2.6, 0.4, 0.3)
    q.to(6, GOLD - 2)
    quiz = {
        'frame': 'M5', 'start': '2026-12-14T08:00', 'candles': q.c, 'warmup': q.warmup, 'ema': [],
        'stopAt': stop + 1,
        'question': 'Tại hỗ trợ xuất hiện nến có râu dưới rất dài, đóng cửa gần đỉnh nến. Bạn canh lệnh gì?',
        'answer': 'buy',
        'explain': 'Pin bar tăng tại hỗ trợ: người bán đẩy xuống nhưng bị mua lại hết. Canh Mua khi nến sau vượt đỉnh pin bar, dừng lỗ dưới râu.',
        'marks': [hline(sup, 'Hỗ trợ', GREEN)],
    }
    return {
        'id': 'pin-bar', 'title': 'Pin bar (nến rút chân)', 'subtitle': 'Râu dài từ chối giá', 'frames': 'M5-H1', 'minutes': 5,
        'summary': [
            'Pin bar có râu dài ít nhất gấp 2 lần thân, thân nằm ở một đầu nến.',
            'Râu dài cho thấy giá bị từ chối mạnh ở mức đó.',
            'Vào khi giá phá qua phía thân của pin bar, dừng lỗ ngoài râu.',
        ],
        'sections': [
            {'heading': 'Nhận diện', 'body': [
                'Râu trên dài ở kháng cự: tín hiệu giảm. Râu dưới dài ở hỗ trợ: tín hiệu tăng. Màu thân không quan trọng bằng vị trí và độ dài râu.',
                'Pin bar giữa đường (không ở vùng) hoặc râu ngắn thì bỏ qua.']},
            {'heading': 'Vào lệnh', 'body': [
                'Cách an toàn: chờ nến sau phá đáy (pin giảm) hoặc phá đỉnh (pin tăng) của pin bar rồi mới vào.',
                'Dừng lỗ đặt ngoài đầu râu vài giá; nếu râu quá dài, giảm khối lượng để giữ đúng số tiền rủi ro.']},
        ],
        'checklist': [
            'Râu dài ít nhất gấp 2 lần thân',
            'Pin bar nằm đúng tại vùng giá quan trọng',
            'Chờ nến sau xác nhận',
            'Dừng lỗ ngoài đầu râu, khối lượng tính theo khoảng dừng lỗ',
        ],
        'mistakes': ['Vào ngay khi nến chưa đóng cửa (râu có thể biến mất).', 'Không giảm khối lượng khi râu quá dài.'],
        'video': vid, 'quiz': quiz,
    }


# ---------------------------------------------------------------------------
# Lesson 8: three same-colour candles at a level
def lesson_three():
    ch = Chart(81, warmup=4)
    sup = GOLD - 10
    ch.to(4, GOLD - 2)
    ch.to(6, sup + 1)
    o = ch.last
    n1 = ch.candle(o, o + 2.0, 0.4, 0.9)
    n2 = ch.candle(ch.last, ch.last + 2.4, 0.4, 0.3)
    n3 = ch.candle(ch.last, ch.last + 2.9, 0.4, 0.3)
    ch.to(3, ch.last - 1.6)
    ch.to(6, GOLD + 5)
    steps = [
        step(n1 - 1, 'Giá giảm về hỗ trợ.', hline(sup, 'Hỗ trợ', GREEN)),
        step(n3, 'Ba nến XANH liên tiếp bật lên từ hỗ trợ, mỗi nến đóng cửa cao hơn nến trước: lực mua đã thắng rõ ràng.',
             hline(sup, 'Hỗ trợ', GREEN), box(n1, n3, '3 nến xanh', GREEN)),
        step(n3 + 2, 'Không đuổi theo nến thứ ba. Chờ giá hồi nhẹ về nửa trên cụm 3 nến rồi mới Mua.',
             hline(sup, 'Hỗ trợ', GREEN), box(n1, n3, '3 nến xanh', GREEN),
             hline((ch.c[n1][0] + ch.c[n3][3]) / 2, 'Nửa cụm', GOLDC, start=n1)),
        step(ch.i(), 'Dừng lỗ dưới đáy cụm 3 nến. Ba nến cùng màu ở vùng là dấu hiệu động lượng, ở giữa đường thì không có giá trị.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-15T14:00')

    q = Chart(82, warmup=4)
    res = GOLD + 10
    q.to(4, GOLD + 2)
    q.to(6, res - 1)
    o = q.last
    q.candle(o, o - 2.1, 0.9, 0.4)
    q.candle(q.last, q.last - 2.5, 0.3, 0.4)
    q.candle(q.last, q.last - 2.8, 0.3, 0.4)
    q.to(2, q.last + 1.5)
    stop = q.i()
    o = q.last
    q.candle(o, o - 2.4, 0.4, 0.3)
    q.to(5, GOLD - 6)
    quiz = {
        'frame': 'M5', 'start': '2026-12-16T13:00', 'candles': q.c, 'warmup': q.warmup, 'ema': [],
        'stopAt': stop,
        'question': 'Ba nến đỏ liên tiếp đạp xuống từ kháng cự, giá vừa hồi nhẹ lên nửa trên cụm. Bạn làm gì?',
        'answer': 'sell',
        'explain': 'Ba nến đỏ tại kháng cự là động lượng bán. Nhịp hồi về nửa trên cụm là chỗ canh Bán, dừng lỗ trên đỉnh cụm.',
        'marks': [hline(res, 'Kháng cự', RED)],
    }
    return {
        'id': 'ba-nen', 'title': 'Ba nến cùng màu tại vùng', 'subtitle': 'Động lượng bật khỏi vùng', 'frames': 'M5-M15', 'minutes': 5,
        'summary': [
            'Ba nến cùng màu, đóng cửa nối tiếp nhau, bật ra từ một vùng giá.',
            'Cho thấy một phe đã kiểm soát thị trường tại vùng đó.',
            'Vào ở nhịp hồi về nửa cụm, không đuổi nến thứ ba.',
        ],
        'sections': [
            {'heading': 'Điều kiện', 'body': [
                'Ba nến cùng màu, thân rõ ràng (không phải nến doji nhỏ), mỗi nến đóng cửa vượt nến trước.',
                'Phải xuất phát từ vùng: hỗ trợ/kháng cự, vùng RT hoặc vùng EMA. Giữa đường thì bỏ qua.']},
            {'heading': 'Quản lý lệnh', 'body': [
                'Chờ hồi về khoảng giữa cụm ba nến để có điểm vào tốt. Dừng lỗ ngoài đáy (hoặc đỉnh) cụm.',
                'Nếu giá hồi sâu quá đáy cụm, động lượng đã mất: thoát lệnh.']},
        ],
        'checklist': [
            'Ba nến cùng màu, thân rõ, đóng cửa nối tiếp',
            'Cụm nến bắt đầu từ một vùng giá quan trọng',
            'Cùng chiều xu hướng khung lớn',
            'Vào ở nhịp hồi, dừng lỗ ngoài cụm',
        ],
        'mistakes': ['Mua đuổi ở đỉnh nến thứ ba.', 'Đếm cả nến doji nhỏ vào cụm.'],
        'video': vid, 'quiz': quiz,
    }


# ---------------------------------------------------------------------------
# Lesson 9: risk management
def lesson_risk():
    ch = Chart(91, warmup=4)
    ch.to(5, GOLD - 3)
    ch.to(3, GOLD + 1)
    ch.to(3, GOLD - 4)
    entry_i = ch.i()
    entry = ch.last
    sl = entry - 5
    tp = entry + 10
    ch.to(4, entry + 4)
    ch.to(3, entry + 1.5)
    ch.to(6, tp + 0.6)
    hit = ch.i()
    ch.to(3, tp - 2)
    steps = [
        step(entry_i, 'Trước khi vào lệnh, phải biết 3 con số: điểm vào, dừng lỗ (SL), chốt lời (TP).',
             hline(entry, 'Vào ' + format(entry, '.2f'), BLUE, start=entry_i)),
        step(entry_i + 1, 'Dừng lỗ cách 5 giá, chốt lời cách 10 giá: tỷ lệ lời/lỗ 1:2. Thua 1 lệnh mất 1 phần, thắng 1 lệnh được 2 phần.',
             hline(entry, 'Vào', BLUE, start=entry_i), hline(sl, 'SL -5', RED, start=entry_i), hline(tp, 'TP +10', GREEN, start=entry_i),
             zone(tp, entry, entry_i, None, '', GREEN), zone(entry, sl, entry_i, None, '', RED)),
        step(hit, 'Với tỷ lệ 1:2, chỉ cần thắng hơn 1/3 số lệnh là đã có lãi về lâu dài.',
             hline(entry, 'Vào', BLUE, start=entry_i), hline(sl, 'SL', RED, start=entry_i), hline(tp, 'TP', GREEN, start=entry_i),
             zone(tp, entry, entry_i, hit, '', GREEN), zone(entry, sl, entry_i, hit, '', RED), arrow(hit, tp, 'up', 'Chạm TP')),
        step(ch.i(), 'Khối lượng: vốn 1.000$, rủi ro 1% = 10$. SL 5 giá, 1 lot vàng = 100$ mỗi giá. Khối lượng = 10 / (5 × 100) = 0,02 lot.', hold=7),
    ]
    vid = video(ch, steps, start='2026-12-16T09:00')

    q = Chart(92, warmup=4)
    q.to(6, GOLD + 4)
    stop = q.i()
    q.to(6, GOLD + 9)
    quiz = {
        'frame': 'M5', 'start': '2026-12-17T08:00', 'candles': q.c, 'warmup': q.warmup, 'ema': [],
        'stopAt': stop,
        'question': 'Bạn thấy tín hiệu Mua đẹp nhưng dừng lỗ hợp lý phải đặt cách 20 giá, mục tiêu gần nhất chỉ cách 8 giá. Bạn làm gì?',
        'answer': 'wait',
        'explain': 'Lời/lỗ chỉ 8:20 (dưới 1:1). Kể cả tín hiệu đẹp, kèo này không đáng vào. Đứng ngoài, chờ điểm vào gần dừng lỗ hơn.',
        'marks': [],
    }
    return {
        'id': 'quan-ly-von', 'title': 'Quản lý vốn', 'subtitle': 'Dừng lỗ, lời/lỗ, khối lượng', 'frames': 'Mọi khung', 'minutes': 6,
        'summary': [
            'Mỗi lệnh chỉ rủi ro 1-2% tài khoản.',
            'Chỉ vào lệnh có lời/lỗ từ 1:2 trở lên.',
            'Khối lượng = Số tiền rủi ro / (Khoảng SL × 100$) với vàng.',
        ],
        'sections': [
            {'heading': 'Vì sao quan trọng nhất?', 'body': [
                'Không phương pháp nào thắng mọi lệnh. Thứ giữ tài khoản sống qua chuỗi thua là khối lượng nhỏ và dừng lỗ luôn có.',
                'Thua 10 lệnh liên tiếp với rủi ro 1% chỉ mất khoảng 10%. Với rủi ro 10% mỗi lệnh, tài khoản gần như cháy.']},
            {'heading': 'Tính khối lượng với vàng (XAUUSD)', 'body': [
                '1 lot vàng = 100 ounce, giá đi 1$ thì lãi/lỗ 100$. Vậy 0,01 lot = 1$ cho mỗi giá.',
                'Ví dụ: vốn 2.000$, rủi ro 1% = 20$, dừng lỗ 4 giá. Khối lượng = 20 / (4 × 100) = 0,05 lot.']},
        ],
        'checklist': [
            'Có dừng lỗ trước khi vào lệnh',
            'Rủi ro mỗi lệnh không quá 1-2% vốn',
            'Lời/lỗ từ 1:2 trở lên',
            'Khối lượng tính theo khoảng dừng lỗ',
            'Không dời dừng lỗ ra xa khi lệnh đang lỗ',
        ],
        'mistakes': ['Vào lệnh không có dừng lỗ, "gồng" lỗ.', 'Tăng khối lượng để gỡ sau khi thua.'],
        'video': vid, 'quiz': quiz,
    }


PARTS = [
    ('Phần 1 · Nhập môn', 'Vàng, sàn an toàn, nến, lệnh, MT5, đòn bẩy, chi phí, phiên và tin tức',
     ['xauusd', 'an-toan-san', 'nen-nhat', 'mua-ban', 'loai-lenh', 'mt5', 'don-bay', 'phi-qua-dem', 'phien',
      'tin-tuc', 'vi-sao-vang']),
    ('Phần 2 · Đọc biểu đồ', 'Cấu trúc, cản, cung cầu, khối lượng, Fibonacci và các mô hình giá',
     ['cau-truc', 'ho-tro-khang-cu', 'quet-dung-lo', 'cung-cau', 'khoi-luong', 'trendline', 'fibonacci', 'sideway',
      'hai-dinh', 'vai-dau-vai', 'co-tam-giac', 'da-khung']),
    ('Phần 3 · Công cụ và tín hiệu', 'Chart KIM CHỈ VÀNG, EMA, vùng RT và các mẫu nến vào lệnh',
     ['dung-kim-chi-vang', 'ema', 'rt', 'nhan-chim', 'pin-bar', 'ba-nen', 'nen-full-luc', 'no-supply-demand']),
    ('Phần 4 · Quản lý vốn và kỷ luật', 'Tính lot, quản lý lệnh, kỳ vọng, tâm lý và luyện tập',
     ['quan-ly-von', 'tinh-lot', 'quan-ly-lenh', 'ky-vong', 'tam-ly', 'tap-luyen', 'quy-trinh']),
    ('Phần 5 · Thực hành', 'Đi trọn từng lệnh từ phân tích đến nhật ký',
     ['vi-du-mua', 'vi-du-ban', 'vi-du-dung-ngoai', 'vi-du-lenh-thua']),
    ('Phần 6 · Nâng cao', 'Thanh khoản theo phiên, xác nhận và kiểm chứng bằng số liệu',
     ['quet-phien-a']),
]


# Bài mở miễn phí cho thành viên chưa có VIP; bài khác chỉ hiện tên và ổ khóa.
# Muốn đổi thì sửa danh sách này rồi chạy lại file.
FREE = {
    'xauusd', 'an-toan-san', 'nen-nhat',      # Phần 1
    'cau-truc', 'ho-tro-khang-cu',            # Phần 2
    'dung-kim-chi-vang', 'nhan-chim',         # Phần 3
    'quan-ly-von', 'tam-ly',                  # Phần 4
    'vi-du-dung-ngoai',                       # Phần 5
}


def audio_id(text):
    """Name of a caption's recording: a changed caption never plays old audio."""
    return hashlib.sha1(text.encode('utf-8')).hexdigest()[:12]


def main():
    import lessons_more as more
    import lessons_practice as practice
    import lessons_extra as extra
    import lessons_advanced as advanced
    from lessons_details import DETAILS
    built = [
        lesson_structure(), lesson_mtf(), lesson_ema(), lesson_sr(), lesson_rt(),
        lesson_engulf(), lesson_pin(), lesson_three(), lesson_risk(),
        more.lesson_xauusd(), more.lesson_candles(), more.lesson_buy_sell(), more.lesson_orders(),
        more.lesson_leverage(), more.lesson_sessions(), more.lesson_news(),
        more.lesson_trendline(), more.lesson_range(), more.lesson_double(),
        more.lesson_volume(), more.lesson_supply_demand(),
        more.lesson_psychology(), more.lesson_plan(),
        practice.lesson_broker_safety(), practice.lesson_mt5(), practice.lesson_lot_size(),
        practice.lesson_practice(), practice.lesson_app(), practice.lesson_trade_management(),
        extra.lesson_why_gold(), extra.lesson_overnight(), extra.lesson_fib(), extra.lesson_stop_hunt(),
        extra.lesson_head_shoulders(), extra.lesson_flag(), extra.lesson_full_body(), extra.lesson_nosd(),
        extra.lesson_expectancy(), extra.case_buy(), extra.case_sell(), extra.case_skip(), extra.case_loss(),
        advanced.lesson_asia_sweep(),
    ]
    by_id = {lesson['id']: lesson for lesson in built}
    for lesson_id, sections in DETAILS.items():
        by_id[lesson_id]['sections'] += [{'heading': h, 'body': b} for h, b in sections]
    audio_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'audio')
    for lesson in built:
        for s in lesson['video']['steps']:
            name = audio_id(s['text'])
            if os.path.exists(os.path.join(audio_dir, name + '.mp3')):
                s['audio'] = name
    assert FREE <= set(by_id), f'unknown free lessons: {FREE - set(by_id)}'
    lessons = []
    parts = []
    for title, sub, ids in PARTS:
        parts.append({'title': title, 'subtitle': sub, 'ids': ids})
        for lesson_id in ids:
            lesson = by_id.pop(lesson_id)
            lesson['part'] = len(parts) - 1
            if lesson_id in FREE:
                lesson['free'] = True
            lessons.append(lesson)
    assert not by_id, f'lessons not in any part: {list(by_id)}'
    for no, lesson in enumerate(lessons, 1):
        lesson['no'] = no
        lesson.setdefault('videoUrl', '')
        for spec in (lesson['video'], lesson['quiz']):
            spec.setdefault('volume', make_volume(spec['candles'], seed=no))
    data = {
        'version': 2,
        'course': {
            'title': 'Trading vàng từ con số 0',
            'subtitle': f'{len(lessons)} bài, đi từ nhập môn đến phương pháp và kỷ luật. Mỗi bài có video tự chạy trên chart, checklist và câu hỏi thực hành.',
            'disclaimer': 'Nội dung để học tập, không phải lời khuyên đầu tư. Giao dịch vàng có rủi ro mất vốn.',
            'parts': [{'title': t, 'subtitle': st} for t, st, _ in PARTS],
        },
        'lessons': lessons,
    }
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lessons.json')
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(lessons)} lessons -> {out} ({os.path.getsize(out) // 1024} KB)')


if __name__ == '__main__':
    main()
