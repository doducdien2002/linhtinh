# Remaining foundation lessons (why gold moves, overnight costs, Fibonacci,
# stop hunts, head & shoulders, flags, full-body candles, No Supply / No
# Demand, win rate & expectancy) and Part 5: full worked trade examples.
# Imported by build_lessons.py.
from build_lessons import (
    Chart, GOLD, GREEN, RED, GOLDC, BLUE, video, step, hline, zone, dot, arrow, box, line, vbar,
    pull_to_value_zone,
)
from lessons_more import make_quiz, make_lesson

GREY = '#b2b5be'
PURPLE = '#9c7bff'


def vn(x, d=1):
    return f'{x:.{d}f}'.replace('.', ',')


# ============================================================ foundations
def lesson_why_gold():
    ch = Chart(401, frame='H4', warmup=4)
    ch.walk(6, 0.6, 2.0)
    o = ch.last
    usd = ch.vol(ch.candle(o, o - 14, 1.5, 2.0), 2.6)
    ch.walk(5, -0.5, 2.0)
    ch.walk(5, 0.3, 2.0)
    o = ch.last
    war = ch.vol(ch.candle(o, o + 18, 2.0, 1.0), 3.0)
    ch.walk(6, 1.2, 2.2)
    o = ch.last
    rate = ch.vol(ch.candle(o, o - 11, 1.2, 1.5), 2.2)
    ch.walk(5, -0.3, 2.0)
    steps = [
        step(usd, 'Vàng được định giá bằng USD. Khi đồng USD MẠNH lên (ví dụ số liệu kinh tế Mỹ tốt), vàng thường GIẢM.',
             arrow(usd, ch.c[usd][1], 'down', 'USD mạnh', RED)),
        step(war, 'Khi thế giới BẤT ỔN (chiến tranh, khủng hoảng), tiền chạy vào vàng để trú ẩn: vàng thường TĂNG mạnh.',
             arrow(usd, ch.c[usd][1], 'down', 'USD mạnh', RED), arrow(war, ch.c[war][2], 'up', 'Bất ổn', GREEN)),
        step(rate, 'Vàng không trả lãi. Khi lãi suất và lợi suất trái phiếu Mỹ TĂNG, giữ vàng kém hấp dẫn hơn: vàng chịu áp lực giảm.',
             arrow(rate, ch.c[rate][1], 'down', 'Lãi suất tăng', RED)),
        step(ch.i(), 'Dài hạn còn có ngân hàng trung ương mua vàng dự trữ và lạm phát. Người giao dịch ngắn hạn chỉ cần nhớ: tin về USD, lãi suất, bất ổn làm vàng chạy mạnh.', hold=5),
    ]
    vid = video(ch, steps, start='2026-11-02T00:00', note='Các mối liên hệ này là xu hướng chung, không phải lúc nào cũng đúng.')
    q = Chart(402, frame='H4', warmup=4)
    q.walk(10, 0.2, 2.0)
    stop = q.i()
    q.walk(4, -1.5, 2.0)
    quiz = make_quiz(q, stop, 'Số liệu việc làm Mỹ tốt hơn dự báo nhiều, đồng USD tăng mạnh. Phản ứng THƯỜNG gặp của vàng là gì?', 'b',
                     'USD mạnh lên thì vàng (tính bằng USD) thường giảm. Đây là xu hướng chung; vẫn phải chờ chart xác nhận.',
                     options=[('a', 'Vàng tăng'), ('b', 'Vàng giảm'), ('c', 'Vàng không bị ảnh hưởng')], start='2026-11-20T00:00')
    return make_lesson(
        'vi-sao-vang', 'Vì sao vàng tăng, giảm?', 'USD, lãi suất, bất ổn', 'H4-D1', 4,
        ['USD mạnh thì vàng thường giảm, USD yếu thì vàng thường tăng.', 'Lãi suất, lợi suất Mỹ tăng gây áp lực lên vàng.',
         'Bất ổn thế giới làm tiền chạy vào vàng.'],
        [('Đọc tin cho người giao dịch ngắn hạn', [
            'Không cần dự đoán tin. Chỉ cần biết hôm nay có tin gì (bài Tin tức kinh tế) và tin đó thường làm vàng chạy theo hướng nào để không bị bất ngờ.',
            'Kết quả thường so với DỰ BÁO: số liệu tốt hơn dự báo mới làm USD mạnh lên, kể cả khi con số vẫn thấp.']),
         ('Giá đã phản ánh trước', [
            'Thị trường hay "mua tin đồn, bán sự thật": giá chạy trước khi tin ra, rồi đảo chiều khi tin đúng như dự đoán. Vì vậy vẫn giao dịch theo chart, tin tức chỉ là bối cảnh.'])],
        ['Biết hôm nay có tin USD quan trọng không', 'Biết tin tốt cho USD thường xấu cho vàng', 'Vẫn chờ chart xác nhận, không đánh theo tin'],
        ['Mua vàng chỉ vì đọc tin "chiến tranh".', 'Quên rằng thị trường so kết quả với dự báo.'],
        vid, quiz)


