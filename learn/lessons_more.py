# Beginner lessons (Nhập môn) and extra foundation lessons for the course.
# Imported by build_lessons.py; uses its Chart and drawing helpers.
from build_lessons import (
    Chart, GOLD, GREEN, RED, GOLDC, BLUE, video, step, hline, zone, dot, arrow, box, line, vbar, make_volume,
)


def make_quiz(q, stop, question, answer, explain, marks=None, start='2026-12-02T09:00', options=None, emas=None):
    data = {
        'frame': q.frame, 'start': start, 'candles': q.c, 'warmup': q.warmup, 'ema': emas or [],
        'volume': make_volume(q.c, q.volmul),
        'stopAt': stop, 'question': question, 'answer': answer, 'explain': explain, 'marks': marks or [],
    }
    if options:
        data['options'] = [{'id': key, 'label': text} for key, text in options]
    return data


def make_lesson(lesson_id, title, subtitle, frames, minutes, summary, sections, checklist, mistakes, vid, quiz):
    return {
        'id': lesson_id, 'title': title, 'subtitle': subtitle, 'frames': frames, 'minutes': minutes,
        'summary': summary,
        'sections': [{'heading': h, 'body': b} for h, b in sections],
        'checklist': checklist, 'mistakes': mistakes, 'video': vid, 'quiz': quiz,
    }


