# Part 6: advanced lessons. Same building blocks as the other lesson files.
from build_lessons import (
    Chart, GOLD, GREEN, RED, GOLDC, BLUE, video, step, hline, zone, dot, vbar,
)
from lessons_more import make_lesson, make_quiz


# ------------------------------------------ Asian range, sweep, confirmation
def lesson_asia_sweep():
    ch = Chart(601, frame='M15', warmup=4, warm_noise=0.8)
    top, bot = GOLD + 7, GOLD - 7
    a = ch.i() + 1
    ch.to(5, top - 1, 0.8, 0.5)
    ch.to(6, bot + 1.2, 0.8, 0.5)
    ch.to(6, top - 1.6, 0.8, 0.5)
    ch.to(6, bot + 1, 0.8, 0.5)
    ch.to(4, GOLD + 1, 0.8, 0.5)
    ch.to(5, GOLD - 2, 0.6, 0.4)
    asia_end = ch.i()
    hi, lo = ch.hi(a, asia_end), ch.lo(a, asia_end)
    ch.candle(ch.last, ch.last + 1.4, 0.5, 0.4)
    swing = ch.hi(ch.i(), ch.i())
    ch.candle(ch.last, lo[1] + 1.2, 0.3, 0.4)
    o = ch.last
    sweep = ch.vol(ch.candle(o, lo[1] + 0.9, 0.4, 4.6), 2.6)
    ch.candle(ch.last, ch.last + 0.9, 0.6, 0.7)
    wait = ch.i()
    o = ch.last
    choch = ch.vol(ch.candle(o, swing[1] + 1.8, 0.4, 0.3), 1.9)
    ch.candle(ch.last, ch.last - 1.5, 0.4, 0.4)
    ch.candle(ch.last, swing[1] - 0.9, 0.3, 0.5)
    retest = ch.i()
    entry = ch.c[retest][3]
    sl = ch.c[sweep][2] - 1
    risk = entry - sl
    target = entry + risk * 2
    ch.to(5, hi[1] + 1, 0.8, 0.5)
    ch.to(3, hi[1] - 1.5, 0.6, 0.5)
    ch.to(5, target + 1, 0.7, 0.4)
    end = ch.i()

    box = lambda: zone(hi[1], lo[1], a, asia_end, 'Vùng giá phiên Á', BLUE)
    high = lambda: hline(hi[1], 'Đỉnh Á', RED, start=hi[0])
    low = lambda: hline(lo[1], 'Đáy Á', GREEN, start=lo[0])
    steps = [
        step(a + 12, 'Buổi sáng, vàng thường đi trong một khoảng hẹp hơn buổi tối. Khoảng này gọi là vùng giá phiên Á. Ta chưa vào lệnh, chỉ quan sát.'),
        step(asia_end, 'Hết phiên Á, đánh dấu hai mức: đỉnh cao nhất và đáy thấp nhất. Bên ngoài hai mức này là nơi nhiều người đặt dừng lỗ.',
             box(), high(), low()),
        step(asia_end, 'Trước khi chờ lệnh, mở khung H1 và H4. Ví dụ này xu hướng lớn đang TĂNG, nên ta chỉ quan tâm cú quét ở phía ĐÁY.',
             box(), low()),
        step(sweep, 'Phiên Âu mở cửa. Giá đâm thủng đáy Á rồi đóng cửa trở lại bên trong. Đây là cú QUÉT: dừng lỗ dưới đáy đã bị khớp.',
             box(), low(), dot(sweep, ch.c[sweep][2], 'Quét đáy Á', RED, 'below'), vbar(sweep, 'Vol lớn', GOLDC)),
        step(wait, 'Dừng lại ở đây! Cú quét KHÔNG có nghĩa là giá sẽ đảo chiều. Rất nhiều lần giá nghỉ một chút rồi đi tiếp. Ta cần thêm bằng chứng.',
             low(), hline(swing[1], 'Đỉnh nhỏ trước cú quét', GOLDC, start=swing[0])),
        step(choch, 'Bằng chứng: nến ĐÓNG CỬA vượt đỉnh nhỏ trước cú quét. Nhịp giảm ngắn hạn đã gãy, cấu trúc nhỏ đổi chiều.',
             low(), hline(swing[1], 'Mức bị phá', GOLDC, start=swing[0]), dot(choch, ch.c[choch][1], 'Đổi cấu trúc', GREEN)),
        step(retest, 'Không đuổi theo nến. Chờ giá hồi về mức vừa phá rồi mới vào Mua. Dừng lỗ đặt dưới râu của cú quét, có thêm khoảng đệm.',
             hline(entry, 'Vào', BLUE, start=retest), hline(sl, 'Dừng lỗ', RED, start=sweep)),
        step(end, 'Mục tiêu đầu là đỉnh Á, mục tiêu sau là hai lần rủi ro. Ở mục tiêu đầu, chốt một phần theo kế hoạch đã viết sẵn.',
             high(), hline(entry, 'Vào', BLUE, start=retest), hline(sl, 'Dừng lỗ', RED, start=sweep), hline(target, 'Mục tiêu 2R', GREEN, start=retest)),
        step(end, 'Đây là ví dụ đẹp để dễ học. Ngoài thực tế, mẫu này thua khá nhiều. Hãy đọc phần số liệu bên dưới trước khi dùng tiền thật.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-01T06:00')

    q = Chart(602, frame='M15', warmup=4, warm_noise=0.8)
    b = q.i() + 1
    q.to(6, GOLD + 5, 0.8, 0.5)
    q.to(7, GOLD - 5, 0.8, 0.5)
    q.to(7, GOLD + 4.5, 0.8, 0.5)
    q.to(6, GOLD + 1, 0.8, 0.5)
    qe = q.i()
    qh, ql = q.hi(b, qe), q.lo(b, qe)
    q.candle(q.last, qh[1] - 1, 0.3, 0.4)
    q.vol(q.candle(q.last, qh[1] - 0.8, 3.6, 0.4), 2.4)
    stop = q.i()
    q.candle(q.last, q.last - 0.8, 0.5, 0.6)
    q.to(7, qh[1] + 9, 0.8, 0.5)
    quiz = make_quiz(
        q, stop,
        'Xu hướng H1 đang TĂNG. Giá vừa quét lên trên đỉnh Á rồi đóng cửa lại bên trong. Chưa có nến nào phá đáy nhỏ gần nhất. Bạn làm gì?', 'b',
        'Mới chỉ có cú quét, chưa có đổi cấu trúc, lại còn ngược xu hướng H1. Đứng ngoài là đúng: ở ví dụ này giá nghỉ một nến rồi chạy tiếp lên.',
        start='2026-12-02T08:15',
        marks=[zone(qh[1], ql[1], b, qe, 'Vùng giá phiên Á', BLUE)],
        options=[('a', 'Bán ngay vì đã quét đỉnh'), ('b', 'Đứng ngoài, chờ thêm bằng chứng'), ('c', 'Bán gấp đôi khối lượng')])
    return make_lesson(
        'quet-phien-a', 'Quét vùng giá phiên Á', 'Thanh khoản, đổi cấu trúc và sự thật về tỷ lệ thắng', 'M5-M15', 9,
        ['Đỉnh và đáy phiên Á là nơi nhiều dừng lỗ tập trung, phiên Âu hay chạm tới.',
         'Cú quét chỉ là lời nhắc chú ý. Phải có nến đóng cửa đổi cấu trúc mới xét vào lệnh.',
         'Đo thử 47 ngày gần đây: vào ngược ngay sau cú quét bị lỗ trung bình. Đừng tin mẫu này một cách mù quáng.'],
        [('Vì sao có vùng giá phiên Á?', [
            'Từ sáng tới đầu giờ chiều, London và New York chưa mở cửa nên vàng thường đi chậm hơn. Giá tạo ra một đỉnh và một đáy mà ai mở chart cũng thấy.',
            'Người Mua đặt dừng lỗ dưới đáy, người Bán đặt dừng lỗ trên đỉnh. Người chờ phá vỡ cũng đặt lệnh Stop ở đúng hai chỗ đó. Nhiều lệnh dồn vào một chỗ gọi là THANH KHOẢN.']),
         ('Làm từng bước', [
            '1. Khoảng 14:00 giờ Việt Nam (15:00 vào mùa đông), kẻ đỉnh và đáy từ đầu buổi sáng.',
            '2. Xem xu hướng H1 và H4. Xu hướng tăng thì chỉ chờ quét đáy; xu hướng giảm thì chỉ chờ quét đỉnh.',
            '3. Chờ giá vượt mức rồi ĐÓNG CỬA trở lại bên trong. Đóng cửa hẳn bên ngoài là phá vỡ thật, bỏ mẫu này.',
            '4. Chờ nến đóng cửa phá đỉnh nhỏ (khi canh Mua) hoặc đáy nhỏ (khi canh Bán) có trước cú quét.',
            '5. Chờ hồi về mức vừa phá. Dừng lỗ ngoài râu cú quét. Khoảng dừng lỗ quá rộng so với vốn thì bỏ lệnh.']),
         ('Số liệu thật, không tô hồng', [
            'Chúng tôi đo trên giá vàng tương lai (GC) khung M5 của 47 ngày giao dịch gần đây, tính từ 14:00. Có 32 ngày giá vượt đỉnh hoặc đáy Á trong buổi chiều, và 27 ngày giá đóng cửa trở lại bên trong trong vòng 1 giờ.',
            'Vào lệnh ngược lại ngay lúc đó, chốt ở 1R: thắng 44%, trung bình lỗ khoảng 0,2R mỗi lệnh. Chờ thêm đổi cấu trúc (13 lệnh) cũng chưa có lãi.',
            'Số lệnh còn ít nên chưa thể kết luận chắc chắn, và phép đo này chưa lọc theo xu hướng H1. Nhưng nó đủ để thấy: mẫu nhìn đẹp trên hình không đồng nghĩa với có lãi.']),
         ('Khi nào bỏ qua?', [
            'Sắp có CPI, NFP hoặc FOMC: cú vượt đỉnh đáy lúc này thường là do tin.',
            'Vùng giá phiên Á đã rất rộng, giá đi gần hết biên độ thường ngày: phần còn lại không đủ cho mục tiêu.',
            'Giá đã quét cả hai đầu: thị trường đang nhiễu.']),
         ('Bài tập', [
            'Mở lại 20 ngày gần nhất trên khung M15. Mỗi ngày ghi 4 cột: có quét không, có đóng cửa trở lại không, có đổi cấu trúc không, kết quả mấy R.',
            'Chỉ khi bảng của chính bạn có lãi sau khi trừ spread, và đủ ít nhất 50 lệnh, mới nghĩ tới lot nhỏ nhất trên tài khoản thật.'])],
        ['Đã kẻ đỉnh và đáy phiên Á', 'Cú quét cùng phía với xu hướng H1, H4', 'Nến đã ĐÓNG CỬA trở lại bên trong', 'Nến đã đóng cửa đổi cấu trúc', 'Không có tin mạnh sắp ra', 'Dừng lỗ ngoài râu cú quét và đã tính lot'],
        ['Bán ngay khi giá vừa chạm đỉnh Á.', 'Coi mọi cú quét là đảo chiều.', 'Dời dừng lỗ ra xa khi giá quét thêm lần nữa.'],
        vid, quiz)