def lesson_overnight():
    ch = Chart(411, frame='H1', warmup=4)
    ch.walk(10, 0.4, 1.4)
    fri = ch.i()
    close_fri = ch.last
    ch.last = close_fri + 9
    o = ch.last
    gap = ch.candle(o, o + 1.5, 1.0, 1.2)
    ch.walk(8, 0.2, 1.4)
    steps = [
        step(fri - 4, 'Giữ lệnh qua 0h (giờ máy chủ sàn) là bị tính PHÍ QUA ĐÊM (swap), có thể âm hoặc dương tùy chiều lệnh. Nhiều sàn tính gấp 3 vào một đêm giữa tuần.'),
        step(fri, 'Tối thứ Sáu thị trường đóng cửa nghỉ cuối tuần. Lệnh vẫn mở và vẫn chịu rủi ro.', hline(close_fri, 'Đóng cửa thứ Sáu', GREY, start=fri - 3)),
        step(gap, 'Sáng thứ Hai giá mở cửa cách xa giá thứ Sáu: KHOẢNG TRỐNG GIÁ (gap). Dừng lỗ nằm trong khoảng trống sẽ khớp ở giá mở cửa, xấu hơn mức đặt.',
             hline(close_fri, 'Đóng cửa thứ Sáu', GREY, start=fri - 3), zone(ch.c[gap][0], close_fri, fri, gap + 2, 'Gap', GOLDC)),
        step(ch.i(), 'Người mới: hạn chế giữ lệnh qua cuối tuần và qua các tin lớn. Kiểm tra mức swap của sàn trong phần thông số sản phẩm XAUUSD.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-04T10:00')
    q = Chart(412, frame='H1', warmup=4)
    q.walk(10, 0.3, 1.4)
    stop = q.i()
    q.last += 7
    q.walk(5, 0.2, 1.4)
    quiz = make_quiz(q, stop, 'Tối thứ Sáu, bạn đang có lệnh Bán, dừng lỗ cách 4 giá. Sáng thứ Hai giá mở cửa cao hơn 7 giá. Lệnh lỗ bao nhiêu?', 'b',
                     'Dừng lỗ nằm trong khoảng trống nên khớp ở giá mở cửa thứ Hai: lỗ khoảng 7 giá, không phải 4 giá như đã đặt.',
                     options=[('a', 'Đúng 4 giá như đã đặt'), ('b', 'Khoảng 7 giá'), ('c', 'Không lỗ vì thị trường đóng cửa')], start='2026-12-11T10:00')
    return make_lesson(
        'phi-qua-dem', 'Phí qua đêm và khoảng trống giá', 'Rủi ro khi giữ lệnh lâu', 'H1-D1', 4,
        ['Giữ lệnh qua đêm bị tính phí swap.', 'Cuối tuần thị trường đóng, sáng thứ Hai có thể mở cửa nhảy giá (gap).',
         'Dừng lỗ trong khoảng trống khớp ở giá mở cửa, lỗ nhiều hơn dự tính.'],
        [('Swap', [
            'Swap là tiền lãi chênh lệch khi giữ lệnh sang ngày mới, tính theo khối lượng. Với lệnh ngắn trong ngày thì không đáng kể; giữ nhiều ngày thì cộng dồn đáng kể.']),
         ('Khoảng trống giá', [
            'Gap hay xảy ra đầu tuần sau tin cuối tuần, và đôi khi khi tin cực mạnh ra. Không có giá nào giữa hai mức nên lệnh chờ và dừng lỗ khớp ở mức đầu tiên có giá.'])],
        ['Biết giờ chốt ngày của sàn', 'Biết mức swap XAUUSD của sàn', 'Hạn chế giữ lệnh qua cuối tuần'],
        ['Giữ lệnh lot lớn qua cuối tuần vì "dừng lỗ đã có".', 'Không để ý phí swap cộng dồn khi giữ nhiều ngày.'],
        vid, quiz)


def lesson_fib():
    ch = Chart(421, warmup=4)
    low = ch.to(3, GOLD - 6)
    lo_i, lo_p = ch.lo(low - 1, low)
    ch.to(9, GOLD + 14)
    hi_i, hi_p = ch.hi(ch.i() - 2, ch.i())
    rng = hi_p - lo_p
    f382, f50, f618 = hi_p - rng * 0.382, hi_p - rng * 0.5, hi_p - rng * 0.618
    ch.to(6, f618 + 0.5)
    touch = ch.i()
    o = ch.last
    conf = ch.candle(o, o + 3, 0.4, 1.3)
    ch.to(8, hi_p + 6)
    levels = lambda: [hline(f382, '38,2%', GREY, start=lo_i), hline(f50, '50%', GOLDC, start=lo_i), hline(f618, '61,8%', GOLDC, start=lo_i)]
    steps = [
        step(hi_i + 1, 'Một nhịp tăng từ đáy lên đỉnh. Giá thường không tăng thẳng mà sẽ HỒI lại một phần.',
             dot(lo_i, lo_p, 'Đáy', GREEN, 'below'), dot(hi_i, hi_p, 'Đỉnh', GREEN)),
        step(hi_i + 2, 'Kéo công cụ Fibonacci từ ĐÁY lên ĐỈNH. Các mức 38,2%, 50%, 61,8% là những chỗ giá hay hồi về.',
             line([(lo_i, lo_p), (hi_i, hi_p)], '', GREY), *levels()),
        step(touch, 'Giá hồi về vùng 50%-61,8%, vùng được nhiều người canh nhất.',
             *levels(), zone(f50, f618, hi_i, touch + 4, 'Vùng canh Mua', GREEN)),
        step(conf, 'Có nến xanh từ chối ngay tại vùng: vào Mua, dừng lỗ dưới 78,6% hoặc dưới đáy nến.',
             *levels(), arrow(conf, ch.c[conf][2], 'up', 'Vào')),
        step(ch.i(), 'Fibonacci mạnh nhất khi TRÙNG với thứ khác: hỗ trợ cũ, vùng RT, EMA. Đứng một mình chỉ là một đường kẻ.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-08T08:00')
    q = Chart(422, warmup=4)
    a = q.to(3, GOLD + 6)
    h_i, h_p = q.hi(a - 1, a)
    q.to(9, GOLD - 14)
    l_i, l_p = q.lo(q.i() - 2, q.i())
    r = h_p - l_p
    q.to(6, l_p + r * 0.6)
    o = q.last
    q.candle(o, o - 2.6, 1.3, 0.4)
    stop = q.i()
    q.to(7, l_p - 5)
    quiz = make_quiz(q, stop, 'Xu hướng giảm. Giá hồi lên đúng vùng 50%-61,8% Fibonacci và vừa có nến đỏ từ chối. Bạn canh lệnh gì?', 'sell',
                     'Trong xu hướng giảm, nhịp hồi lên vùng 50%-61,8% kèm nến từ chối là chỗ canh Bán, dừng lỗ trên vùng.',
                     marks=[hline(l_p + r * 0.5, '50%', GOLDC), hline(l_p + r * 0.618, '61,8%', GOLDC)])
    return make_lesson(
        'fibonacci', 'Fibonacci hồi về', 'Đo nhịp hồi 38,2% - 50% - 61,8%', 'M15-H4', 5,
        ['Kéo từ đáy lên đỉnh (xu hướng tăng) hoặc đỉnh xuống đáy (xu hướng giảm).', 'Vùng 50%-61,8% là vùng hồi được canh nhiều nhất.',
         'Chỉ dùng khi trùng với hỗ trợ, vùng RT hoặc EMA.'],
        [('Kéo đúng cách', [
            'Chọn một nhịp rõ ràng, nối từ điểm bắt đầu đến điểm kết thúc của nhịp. Kéo sai nhịp thì mọi mức đều vô nghĩa.',
            'Giá hồi quá 78,6% thường nghĩa là nhịp đó đã yếu, có thể không còn tiếp diễn.']),
         ('Mục tiêu', [
            'Nhiều người đặt mục tiêu ở đỉnh cũ hoặc mức mở rộng 127,2%, 161,8% của cùng công cụ.'])],
        ['Đã xác định một nhịp rõ ràng', 'Giá hồi về vùng 50%-61,8%', 'Vùng trùng hỗ trợ / RT / EMA', 'Có nến xác nhận'],
        ['Kéo Fibonacci trên nhịp lộn xộn.', 'Vào lệnh chỉ vì giá chạm một mức Fibonacci.'],
        vid, quiz)


def lesson_stop_hunt():
    ch = Chart(431, warmup=4)
    sup = GOLD - 6
    s0 = ch.i()
    ch.to(4, sup + 0.3)
    l1 = ch.i()
    ch.to(4, GOLD)
    ch.to(4, sup + 0.4)
    l2 = ch.i()
    ch.to(3, GOLD - 2)
    ch.to(3, sup + 1)
    o = ch.last
    hunt = ch.vol(ch.candle(o, sup + 1.8, 0.4, 4.0), 2.4)
    o = ch.last
    conf = ch.candle(o, o + 3.2, 0.4, 0.5)
    ch.to(7, GOLD + 7)
    lv = lambda: hline(sup, 'Hỗ trợ (2 đáy)', GREEN, start=l1 - 1)
    steps = [
        step(l2, 'Hai đáy bằng nhau: ai cũng thấy hỗ trợ. Rất nhiều lệnh Mua đặt dừng lỗ ngay DƯỚI mức này.',
             lv(), dot(l1, ch.c[l1][2], '1', GOLDC, 'below'), dot(l2, ch.c[l2][2], '2', GOLDC, 'below')),
        step(hunt, 'Giá đâm xuống dưới hỗ trợ, quét sạch các dừng lỗ đó... rồi ĐÓNG CỬA lại bên trên. Râu dưới dài, Vol lớn.',
             lv(), zone(sup, ch.c[hunt][2], l1, hunt + 1, 'Dừng lỗ bị quét', RED), vbar(hunt, 'Vol lớn', GOLDC)),
        step(conf, 'Nến tiếp theo xanh mạnh: phá vỡ giả xác nhận. Người bán đuổi bị kẹt, giá thường chạy ngược lại.',
             lv(), arrow(conf, ch.c[conf][2], 'up', 'Vào Mua')),
        step(ch.i(), 'Bài học: đừng đặt dừng lỗ SÁT ngay dưới đáy ai cũng thấy; để thêm khoảng đệm. Và đừng bán đuổi cây nến vừa chọc thủng.', lv(), hold=5),
    ]
    vid = video(ch, steps, start='2026-12-09T14:00')
    q = Chart(432, warmup=4)
    res = GOLD + 6
    q.to(4, res - 0.3)
    q.to(4, GOLD)
    q.to(4, res - 0.4)
    q.to(3, GOLD + 2)
    q.to(3, res - 1)
    o = q.last
    q.vol(q.candle(o, res - 1.6, 4.0, 0.4), 2.4)
    stop = q.i()
    q.to(7, GOLD - 6)
    quiz = make_quiz(q, stop, 'Giá vừa chọc lên trên kháng cự 2 đỉnh nhưng nến ĐÓNG CỬA lại bên dưới, râu trên dài, Vol lớn. Bạn canh lệnh gì?', 'sell',
                     'Đây là cú quét dừng lỗ phía trên kháng cự (phá vỡ giả). Canh Bán, dừng lỗ trên đỉnh râu, có khoảng đệm.',
                     marks=[hline(res, 'Kháng cự', RED)])
    return make_lesson(
        'quet-dung-lo', 'Bẫy phá vỡ và quét dừng lỗ', 'Vì sao giá chọc qua rồi quay đầu', 'M5-H1', 5,
        ['Dừng lỗ tập trung sát các đỉnh/đáy rõ ràng.', 'Giá hay chọc qua để quét rồi đóng cửa ngược lại: phá vỡ giả.',
         'Đặt dừng lỗ có khoảng đệm; chờ nến đóng cửa trước khi tin phá vỡ.'],
        [('Nhận biết', [
            'Râu dài vượt qua mức, thân đóng cửa lại bên trong, Vol lớn, và nến sau đi ngược lại mạnh.',
            'Hay gặp ở đầu phiên Âu, phiên Mỹ và lúc ra tin.']),
         ('Tự bảo vệ', [
            'Đặt dừng lỗ xa hơn mức hiển nhiên một khoảng (ví dụ 1-2 giá với vàng M5), rồi tính lại lot theo khoảng dừng lỗ mới.'])],
        ['Biết các dừng lỗ đang tập trung ở đâu', 'Dừng lỗ có khoảng đệm', 'Chỉ tin phá vỡ khi nến đóng cửa'],
        ['Bán đuổi cây nến vừa chọc thủng hỗ trợ.', 'Đặt dừng lỗ đúng ngay dưới đáy ai cũng thấy.'],
        vid, quiz)


def lesson_head_shoulders():
    ch = Chart(441, warmup=4)
    ch.to(5, GOLD + 6)
    ls = ch.hi(ch.i() - 1, ch.i())
    ch.to(3, GOLD + 1)
    n1 = ch.lo(ch.i() - 1, ch.i())
    ch.to(4, GOLD + 16)
    hd = ch.hi(ch.i() - 1, ch.i())
    ch.to(4, GOLD + 1.3)
    n2 = ch.lo(ch.i() - 1, ch.i())
    ch.to(4, GOLD + 6.5)
    rs = ch.hi(ch.i() - 1, ch.i())
    ch.to(3, GOLD + 2)
    neck = (n1[1] + n2[1]) / 2
    o = ch.last
    brk = ch.candle(o, neck - 3, 0.3, 0.4)
    ch.to(2, neck - 1)
    ch.to(5, neck - (hd[1] - neck) + 1)
    nl = lambda c=GREY: line([(n1[0], n1[1]), (ch.i(), neck)], 'Đường cổ', c)
    steps = [
        step(rs[0] + 1, 'Ba đỉnh: VAI TRÁI, ĐẦU (cao nhất), VAI PHẢI thấp hơn đầu. Người mua không còn tạo được đỉnh cao hơn.',
             dot(*ls, 'Vai trái', GOLDC), dot(*hd, 'Đầu', RED), dot(*rs, 'Vai phải', GOLDC)),
        step(rs[0] + 2, 'Nối hai đáy giữa các đỉnh: ĐƯỜNG CỔ.', dot(*ls, 'Vai trái', GOLDC), dot(*hd, 'Đầu', RED), dot(*rs, 'Vai phải', GOLDC), nl()),
        step(brk, 'Nến đóng cửa dưới đường cổ: mô hình VAI ĐẦU VAI hoàn thành, xu hướng tăng kết thúc. Tín hiệu Bán.',
             dot(*hd, 'Đầu', RED), nl(RED), arrow(brk, ch.c[brk][1], 'down', 'Phá cổ')),
        step(ch.i(), 'Mục tiêu thường bằng khoảng cách từ đầu đến đường cổ. Ngược lại, vai đầu vai NGƯỢC ở đáy là tín hiệu Mua.',
             nl(RED), hline(neck - (hd[1] - neck), 'Mục tiêu', GREEN, start=brk), hold=5),
    ]
    vid = video(ch, steps, start='2026-12-10T08:00')
    q = Chart(442, warmup=4)
    q.to(5, GOLD - 6)
    q.to(3, GOLD - 1)
    m1 = q.hi(q.i() - 1, q.i())
    q.to(4, GOLD - 16)
    q.to(4, GOLD - 1.3)
    m2 = q.hi(q.i() - 1, q.i())
    q.to(4, GOLD - 6.5)
    q.to(3, GOLD - 2)
    nk = (m1[1] + m2[1]) / 2
    o = q.last
    q.candle(o, nk + 3, 0.4, 0.3)
    stop = q.i()
    q.to(2, nk + 1)
    q.to(5, nk + 10)
    quiz = make_quiz(q, stop, 'Ba đáy, đáy giữa thấp nhất (vai đầu vai ngược). Nến vừa đóng cửa TRÊN đường cổ. Bạn canh lệnh gì?', 'buy',
                     'Vai đầu vai ngược hoàn thành khi phá đường cổ đi lên: canh Mua, có thể chờ retest đường cổ, dừng lỗ dưới vai phải.',
                     marks=[hline(nk, 'Đường cổ', GREEN)])
    return make_lesson(
        'vai-dau-vai', 'Mô hình vai đầu vai', 'Đảo chiều sau 3 đỉnh', 'M15-H4', 5,
        ['Vai trái, đầu cao nhất, vai phải thấp hơn đầu.', 'Hoàn thành khi nến đóng cửa qua đường cổ.', 'Vai đầu vai ngược ở đáy là tín hiệu Mua.'],
        [('Vì sao đáng tin?', [
            'Vai phải thấp hơn đầu nghĩa là phe đang thắng không còn đủ sức tạo đỉnh mới; phá đường cổ là cấu trúc chính thức đổi chiều.']),
         ('Vào lệnh', [
            'Vào khi đóng cửa qua đường cổ, hoặc chờ retest đường cổ. Dừng lỗ trên vai phải (mô hình đỉnh).'])],
        ['Đủ 3 đỉnh rõ ràng, vai phải thấp hơn đầu', 'Nến đóng cửa qua đường cổ', 'Có chỗ đặt dừng lỗ hợp lý'],
        ['Vào lệnh khi vai phải chưa xong.', 'Gọi mọi 3 đỉnh là vai đầu vai.'],
        vid, quiz)


def lesson_flag():
    ch = Chart(451, warmup=4)
    ch.to(3, GOLD)
    p0 = ch.i()
    ch.to(5, GOLD + 13, noise=0.6)
    p1 = ch.i()
    for _ in range(7):
        o = ch.last
        ch.candle(o, o - 0.6 + ch.rng.uniform(-0.9, 0.9), 0.5, 0.5)
    f1 = ch.i()
    top = max(ch.c[k][1] for k in range(p1, f1 + 1))
    bot = min(ch.c[k][2] for k in range(p1, f1 + 1))
    o = ch.last
    brk = ch.vol(ch.candle(o, top + 2.5, 0.3, 0.4), 2.6)
    ch.to(6, GOLD + 26)
    steps = [
        step(p1, 'Giá tăng thẳng, nến dài: đây là CÁN CỜ.', box(p0, p1, 'Cán cờ', GREEN)),
        step(f1, 'Sau đó đi ngang hơi chúc xuống, nến nhỏ, Vol thấp: LÁ CỜ. Người mua chỉ đang nghỉ.',
             box(p0, p1, 'Cán cờ', GREEN), zone(top, bot, p1, f1, 'Lá cờ', GOLDC)),
        step(brk, 'Nến thân dài phá lên khỏi lá cờ, Vol lớn: xu hướng tăng tiếp diễn. Vào Mua, dừng lỗ dưới lá cờ.',
             zone(top, bot, p1, f1, 'Lá cờ', GOLDC), arrow(brk, ch.c[brk][2], 'up', 'Phá cờ'), vbar(brk, 'Vol lớn', GREEN)),
        step(ch.i(), 'Mục tiêu thường bằng chiều dài cán cờ. Tam giác cũng đọc tương tự: giá nén lại rồi bung theo chiều xu hướng trước đó.',
             hline(top + (ch.c[p1][3] - ch.c[p0][3]), 'Mục tiêu', GREEN, start=brk), hold=5),
    ]
    vid = video(ch, steps, start='2026-12-11T13:00')
    q = Chart(452, warmup=4)
    q.to(3, GOLD)
    q.to(5, GOLD - 13, noise=0.6)
    a = q.i()
    for _ in range(7):
        o = q.last
        q.candle(o, o + 0.6 + q.rng.uniform(-0.9, 0.9), 0.5, 0.5)
    b = q.i()
    lo_f = min(q.c[k][2] for k in range(a, b + 1))
    o = q.last
    q.vol(q.candle(o, lo_f - 2.5, 0.4, 0.3), 2.6)
    stop = q.i()
    q.to(6, GOLD - 25)
    quiz = make_quiz(q, stop, 'Sau một cú giảm thẳng, giá đi ngang hơi chúc lên vài nến nhỏ rồi vừa có nến đỏ dài phá xuống, Vol lớn. Bạn canh lệnh gì?', 'sell',
                     'Đây là cờ giảm: cán cờ giảm, lá cờ hồi nhẹ, phá xuống với Vol lớn là xu hướng giảm tiếp diễn. Canh Bán, dừng lỗ trên lá cờ.')
    return make_lesson(
        'co-tam-giac', 'Mô hình cờ và tam giác', 'Nghỉ rồi chạy tiếp', 'M5-H1', 4,
        ['Cán cờ: nhịp chạy thẳng. Lá cờ: đi ngang nhỏ, Vol thấp.', 'Phá khỏi lá cờ theo chiều cán cờ, Vol lớn: vào lệnh.',
         'Tam giác: giá nén lại rồi bung ra, thường theo xu hướng trước đó.'],
        [('Điều kiện', [
            'Lá cờ không nên hồi quá 50% cán cờ. Hồi sâu hơn thì có thể không còn là cờ mà là đảo chiều.',
            'Vol trong lá cờ thấp dần là dấu hiệu tốt: không có ai bán mạnh trong lúc nghỉ.'])],
        ['Có cán cờ rõ', 'Lá cờ nhỏ, Vol thấp', 'Phá vỡ cùng chiều cán cờ, Vol lớn', 'Dừng lỗ phía bên kia lá cờ'],
        ['Vào giữa lá cờ trước khi phá vỡ.', 'Đánh ngược chiều cán cờ.'],
        vid, quiz)


def lesson_full_body():
    ch = Chart(461, warmup=4)
    res = GOLD + 6
    ch.to(4, res - 0.4)
    t1 = ch.i()
    ch.to(4, GOLD)
    ch.to(4, res - 0.5)
    ch.to(3, GOLD + 2)
    ch.to(2, res - 1.2)
    o = ch.last
    fb = ch.vol(ch.candle(o, res + 5, 0.15, 0.15), 2.8)
    ch.to(3, res + 7)
    ch.to(3, res + 1)
    o = ch.last
    ch.candle(o, o + 2.4, 0.3, 1.0)
    ch.to(6, res + 13)
    ch.to(3, res + 17)
    o = ch.last
    late = ch.vol(ch.candle(o, o + 6, 0.15, 0.15), 3.4)
    ch.to(5, res + 12)
    steps = [
        step(fb, 'NẾN FULL LỰC: thân đặc chiếm gần hết cây nến, gần như không có râu. Một phe áp đảo từ lúc mở đến lúc đóng.',
             box(fb, fb, 'Full lực', GREEN), hline(res, 'Kháng cự', RED, start=t1)),
        step(fb + 1, 'Full lực PHÁ KHÁNG CỰ, Vol lớn: phá vỡ đáng tin. Không đuổi theo, chờ giá retest mức vừa phá.',
             hline(res, 'Kháng cự → hỗ trợ', GREEN, start=t1), vbar(fb, 'Vol lớn', GREEN)),
        step(late, 'Nhưng full lực ở CUỐI một đợt chạy dài, xa mọi vùng: thường là người mua cuối cùng nhảy vào. Đuổi theo ở đây rất dễ mua đỉnh.',
             box(late, late, 'Full lực muộn', GOLDC)),
        step(ch.i(), 'Cùng một cây nến, ý nghĩa khác nhau tùy VỊ TRÍ: tại vùng/phá cản thì là lực; sau đợt chạy dài thì là cạn lực.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-12T08:00')
    q = Chart(462, warmup=4)
    sup = GOLD - 6
    q.to(4, sup + 0.4)
    q.to(4, GOLD)
    q.to(4, sup + 0.5)
    q.to(3, GOLD - 2)
    q.to(2, sup + 1.2)
    o = q.last
    q.vol(q.candle(o, sup - 5, 0.15, 0.15), 2.8)
    stop = q.i()
    q.to(3, sup - 7)
    q.to(3, sup - 1)
    q.to(5, sup - 12)
    quiz = make_quiz(q, stop, 'Hỗ trợ đã giữ 2 lần. Nến đỏ full lực vừa đóng cửa thủng hỗ trợ, Vol lớn. Bạn làm gì?', 'c',
                     'Phá vỡ bằng nến full lực, Vol lớn là đáng tin, nhưng không bán đuổi. Chờ giá hồi lên retest mức hỗ trợ cũ (giờ là kháng cự) rồi Bán.',
                     options=[('a', 'Mua vì giá đã giảm nhiều'), ('b', 'Bán đuổi ngay với lot lớn'), ('c', 'Chờ giá hồi retest mức vừa phá rồi canh Bán')],
                     marks=[hline(sup, 'Hỗ trợ cũ', RED)])
    return make_lesson(
        'nen-full-luc', 'Nến full lực (thân đặc)', 'Lực thật hay cạn lực', 'M5-H1', 4,
        ['Nến full lực: thân đặc, gần như không râu.', 'Ở vùng hoặc khi phá cản, kèm Vol lớn: lực thật.',
         'Ở cuối đợt chạy dài, xa vùng: dễ là cạn lực.'],
        [('Đọc theo vị trí', [
            'Luôn hỏi: cây nến này xuất hiện Ở ĐÂU? Tại vùng hỗ trợ/kháng cự, vùng RT hay ngay điểm phá vỡ thì đáng chú ý. Giữa chừng hoặc cuối đợt chạy thì không.',
            'Vào lệnh sau nến full lực thường cần dừng lỗ xa (dưới cả thân nến). Chờ retest giúp dừng lỗ ngắn hơn.'])],
        ['Thân chiếm phần lớn cây nến', 'Xuất hiện tại vùng hoặc điểm phá vỡ', 'Vol cao hơn các nến trước', 'Không đuổi theo, chờ retest'],
        ['Đuổi theo mọi nến dài.', 'Bỏ qua vị trí của cây nến.'],
        vid, quiz)


def lesson_nosd():
    ch = Chart(471, warmup=4)
    ch.to(8, GOLD + 12)
    top = ch.i()
    ns = []
    for _ in range(3):
        o = ch.last
        ns.append(ch.vol(ch.candle(o, o - 0.9, 0.3, 0.3), 0.35))
    o = ch.last
    conf = ch.vol(ch.candle(o, o + 3.4, 0.4, 0.4), 1.8)
    ch.to(7, GOLD + 22)
    ch.to(4, GOLD + 14)
    q0 = ch.i()
    steps = [
        step(top, 'Xu hướng tăng, nến tăng dài và Vol cao: người mua đang mạnh.'),
        step(ns[-1], 'Nhịp hồi xuống bằng các nến ĐỎ NHỎ, Vol THẤP NHẤT trong nhiều nến: không ai bán mạnh. Đây là NO SUPPLY (không có cung).',
             box(ns[0], ns[-1], 'No Supply', GREEN), *[vbar(k, '', GREEN) for k in ns]),
        step(conf, 'Nến xanh tiếp theo vượt lên: người mua quay lại. Vào Mua, dừng lỗ dưới các nến No Supply.',
             box(ns[0], ns[-1], 'No Supply', GREEN), arrow(conf, ch.c[conf][2], 'up', 'Vào')),
        step(q0, 'Ngược lại, trong xu hướng giảm: nhịp hồi lên bằng nến XANH NHỎ, Vol thấp là NO DEMAND (không có cầu): canh Bán.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-12T13:00', note='Khái niệm từ phương pháp VSA (đọc giá kết hợp khối lượng).')
    q = Chart(472, warmup=4)
    q.to(8, GOLD - 12)
    for _ in range(3):
        o = q.last
        q.vol(q.candle(o, o + 0.9, 0.3, 0.3), 0.35)
    stop = q.i()
    q.vol(q.candle(q.last, q.last - 3.4, 0.4, 0.4), 1.8)
    q.to(6, GOLD - 22)
    quiz = make_quiz(q, stop, 'Xu hướng giảm. Giá hồi lên bằng 3 nến xanh nhỏ, Vol thấp nhất trong nhiều nến. Bạn canh lệnh gì?', 'sell',
                     'Nến tăng nhỏ, Vol thấp trong xu hướng giảm là No Demand: không có người mua thật. Canh Bán khi có nến đỏ xác nhận, dừng lỗ trên các nến đó.')
    return make_lesson(
        'no-supply-demand', 'No Supply / No Demand', 'Nến nhỏ, Vol thấp trong nhịp hồi', 'M5-H1', 5,
        ['No Supply: nhịp hồi giảm, nến đỏ nhỏ, Vol thấp, trong xu hướng tăng: canh Mua.',
         'No Demand: nhịp hồi tăng, nến xanh nhỏ, Vol thấp, trong xu hướng giảm: canh Bán.', 'Luôn cần nến xác nhận đi tiếp.'],
        [('Cách nhận biết', [
            'Nến có biên độ hẹp (thân và râu nhỏ) và Vol thấp hơn ít nhất 2 nến trước đó.',
            'Phải đi cùng chiều xu hướng lớn. No Supply giữa xu hướng giảm thì không có ý nghĩa Mua.']),
         ('Nguồn gốc', [
            'Đây là khái niệm trong VSA (Volume Spread Analysis). Một số người dạy gọi tắt là cặp nến NoSD; cách dùng chi tiết có thể khác nhau giữa các trường phái.'])],
        ['Xu hướng lớn rõ ràng', 'Nhịp hồi bằng nến nhỏ', 'Vol thấp hơn 2 nến trước', 'Có nến xác nhận đi tiếp'],
        ['Thấy nến nhỏ là vào, không xem xu hướng.', 'Dùng khi Vol cả phiên đều thấp (phiên Á vắng).'],
        vid, quiz)


def lesson_expectancy():
    ch = Chart(481, warmup=4)
    res = []
    outcome = [1, 0, 0, 1, 0, 1, 0, 0, 1, 0]  # 4 wins of 10
    marks = []
    for n, win in enumerate(outcome):
        ch.walk(2, 0.1, 1.0)
        o = ch.last
        k = ch.candle(o, o + 1.5, 0.3, 0.8)
        ch.to(2, ch.last + (3 if win else -2))
        res.append((k, win))
    eq = 0
    pts = []
    for k, win in res:
        eq += 2 if win else -1
        pts.append((k, eq))
    tags = [arrow(k, ch.c[k][2], 'up', '+2R' if win else '−1R', GREEN if win else RED) for k, win in res]
    steps = [
        step(res[4][0] + 2, 'Hệ thống A: mỗi lệnh rủi ro 1R, chốt lời 2R. 5 lệnh đầu: thắng 2, thua 3. Nghe như "thua nhiều hơn thắng".', *tags[:5]),
        step(res[-1][0] + 2, 'Sau 10 lệnh: thắng 4, thua 6 (tỷ lệ thắng 40%). Tổng: 4 × 2R − 6 × 1R = +2R. VẪN CÓ LÃI.', *tags),
        step(ch.i(), 'Ngược lại, thắng 70% nhưng mỗi lệnh thắng 0,3R, lệnh thua 1R (gồng lỗ): 7 × 0,3 − 3 × 1 = −0,9R. THUA dù thắng nhiều.', hold=4),
        step(ch.i(), 'Kỳ vọng = Tỷ lệ thắng × Lời TB − Tỷ lệ thua × Lỗ TB. Chỉ cần kỳ vọng dương và giữ kỷ luật đủ lâu.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-13T08:00')
    q = Chart(482, warmup=4)
    q.walk(10, 0.2, 1.0)
    stop = q.i()
    q.walk(4, 0.2, 1.0)
    quiz = make_quiz(q, stop, 'Hệ thống thắng 35% số lệnh, mỗi lệnh thắng 3R, mỗi lệnh thua 1R. Sau 100 lệnh, kết quả là?', 'a',
                     '35 × 3R − 65 × 1R = 105R − 65R = +40R. Tỷ lệ thắng thấp vẫn có lãi nếu lệnh thắng lớn hơn hẳn lệnh thua.',
                     options=[('a', 'Lãi khoảng +40R'), ('b', 'Lỗ vì thua nhiều hơn thắng'), ('c', 'Hòa vốn')])
    return make_lesson(
        'ky-vong', 'Tỷ lệ thắng và kỳ vọng', 'Vì sao thắng 40% vẫn có lãi', 'Mọi khung', 4,
        ['R = số tiền rủi ro mỗi lệnh.', 'Kỳ vọng = %thắng × lời TB − %thua × lỗ TB.', 'Thắng ít mà lời lớn vẫn lãi; thắng nhiều mà gồng lỗ vẫn thua.'],
        [('Chuỗi thua là bình thường', [
            'Với tỷ lệ thắng 40%, thua 5-7 lệnh liên tiếp là chuyện sẽ xảy ra. Rủi ro 1% mỗi lệnh giúp chuỗi thua chỉ mất khoảng 5-7% vốn.',
            'Người bỏ hệ thống sau 3 lệnh thua sẽ không bao giờ thấy kỳ vọng dương của nó.']),
         ('Đo của chính bạn', [
            'Ghi kết quả theo R trong nhật ký. Sau 30-50 lệnh, tính tỷ lệ thắng và R trung bình để biết hệ thống của mình có kỳ vọng dương không.'])],
        ['Biết tỷ lệ thắng của mình', 'Biết R trung bình khi thắng và khi thua', 'Kỳ vọng dương trước khi tăng khối lượng'],
        ['Chỉ nhìn tỷ lệ thắng.', 'Bỏ phương pháp sau một chuỗi thua ngắn.'],
        vid, quiz)


# ================================================== Part 5: worked trades
def case_buy():
    ch = Chart(501, warmup=90, warm_drift=0.42, warm_noise=0.8)
    ch.walk(10, 1.0, 0.7)
    top = ch.hi(ch.i() - 3, ch.i())
    pull_to_value_zone(ch, 1)
    touch = ch.i()
    o = ch.last
    small = ch.candle(o, o - 0.8, 0.3, 0.5)
    o = ch.last
    eng = ch.candle(o - 0.1, ch.c[small][0] + 1.8, 0.3, 0.4)
    entry = ch.c[eng][3]
    sl = min(ch.c[small][2], ch.c[eng][2]) - 1.0
    r = entry - sl
    tp = entry + 2 * r
    ch.to(4, entry + r + 0.3)
    one_r = ch.i()
    ch.to(2, entry + r * 0.7)
    ch.to(4, tp + 0.4)
    hit = ch.i()
    ch.to(2, tp - 1)
    lot = int(10 / (r * 100) * 100) / 100
    plan = lambda: [hline(entry, 'Vào', BLUE, start=eng), hline(sl, 'SL', RED, start=eng), hline(tp, 'TP 2R', GREEN, start=eng)]
    steps = [
        step(top[0], 'Bối cảnh: bảng Xu hướng H1 và M15 TĂNG, EMA 34 nằm trên EMA 89, giá tạo đỉnh mới. Chỉ tìm lệnh Mua. Không có tin mạnh trong 1 giờ tới.',
             dot(*top, 'Đỉnh mới', GREEN)),
        step(touch, 'Không mua đuổi ở đỉnh. Chờ giá hồi về vùng giữa hai EMA: vùng giá trị.',
             arrow(touch, ch.c[touch][2], 'up', 'Về vùng', GOLDC)),
        step(eng, 'Nến nhấn chìm tăng ngay tại vùng. Đủ checklist: xu hướng, vùng, tín hiệu nến.',
             box(small, eng, 'Nhấn chìm', GREEN)),
        step(eng + 1, f'Đặt lệnh: SL dưới đáy cặp nến ({vn(r)} giá). Vốn 1.000$, rủi ro 1% = 10$ → {vn(lot, 2)} lot. TP = 2R.', *plan()),
        step(one_r, 'Giá đi được +1R: dời SL về điểm vào. Từ đây lệnh không thể lỗ.',
             hline(entry, 'SL → hòa vốn', GOLDC, start=eng), hline(tp, 'TP 2R', GREEN, start=eng)),
        step(hit, 'Chạm TP: +2R = +20$. Ghi nhật ký: lý do vào, ảnh chart, kết quả, cảm xúc.',
             hline(tp, 'TP 2R', GREEN, start=eng), arrow(hit, tp, 'up', '+2R')),
        step(ch.i(), 'Điểm mấu chốt: lệnh này đẹp vì đi CÙNG xu hướng, vào ở VÙNG, có TÍN HIỆU, và đã tính khối lượng TRƯỚC khi vào.', hold=5),
    ]
    vid = video(ch, steps, emas=[34, 89], start='2026-12-15T14:00')
    q = Chart(502, warmup=90, warm_drift=0.42, warm_noise=0.8)
    q.walk(10, 1.0, 0.7)
    pull_to_value_zone(q, 1)
    o = q.last
    q.candle(o, o - 0.8, 0.3, 0.5)
    stop = q.i()
    q.candle(q.last - 0.1, q.last + 2.6, 0.3, 0.4)
    q.to(6, q.last + 8)
    quiz = make_quiz(q, stop, 'Xu hướng tăng, giá vừa hồi về giữa hai EMA nhưng CHƯA có nến tín hiệu. Bạn làm gì?', 'wait',
                     'Đã có xu hướng và vùng, còn thiếu tín hiệu nến. Chờ nến xác nhận (nhấn chìm, pin bar...) rồi mới vào.', emas=[34, 89])
    return make_lesson(
        'vi-du-mua', 'Ví dụ: lệnh Mua theo xu hướng', 'Từ phân tích đến chốt lời', 'M5 + H1', 6,
        ['Xu hướng khung lớn tăng → chờ hồi về vùng → nến tín hiệu → tính lot → quản lý → nhật ký.',
         'Lệnh tốt là lệnh làm đúng quy trình, không phải lệnh thắng.', 'Dời SL về hòa vốn ở +1R.'],
        [('Nhìn lại lệnh', [
            'Ba lý do vào lệnh xếp chồng: xu hướng H1 tăng, giá ở vùng giá trị EMA, nến nhấn chìm tăng. Thiếu một lý do thì không vào.',
            'Mỗi bước đều có con số trước khi bấm: SL, khối lượng, TP. Không quyết định gì trong lúc lệnh đang chạy ngoài kế hoạch đã đặt.'])],
        ['Xu hướng khung lớn cùng chiều', 'Giá ở vùng', 'Có nến tín hiệu', 'Đã tính lot theo 1%', 'Có kế hoạch dời SL và chốt lời'],
        ['Mua đuổi ở đỉnh mới.', 'Vào trước khi nến tín hiệu đóng cửa.'],
        vid, quiz)


def case_sell():
    ch = Chart(511, warmup=4)
    ch.to(5, GOLD + 4)
    b0 = ch.i() + 1
    for _ in range(3):
        o = ch.last
        ch.vol(ch.candle(o, o + ch.rng.uniform(-0.7, 0.7), 0.5, 0.5), 0.6)
    b1 = ch.i()
    zt = max(ch.c[k][1] for k in range(b0, b1 + 1))
    zb = min(ch.c[k][2] for k in range(b0, b1 + 1))
    o = ch.last
    ch.vol(ch.candle(o, o - 7, 0.3, 0.3), 2.8)
    ch.vol(ch.candle(ch.last, ch.last - 5, 0.3, 0.4), 2.0)
    ch.to(4, GOLD - 12)
    ch.to(6, zb + 0.3)
    o = ch.last
    pin = ch.candle(o, o - 0.8, zt - o + 0.3, 0.3)
    entry = ch.c[pin][3]
    sl = ch.c[pin][1] + 1.0
    r = sl - entry
    ch.to(3, entry - r - 0.3)
    one_r = ch.i()
    ch.to(2, entry - r * 0.5)
    sw = ch.hi(ch.i() - 1, ch.i())
    ch.to(4, entry - r * 2.6)
    ch.to(2, entry - r * 2.0)
    sw2 = ch.hi(ch.i() - 1, ch.i())
    ch.to(3, entry - r * 2.8)
    ch.to(3, sw2[1] + 0.8)
    out = ch.i()
    ch.to(2, sw2[1] + 2)
    z = lambda: zone(zt, zb, b0, None, 'Vùng cung', RED)
    steps = [
        step(b1 + 3, 'Bối cảnh: xu hướng H1 GIẢM. Trước cú giảm mạnh có một nền giá nhỏ: VÙNG CUNG.', z()),
        step(pin, 'Giá hồi lên chạm vùng cung LẦN ĐẦU và để lại pin bar râu trên dài. Đủ: xu hướng, vùng, tín hiệu.',
             z(), box(pin, pin, 'Pin bar', RED)),
        step(pin + 1, f'Bán. SL trên đỉnh râu pin bar ({vn(r)} giá). Kế hoạch: chốt 50% ở +1R, phần còn lại dời SL theo đỉnh.',
             z(), hline(entry, 'Vào Bán', BLUE, start=pin), hline(sl, 'SL', RED, start=pin), arrow(pin + 1, ch.c[pin][1], 'down', 'Bán')),
        step(one_r, 'Đạt +1R: chốt một nửa, dời SL về điểm vào.',
             hline(entry, 'SL → hòa vốn', GOLDC, start=pin), hline(entry - r, '+1R: chốt 50%', GREEN, start=pin)),
        step(sw2[0] + 2, 'Giá tạo đỉnh thấp hơn: dời SL xuống trên đỉnh mới để khóa lời.',
             dot(*sw2, '', GOLDC), hline(sw2[1] + 0.8, 'SL dời theo đỉnh mới', GOLDC, start=sw2[0])),
        step(out, 'Giá phá lên qua đỉnh gần nhất: phần còn lại chạm SL dời theo. Tổng lệnh khoảng +1,5R đến +2R.',
             hline(sw2[1] + 0.8, 'SL dời theo', GOLDC, start=sw2[0]), arrow(out, ch.c[out][2], 'up', 'Thoát', GREEN)),
    ]
    vid = video(ch, steps, start='2026-12-16T09:00')
    q = Chart(512, warmup=4)
    q.walk(10, -0.6, 1.0)
    stop = q.i()
    q.walk(4, -0.5, 1.0)
    quiz = make_quiz(q, stop, 'Lệnh Bán đã chốt 50% ở +1R và dời SL về điểm vào. Giá hồi ngược lên gần điểm vào. Bạn làm gì?', 'b',
                     'Kế hoạch đã có: SL ở điểm vào. Nếu giá chạm thì lệnh còn lại hòa vốn, tổng lệnh vẫn lời phần đã chốt. Không dời SL lên cao hơn.',
                     options=[('a', 'Dời SL lên cao hơn cho "thoáng"'), ('b', 'Để nguyên SL ở điểm vào theo kế hoạch'), ('c', 'Mở thêm lệnh Bán')])
    return make_lesson(
        'vi-du-ban', 'Ví dụ: lệnh Bán ở vùng cung', 'Chốt từng phần và dời SL', 'M5 + H1', 6,
        ['Xu hướng giảm → vùng cung chạm lần đầu → pin bar → Bán.', 'Chốt 50% ở +1R, dời SL về hòa vốn.', 'Phần còn lại dời SL theo các đỉnh thấp dần.'],
        [('Vì sao chốt từng phần?', [
            'Chốt một nửa ở +1R giúp lệnh gần như chắc chắn có lời, giảm áp lực tâm lý, trong khi phần còn lại vẫn có cơ hội chạy xa theo xu hướng.',
            'Đổi lại, nếu giá chạy thẳng tới 3R thì lời ít hơn so với giữ nguyên. Chọn một cách và làm nhất quán.'])],
        ['Vùng cung mới chạm lần đầu', 'Pin bar đã đóng cửa', 'Kế hoạch chốt từng phần có sẵn', 'Chỉ dời SL theo hướng có lợi'],
        ['Bán ở vùng cung đã bị chạm nhiều lần.', 'Dời SL lên cao hơn khi giá hồi.'],
        vid, quiz)


def case_skip():
    ch = Chart(521, warmup=4)
    ch.to(8, GOLD - 10)
    ch.to(3, GOLD - 6)
    o = ch.last
    sig = ch.candle(o, o + 2.4, 0.3, 1.2)
    ch.walk(4, 0.0, 0.4, 0.3)
    news = ch.i()
    o = ch.last
    ch.vol(ch.candle(o, o + 6, 1.0, 0.4), 3.0)
    o = ch.last
    whip = ch.vol(ch.candle(o, o - 12, 0.5, 1.5), 3.2)
    ch.to(5, GOLD - 18)
    steps = [
        step(sig, 'Trên M5 xuất hiện mũi tên BUY và một nến xanh đẹp. Rất hấp dẫn...', arrow(sig, ch.c[sig][2], 'up', 'BUY?', GOLDC)),
        step(sig + 1, 'Kiểm tra checklist: xu hướng H1 đang GIẢM (lệnh này ngược xu hướng), và 20 phút nữa có tin CPI Mỹ.',
             arrow(sig, ch.c[sig][2], 'up', 'BUY?', GOLDC), box(sig - 11, sig, 'H1 giảm', RED)),
        step(news, 'Quyết định: ĐỨNG NGOÀI. Không có lệnh cũng là một quyết định đúng.', box(news - 4, news, 'Chờ tin', GREY)),
        step(whip, 'Tin ra: giá giật lên rồi sập mạnh. Lệnh Mua kia nếu có đã bị quét dừng lỗ, hoặc trượt giá nặng.',
             box(news + 1, whip, 'Quét 2 chiều', RED)),
        step(ch.i(), 'Kinh nghiệm: người giao dịch lâu năm bỏ qua phần lớn tín hiệu. Chỉ đánh khi MỌI điều kiện cùng đồng ý.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-16T19:00')
    q = Chart(522, warmup=4)
    q.walk(10, 0.4, 1.0)
    stop = q.i()
    q.walk(4, -0.6, 1.5)
    quiz = make_quiz(q, stop, 'Xu hướng H1 tăng, M5 có nến tín hiệu Mua đẹp tại vùng RT. Nhưng 10 phút nữa có tin FOMC. Bạn làm gì?', 'wait',
                     'Thiết lập đẹp nhưng sát tin mạnh: rủi ro quét hai chiều và trượt giá. Đứng ngoài, chờ sau tin rồi tìm lại thiết lập.')
    return make_lesson(
        'vi-du-dung-ngoai', 'Ví dụ: khi nào KHÔNG vào lệnh', 'Tín hiệu đẹp nhưng thiếu điều kiện', 'M5 + H1', 4,
        ['Tín hiệu ngược xu hướng khung lớn: bỏ.', 'Sát giờ tin mạnh: bỏ.', 'Không vào lệnh cũng là một quyết định.'],
        [('Bộ lọc trước mỗi lệnh', [
            'Xu hướng khung lớn có cùng chiều không? Có tin mạnh trong 30 phút tới không? Hôm nay đã chạm giới hạn lệnh thua chưa? Mình có đang mệt hay nóng giận không?',
            'Chỉ cần một câu trả lời "không ổn" là đủ lý do đứng ngoài.'])],
        ['Đối chiếu xu hướng khung lớn', 'Xem lịch tin trước khi vào', 'Kiểm tra giới hạn lệnh thua trong ngày', 'Kiểm tra trạng thái bản thân'],
        ['Vào mọi tín hiệu vì sợ bỏ lỡ.', 'Bỏ qua lịch tin.'],
        vid, quiz)


def case_loss():
    ch = Chart(531, warmup=4)
    sup = GOLD - 4
    ch.to(5, GOLD + 6)
    ch.to(4, sup + 0.5)
    o = ch.last
    sig = ch.candle(o, o + 2.2, 0.3, 1.3)
    entry = ch.c[sig][3]
    sl = ch.c[sig][2] - 1.0
    r = entry - sl
    ch.to(2, entry + 1.2)
    ch.to(3, sl - 0.5)
    hit = ch.i()
    ch.to(4, sl - 5)
    steps = [
        step(sig, 'Đủ checklist: xu hướng tăng, hỗ trợ, nến xác nhận. Vào Mua, SL dưới đáy, rủi ro 1% (10$).',
             hline(sup, 'Hỗ trợ', GREEN, start=sig - 8), arrow(sig, ch.c[sig][2], 'up', 'Vào')),
        step(hit, 'Giá đi lên một chút rồi quay đầu, chạm SL. Lỗ −1R = −10$. Lệnh đúng quy trình VẪN có thể thua.',
             hline(entry, 'Vào', BLUE, start=sig), hline(sl, 'SL', RED, start=sig), arrow(hit, sl, 'down', '−1R', RED)),
        step(hit + 2, 'Việc ĐÚNG: chấp nhận, không dời SL, không vào lại ngay để "gỡ", không tăng lot lệnh sau.',
             hline(sl, 'SL', RED, start=sig)),
        step(ch.i(), 'Ghi nhật ký: "Đúng quy trình, thua do thị trường." Một lệnh thua đúng quy trình tốt hơn một lệnh thắng nhờ phá luật.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-17T14:00')
    q = Chart(532, warmup=4)
    q.walk(10, -0.3, 1.0)
    stop = q.i()
    q.walk(4, 0.3, 1.0)
    quiz = make_quiz(q, stop, 'Bạn vừa thua một lệnh đúng quy trình (−1R). Ngay sau đó có tín hiệu ngược chiều nhưng chưa đủ checklist. Bạn làm gì?', 'c',
                     'Thua một lệnh đúng quy trình là bình thường. Vào lệnh thiếu checklist để gỡ là phá luật. Chờ thiết lập đủ điều kiện tiếp theo.',
                     options=[('a', 'Vào ngay với lot gấp đôi để gỡ'), ('b', 'Vào ngay với lot bình thường'), ('c', 'Ghi nhật ký, chờ thiết lập đủ checklist')])
    return make_lesson(
        'vi-du-lenh-thua', 'Ví dụ: một lệnh thua đúng cách', 'Thua nhỏ, giữ kỷ luật', 'M5 + H1', 4,
        ['Lệnh đúng quy trình vẫn có thể thua.', 'Chấp nhận −1R, không dời SL, không gỡ.', 'Ghi nhật ký và đánh giá theo quy trình, không theo kết quả.'],
        [('Đánh giá lệnh đúng cách', [
            'Câu hỏi đúng không phải "lệnh thắng hay thua" mà là "mình có làm đúng quy trình không". Thắng nhờ phá luật còn nguy hiểm hơn thua, vì nó dạy bạn thói quen xấu.',
            'Sau mỗi tuần, đếm số lệnh phá luật. Mục tiêu đầu tiên của người mới là đưa con số đó về 0.'])],
        ['Chấp nhận lệnh thua đúng SL', 'Không vào lại ngay để gỡ', 'Ghi nhật ký lệnh thua', 'Đếm số lệnh phá luật mỗi tuần'],
        ['Tăng lot sau lệnh thua.', 'Đổi phương pháp chỉ vì một lệnh thua.'],
        vid, quiz)