# ===================================================================== PART 1
def lesson_xauusd():
    ch = Chart(101, frame='M15', warmup=4)
    s = ch.i()
    base = ch.last
    ch.to(6, base + 5)
    ch.to(3, base + 3)
    ch.to(6, base + 10)
    ten = ch.i()
    ch.to(4, base + 14)
    ch.to(3, base + 8)
    steps = [
        step(s, 'XAUUSD là giá của 1 ounce vàng (khoảng 31,1 gam) tính bằng đô la Mỹ. Giá ' + format(base, '.0f') + ' nghĩa là 1 ounce = ' + format(base, ',.0f').replace(',', '.') + '$.',
             hline(base, 'Giá lúc đầu', GOLDC, start=s)),
        step(ten, 'Giá lên ' + format(ch.c[ten][3], '.0f') + ': tăng khoảng 10 giá. Mỗi "giá" là 1$ trên 1 ounce.',
             hline(base, 'Giá lúc đầu', GOLDC, start=s), zone(ch.c[ten][3], base, s, ten, '+10 giá', GREEN)),
        step(ten + 1, 'Khối lượng tính bằng lot. 0,01 lot = 1 ounce: giá đi 1 giá thì lời hoặc lỗ 1$. Tăng 10 giá, người đã Mua 0,01 lot lãi 10$.',
             hline(base, 'Giá lúc đầu', GOLDC, start=s), zone(ch.c[ten][3], base, s, ten, '0,01 lot: +10$', GREEN)),
        step(ten + 3, '0,10 lot thì mỗi giá 10$: cùng 10 giá là 100$. 1 lot là 100$ mỗi giá. Lot càng lớn, LỜI và LỖ càng lớn.',
             hline(base, 'Giá lúc đầu', GOLDC, start=s), zone(ch.c[ten][3], base, s, ten, '0,10 lot: +100$', GREEN)),
        step(ch.i(), 'Vàng thường chạy 20 đến 40 giá mỗi ngày, có ngày hơn 80 giá. Người mới nên bắt đầu với 0,01 lot.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-01T08:00')
    q = Chart(102, frame='M15', warmup=4)
    b = q.last
    q.to(5, b + 3)
    stop = q.i()
    q.to(5, b + 8)
    quiz = make_quiz(
        q, stop,
        'Bạn Mua 0,02 lot ở giá ' + format(b, '.0f') + '. Giá lên đúng 8 giá rồi bạn đóng lệnh. Bạn lãi bao nhiêu?',
        'b', '0,01 lot = 1$ mỗi giá, nên 0,02 lot = 2$ mỗi giá. 8 giá × 2$ = 16$.',
        options=[('a', '8$'), ('b', '16$'), ('c', '160$')],
        marks=[hline(b, 'Giá Mua', BLUE)])
    return make_lesson(
        'xauusd', 'Vàng (XAUUSD) là gì?', 'Giá, lot và lời lỗ', 'Cơ bản', 5,
        ['XAUUSD là giá 1 ounce vàng tính bằng USD.',
         '0,01 lot = 1$ mỗi giá; 0,1 lot = 10$; 1 lot = 100$.',
         'Vàng biến động mạnh: bắt đầu với khối lượng nhỏ nhất.'],
        [('Giao dịch vàng là làm gì?', [
            'Bạn không mua vàng thật mà giao dịch theo chênh lệch giá (CFD) trên sàn: đoán đúng chiều thì lời phần chênh lệch, đoán sai thì lỗ.',
            'Có thể kiếm lời cả khi giá tăng (lệnh Mua) lẫn khi giá giảm (lệnh Bán).']),
         ('Tính lời lỗ thật nhanh', [
            'Lời/lỗ = Số giá đi được × Số tiền mỗi giá. Với vàng: 0,01 lot là 1$ mỗi giá.',
            'Ví dụ 0,05 lot, giá đi ngược 12 giá: lỗ 12 × 5$ = 60$. Luôn tính con số này TRƯỚC khi vào lệnh.'])],
        ['Biết giá hiện tại của vàng trên chart', 'Tính được 1 giá bằng bao nhiêu $ với khối lượng mình định vào',
         'Biết tài khoản chịu được bao nhiêu giá đi ngược', 'Bắt đầu bằng 0,01 lot trên tài khoản thật'],
        ['Nhầm "giá" với "pip" rồi tính sai lời lỗ 10 lần.', 'Vào lot lớn ngay từ đầu vì thấy lời nhanh.'],
        vid, quiz)


def lesson_candles():
    ch = Chart(111, frame='M15', warmup=3)
    o = ch.last
    g = ch.candle(o, o + 6, 2.2, 1.8)
    o = ch.last
    r = ch.candle(o + 0.5, o - 5.5, 1.6, 2.4)
    o = ch.last
    d = ch.candle(o, o + 0.1, 3.0, 3.2)
    o = ch.last
    big = ch.candle(o, o + 9, 0.4, 0.3)
    ch.walk(6, 0.4, 1.2)
    G, R, D = ch.c[g], ch.c[r], ch.c[d]
    steps = [
        step(g, 'Một cây nến cho biết 4 giá trong một khoảng thời gian: Mở cửa, Cao nhất, Thấp nhất, Đóng cửa.',
             box(g, g, 'Nến tăng', GREEN)),
        step(g, 'Nến XANH (tăng): đóng cửa cao hơn mở cửa. Phần đặc là THÂN, hai sợi mảnh là RÂU (bóng nến).',
             hline(G[0], 'Mở cửa', '#b2b5be', start=g - 1), hline(G[3], 'Đóng cửa', GREEN, start=g - 1),
             dot(g, G[1], 'Cao nhất', GOLDC), dot(g, G[2], 'Thấp nhất', GOLDC, 'below')),
        step(r, 'Nến ĐỎ (giảm): đóng cửa thấp hơn mở cửa. Mở ở trên, đóng ở dưới.',
             hline(R[0], 'Mở cửa', '#b2b5be', start=r - 1), hline(R[3], 'Đóng cửa', RED, start=r - 1),
             dot(r, R[1], 'Cao nhất', GOLDC), dot(r, R[2], 'Thấp nhất', GOLDC, 'below')),
        step(d, 'Nến DOJI: mở và đóng gần như bằng nhau, râu hai đầu. Hai phe giằng co, chưa ai thắng.',
             box(d, d, 'Doji', GOLDC)),
        step(big, 'Thân dài, râu ngắn: một phe áp đảo hoàn toàn. Râu dài: giá bị đẩy ngược lại ở đầu đó.',
             box(big, big, 'Thân dài = lực mạnh', GREEN)),
        step(ch.i(), 'Mỗi nến M15 là 15 phút. Một nến H1 gồm 4 nến M15 gộp lại. Đọc nến là đọc cuộc chiến giữa người mua và người bán.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-01T09:00')
    vid['keepDots'] = False
    q = Chart(112, frame='M15', warmup=3)
    q.walk(6, 0.3, 1.2)
    o = q.last
    q.candle(o, o + 0.05, 2.6, 2.8)
    stop = q.i()
    q.walk(4, 0.2, 1.0)
    quiz = make_quiz(
        q, stop, 'Cây nến cuối cùng trên chart là loại nến gì?', 'c',
        'Thân gần như bằng 0 (mở ≈ đóng), râu hai đầu: nến Doji, thị trường đang lưỡng lự.',
        options=[('a', 'Nến tăng mạnh'), ('b', 'Nến giảm mạnh'), ('c', 'Doji (lưỡng lự)')])
    return make_lesson(
        'nen-nhat', 'Đọc nến Nhật', 'Thân, râu, nến tăng, nến giảm', 'Cơ bản', 5,
        ['Mỗi nến có 4 giá: Mở, Cao, Thấp, Đóng.', 'Nến xanh: đóng > mở. Nến đỏ: đóng < mở.',
         'Thân dài là lực mạnh; râu dài là giá bị từ chối; doji là lưỡng lự.'],
        [('Thân và râu', [
            'Thân nến là đoạn giữa giá mở và giá đóng. Râu trên chạm giá cao nhất, râu dưới chạm giá thấp nhất trong thời gian của nến.',
            'Râu dài ở phía trên nghĩa là giá từng lên cao nhưng bị bán xuống lại; râu dưới dài là giá từng xuống thấp nhưng được mua lên.']),
         ('Nến và khung thời gian', [
            'Trên KIM CHỈ VÀNG, chọn 1m, 5m, 15m, 1h... để đổi thời gian của mỗi nến. Nhãn trên trục giá đếm ngược thời gian còn lại của nến hiện tại.',
            'Chỉ đọc tín hiệu khi nến ĐÃ ĐÓNG CỬA: nến đang chạy có thể đổi màu, đổi hình bất cứ lúc nào.'])],
        ['Chỉ ra được giá mở, đóng, cao, thấp của một nến', 'Phân biệt nến tăng, nến giảm, doji',
         'Nhận ra nến thân dài và nến râu dài', 'Chờ nến đóng cửa rồi mới đọc tín hiệu'],
        ['Đọc tín hiệu trên nến chưa đóng cửa.', 'Chỉ nhìn màu nến mà bỏ qua độ dài thân và râu.'],
        vid, quiz)


def lesson_buy_sell():
    ch = Chart(121, warmup=4)
    s = ch.i()
    buy = ch.to(3, GOLD - 1)
    ch.to(8, GOLD + 9)
    top = ch.i()
    sell = top
    ch.to(8, GOLD - 1)
    end = ch.i()
    ask = ch.c[end][3] + 1.6  # spread drawn wider than real so it is visible
    steps = [
        step(buy, 'Lệnh MUA (Buy): bạn kiếm lời khi giá TĂNG sau khi vào lệnh.', arrow(buy, ch.c[buy][2], 'up', 'Mua')),
        step(top, 'Giá tăng 10 giá: lệnh Mua đang lời. Đóng lệnh là chốt lời.',
             arrow(buy, ch.c[buy][2], 'up', 'Mua'), zone(ch.c[top][3], ch.c[buy][3], buy, top, 'Lời', GREEN)),
        step(sell + 1, 'Lệnh BÁN (Sell): bạn kiếm lời khi giá GIẢM. Không cần có vàng vẫn Bán được.',
             arrow(sell, ch.c[sell][1], 'down', 'Bán')),
        step(end, 'Giá giảm: lệnh Bán lời. Mua thấp bán cao, hoặc Bán cao mua lại thấp.',
             arrow(sell, ch.c[sell][1], 'down', 'Bán'), zone(ch.c[sell][3], ch.c[end][3], sell, end, 'Lời', GREEN)),
        step(end, 'Luôn có 2 giá: Ask (giá Mua) cao hơn Bid (giá Bán) một chút (hình phóng to cho dễ nhìn). Khoảng chênh đó là SPREAD, phí của sàn.',
             hline(ask, 'Ask (Mua)', GREEN, start=end - 6, dash=False), hline(ch.c[end][3], 'Bid (Bán)', RED, start=end - 6, dash=False)),
        step(ch.i(), 'Vì spread, vừa vào lệnh bạn đã âm một chút. Lúc ra tin, spread giãn rất rộng: tránh vào lệnh lúc đó.', hold=4),
    ]
    vid = video(ch, steps, start='2026-12-01T10:00')
    q = Chart(122, warmup=4)
    q.to(6, GOLD - 6)
    q.to(2, GOLD - 4)
    stop = q.i()
    q.to(6, GOLD - 14)
    quiz = make_quiz(q, stop, 'Bạn tin giá vàng sẽ còn GIẢM tiếp. Bạn chọn lệnh nào để kiếm lời?', 'sell',
                     'Kiếm lời khi giá giảm thì dùng lệnh Bán (Sell).')
    return make_lesson(
        'mua-ban', 'Lệnh Mua, lệnh Bán và spread', 'Kiếm lời cả hai chiều', 'Cơ bản', 4,
        ['Mua (Buy): lời khi giá tăng.', 'Bán (Sell): lời khi giá giảm.', 'Spread = Ask − Bid, là chi phí mỗi lệnh.'],
        [('Hai chiều giao dịch', [
            'Thị trường vàng cho phép vào lệnh theo cả hai chiều. Điều quan trọng không phải "giá tăng hay giảm" mà là bạn có đúng chiều với lệnh của mình không.',
            'Lệnh Mua đóng bằng giá Bid, lệnh Bán đóng bằng giá Ask, nên luôn mất phần spread.']),
         ('Spread và phí', [
            'Spread vàng bình thường khoảng 0,2-0,4 giá; lúc tin tức hoặc đầu phiên sáng có thể lên vài giá.',
            'Giữ lệnh qua đêm còn có phí qua đêm (swap) tùy sàn.'])],
        ['Biết lệnh mình định vào là Mua hay Bán', 'Xem spread hiện tại trước khi vào', 'Tránh vào lệnh lúc spread giãn rộng'],
        ['Nghĩ rằng chỉ có thể kiếm lời khi giá tăng.', 'Vào lệnh lúc tin tức khi spread giãn 3-5 giá.'],
        vid, quiz)


def lesson_orders():
    ch = Chart(131, warmup=4)
    s = ch.i()
    mid = ch.last
    bl, sl_, bs, ss = mid - 6, mid + 7, mid + 11, mid - 11
    ch.to(4, mid + 3)
    ch.to(4, mid - 2)
    show = ch.i()
    ch.to(4, bl - 0.3)
    fill = ch.i()
    ch.to(4, bl + 4)
    ch.to(5, bl + 11.5)
    tp = ch.i()
    lines = [hline(bl, 'Buy Limit', GREEN, start=s), hline(sl_, 'Sell Limit', RED, start=s),
             hline(bs, 'Buy Stop', GREEN, start=s), hline(ss, 'Sell Stop', RED, start=s)]
    steps = [
        step(s, 'Lệnh thị trường (Market): khớp ngay ở giá hiện tại. Lệnh chờ: đặt trước, chỉ khớp khi giá chạm mức bạn chọn.'),
        step(show, 'Buy Limit: chờ giá GIẢM về rồi Mua (mua rẻ). Sell Limit: chờ giá TĂNG lên rồi Bán (bán đắt).',
             hline(bl, 'Buy Limit', GREEN, start=s), hline(sl_, 'Sell Limit', RED, start=s)),
        step(show, 'Buy Stop: Mua khi giá VƯỢT LÊN một mức. Sell Stop: Bán khi giá THỦNG XUỐNG một mức. Dùng để đánh theo phá vỡ.', *lines),
        step(fill, 'Giá giảm chạm Buy Limit: lệnh Mua tự khớp, kể cả khi bạn không ngồi máy.',
             *lines, arrow(fill, ch.c[fill][2], 'up', 'Khớp')),
        step(fill + 1, 'Mỗi lệnh luôn kèm Dừng lỗ (SL) và Chốt lời (TP). Giá chạm mức nào, lệnh tự đóng ở mức đó.',
             hline(bl, 'Vào', BLUE, start=fill), hline(bl - 5, 'SL', RED, start=fill), hline(bl + 10, 'TP', GREEN, start=fill)),
        step(tp, 'Giá chạm TP: lệnh tự chốt lời. Đặt sẵn SL/TP giúp bạn không phải canh chart cả ngày.',
             hline(bl, 'Vào', BLUE, start=fill), hline(bl - 5, 'SL', RED, start=fill), hline(bl + 10, 'TP', GREEN, start=fill),
             arrow(tp, bl + 10, 'up', 'Chạm TP')),
    ]
    vid = video(ch, steps, start='2026-12-01T13:00')
    q = Chart(132, warmup=4)
    q.to(6, GOLD + 5)
    q.to(4, GOLD + 1)
    stop = q.i()
    q.to(5, GOLD + 9)
    quiz = make_quiz(q, stop, 'Bạn muốn Mua nhưng CHỈ khi giá vượt lên trên đỉnh ' + format(GOLD + 6, '.0f') + '. Bạn đặt lệnh chờ nào?', 'b',
                     'Mua khi giá vượt lên một mức cao hơn giá hiện tại là Buy Stop. Buy Limit là mua khi giá giảm xuống.',
                     options=[('a', 'Buy Limit'), ('b', 'Buy Stop'), ('c', 'Sell Stop')],
                     marks=[hline(GOLD + 6, 'Đỉnh', GOLDC)])
    return make_lesson(
        'loai-lenh', 'Các loại lệnh', 'Market, Limit, Stop, SL, TP', 'Cơ bản', 6,
        ['Market: khớp ngay. Limit: chờ giá về vùng tốt hơn. Stop: chờ giá phá qua một mức.',
         'Buy Limit / Sell Limit để bắt hồi; Buy Stop / Sell Stop để đánh phá vỡ.',
         'Lệnh nào cũng phải có SL; TP giúp chốt lời tự động.'],
        [('Khi nào dùng lệnh nào?', [
            'Đã có điểm vào rõ ở vùng hỗ trợ/RT nhưng giá chưa về: đặt Limit và chờ.',
            'Muốn đánh khi giá phá đỉnh/đáy: đặt Stop ở trên đỉnh hoặc dưới đáy.']),
         ('Trượt giá', [
            'Lệnh Stop và SL có thể khớp xấu hơn vài giá khi thị trường chạy nhanh (trượt giá), nhất là lúc ra tin.'])],
        ['Chọn đúng loại lệnh cho ý định của mình', 'Đặt SL ngay khi vào lệnh', 'Đặt TP theo tỷ lệ lời/lỗ đã tính',
         'Hủy lệnh chờ khi lý do vào lệnh không còn'],
        ['Nhầm Buy Limit với Buy Stop.', 'Quên hủy lệnh chờ cũ, sau đó bị khớp bất ngờ.'],
        vid, quiz)


def lesson_leverage():
    ch = Chart(141, warmup=4)
    s = ch.i()
    entry = ch.last
    ch.to(4, entry + 2)
    ch.to(6, entry - 6)
    mid = ch.i()
    ch.to(6, entry - 10.5)
    deep = ch.i()
    ch.to(4, entry - 7)
    steps = [
        step(s, 'Đòn bẩy 1:100 nghĩa là sàn cho bạn giao dịch khối lượng lớn gấp 100 lần số tiền ký quỹ.',
             hline(entry, 'Vào lệnh 1 lot', BLUE, start=s)),
        step(s + 2, '1 lot vàng trị giá hơn 360.000$, nhưng chỉ cần ký quỹ khoảng 3.650$. Phần còn lại trong tài khoản là vốn dư để chịu lỗ.',
             hline(entry, 'Vào 1 lot', BLUE, start=s)),
        step(mid, 'Đòn bẩy KHÔNG giảm rủi ro: lỗ vẫn tính trên cả 1 lot. Giá đi ngược 6 giá = lỗ 600$.',
             hline(entry, 'Vào 1 lot', BLUE, start=s), zone(entry, ch.c[mid][3], s, mid, '-600$', RED)),
        step(deep, 'Tài khoản 5.000$, đi ngược khoảng 10 giá là lỗ hơn 1.000$. Khi vốn dư cạn, sàn tự đóng lệnh: CHÁY TÀI KHOẢN (stop out).',
             hline(entry, 'Vào 1 lot', BLUE, start=s), zone(entry, ch.c[deep][3], s, deep, '-1.050$', RED),
             hline(entry - 13.5, 'Mức stop out (ví dụ)', RED, start=s)),
        step(ch.i(), 'Đòn bẩy cao chỉ là cho phép vào lot lớn. Khối lượng vẫn phải tính theo dừng lỗ và 1-2% rủi ro mỗi lệnh.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-01T15:00')
    q = Chart(142, warmup=4)
    b = q.last
    q.to(4, b + 1)
    stop = q.i()
    q.to(6, b - 10)
    quiz = make_quiz(q, stop, 'Tài khoản 500$, bạn vào 0,5 lot. Giá đi ngược 10 giá. Bạn lỗ bao nhiêu?', 'b',
                     '0,5 lot = 50$ mỗi giá. 10 giá × 50$ = 500$: mất gần như toàn bộ tài khoản. Lot quá lớn so với vốn.',
                     options=[('a', '50$'), ('b', '500$ (gần hết tài khoản)'), ('c', '5$')],
                     marks=[hline(b, 'Vào 0,5 lot', BLUE)])
    return make_lesson(
        'don-bay', 'Đòn bẩy và ký quỹ', 'Vì sao tài khoản cháy', 'Cơ bản', 5,
        ['Đòn bẩy cho phép vào khối lượng lớn với ít tiền ký quỹ.', 'Lời lỗ tính trên toàn bộ khối lượng, không phải trên tiền ký quỹ.',
         'Hết vốn dư thì sàn tự đóng lệnh (stop out).'],
        [('Ký quỹ (margin)', [
            'Ký quỹ là số tiền sàn giữ lại để mở lệnh. Vốn dư (free margin) là phần còn lại để chịu lỗ.',
            'Mức ký quỹ (margin level) xuống thấp thì sàn cảnh báo (margin call), xuống tiếp thì tự đóng lệnh.']),
         ('Đòn bẩy an toàn', [
            'Đòn bẩy cao không xấu; vào lot lớn mới xấu. Tính khối lượng theo bài Quản lý vốn thì đòn bẩy nào cũng an toàn như nhau.'])],
        ['Biết đòn bẩy và mức stop out của sàn mình', 'Biết mỗi giá đi ngược thì lỗ bao nhiêu $', 'Không vào lot vượt quá rủi ro 1-2% vốn'],
        ['Tưởng đòn bẩy cao thì rủi ro thấp.', 'Dùng hết ký quỹ cho một lệnh.'],
        vid, quiz)


def lesson_sessions():
    ch = Chart(151, frame='M15', warmup=2)
    a0 = ch.i() + 1
    ch.walk(24, 0.05, 0.6, 0.4)
    a1 = ch.i()
    ch.walk(10, 0.5, 1.6, 0.9)
    ch.walk(10, -0.2, 1.8, 1.0)
    l1 = ch.i()
    ch.walk(6, 1.2, 2.6, 1.4)
    ch.walk(8, -1.3, 2.8, 1.6)
    ch.walk(8, 0.4, 2.2, 1.2)
    n1 = ch.i()
    steps = [
        step(a1, 'Phiên Á (khoảng 06:00-14:00 giờ VN): vàng thường đi chậm, nến nhỏ, hay đi ngang.', box(a0, a1, 'Phiên Á', '#787b86')),
        step(l1, 'Phiên Âu (khoảng 14:00-19:00 giờ VN): thanh khoản tăng, giá bắt đầu chạy rõ.',
             box(a0, a1, 'Phiên Á', '#787b86'), box(a1 + 1, l1, 'Phiên Âu', BLUE)),
        step(n1, 'Phiên Mỹ (từ khoảng 19:30 giờ VN): biến động MẠNH nhất trong ngày, nhiều tin tức Mỹ ra trong phiên này.',
             box(a0, a1, 'Phiên Á', '#787b86'), box(a1 + 1, l1, 'Phiên Âu', BLUE), box(l1 + 1, n1, 'Phiên Mỹ', GOLDC)),
        step(n1, 'Người mới nên giao dịch phiên Âu hoặc đầu phiên Mỹ khi giá chạy rõ, tránh lúc ra tin. Giờ có thể lệch 1 tiếng theo mùa (giờ mùa hè).',
             box(a0, a1, 'Phiên Á', '#787b86'), box(a1 + 1, l1, 'Phiên Âu', BLUE), box(l1 + 1, n1, 'Phiên Mỹ', GOLDC), hold=5),
    ]
    vid = video(ch, steps, start='2026-12-01T06:00', note='Giờ trên trục là giờ Việt Nam.')
    q = Chart(152, frame='M15', warmup=2)
    q.walk(20, 0.05, 0.6, 0.4)
    stop = q.i()
    q.walk(10, 0.6, 2.4, 1.2)
    quiz = make_quiz(q, stop, 'Theo giờ Việt Nam, vàng thường biến động mạnh nhất vào khung giờ nào?', 'c',
                     'Phiên Mỹ (tối giờ VN) có thanh khoản lớn nhất và nhiều tin quan trọng, nên biến động mạnh nhất.',
                     options=[('a', '07:00-10:00'), ('b', '11:00-13:00'), ('c', '19:30-23:30')], start='2026-12-02T06:00')
    return make_lesson(
        'phien', 'Phiên giao dịch', 'Á, Âu, Mỹ theo giờ Việt Nam', 'Cơ bản', 4,
        ['Phiên Á đi chậm, phiên Âu bắt đầu chạy, phiên Mỹ mạnh nhất.', 'Thị trường vàng mở 24 giờ từ sáng thứ Hai đến rạng sáng thứ Bảy (giờ VN).',
         'Chọn một khung giờ cố định để giao dịch, không ngồi cả ngày.'],
        [('Vì sao cần biết phiên?', [
            'Cùng một tín hiệu, ở phiên Á giá có thể không đi đâu, còn ở phiên Mỹ có thể chạy rất xa. Mục tiêu chốt lời nên tính theo phiên.',
            'Đầu phiên sáng thứ Hai giá có thể mở cửa lệch (gap) so với tối thứ Sáu.']),
         ('Lịch cá nhân', [
            'Chọn 1-2 khung giờ bạn tập trung được, ví dụ 14:00-17:00 hoặc 19:30-22:30, và chỉ giao dịch trong khung giờ đó.'])],
        ['Biết đang ở phiên nào', 'Có khung giờ giao dịch cố định', 'Đặt mục tiêu chốt lời phù hợp với phiên'],
        ['Giao dịch cả ngày lẫn đêm, mệt mỏi rồi vào lệnh bừa.', 'Kỳ vọng phiên Á chạy xa như phiên Mỹ.'],
        vid, quiz)


def lesson_news():
    ch = Chart(161, warmup=4)
    ch.walk(12, 0.0, 0.5, 0.3)
    before = ch.i()
    o = ch.last
    spike = ch.candle(o, o + 13, 2.0, 0.6)
    o = ch.last
    back = ch.candle(o, o - 17, 0.8, 2.5)
    ch.walk(3, 0.6, 2.0, 1.2)
    ch.walk(6, -0.3, 1.4, 0.8)
    steps = [
        step(before - 6, 'Mỗi ngày có lịch kinh tế. Tin mạnh nhất với vàng: NFP (việc làm Mỹ), CPI (lạm phát), lãi suất FED (FOMC).'),
        step(before, 'Trước giờ ra tin, giá thường đi ngang, nến nhỏ: cả thị trường đang chờ.', box(before - 8, before, 'Chờ tin', '#787b86')),
        step(spike, 'Tin ra: một nến chạy 13-15 giá chỉ trong vài phút.', arrow(spike, ch.c[spike][1], 'down', 'Ra tin', GOLDC)),
        step(back, '...rồi quay ngược còn mạnh hơn. Tin tức quét DỪNG LỖ CẢ HAI CHIỀU.', box(spike, back, 'Quét 2 chiều', RED)),
        step(back + 1, 'Lúc ra tin spread giãn rộng và lệnh dễ bị trượt giá: dừng lỗ 5 giá có thể khớp lỗ 8-10 giá.'),
        step(ch.i(), 'Quy tắc cho người mới: xem lịch kinh tế mỗi sáng, KHÔNG mở lệnh trong khoảng 15-30 phút trước và sau tin mạnh.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-05T19:00')
    q = Chart(162, warmup=4)
    q.walk(12, 0.0, 0.5, 0.3)
    stop = q.i()
    o = q.last
    q.candle(o, o - 11, 0.5, 1.5)
    q.candle(q.last, q.last + 14, 1.8, 0.6)
    q.walk(5, 0.2, 1.5, 1.0)
    quiz = make_quiz(q, stop, 'Còn 5 phút nữa ra tin CPI Mỹ, giá đang đi ngang. Bạn làm gì?', 'wait',
                     'Không vào lệnh sát giờ tin mạnh. Giá có thể quét cả hai chiều và trượt giá. Chờ tin ra xong, thị trường ổn định rồi tìm lệnh theo phương pháp.')
    return make_lesson(
        'tin-tuc', 'Tin tức kinh tế', 'NFP, CPI, FOMC và cách tránh', 'Cơ bản', 4,
        ['Tin mạnh làm giá chạy rất nhanh và quét cả hai chiều.', 'Spread giãn, trượt giá: dừng lỗ có thể khớp xa hơn.',
         'Không mở lệnh 15-30 phút trước và sau tin mạnh.'],
        [('Xem lịch ở đâu?', [
            'Dùng một trang lịch kinh tế bất kỳ, lọc tin USD có mức độ quan trọng cao (3 sao). Ghi lại giờ ra tin theo giờ Việt Nam.',
            'NFP thường ra tối thứ Sáu đầu tháng; CPI giữa tháng; FOMC khoảng 6 tuần một lần, ra lúc rạng sáng giờ VN.']),
         ('Đang có lệnh thì sao?', [
            'Nếu lệnh đang lời: cân nhắc chốt một phần hoặc dời dừng lỗ về hòa vốn trước tin. Nếu đang lỗ gần dừng lỗ: chấp nhận đóng, đừng đánh cược vào tin.'])],
        ['Xem lịch kinh tế đầu ngày', 'Đánh dấu giờ ra tin mạnh', 'Không mở lệnh mới quanh giờ tin', 'Bảo vệ lệnh đang mở trước tin'],
        ['Đánh cược hướng tin ra.', 'Không biết hôm nay có tin, vào lệnh ngay trước NFP.'],
        vid, quiz)


# ===================================================================== PART 2
def lesson_trendline():
    ch = Chart(171, warmup=4)
    p1 = ch.to(3, GOLD - 6)
    l1 = ch.lo(p1 - 1, p1)
    ch.to(5, GOLD + 4)
    ch.to(3, GOLD)
    l2 = ch.lo(ch.i() - 1, ch.i())
    ch.to(5, GOLD + 10)
    slope = (l2[1] - l1[1]) / (l2[0] - l1[0])
    k3 = ch.i() + 3
    ch.to(3, l1[1] + slope * (k3 - l1[0]) + 0.8)
    t3 = ch.i()
    o = ch.last
    ch.candle(o, o + 2.2, 0.4, 0.9)
    ch.to(5, GOLD + 17)
    ch.to(4, GOLD + 14)
    kb = ch.i() + 3
    ch.to(3, l1[1] + slope * kb + 0 - slope * l1[0] - 3.5)
    brk = ch.i()
    ch.to(3, ch.last - 3)
    end = ch.i()
    tl = lambda i: l1[1] + slope * (i - l1[0])
    steps = [
        step(l2[0] + 1, 'Trong xu hướng tăng, nối 2 đáy gần nhau ta được ĐƯỜNG XU HƯỚNG (trendline).',
             dot(*l1, '1', GOLDC, 'below'), dot(*l2, '2', GOLDC, 'below'), line([(l1[0], l1[1]), (l2[0] + 6, tl(l2[0] + 6))], '', GOLDC)),
        step(t3 + 1, 'Giá hồi về chạm đường lần 3 và bật lên: đường được xác nhận. Lần chạm thứ 3 là điểm canh Mua.',
             dot(*l1, '1', GOLDC, 'below'), dot(*l2, '2', GOLDC, 'below'), line([(l1[0], l1[1]), (t3 + 6, tl(t3 + 6))], 'Trendline', GREEN),
             arrow(t3 + 1, ch.c[t3][2], 'up', '3')),
        step(brk, 'Giá ĐÓNG CỬA dưới đường xu hướng: xu hướng tăng yếu đi, ngừng Mua theo đường này.',
             line([(l1[0], l1[1]), (end, tl(end))], 'Trendline', GREEN), arrow(brk, ch.c[brk][1], 'down', 'Gãy', RED)),
        step(ch.i(), 'Đường càng nhiều lần chạm, càng có giá trị. Đường quá dốc thường sớm bị phá.', hold=4),
    ]
    vid = video(ch, steps, start='2026-12-06T08:00')
    q = Chart(172, warmup=4)
    a = q.to(3, GOLD + 6)
    h1 = q.hi(a - 1, a)
    q.to(5, GOLD - 4)
    q.to(3, GOLD)
    h2 = q.hi(q.i() - 1, q.i())
    q.to(5, GOLD - 10)
    sl = (h2[1] - h1[1]) / (h2[0] - h1[0])
    k = q.i() + 3
    q.to(3, h1[1] + sl * (k - h1[0]) - 0.8)
    stop = q.i()
    o = q.last
    q.candle(o, o - 2.4, 0.9, 0.4)
    q.to(5, GOLD - 18)
    quiz = make_quiz(q, stop, 'Đường xu hướng GIẢM nối 2 đỉnh, giá vừa hồi lên chạm đường lần thứ 3. Bạn canh lệnh gì?', 'sell',
                     'Xu hướng giảm, giá chạm đường xu hướng giảm lần 3: canh Bán khi có nến từ chối, dừng lỗ trên đường.',
                     marks=[line([(h1[0], h1[1]), (stop + 4, h1[1] + sl * (stop + 4 - h1[0]))], 'Trendline', RED)])
    return make_lesson(
        'trendline', 'Đường xu hướng', 'Nối đáy, nối đỉnh', 'M15-H1', 5,
        ['Xu hướng tăng: nối các đáy. Xu hướng giảm: nối các đỉnh.', 'Cần 2 điểm để vẽ, lần chạm thứ 3 để xác nhận.',
         'Nến đóng cửa xuyên qua đường: xu hướng yếu đi.'],
        [('Vẽ đúng cách', [
            'Nối râu nến hoặc thân nến đều được, nhưng làm nhất quán. Đừng cố bẻ đường cho vừa mọi điểm.',
            'Trên KIM CHỈ VÀNG, mở công cụ vẽ (nút bút góc trái) để kẻ đường xu hướng.']),
         ('Kết hợp', [
            'Lần chạm đường xu hướng trùng với vùng hỗ trợ, vùng RT hoặc EMA là điểm vào có xác suất cao hơn.'])],
        ['Có ít nhất 2 điểm chạm rõ ràng', 'Đường cùng chiều xu hướng khung lớn', 'Chờ nến xác nhận ở lần chạm', 'Đánh dấu điểm thoát khi đường bị phá'],
        ['Vẽ đường qua quá ít điểm hoặc quá dốc.', 'Vẫn Mua theo đường đã bị phá.'],
        vid, quiz)


def lesson_range():
    ch = Chart(181, warmup=4)
    top, bot = GOLD + 7, GOLD - 5
    s = ch.i()
    ch.to(4, top - 0.4)
    t1 = ch.i()
    ch.to(5, bot + 0.4)
    b1 = ch.i()
    ch.to(5, top - 0.3)
    o = ch.last
    fake = ch.candle(o, o + 0.2, 2.6, 0.5)
    ch.to(5, bot + 0.6)
    b2 = ch.i()
    ch.to(4, GOLD + 1)
    mid = ch.i()
    ch.to(3, top - 0.5)
    ch.to(3, GOLD + 2)
    lines = [hline(top, 'Cạnh trên', RED, start=s), hline(bot, 'Cạnh dưới', GREEN, start=s)]
    steps = [
        step(b1, 'Giá không tạo được đỉnh cao hơn hay đáy thấp hơn: thị trường ĐI NGANG (sideway).', *lines),
        step(fake, 'Râu chọc qua cạnh trên rồi đóng cửa lại bên trong: phá vỡ GIẢ. Ai mua đuổi ở đây bị kẹt.',
             *lines, dot(fake, ch.c[fake][1], 'Phá giả', RED)),
        step(b2, 'Cách đánh sideway: Bán gần cạnh trên, Mua gần cạnh dưới, dừng lỗ ngoài vùng, mục tiêu cạnh đối diện.',
             *lines, arrow(b2, ch.c[b2][2], 'up', 'Mua cạnh dưới')),
        step(mid, 'Giá ở GIỮA vùng: không có lợi thế, đứng ngoài.', *lines, dot(mid, ch.c[mid][3], 'Giữa vùng', '#b2b5be')),
        step(ch.i(), 'Nhiều người mới thua nhiều nhất trong sideway vì tưởng mỗi cú chạy là xu hướng mới. Chỉ coi là phá khi nến đóng cửa ngoài vùng và giữ được.', *lines, hold=5),
    ]
    vid = video(ch, steps, start='2026-12-06T13:00')
    q = Chart(182, warmup=4)
    t, b = GOLD + 6, GOLD - 6
    q.to(4, t - 0.4)
    q.to(5, b + 0.4)
    q.to(5, t - 0.3)
    q.to(4, GOLD)
    stop = q.i()
    q.to(4, b + 0.5)
    q.to(3, GOLD - 1)
    quiz = make_quiz(q, stop, 'Giá đi ngang trong vùng 12 giá và đang nằm ngay giữa vùng. Bạn làm gì?', 'wait',
                     'Giữa vùng đi ngang không có lợi thế: lên hay xuống đều có thể. Chờ giá về gần cạnh trên hoặc cạnh dưới.',
                     marks=[hline(t, 'Cạnh trên', RED), hline(b, 'Cạnh dưới', GREEN)])
    return make_lesson(
        'sideway', 'Thị trường đi ngang', 'Sideway và phá vỡ giả', 'M5-H1', 5,
        ['Sideway: giá dao động giữa hai cạnh, không có đỉnh/đáy mới.', 'Giao dịch ở hai cạnh, đứng ngoài ở giữa.',
         'Coi chừng phá vỡ giả: chỉ tin khi nến đóng cửa ngoài vùng.'],
        [('Nhận biết', [
            'EMA đi ngang và giá cắt qua lại EMA liên tục; bảng Xu hướng đổi màu liên tục ở khung nhỏ. Đó là dấu hiệu đi ngang.',
            'Phần lớn thời gian thị trường đi ngang; xu hướng rõ ràng chiếm ít thời gian hơn bạn nghĩ.']),
         ('Lựa chọn an toàn', [
            'Người mới có thể bỏ qua sideway hoàn toàn và chỉ giao dịch khi có xu hướng rõ. Không giao dịch cũng là một quyết định.'])],
        ['Xác định được cạnh trên, cạnh dưới', 'Chỉ vào lệnh gần cạnh', 'Dừng lỗ ngoài vùng', 'Không đuổi theo râu phá vỡ'],
        ['Mua ở giữa vùng vì "cảm giác sắp tăng".', 'Coi mọi cú chọc qua cạnh là phá vỡ thật.'],
        vid, quiz)


def lesson_double():
    ch = Chart(191, warmup=4)
    ch.to(6, GOLD + 10)
    t1 = ch.i()
    o = ch.last
    ch.candle(o, o - 1.0, 1.2, 0.4)
    h1 = ch.hi(t1 - 1, ch.i())
    ch.to(4, GOLD + 2)
    neck = ch.lo(ch.i() - 2, ch.i())
    ch.to(4, h1[1] - 0.6)
    o = ch.last
    ch.candle(o, o - 1.2, 1.0, 0.4)
    h2 = ch.hi(ch.i() - 2, ch.i())
    ch.to(4, neck[1] + 1)
    o = ch.last
    brk = ch.candle(o, neck[1] - 3, 0.3, 0.4)
    ch.to(2, neck[1] - 1)
    ch.to(5, neck[1] - 10)
    steps = [
        step(h1[0] + 1, 'Giá tăng lên, tạo đỉnh thứ nhất.', dot(*h1, 'Đỉnh 1', GOLDC)),
        step(neck[0] + 1, 'Hồi xuống tạo đáy ở giữa: đây là ĐƯỜNG CỔ (neckline).', dot(*h1, 'Đỉnh 1', GOLDC), hline(neck[1], 'Đường cổ', '#b2b5be', start=neck[0])),
        step(h2[0] + 1, 'Giá lên lại nhưng KHÔNG vượt được đỉnh cũ: đỉnh 2 ngang hoặc thấp hơn. Người mua đã yếu.',
             dot(*h1, 'Đỉnh 1', GOLDC), dot(*h2, 'Đỉnh 2', RED), hline(neck[1], 'Đường cổ', '#b2b5be', start=neck[0])),
        step(brk, 'Nến đóng cửa dưới đường cổ: mô hình HAI ĐỈNH hoàn thành. Tín hiệu Bán.',
             dot(*h1, 'Đỉnh 1', GOLDC), dot(*h2, 'Đỉnh 2', RED), hline(neck[1], 'Đường cổ', RED, start=neck[0]),
             arrow(brk, ch.c[brk][1], 'down', 'Phá cổ')),
        step(ch.i(), 'Mục tiêu thường bằng chiều cao từ đỉnh đến đường cổ. Hai đáy là phiên bản ngược lại: tín hiệu Mua khi phá đường cổ đi lên.',
             dot(*h1, 'Đỉnh 1', GOLDC), dot(*h2, 'Đỉnh 2', RED), hline(neck[1], 'Đường cổ', RED, start=neck[0]),
             hline(neck[1] - (h1[1] - neck[1]), 'Mục tiêu', GREEN, start=brk), hold=5),
    ]
    vid = video(ch, steps, start='2026-12-07T09:00')
    q = Chart(192, warmup=4)
    q.to(6, GOLD - 10)
    l1 = q.lo(q.i() - 1, q.i())
    q.to(4, GOLD - 2)
    nk = q.hi(q.i() - 2, q.i())
    q.to(4, l1[1] + 0.6)
    q.to(4, nk[1] - 0.8)
    o = q.last
    q.candle(o, nk[1] + 2.8, 0.4, 0.3)
    stop = q.i()
    q.to(2, nk[1] + 1)
    q.to(5, nk[1] + 9)
    quiz = make_quiz(q, stop, 'Giá tạo hai đáy gần bằng nhau, nến vừa đóng cửa trên đường cổ. Bạn canh lệnh gì?', 'buy',
                     'Mô hình hai đáy hoàn thành khi phá đường cổ đi lên: canh Mua, có thể chờ giá retest đường cổ. Dừng lỗ dưới đường cổ hoặc dưới đáy.',
                     marks=[hline(nk[1], 'Đường cổ', GREEN)])
    return make_lesson(
        'hai-dinh', 'Mô hình hai đỉnh, hai đáy', 'Đảo chiều sau khi thất bại', 'M15-H4', 5,
        ['Hai đỉnh: giá không vượt được đỉnh cũ, phá đường cổ thì Bán.', 'Hai đáy: giá không thủng được đáy cũ, phá đường cổ thì Mua.',
         'Mô hình chỉ hoàn thành khi nến ĐÓNG CỬA qua đường cổ.'],
        [('Vì sao mô hình có tác dụng?', [
            'Lần thứ hai thất bại ở cùng mức giá cho thấy phe đang thắng đã hết sức. Phá đường cổ là lúc cấu trúc đổi chiều.',
            'Mô hình ở khung lớn (H1, H4) đáng tin hơn ở M1, M5.']),
         ('Vào lệnh', [
            'Cách 1: vào khi nến đóng cửa qua đường cổ. Cách 2: chờ giá quay lại retest đường cổ rồi vào, dừng lỗ ngắn hơn.'])],
        ['Hai đỉnh (đáy) gần cùng mức giá', 'Nến đóng cửa qua đường cổ', 'Có chỗ đặt dừng lỗ hợp lý', 'Mục tiêu ít nhất bằng chiều cao mô hình'],
        ['Vào lệnh khi đỉnh 2 vừa hình thành, chưa phá đường cổ.', 'Nhìn đâu cũng thấy hai đỉnh.'],
        vid, quiz)


# ===================================================================== PART 4
def lesson_psychology():
    ch = Chart(201, warmup=4)
    ch.walk(8, 0.2, 1.0)
    o = ch.last
    ch.candle(o, o + 5, 0.5, 0.3)
    ch.candle(ch.last, ch.last + 6, 0.6, 0.3)
    fomo = ch.candle(ch.last, ch.last + 4, 1.4, 0.3)
    ch.to(6, ch.c[fomo][3] - 12)
    drop = ch.i()
    ch.to(4, ch.last - 5)
    end = ch.i()
    steps = [
        step(fomo, 'Ba nến xanh dài liên tiếp, ai cũng nói "vàng lên mạnh". Cảm giác sợ lỡ cơ hội (FOMO) thôi thúc bạn Mua NGAY.',
             arrow(fomo, ch.c[fomo][1], 'down', 'FOMO mua đuổi', RED)),
        step(drop, 'Mua đuổi ở đỉnh, không có điểm dừng lỗ hợp lý. Giá quay đầu, lệnh lỗ nhanh.',
             hline(ch.c[fomo][3], 'Giá mua đuổi', RED, start=fomo), zone(ch.c[fomo][3], ch.c[drop][3], fomo, drop, 'Lỗ', RED)),
        step(end, 'Rồi "gồng lỗ", dời dừng lỗ ra xa, hoặc vào thêm lệnh để "gỡ". Đây là cách tài khoản cháy nhiều nhất.',
             hline(ch.c[fomo][3], 'Giá mua đuổi', RED, start=fomo), zone(ch.c[fomo][3], ch.c[end][3], fomo, end, 'Gồng lỗ', RED)),
        step(ch.i(), 'Thuốc chữa: chỉ vào lệnh theo checklist, chấp nhận bỏ lỡ, dừng giao dịch sau 2-3 lệnh thua liên tiếp trong ngày, và ghi NHẬT KÝ mọi lệnh.', hold=6),
    ]
    vid = video(ch, steps, start='2026-12-08T20:00')
    q = Chart(202, warmup=4)
    q.walk(10, -0.4, 1.2)
    stop = q.i()
    q.walk(6, 0.1, 1.4)
    quiz = make_quiz(q, stop, 'Bạn vừa thua 3 lệnh liên tiếp trong ngày và đang rất cay cú. Bạn thấy một kèo "chắc chắn". Bạn làm gì?', 'c',
                     'Sau chuỗi thua, cảm xúc đang lái quyết định. Nghỉ, xem lại nhật ký và quay lại vào ngày mai. Tăng lot để gỡ là con đường nhanh nhất đến cháy tài khoản.',
                     options=[('a', 'Vào gấp đôi lot để gỡ'), ('b', 'Vào ngay với lot bình thường'), ('c', 'Dừng hôm nay, xem lại nhật ký')])
    return make_lesson(
        'tam-ly', 'Tâm lý giao dịch', 'FOMO, gồng lỗ, trả thù thị trường', 'Mọi khung', 5,
        ['FOMO: sợ lỡ cơ hội nên mua đuổi, bán đuổi.', 'Gồng lỗ, dời dừng lỗ, gấp lot để gỡ: đường tắt tới cháy tài khoản.',
         'Kỷ luật: checklist, giới hạn lệnh thua mỗi ngày, nhật ký.'],
        [('Nhật ký giao dịch', [
            'Ghi mỗi lệnh: ngày giờ, khung, lý do vào, điểm vào, SL, TP, kết quả, ảnh chụp chart và cảm xúc lúc đó.',
            'Cuối tuần đọc lại: lệnh thua do phương pháp hay do phá luật? Phần lớn người mới thua vì phá luật.']),
         ('Luật cá nhân', [
            'Ví dụ: tối đa 3 lệnh mỗi ngày; thua 2 lệnh liên tiếp thì nghỉ; không giao dịch khi mệt, buồn ngủ hoặc đang nóng giận.'])],
        ['Vào lệnh vì đủ checklist, không vì cảm giác', 'Có giới hạn số lệnh thua mỗi ngày', 'Không dời dừng lỗ ra xa', 'Ghi nhật ký sau mỗi lệnh'],
        ['Tăng khối lượng sau khi thua để gỡ.', 'Không ghi nhật ký nên lặp lại một lỗi nhiều lần.'],
        vid, quiz)


def lesson_plan():
    ch = Chart(211, warmup=6)
    ch.to(8, GOLD + 12)
    top = ch.hi(ch.i() - 3, ch.i())
    ch.to(6, GOLD + 4)
    pull = ch.i()
    zt, zb = GOLD + 5, GOLD + 2.5
    o = ch.last
    small = ch.candle(o, o - 1.0, 0.3, 0.6)
    o = ch.last
    eng = ch.candle(o - 0.2, ch.c[small][0] + 2.2, 0.4, 0.4)
    entry = ch.c[eng][3]
    sl = min(ch.c[small][2], ch.c[eng][2]) - 0.6
    risk = entry - sl
    tp = entry + 2 * risk
    ch.to(4, entry + risk + 0.4)
    be = ch.i()
    ch.to(3, entry + risk * 0.6)
    ch.to(5, tp + 0.5)
    hit = ch.i()
    ch.to(2, tp - 1)
    base_marks = lambda: [hline(entry, 'Vào', BLUE, start=eng), hline(tp, 'TP 1:2', GREEN, start=eng)]
    steps = [
        step(top[0] + 1, 'Bước 1 · Xu hướng: bảng Xu hướng H1, M15 đang TĂNG. Chỉ tìm lệnh Mua.', dot(*top, 'Đỉnh mới', GREEN)),
        step(pull, 'Bước 2 · Vùng: chờ giá hồi về vùng hỗ trợ / RT / EMA, không mua đuổi.', zone(zt, zb, pull - 5, pull + 6, 'Vùng chờ', GOLDC)),
        step(eng, 'Bước 3 · Tín hiệu: nến nhấn chìm tăng ngay tại vùng. Đủ checklist mới vào.',
             zone(zt, zb, pull - 5, pull + 6, 'Vùng chờ', GOLDC), box(small, eng, 'Nhấn chìm', GREEN)),
        step(eng + 1, 'Bước 4 · Lệnh: SL dưới đáy cặp nến, TP gấp đôi khoảng SL, khối lượng theo 1% vốn.',
             *base_marks(), hline(sl, 'SL', RED, start=eng)),
        step(be, 'Bước 5 · Quản lý: giá đi được 1 lần khoảng SL (1R), dời SL về điểm vào (hòa vốn). Lệnh giờ không thể lỗ.',
             hline(tp, 'TP 1:2', GREEN, start=eng), hline(entry, 'SL dời về điểm vào', GOLDC, start=eng)),
        step(hit, 'Chạm TP. Bước 6 · Ghi nhật ký: lý do vào, ảnh chart, kết quả, cảm xúc.', *base_marks(), arrow(hit, tp, 'up', 'TP')),
        step(ch.i(), 'Quy trình này lặp lại cho MỌI lệnh. Thiếu một bước thì không vào.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-09T14:00')
    q = Chart(212, warmup=4)
    q.walk(10, 0.5, 1.2)
    stop = q.i()
    q.walk(5, 0.4, 1.2)
    quiz = make_quiz(q, stop, 'Trong quy trình một lệnh, việc nào phải làm ĐẦU TIÊN?', 'a',
                     'Luôn bắt đầu bằng xu hướng khung lớn để biết nên tìm Mua hay Bán. Vùng, tín hiệu và khối lượng đến sau.',
                     options=[('a', 'Xác định xu hướng khung lớn'), ('b', 'Chọn khối lượng thật lớn'), ('c', 'Đặt TP thật xa')])
    return make_lesson(
        'quy-trinh', 'Quy trình một lệnh', 'Tổng hợp từ A đến Z', 'M5-H1', 6,
        ['1 Xu hướng · 2 Vùng · 3 Tín hiệu · 4 Lệnh (SL, TP, khối lượng) · 5 Quản lý · 6 Nhật ký.',
         'Thiếu một bước thì không vào lệnh.', 'Dời dừng lỗ về hòa vốn khi lệnh đi được 1R.'],
        [('Kế hoạch giao dịch', [
            'Viết ra giấy: giao dịch khung nào, giờ nào, dùng tín hiệu nào, rủi ro bao nhiêu % mỗi lệnh, tối đa mấy lệnh một ngày.',
            'Kế hoạch giúp bạn ra quyết định trước khi cảm xúc kịp chen vào.']),
         ('Đánh giá', [
            'Sau 20-30 lệnh mới đánh giá phương pháp. 2-3 lệnh thua liên tiếp chưa nói lên điều gì nếu bạn làm đúng quy trình.',
            'Tập trên tài khoản demo hoặc lot nhỏ nhất cho đến khi làm đúng quy trình một cách tự nhiên.'])],
        ['Xu hướng khung lớn đã rõ', 'Giá đang ở vùng', 'Có tín hiệu nến tại vùng', 'SL, TP, khối lượng đã tính',
         'Biết khi nào dời SL về hòa vốn', 'Ghi nhật ký sau lệnh'],
        ['Bỏ qua bước xu hướng, vào ngược khung lớn.', 'Đổi phương pháp sau mỗi lệnh thua.'],
        vid, quiz)


# ===================================================================== PART 2 (volume, supply/demand)
def lesson_volume():
    ch = Chart(221, warmup=4)
    res = GOLD + 8
    s0 = ch.i()
    ch.to(4, res - 0.4)
    t1 = ch.i()
    ch.to(4, GOLD + 2)
    ch.to(4, res - 0.3)
    t2 = ch.i()
    ch.to(3, GOLD + 3)
    ch.to(3, res - 1)
    o = ch.last
    fake = ch.vol(ch.candle(o, res + 1.4, 0.8, 0.3), 0.55)
    o = ch.last
    back = ch.candle(o, res - 3.5, 0.3, 0.6)
    ch.to(4, GOLD + 2.5)
    ch.to(4, res - 0.8)
    o = ch.last
    real = ch.vol(ch.candle(o, res + 5.5, 0.4, 0.3), 3.2)
    ch.vol(ch.candle(ch.last, ch.last + 2.5, 0.8, 0.4), 1.8)
    ch.to(5, res + 14)
    ch.to(3, res + 19)
    o = ch.last
    climax = ch.vol(ch.candle(o, o + 6, 1.2, 0.4), 3.6)
    o = ch.last
    rev = ch.vol(ch.candle(o, o - 7, 0.8, 0.5), 2.4)
    ch.to(5, res + 11)
    lv = hline(res, 'Kháng cự', RED, start=t1)
    steps = [
        step(t2, 'Cột dưới đáy chart là KHỐI LƯỢNG (Vol): có bao nhiêu giao dịch trong mỗi nến. Cột cao = nhiều người tham gia.', lv),
        step(fake, 'Giá vượt kháng cự nhưng cột Vol THẤP: ít người tham gia, lực mua yếu.', lv, vbar(fake, 'Vol thấp', RED)),
        step(back, 'Đóng cửa ngược vào trong: phá vỡ GIẢ. Vol thấp là lời cảnh báo từ trước.', lv, vbar(fake, 'Vol thấp', RED),
             arrow(back, ch.c[back][1], 'down', 'Phá giả', RED)),
        step(real, 'Lần này nến thân dài phá kháng cự với Vol CAO gấp 3 lần: tiền lớn vào thật. Phá vỡ đáng tin hơn nhiều.',
             lv, vbar(real, 'Vol cao', GREEN), arrow(real, ch.c[real][2], 'up', 'Phá thật')),
        step(climax, 'Sau một đợt tăng dài, nến tăng cuối cùng có Vol RẤT LỚN (cao trào): người mua cuối cùng đã vào hết.',
             vbar(climax, 'Cao trào', GOLDC), dot(climax, ch.c[climax][1], 'Đỉnh?', GOLDC)),
        step(rev, 'Ngay sau đó nến đỏ cũng Vol lớn: người bán chốt lời. Cao trào Vol cuối xu hướng thường báo hiệu đảo chiều hoặc điều chỉnh.',
             vbar(climax, '', GOLDC), vbar(rev, 'Bán mạnh', RED), dot(climax, ch.c[climax][1], 'Đỉnh', GOLDC)),
        step(ch.i(), 'Ghi nhớ: Vol xác nhận lực. Phá vỡ có Vol cao thì tin; phá vỡ Vol thấp thì nghi; Vol đột biến cuối xu hướng thì cẩn thận.', hold=6),
    ]
    vid = video(ch, steps, start='2026-12-10T14:00',
                note='Vàng giao dịch phi tập trung nên Vol trên chart là khối lượng tick của sàn, dùng để so sánh tương đối.')
    q = Chart(222, warmup=4)
    sup = GOLD - 7
    q.to(4, sup + 0.4)
    q.to(4, GOLD)
    q.to(4, sup + 0.3)
    q.to(3, GOLD - 1)
    q.to(3, sup + 1)
    o = q.last
    q.vol(q.candle(o, sup - 1.5, 0.3, 0.8), 0.5)
    stop = q.i()
    q.candle(q.last, sup + 3, 0.4, 0.5)
    q.to(5, GOLD + 2)
    quiz = make_quiz(q, stop, 'Giá vừa đóng cửa dưới hỗ trợ, nhưng cột Vol của nến phá rất THẤP. Bạn làm gì?', 'wait',
                     'Phá vỡ với Vol thấp dễ là phá vỡ giả. Không Bán đuổi; chờ nến tiếp theo xác nhận. Ở đây giá quay lên lại trên hỗ trợ.',
                     marks=[hline(sup, 'Hỗ trợ', GREEN), vbar(stop, 'Vol thấp', RED)], start='2026-12-11T15:00')
    return make_lesson(
        'khoi-luong', 'Khối lượng giao dịch (Vol)', 'Xác nhận phá vỡ và cao trào', 'M5-H1', 6,
        ['Vol cho biết bao nhiêu giao dịch diễn ra trong mỗi nến.', 'Phá vỡ có Vol cao: đáng tin. Phá vỡ Vol thấp: dễ là phá vỡ giả.',
         'Vol đột biến cuối một xu hướng dài: dấu hiệu cạn lực, dễ đảo chiều.'],
        [('Đọc Vol thế nào?', [
            'Không nhìn con số tuyệt đối, chỉ so sánh: cột Vol hiện tại cao hay thấp hơn khoảng 10-20 cột trước đó?',
            'Xu hướng khỏe: nhịp đi theo xu hướng có Vol lớn, nhịp hồi có Vol nhỏ. Nếu nhịp hồi lại có Vol lớn hơn nhịp chính, xu hướng đang yếu.']),
         ('Vol với vàng', [
            'Vàng giao ngay (XAUUSD) không có sàn tập trung, nên Vol trên chart là khối lượng tick (số lần giá thay đổi) của sàn cung cấp dữ liệu. Nó vẫn phản ánh tốt lúc thị trường sôi động hay vắng.',
            'Vol tăng mạnh vào đầu phiên Âu, phiên Mỹ và lúc ra tin. Vol phiên Á thấp là bình thường, không phải tín hiệu.'])],
        ['So sánh Vol nến tín hiệu với các nến trước', 'Phá vỡ cần Vol cao hơn trung bình', 'Cẩn thận khi Vol đột biến sau đợt chạy dài',
         'Nhịp hồi Vol nhỏ là hồi khỏe'],
        ['Xem con số Vol tuyệt đối thay vì so sánh.', 'Coi Vol cao lúc ra tin là tín hiệu vào lệnh.'],
        vid, quiz)


def lesson_supply_demand():
    ch = Chart(231, warmup=4)
    ch.to(5, GOLD - 4)
    ch.to(3, GOLD - 7)
    b0 = ch.i() + 1
    for _ in range(4):
        o = ch.last
        ch.vol(ch.candle(o, o + ch.rng.uniform(-0.8, 0.8), 0.5, 0.5), 0.6)
    b1 = ch.i()
    base_hi = max(ch.c[k][1] for k in range(b0, b1 + 1))
    base_lo = min(ch.c[k][2] for k in range(b0, b1 + 1))
    o = ch.last
    imp = ch.vol(ch.candle(o, o + 7, 0.3, 0.3), 3.0)
    ch.vol(ch.candle(ch.last, ch.last + 5, 0.4, 0.3), 2.2)
    ch.to(4, GOLD + 9)
    top = ch.i()
    ch.to(6, base_hi + 0.4)
    touch = ch.i()
    o = ch.last
    conf = ch.candle(o, o + 3, 0.4, 1.3)
    ch.to(6, GOLD + 12)
    z = lambda lbl='Vùng cầu': zone(base_hi, base_lo, b0, None, lbl, GREEN)
    steps = [
        step(b1, 'Giá đi ngang vài nến nhỏ, Vol thấp: một NỀN giá. Người mua lớn đang gom hàng.', box(b0, b1, 'Nền giá', GOLDC)),
        step(imp + 1, 'Rồi giá bật đi rất mạnh, nến thân dài, Vol cao. Nhiều lệnh mua lớn vẫn còn ở vùng nền này.',
             box(b0, b1, 'Nền giá', GOLDC), vbar(imp, 'Vol cao', GREEN), arrow(imp, ch.c[imp][2], 'up', 'Bật mạnh')),
        step(top, 'Vùng nền trước cú bật mạnh gọi là VÙNG CẦU (demand). Vẽ từ đỉnh đến đáy của nền.', z()),
        step(touch, 'Giá quay lại vùng lần ĐẦU TIÊN: chỗ canh Mua, giống như một hỗ trợ có lý do rõ ràng.', z()),
        step(conf, 'Nến xanh bật lên từ vùng: vào Mua, dừng lỗ dưới đáy vùng.', z(),
             arrow(conf, ch.c[conf][2], 'up', 'Vào'), hline(base_lo - 0.6, 'SL', RED, start=conf - 2)),
        step(ch.i(), 'Ngược lại, nền giá trước một cú GIẢM mạnh là VÙNG CUNG (supply), chỗ canh Bán. Vùng chạm càng nhiều lần càng yếu.', z(), hold=5),
    ]
    vid = video(ch, steps, start='2026-12-11T09:00')
    q = Chart(232, warmup=4)
    q.to(5, GOLD + 5)
    a0 = q.i() + 1
    for _ in range(4):
        o = q.last
        q.vol(q.candle(o, o + q.rng.uniform(-0.8, 0.8), 0.5, 0.5), 0.6)
    a1 = q.i()
    zt = max(q.c[k][1] for k in range(a0, a1 + 1))
    zb = min(q.c[k][2] for k in range(a0, a1 + 1))
    o = q.last
    q.vol(q.candle(o, o - 7, 0.3, 0.3), 3.0)
    q.vol(q.candle(q.last, q.last - 5, 0.3, 0.4), 2.0)
    q.to(4, GOLD - 8)
    q.to(6, zb - 0.3)
    o = q.last
    q.candle(o, o - 2.2, 1.6, 0.4)
    stop = q.i()
    q.to(6, GOLD - 12)
    quiz = make_quiz(q, stop, 'Giá hồi lên chạm lần đầu vùng nền trước một cú giảm mạnh, nến vừa có râu trên dài. Bạn canh lệnh gì?', 'sell',
                     'Nền giá trước cú giảm mạnh là vùng cung. Lần chạm đầu tiên có nến từ chối là chỗ canh Bán, dừng lỗ trên đỉnh vùng.',
                     marks=[zone(zt, zb, a0, None, 'Vùng cung', RED)], start='2026-12-12T09:00')
    return make_lesson(
        'cung-cau', 'Vùng cung, vùng cầu', 'Nền giá trước cú chạy mạnh', 'M15-H4', 6,
        ['Vùng cầu: nền giá ngay trước một cú TĂNG mạnh. Vùng cung: nền giá trước một cú GIẢM mạnh.',
         'Lần quay lại vùng đầu tiên là đẹp nhất.', 'Cú rời vùng càng mạnh (thân dài, Vol cao), vùng càng có giá trị.'],
        [('Khác gì hỗ trợ, kháng cự?', [
            'Hỗ trợ/kháng cự là mức giá bị chạm nhiều lần. Vùng cung cầu là nơi giá bắt đầu một cú chạy mạnh: chỉ cần một lần là đủ để vẽ.',
            'Hai cách nhìn bổ sung cho nhau: vùng cầu trùng hỗ trợ cũ, vùng RT hay EMA là chỗ rất đáng chú ý.']),
         ('Vẽ vùng', [
            'Tìm cú chạy mạnh, lùi lại tìm vài nến nhỏ ngay trước nó. Vẽ hộp từ đỉnh đến đáy các nến nền đó (tính cả râu).',
            'Vùng đã bị giá chạm 2-3 lần hoặc bị nến đóng cửa xuyên qua thì bỏ, không dùng nữa.'])],
        ['Có cú chạy mạnh rời khỏi vùng', 'Vùng chưa bị chạm lại hoặc mới chạm lần đầu', 'Cùng chiều xu hướng khung lớn',
         'Có nến xác nhận tại vùng', 'Dừng lỗ phía ngoài vùng'],
        ['Vẽ vùng ở chỗ giá đi lừ đừ, không có cú chạy mạnh.', 'Tiếp tục dùng vùng đã bị chạm nhiều lần.'],
        vid, quiz)
