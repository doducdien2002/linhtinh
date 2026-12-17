# Practical lessons: broker safety, MT5, lot sizing, demo/backtest practice,
# using the KIM CHỈ VÀNG chart, and managing a running trade.
# Imported by build_lessons.py.
from build_lessons import (
    Chart, GOLD, GREEN, RED, GOLDC, BLUE, video, step, hline, zone, dot, arrow, box, line, vbar,
)
from lessons_more import make_quiz, make_lesson

GREY = '#b2b5be'


def vn(x, d=1):
    """Vietnamese decimal: 4,6 instead of 4.6."""
    return f'{x:.{d}f}'.replace('.', ',')


# ------------------------------------------------------------------ safety
def lesson_broker_safety():
    ch = Chart(301, warmup=4)
    ch.walk(6, 0.4, 1.0)
    o = ch.last
    ch.candle(o, o + 4, 0.4, 0.3)
    ch.candle(ch.last, ch.last + 3, 0.8, 0.3)
    call = ch.i()
    top = ch.c[call][3]
    ch.to(5, top - 9)
    drop = ch.i()
    ch.to(4, top - 13)
    steps = [
        step(call, 'Một nhóm "kèo VIP" nhắn: "Mua ngay, cam kết lãi 30% mỗi tháng, nạp tiền vào tài khoản này để được hỗ trợ".',
             arrow(call, ch.c[call][1], 'down', 'Kèo VIP: Mua!', RED)),
        step(drop, 'Không ai biết chắc giá sẽ đi đâu. Hứa lãi cố định là dấu hiệu lừa đảo, dù họ khoe ảnh lãi đẹp đến đâu.',
             hline(top, 'Giá "kèo VIP"', RED, start=call), zone(top, ch.c[drop][3], call, drop, 'Lỗ', RED)),
        step(drop + 1, 'Sàn thật có GIẤY PHÉP của cơ quan tài chính (như FCA Anh, ASIC Úc, CySEC Síp). Tra số giấy phép trên chính trang của cơ quan đó, không tin ảnh chụp.'),
        step(drop + 2, 'Ví dụ Exness, VT Markets, GTC đều có công ty được cấp phép tốt, nhưng tài khoản người Việt thường mở ở công ty con tại Seychelles, Mauritius hay Vanuatu: được bảo vệ ít hơn. Xem tên công ty ghi trên hợp đồng của BẠN.'),
        step(drop + 3, 'Nạp ít, RÚT THỬ trước. Sàn ma thường cho số dư tăng đẹp nhưng không rút được, hoặc đòi "phí mở khóa" mới cho rút.'),
        step(drop + 4, 'Không đưa mật khẩu, mã OTP cho ai. Không nhận "ủy thác", không cho người khác giao dịch hộ tài khoản của mình.', hold=4),
        step(ch.i(), 'Lưu ý: giao dịch vàng qua sàn nước ngoài chưa được cấp phép tại Việt Nam. Rủi ro mất tiền, kể cả do sàn, là của người giao dịch.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-12T19:00')
    q = Chart(302, warmup=4)
    q.walk(10, 0.3, 1.1)
    stop = q.i()
    q.walk(5, 0.2, 1.1)
    quiz = make_quiz(q, stop, 'Bạn nạp 200$, số dư lên 900$ sau 1 tuần. Khi rút, sàn báo phải nộp thêm 150$ "phí mở khóa". Bạn làm gì?', 'c',
                     'Đòi nộp thêm tiền mới cho rút là dấu hiệu sàn lừa đảo kinh điển. Nộp thêm thường chỉ mất thêm tiền. Dừng nạp, lưu bằng chứng và báo cơ quan chức năng.',
                     options=[('a', 'Nộp 150$ để rút 900$'), ('b', 'Nạp thêm để giao dịch tiếp'), ('c', 'Dừng nạp, lưu bằng chứng, báo cơ quan chức năng')])
    return make_lesson(
        'an-toan-san', 'Chọn sàn và giữ an toàn tiền', 'Giấy phép, nạp rút, nhận biết lừa đảo', 'Cơ bản', 5,
        ['Sàn thật có giấy phép tra được trên trang cơ quan cấp phép.', 'Nạp ít và rút thử trước khi nạp nhiều.',
         'Không tin cam kết lãi, không ủy thác, không đưa mật khẩu hay OTP.'],
        [('Kiểm tra giấy phép', [
            'Tìm số giấy phép ở cuối trang web của sàn, rồi tự mở trang của cơ quan cấp phép (FCA, ASIC, CySEC...) để tra số đó. Tên công ty và tên miền phải khớp.',
            'Một sàn có thể có nhiều công ty con; giấy phép của công ty con ở nơi khác không bảo vệ tài khoản mở ở công ty không có giấy phép.']),
         ('Ví dụ một số sàn lớn nhiều người Việt dùng', [
            'Exness: công ty con có giấy phép FCA (Anh), CySEC (Síp), FSCA (Nam Phi); tài khoản khách quốc tế thường thuộc Exness (SC) Ltd, giấy phép FSA Seychelles.',
            'VT Markets: có giấy phép ASIC (Úc), FSCA (Nam Phi); tài khoản khách quốc tế thường thuộc VT Markets Ltd, giấy phép FSC Mauritius.',
            'GTC (GTCFX): tập đoàn có công ty liên kết được FCA (Anh), ASIC (Úc) cấp phép; tài khoản khách quốc tế thường thuộc công ty đăng ký ở Vanuatu hoặc Anjouan.',
            'Đây là ví dụ để học cách kiểm tra, không phải lời khuyên chọn sàn. Thông tin giấy phép thay đổi theo thời gian: luôn tự tra tên công ty ghi trong hợp đồng mở tài khoản của bạn trên trang cơ quan cấp phép.']),
         ('Dấu hiệu lừa đảo', [
            'Cam kết lãi cố định, "bao lỗ", giới thiệu người khác để nhận hoa hồng nhiều tầng.',
            'Người lạ chủ động làm quen rồi rủ đầu tư, nhóm chat khoe lãi liên tục, sàn lạ không ai biết, đòi phí mới cho rút tiền.',
            'Nếu bị lừa: dừng chuyển tiền, lưu tin nhắn và chứng từ, báo công an nơi cư trú.']),
         ('Pháp lý', [
            'Tại Việt Nam, giao dịch vàng và ngoại hối qua sàn nước ngoài chưa được cấp phép. Người giao dịch tự chịu rủi ro và khó được bảo vệ khi có tranh chấp.'])],
        ['Biết tài khoản của mình thuộc công ty nào, ở nước nào', 'Đã tra giấy phép trên trang cơ quan cấp phép', 'Đã rút thử một khoản nhỏ thành công', 'Bật xác thực 2 lớp cho tài khoản',
         'Không chia sẻ mật khẩu, OTP', 'Không theo nhóm cam kết lãi'],
        ['Tin ảnh chụp giấy phép mà không tự tra.', 'Nạp thêm tiền để "mở khóa" rút tiền.'],
        vid, quiz)


# --------------------------------------------------------------------- MT5
def lesson_mt5():
    ch = Chart(311, warmup=6)
    ch.walk(6, 0.3, 1.0)
    entry_i = ch.i()
    entry = ch.c[entry_i][3]
    sl = entry - 5
    tp = entry + 10
    ch.to(5, entry + 5.5)
    mid = ch.i()
    ch.to(3, entry + 3)
    ch.to(5, tp + 0.4)
    hit = ch.i()
    ch.to(2, tp - 1)
    steps = [
        step(entry_i - 3, 'MT5 có 4 thẻ chính: Báo giá (Quotes), Biểu đồ (Chart), Giao dịch (Trade), Lịch sử (History).'),
        step(entry_i, 'Mở lệnh: chạm XAUUSD ở thẻ Báo giá → chọn Giao dịch (Trade) → để kiểu "Khớp lệnh thị trường" → nhập khối lượng 0,01.',
             arrow(entry_i, ch.c[entry_i][2], 'up', 'Mua 0,01')),
        step(entry_i + 1, 'Trong cùng cửa sổ, điền Dừng lỗ (S/L) và Chốt lời (T/P) rồi mới bấm "Mua theo thị trường". Đừng để trống S/L.',
             hline(entry, 'Vào 0,01', BLUE, start=entry_i), hline(sl, 'S/L', RED, start=entry_i), hline(tp, 'T/P', GREEN, start=entry_i)),
        step(mid, 'Thẻ Giao dịch hiện lệnh đang chạy và lời/lỗ theo thời gian thực. Số dư (Balance) chỉ đổi khi lệnh đóng; Vốn (Equity) đổi liên tục.',
             hline(entry, 'Vào 0,01', BLUE, start=entry_i), hline(sl, 'S/L', RED, start=entry_i), hline(tp, 'T/P', GREEN, start=entry_i)),
        step(mid + 1, 'Sửa lệnh: chạm giữ vào lệnh → Sửa lệnh (Modify) để dời S/L, T/P. Đóng lệnh: chạm giữ → Đóng lệnh (Close).',
             hline(entry, 'Vào 0,01', BLUE, start=entry_i), hline(entry, 'S/L dời về điểm vào', GOLDC, start=mid), hline(tp, 'T/P', GREEN, start=entry_i)),
        step(hit, 'Giá chạm T/P: lệnh tự đóng, chuyển sang thẻ Lịch sử. Xem lại lời lỗ, thời gian, giá khớp ở đó.',
             hline(tp, 'T/P', GREEN, start=entry_i), arrow(hit, tp, 'up', 'Tự chốt lời')),
        step(ch.i(), 'Tập toàn bộ các thao tác này trên tài khoản DEMO cho đến khi không còn bấm nhầm Mua/Bán, nhầm khối lượng.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-13T15:00',
                note='Tên nút có thể khác chút tùy ngôn ngữ và phiên bản MT5.')
    q = Chart(312, warmup=4)
    q.walk(10, 0.2, 1.0)
    stop = q.i()
    q.walk(5, 0.2, 1.0)
    quiz = make_quiz(q, stop, 'Lệnh đang chạy và bạn muốn dời dừng lỗ về điểm vào. Trên MT5 bạn làm gì?', 'b',
                     'Chạm giữ vào lệnh ở thẻ Giao dịch rồi chọn Sửa lệnh (Modify) để đổi S/L. Mở thêm lệnh ngược chiều không phải là dời dừng lỗ.',
                     options=[('a', 'Mở thêm một lệnh Bán'), ('b', 'Chạm giữ lệnh → Sửa lệnh, đổi S/L'), ('c', 'Đóng app rồi mở lại')])
    return make_lesson(
        'mt5', 'Đặt lệnh trên MT5', 'Mở, sửa, đóng lệnh trên điện thoại', 'Cơ bản', 6,
        ['Mở lệnh: Báo giá → XAUUSD → Giao dịch → khối lượng, S/L, T/P → Mua/Bán.', 'Sửa hoặc đóng: chạm giữ lệnh ở thẻ Giao dịch.',
         'Tập trên tài khoản demo trước khi dùng tiền thật.'],
        [('Cửa sổ đặt lệnh', [
            'Kiểu lệnh "Khớp lệnh thị trường" là vào ngay. Muốn đặt lệnh chờ (Limit, Stop), đổi kiểu thành "Lệnh chờ" rồi chọn loại và nhập giá.',
            'Kiểm tra kỹ 3 thứ trước khi bấm: đúng mã XAUUSD, đúng khối lượng, đã có S/L.']),
         ('Đọc tài khoản', [
            'Số dư (Balance): tiền sau các lệnh đã đóng. Vốn (Equity): số dư cộng lời lỗ lệnh đang chạy. Ký quỹ (Margin): tiền đang bị giữ để mở lệnh. Ký quỹ còn trống (Free margin): phần còn dùng được.',
            'Mức ký quỹ (Margin level) xuống thấp là tài khoản đang gần bị đóng lệnh.']),
         ('Trên máy tính', [
            'Bản MT5 máy tính cho phép kéo thả đường S/L, T/P ngay trên chart và đặt lệnh nhanh bằng nút One Click Trading. Bật tính năng này chỉ khi đã quen.'])],
        ['Đã cài MT5 và đăng nhập tài khoản demo', 'Mở được lệnh có S/L và T/P', 'Sửa được S/L của lệnh đang chạy',
         'Đóng được lệnh và xem lại trong Lịch sử', 'Phân biệt Số dư và Vốn'],
        ['Bấm nhầm Mua thành Bán, hoặc nhầm 1 lot thay vì 0,01.', 'Mở lệnh không có S/L rồi quên.'],
        vid, quiz)


# ------------------------------------------------------------- lot sizing
def lesson_lot_size():
    ch = Chart(321, warmup=6)
    ch.to(6, GOLD + 8)
    ch.to(5, GOLD + 2.5)
    low_i = ch.i()
    o = ch.last
    sig = ch.candle(o, o + 2.6, 0.3, 1.4)
    entry = ch.c[sig][3]
    sl = ch.c[sig][2] - 0.6
    dist = round(entry - sl, 1)
    ch.to(6, entry + dist * 2 + 0.5)
    steps = [
        step(sig, f'Tín hiệu Mua. Bước 1: đặt dừng lỗ ở chỗ hợp lý trên chart (dưới đáy nến), KHÔNG chọn theo số tiền.',
             arrow(sig, ch.c[sig][2], 'up', 'Vào'), hline(entry, 'Vào', BLUE, start=sig - 2), hline(sl, 'SL', RED, start=sig - 2)),
        step(sig, f'Bước 2: đo khoảng cách dừng lỗ. Ở đây là {vn(dist)} giá.',
             hline(entry, 'Vào', BLUE, start=sig - 2), hline(sl, 'SL', RED, start=sig - 2), zone(entry, sl, sig - 2, sig + 3, f'{vn(dist)} giá', RED)),
        step(sig + 1, 'Bước 3: số tiền chấp nhận mất = Vốn × 1%. Vốn 1.000$ thì mỗi lệnh chỉ mất tối đa 10$.',
             hline(entry, 'Vào', BLUE, start=sig - 2), hline(sl, 'SL', RED, start=sig - 2), zone(entry, sl, sig - 2, sig + 3, f'{vn(dist)} giá = 10$', RED)),
        step(sig + 2, f'Bước 4: Lot = Tiền rủi ro ÷ (Khoảng SL × 100). 10 ÷ ({vn(dist)} × 100) = {vn(10 / (dist * 100), 3)} → làm tròn XUỐNG còn {vn(int(10 / (dist * 100) * 100) / 100, 2)} lot.',
             hline(entry, 'Vào', BLUE, start=sig - 2), hline(sl, 'SL', RED, start=sig - 2)),
        step(sig + 3, 'Kiểm tra lại: 0,01 lot = 1$ mỗi giá. Khối lượng × 100 × khoảng SL phải ≤ tiền rủi ro.',
             hline(entry, 'Vào', BLUE, start=sig - 2), hline(sl, 'SL', RED, start=sig - 2)),
        step(ch.i(), 'SL rộng thì lot nhỏ, SL hẹp thì lot lớn hơn: số tiền mất mỗi lệnh luôn giữ nguyên ở 1%.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-14T09:00')
    q = Chart(322, warmup=4)
    q.walk(10, 0.3, 1.0)
    stop = q.i()
    q.walk(4, 0.3, 1.0)
    quiz = make_quiz(q, stop, 'Vốn 500$, rủi ro 1% mỗi lệnh. Dừng lỗ cách điểm vào 5 giá. Bạn vào bao nhiêu lot?', 'a',
                     'Tiền rủi ro = 500 × 1% = 5$. Lot = 5 ÷ (5 × 100) = 0,01. Vào 0,05 lot sẽ mất 25$ (5%) nếu chạm dừng lỗ.',
                     options=[('a', '0,01 lot'), ('b', '0,05 lot'), ('c', '0,10 lot')])
    return make_lesson(
        'tinh-lot', 'Tính khối lượng lot', 'Theo dừng lỗ và 1% vốn', 'Mọi khung', 5,
        ['Đặt dừng lỗ theo chart trước, rồi mới tính lot.', 'Lot = (Vốn × % rủi ro) ÷ (Khoảng SL × 100).', 'Luôn làm tròn xuống.'],
        [('Công thức cho vàng', [
            'Với vàng, 1 lot = 100 ounce nên mỗi giá đáng 100$ trên 1 lot, tức 1$ trên 0,01 lot.',
            'Lot = Tiền rủi ro ÷ (Khoảng SL tính bằng giá × 100). Ví dụ vốn 2.000$, rủi ro 1% = 20$, SL 8 giá: 20 ÷ 800 = 0,025 → 0,02 lot.']),
         ('Vốn nhỏ thì sao?', [
            'Khối lượng nhỏ nhất thường là 0,01 lot. Nếu ngay cả 0,01 lot cũng làm rủi ro vượt 2% vốn, nghĩa là SL quá rộng so với vốn: bỏ lệnh đó, hoặc chờ điểm vào có SL ngắn hơn.',
            'Đừng thu hẹp SL cho vừa tiền. SL phải nằm ở chỗ mà nếu giá chạm tới thì lý do vào lệnh đã sai.'])],
        ['Đặt SL theo chart', 'Tính tiền rủi ro = 1% vốn', 'Tính lot bằng công thức, làm tròn xuống', 'Kiểm tra lại số tiền mất nếu chạm SL'],
        ['Chọn lot theo cảm giác "lệnh này chắc".', 'Thu hẹp SL để được vào lot lớn.'],
        vid, quiz)


# ------------------------------------------------------- demo & backtest
def lesson_practice():
    ch = Chart(331, warmup=6)
    ch.to(6, GOLD + 7)
    ch.to(4, GOLD + 2)
    t1 = ch.i()
    o = ch.last
    ch.candle(o, o + 2.4, 0.3, 1.2)
    w1 = ch.i()
    ch.to(5, GOLD + 11)
    ch.to(4, GOLD + 6)
    o = ch.last
    ch.candle(o, o + 2.2, 0.3, 1.0)
    l1 = ch.i()
    ch.to(3, GOLD + 3)
    ch.to(3, GOLD + 5)
    o = ch.last
    ch.candle(o, o + 2.0, 0.3, 1.1)
    w2 = ch.i()
    ch.to(6, GOLD + 15)
    steps = [
        step(t1, 'BACKTEST: tua chart về quá khứ, che phần bên phải, rồi cho nến chạy từng cây như đang giao dịch thật.',
             box(t1 - 5, t1, 'Chỉ nhìn phần đã chạy', GREY)),
        step(w1 + 2, 'Gặp đủ checklist thì ghi lệnh: điểm vào, SL, TP. Lệnh 1: thắng +2R.',
             arrow(w1, ch.c[w1][2], 'up', 'Lệnh 1 · +2R', GREEN)),
        step(l1 + 2, 'Lệnh 2: thua −1R. Thua là bình thường; quan trọng là đã làm ĐÚNG quy trình.',
             arrow(w1, ch.c[w1][2], 'up', 'Lệnh 1 · +2R', GREEN), arrow(l1, ch.c[l1][2], 'up', 'Lệnh 2 · −1R', RED)),
        step(w2 + 3, 'Lệnh 3: thắng +2R. Ghi tất cả vào bảng: ngày, khung, lý do, kết quả theo R.',
             arrow(w1, ch.c[w1][2], 'up', '+2R', GREEN), arrow(l1, ch.c[l1][2], 'up', '−1R', RED), arrow(w2, ch.c[w2][2], 'up', '+2R', GREEN)),
        step(ch.i(), 'Làm ít nhất 50-100 lệnh backtest, rồi 1-2 tháng DEMO. Chỉ lên tiền thật khi kết quả demo dương và bạn không phá luật.', hold=6),
    ]
    vid = video(ch, steps, start='2026-12-14T13:00')
    q = Chart(332, warmup=4)
    q.walk(10, 0.2, 1.0)
    stop = q.i()
    q.walk(4, 0.2, 1.0)
    quiz = make_quiz(q, stop, 'Bạn mới backtest 8 lệnh, thắng 6 lệnh. Bước tiếp theo hợp lý là gì?', 'b',
                     '8 lệnh là quá ít để kết luận, có thể chỉ là may. Tiếp tục backtest đủ mẫu (50-100 lệnh) rồi tập demo trước khi dùng tiền thật.',
                     options=[('a', 'Nạp tiền thật, vào lot lớn'), ('b', 'Backtest tiếp đủ 50-100 lệnh rồi tập demo'), ('c', 'Đổi sang phương pháp khác')])
    return make_lesson(
        'tap-luyen', 'Tập demo và backtest', 'Luyện trước khi dùng tiền thật', 'Mọi khung', 5,
        ['Backtest: tua chart quá khứ, cho nến chạy từng cây, ghi lệnh như thật.', 'Cần 50-100 lệnh mới đánh giá được một phương pháp.',
         'Demo 1-2 tháng, có lãi và không phá luật mới lên tiền thật, bắt đầu nhỏ.'],
        [('Cách backtest', [
            'Trên TradingView có chế độ Replay (phát lại): chọn ngày trong quá khứ, chart dừng ở đó và bạn cho nến chạy tiếp từng cây.',
            'Ghi mỗi lệnh theo đơn vị R (1R = số tiền rủi ro mỗi lệnh). Cuối cùng cộng tổng R, tính tỷ lệ thắng và lỗ liên tiếp dài nhất.']),
         ('Demo khác tiền thật', [
            'Demo luyện thao tác và kỷ luật. Tiền thật thêm áp lực tâm lý; vì vậy lên tiền thật với khối lượng nhỏ nhất trước, tăng dần khi vẫn giữ được luật.'])],
        ['Có bảng ghi chép backtest', 'Đủ 50 lệnh backtest trở lên', 'Demo ít nhất 1 tháng', 'Tổng kết theo R, không theo cảm giác'],
        ['Kết luận phương pháp sau vài lệnh.', 'Backtest mà nhìn trước phần bên phải của chart.'],
        vid, quiz)


# ------------------------------------------------- using KIM CHỈ VÀNG
def lesson_app():
    ch = Chart(341, warmup=6)
    ch.to(5, GOLD - 6)
    lo1 = ch.lo(ch.i() - 2, ch.i())
    ch.to(5, GOLD + 2)
    hi1 = ch.hi(ch.i() - 2, ch.i())
    ch.to(4, GOLD - 3)
    o = ch.last
    brk = ch.candle(o, hi1[1] + 3.5, 0.3, 0.4)
    ch.to(3, hi1[1] + 6)
    ch.to(4, hi1[1] + 0.8)
    rt = ch.i()
    o = ch.last
    buy = ch.candle(o, o + 2.5, 0.4, 1.2)
    ch.to(6, hi1[1] + 12)
    rt_zone = lambda: zone(hi1[1] + 0.5, hi1[1] - 1.5, brk - 1, None, 'RT BUY', GREEN)
    steps = [
        step(lo1[0] + 3, 'Góc trái: chọn mã (bấm XAUUSD) và khung thời gian (1m, 5m, 15m, 1h, 4h, 1D, nút ▾ có thêm khung). Ô giá bên phải đếm ngược thời gian còn lại của nến.'),
        step(brk, 'Nút "Xu hướng": vẽ các mức đỉnh/đáy then chốt. Nến đóng cửa vượt đỉnh là xu hướng chuyển TĂNG.',
             hline(hi1[1], 'Đỉnh then chốt', GREY, start=hi1[0]), arrow(brk, ch.c[brk][2], 'up', 'Phá đỉnh')),
        step(rt, 'Nút "RT": vẽ vùng retest. Vùng RT BUY là chỗ canh Mua khi giá quay về; nến đóng cửa xuyên qua vùng thì vùng hết hiệu lực.',
             rt_zone()),
        step(buy, 'Nút "BUY/SELL": bật mũi tên tín hiệu trên chart. Mũi tên chỉ là GỢI Ý: vẫn phải khớp xu hướng, vùng và checklist mới vào.',
             rt_zone(), arrow(buy, ch.c[buy][2], 'up', 'BUY')),
        step(buy + 2, 'Nút "Tín hiệu" chọn loại tín hiệu hiện trên chart. Nút "TÍN HIỆU" bên phải cho biết đang có kèo BUY, SELL hay chưa có kèo. Chuông 🔔 bật thông báo trên điện thoại.',
             rt_zone(), arrow(buy, ch.c[buy][2], 'up', 'BUY')),
        step(ch.i(), 'Cách dùng gọn: xem Xu hướng khung lớn → chờ giá về vùng RT → có mũi tên và nến xác nhận → tự tính lot, đặt SL/TP trên MT5.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-15T14:00')
    q = Chart(342, warmup=4)
    q.walk(10, -0.5, 1.0)
    stop = q.i()
    q.walk(4, -0.4, 1.0)
    quiz = make_quiz(q, stop, 'Bảng Xu hướng khung lớn đang GIẢM, nhưng trên M1 vừa hiện một mũi tên BUY. Bạn làm gì?', 'wait',
                     'Mũi tên BUY ngược xu hướng khung lớn là tín hiệu yếu. Đứng ngoài, chờ tín hiệu SELL cùng chiều xu hướng ở vùng RT SELL.')
    return make_lesson(
        'dung-kim-chi-vang', 'Dùng chart KIM CHỈ VÀNG', 'Xu hướng, RT, BUY/SELL, tín hiệu', 'M5-H4', 5,
        ['Xu hướng: các mức đỉnh/đáy then chốt, phá qua là đổi xu hướng.', 'RT: vùng retest để canh vào lệnh.',
         'Mũi tên BUY/SELL là gợi ý; vẫn phải đủ checklist.'],
        [('Các nút chính', [
            'Xu hướng (⚙ để chỉnh): vẽ mức phá đỉnh/đáy. RT (⚙ để chỉnh): vẽ vùng RT BUY, RT SELL. BUY/SELL: bật tắt mũi tên tín hiệu. Tín hiệu: chọn loại tín hiệu muốn hiện.',
            'TÍN HIỆU (nút bên phải): trạng thái kèo hiện tại. 🔔: nhận thông báo kể cả khi khóa màn hình (cần cho phép thông báo trên trình duyệt).']),
         ('Đọc theo thứ tự', [
            '1. Mở khung lớn (H1, H4) xem xu hướng. 2. Về khung nhỏ (M5, M15) chờ giá vào vùng RT cùng chiều. 3. Chờ mũi tên và nến xác nhận. 4. Tính lot, đặt lệnh có SL trên MT5.',
            'Chart chỉ hỗ trợ ra quyết định, không đặt lệnh thay bạn và không bảo đảm thắng.'])],
        ['Biết đổi mã và khung thời gian', 'Đọc được xu hướng khung lớn', 'Nhận ra vùng RT BUY / RT SELL', 'Chỉ vào lệnh khi tín hiệu cùng chiều xu hướng'],
        ['Thấy mũi tên là vào, không xem xu hướng.', 'Vào lệnh ở vùng RT đã bị đóng cửa xuyên qua.'],
        vid, quiz)


# ------------------------------------------------------ managing a trade
def lesson_trade_management():
    ch = Chart(351, warmup=6)
    ch.to(5, GOLD + 2)
    o = ch.last
    sig = ch.candle(o, o + 2.4, 0.3, 1.2)
    entry = ch.c[sig][3]
    sl = ch.c[sig][2] - 0.6
    r = entry - sl
    ch.to(4, entry + r + 0.4)
    one_r = ch.i()
    ch.to(3, entry + r * 0.5)
    pull1 = ch.lo(one_r, ch.i())
    ch.to(4, entry + r * 2.2)
    ch.to(3, entry + r * 1.6)
    pull2 = ch.lo(ch.i() - 2, ch.i())
    ch.to(4, entry + r * 3.2)
    ch.to(4, pull2[1] - 0.6)
    out = ch.i()
    ch.to(3, pull2[1] - 2)
    steps = [
        step(sig + 1, 'Lệnh Mua đã vào, SL dưới nến tín hiệu. Khoảng SL gọi là 1R.',
             hline(entry, 'Vào', BLUE, start=sig), hline(sl, 'SL (−1R)', RED, start=sig)),
        step(one_r, 'Giá đi được +1R: chốt MỘT NỬA khối lượng và dời SL về điểm vào. Phần còn lại không thể lỗ nữa.',
             hline(entry, 'SL → hòa vốn', GOLDC, start=sig), hline(entry + r, '+1R: chốt 50%', GREEN, start=sig), arrow(one_r, ch.c[one_r][1], 'down', 'Chốt 50%', GREEN)),
        step(pull2[0] + 2, 'Giá tạo đáy cao hơn: dời SL theo xuống dưới đáy mới (trailing). Lời được khóa dần.',
             dot(*pull1, 'Đáy 1', GOLDC, 'below'), dot(*pull2, 'Đáy 2', GOLDC, 'below'),
             hline(pull2[1] - 0.6, 'SL dời theo', GOLDC, start=pull2[0])),
        step(out, 'Giá phá đáy gần nhất: chạm SL dời theo, phần còn lại tự đóng ở mức lời.',
             hline(pull2[1] - 0.6, 'SL dời theo', GOLDC, start=pull2[0]), arrow(out, ch.c[out][1], 'down', 'Thoát', RED)),
        step(ch.i(), 'Thoát sớm khi lý do vào lệnh không còn (ví dụ nến đóng cửa xuyên vùng), hoặc trước tin mạnh. KHÔNG BAO GIỜ dời SL ra xa hơn.', hold=5),
    ]
    vid = video(ch, steps, start='2026-12-15T09:00')
    q = Chart(352, warmup=4)
    q.walk(10, 0.4, 1.0)
    stop = q.i()
    q.walk(4, -0.3, 1.0)
    quiz = make_quiz(q, stop, 'Lệnh Mua đang lỗ, giá còn cách SL 1 giá. Bạn thấy "chắc sắp bật lên". Bạn làm gì?', 'b',
                     'Giữ nguyên SL. Dời SL ra xa biến một lệnh lỗ nhỏ, có kế hoạch, thành một lệnh lỗ lớn không kiểm soát.',
                     options=[('a', 'Dời SL xa thêm 5 giá'), ('b', 'Giữ nguyên SL'), ('c', 'Vào thêm lệnh Mua để trung bình giá')])
    return make_lesson(
        'quan-ly-lenh', 'Quản lý lệnh đang chạy', 'Chốt từng phần, dời SL, thoát lệnh', 'M5-H1', 5,
        ['Đạt +1R: chốt một phần và dời SL về hòa vốn.', 'Dời SL theo đáy (lệnh Mua) hoặc đỉnh (lệnh Bán) mới để khóa lời.',
         'Chỉ dời SL theo hướng có lợi, không bao giờ dời ra xa.'],
        [('Ba cách thoát lệnh', [
            'Chạm TP đặt sẵn: đơn giản, hợp với người mới.',
            'Chốt từng phần: chốt 50% ở +1R hoặc +2R, phần còn lại để chạy theo xu hướng với SL dời theo.',
            'Thoát chủ động: khi cấu trúc bị phá ngược chiều, hoặc sắp có tin mạnh.']),
         ('Đừng quản lý quá tay', [
            'Dời SL về hòa vốn quá sớm (khi giá mới đi vài giá) dễ bị quét rồi giá chạy đúng hướng. Chờ ít nhất +1R.',
            'Ngồi nhìn từng nến M1 dễ làm đóng lệnh sớm vì sợ. Đặt kế hoạch trước, rồi làm theo.'])],
        ['Biết mức +1R của lệnh', 'Có kế hoạch chốt một phần hay chốt hết ở TP', 'Dời SL chỉ theo hướng có lợi', 'Biết điều kiện thoát sớm'],
        ['Dời SL ra xa khi giá đi ngược.', 'Vào thêm lệnh để "trung bình giá" một lệnh đang lỗ.'],
        vid, quiz)
