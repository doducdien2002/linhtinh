# Extra depth for the 42 core lessons: worked numbers, step-by-step routines
# and exercises, appended after each lesson's own sections.
DETAILS = {
    'xauusd': [('Bảng nhớ nhanh', [
        'Giá đi 5 giá: 0,01 lot = 5$, 0,05 lot = 25$, 0,10 lot = 50$, 1 lot = 500$.',
        '"Giá" và "pip" hay bị nhầm. Trong khóa này 1 giá = 1$ trên mỗi ounce = 10 pip. Vào nhóm khác, hãy hỏi rõ họ đang nói đơn vị nào.']),
        ('Bài tập', ['Bạn Bán 0,03 lot ở 3650, đóng ở 3643. Lời bao nhiêu? Đáp án: 7 giá × 3$ = 21$, chưa trừ spread.'])],
    'an-toan-san': [('Thử sàn trước khi nạp nhiều', [
        '1. Mở demo, xem spread vàng vào buổi sáng, buổi tối và lúc ra tin. 2. Nạp số tiền nhỏ nhất. 3. Vào vài lệnh 0,01 lot. 4. Rút hết tiền về.',
        'Rút trôi chảy một lần chưa bảo đảm lần sau. Chỉ để ở sàn số tiền cần giao dịch, phần còn lại giữ ở ngân hàng.']),
        ('Giữ tài khoản', ['Bật xác thực 2 lớp, dùng mật khẩu riêng. Không đưa mật khẩu MT5 cho ai "đánh hộ". Nếu muốn cho xem kết quả, chỉ đưa mật khẩu nhà đầu tư (chỉ xem).'])],
    'nen-nhat': [('Đọc một cây nến bằng 3 câu hỏi', [
        '1. Bên nào thắng? Nhìn màu thân. 2. Thắng nhiều hay ít? So thân với cả cây nến. 3. Có bị đẩy lại không? Nhìn râu.',
        'Ví dụ: mở 3650, cao 3658, thấp 3649, đóng 3651. Nến xanh nhưng râu trên dài 7 giá: người mua đẩy lên được rồi mất gần hết. Đây là nến yếu dù màu xanh.']),
        ('Bài tập', ['Chọn 10 nến M15 bất kỳ, che phần bên phải, trả lời 3 câu hỏi trên rồi xem nến sau. Bạn sẽ thấy một cây nến đơn lẻ đoán sai rất thường xuyên.'])],
    'mua-ban': [('Ví dụ có spread', [
        'Bid 3650,00, Ask 3650,30. Bạn Mua khớp ở 3650,30. Nếu đóng ngay, bạn bán ở 3650,00 và lỗ 0,3 giá: 0,10 lot mất 3$.',
        'Chart MT5 thường vẽ giá Bid. Vì vậy lệnh Bán có thể chạm dừng lỗ dù trên chart giá chưa tới: dừng lỗ của lệnh Bán tính theo Ask.']),
        ('Vì sao mục tiêu quá ngắn khó có lãi?', ['Chốt lời 1 giá với spread 0,3 giá nghĩa là phí ăn mất 30% phần lời. Chốt 6 giá thì phí chỉ còn 5%.'])],
    'loai-lenh': [('Nhớ bằng một câu', [
        'Limit là chờ giá TỐT hơn giá hiện tại. Stop là chờ giá đi XA hơn để xác nhận.',
        'Giá đang 3650: Buy Limit đặt dưới (3640), Buy Stop đặt trên (3660), Sell Limit đặt trên (3660), Sell Stop đặt dưới (3640).']),
        ('Trước khi rời màn hình', ['Lệnh chờ vẫn khớp khi bạn ngủ. Luôn đặt SL ngay trong lệnh chờ, đặt giờ hết hạn, và xóa lệnh chờ trước tin mạnh nếu kế hoạch không tính tới tin.'])],
    'mt5': [('Kiểm tra sau khi vào lệnh', [
        '1. Vào tab Giao dịch, đúng chiều Mua/Bán chưa? 2. Đúng khối lượng chưa: 0,10 khác 0,01 mười lần. 3. S/L đã hiện số chưa? 4. Số tiền lỗ nếu chạm S/L có đúng như đã tính không?',
        'Bấm nhầm thì đóng lệnh ngay và chấp nhận mất spread. Đừng ngồi chờ lệnh nhầm có lời.']),
        ('Mất mạng thì sao?', ['S/L và T/P đã đặt nằm trên máy chủ của sàn nên vẫn chạy khi điện thoại tắt. Trailing Stop của MT5 thì chạy trên máy bạn: tắt máy là ngừng dời.'])],
    'don-bay': [('Ví dụ bằng số', [
        'Vàng 3650, 0,01 lot trị giá 3.650$. Đòn bẩy 1:100 giữ khoảng 36,5$ ký quỹ, 1:500 giữ khoảng 7,3$. Nhưng giá đi ngược 10 giá thì cả hai đều lỗ đúng 10$.',
        'Vốn 200$ vào 0,10 lot: mỗi giá 10$, chỉ 20 giá là hết vốn. Vàng có thể đi quãng đó trong vài giờ.']),
        ('Quy tắc tự bảo vệ', ['Tính tổng số tiền lỗ nếu MỌI lệnh đang mở cùng chạm SL. Con số đó không nên quá 3% vốn, vì các lệnh vàng cùng chiều thực chất là một lệnh lớn.'])],
    'phi-qua-dem': [('Xem phí ở đâu?', [
        'Trên MT5: mở thông tin mã XAUUSD, xem dòng Swap long và Swap short. Lệnh Mua và lệnh Bán thường khác phí nhau. Có một ngày trong tuần bị tính 3 lần, thường là thứ Tư.',
        'Ví dụ phí 0,5$ mỗi đêm cho 0,01 lot: giữ 0,10 lot trong 5 đêm (có một đêm tính 3 lần) là 7 lần phí, tức 35$.']),
        ('Trước cuối tuần', ['Tối thứ Sáu tự hỏi: nếu sáng thứ Hai giá mở lệch 20 giá ngược chiều thì mình mất bao nhiêu? Nếu con số làm bạn khó ngủ, hãy đóng hoặc giảm lệnh.'])],
    'phien': [('Giờ mùa hè và mùa đông', [
        'Châu Âu và Mỹ đổi giờ theo mùa, Việt Nam thì không. London mở khoảng 14:00 vào mùa hè và 15:00 vào mùa đông. Dữ liệu kinh tế Mỹ thường ra 19:30 mùa hè, 20:30 mùa đông.']),
        ('Bài tập', ['Trong 10 ngày, ghi khoảng cách từ giá thấp nhất tới giá cao nhất của từng phiên. Dùng số trung bình để đặt mục tiêu: đừng đòi 30 giá ở phiên thường chỉ đi 15 giá.'])],
    'tin-tuc': [('Quy trình ngày có tin', [
        '1. Sáng: ghi giờ tin USD 3 sao. 2. Trước tin 30 phút: không mở lệnh mới. 3. Lúc ra tin: đứng ngoài, spread có thể giãn và SL có thể trượt vài giá. 4. Sau tin 15-30 phút: chờ nến M15 đóng cửa rồi mới đọc lại chart.']),
        ('Vì sao giá chạy hai chiều?', ['Phút đầu, giá phản ứng với con số chính. Sau đó người ta đọc chi tiết (số tháng trước bị sửa, lương, lạm phát lõi) và có thể đảo hướng. Đặt lệnh chờ hai đầu dễ bị khớp và dính lỗ cả hai.'])],
    'vi-sao-vang': [('Lợi suất thực là gì?', [
        'Vàng không trả lãi. Khi lãi suất trái phiếu trừ đi lạm phát (lợi suất thực) tăng, giữ vàng kém hấp dẫn hơn; khi giảm, vàng thường được lợi. Hội đồng Vàng Thế giới coi đây là một động lực ngắn hạn quan trọng.',
        'Quan hệ này không cố định. Có giai đoạn vàng và USD cùng tăng, ví dụ khi thế giới lo ngại rủi ro hoặc ngân hàng trung ương mua nhiều.']),
        ('Cách dùng', ['Coi tin tức là thời tiết, chart là con đường. Trời mưa thì đi chậm lại (giảm lot, giảm số lệnh), chứ không dùng thời tiết để đoán rẽ trái hay phải.'])],
    'cau-truc': [('Làm từng bước', [
        '1. Mở H1, chỉ đánh dấu 4-6 đỉnh đáy rõ nhất. 2. Viết HH, HL, LH, LL cạnh mỗi điểm. 3. Tìm đáy (hoặc đỉnh) then chốt gần nhất. 4. Viết một câu: "Còn trên X thì ưu tiên Mua, đóng cửa dưới X thì dừng".']),
        ('Phá cấu trúc không phải lệnh đảo chiều', ['Đáy HL bị phá chỉ nói rằng xu hướng cũ không còn chắc. Sau đó giá có thể đi ngang rất lâu. Chờ thêm một đỉnh thấp hơn (LH) rồi mới nghĩ tới Bán.'])],
    'ho-tro-khang-cu': [('Ví dụ một lệnh retest', [
        'Kháng cự 3660. Nến M15 đóng cửa 3664, sau đó giá hồi về 3661 và tạo nến rút chân. Vào Mua 3662, SL 3656 (dưới vùng, có đệm), rủi ro 6 giá. Mục tiêu 2R là 3674.',
        'Trước 3674 có kháng cự khác không? Nếu có một mức ở 3667 thì lệnh chỉ còn chưa tới 1R: bỏ.']),
        ('Lỗi vẽ quá nhiều đường', ['Trên chart chỉ giữ tối đa 2 mức phía trên và 2 mức phía dưới giá. Mức nào cũng vẽ thì chỗ nào cũng là lý do vào lệnh.'])],
    'quet-dung-lo': [('Quét hay phá vỡ thật?', [
        'Quét: vượt mức rồi đóng cửa trở lại bên trong, nến sau không vượt được râu. Phá vỡ thật: đóng cửa bên ngoài và nến sau tiếp tục giữ bên ngoài.',
        'Tại thời điểm giá đang chọc qua, KHÔNG ai phân biệt được. Vì vậy phải chờ nến đóng cửa.']),
        ('Học tiếp', ['Bài nâng cao "Quét vùng giá phiên Á" ở Phần 6 áp dụng ý này theo giờ trong ngày, kèm số liệu đo thật.'])],
    'cung-cau': [('Chấm điểm một vùng', [
        'Mỗi ý một điểm: cú chạy rời vùng mạnh và phá được đỉnh/đáy cũ; vùng chưa bị chạm lại; cùng chiều H1; còn ít nhất 2R tới vùng đối diện. Dưới 3 điểm thì bỏ qua.']),
        ('Ví dụ', ['Vùng cầu 3640-3644, giá đang 3658. Đặt kế hoạch Mua quanh 3644, SL 3638. Rủi ro 6 giá. Vùng cung gần nhất ở 3660 cho 16 giá, tức khoảng 2,7R: đáng chờ.'])],
    'khoi-luong': [('Bốn tình huống cơ bản', [
        'Nến lớn, Vol lớn: có lực thật. Nến lớn, Vol nhỏ: đi dễ vì vắng người, dễ bị kéo lại.',
        'Nến nhỏ, Vol lớn: hai bên giằng co mạnh, chú ý nếu đang ở vùng. Nến nhỏ, Vol nhỏ: thị trường nghỉ.']),
        ('So sánh cho đúng', ['So Vol của 20:00 hôm nay với 20:00 hôm qua, đừng so với 10:00 sáng. Mỗi khung giờ có mức sôi động riêng.'])],
    'trendline': [('Ba chạm', [
        'Hai điểm chỉ mới VẼ được đường. Chạm lần thứ ba mà giá phản ứng thì đường mới có giá trị.',
        'Đường quá dốc thường sớm bị phá. Đường bị phá không có nghĩa là đảo chiều: nhiều khi giá chỉ chuyển sang đi chậm hơn.']),
        ('Bài tập', ['Kẻ một đường trên H1, chụp ảnh lại. Ba ngày sau so sánh. Nếu bạn phải kẻ lại liên tục để "vừa" giá, đường đó không dùng để vào lệnh được.'])],
    'fibonacci': [('Ví dụ bằng số', [
        'Nhịp tăng từ 3600 lên 3650, dài 50 giá. Mức 38,2% là 3630,9; mức 50% là 3625; mức 61,8% là 3619,1.',
        'Nếu hỗ trợ cũ nằm ở 3624-3626 thì mức 50% có thêm lý do. Nếu không có gì ở đó, 3625 chỉ là một con số.']),
        ('Nói thẳng', ['Fibonacci không có phép màu. Kéo từ điểm khác thì ra mức khác, nên rất dễ tìm được một mức "đúng" sau khi giá đã chạy. Hãy kéo TRƯỚC và ghi lại.'])],
    'sideway': [('Nếu vẫn muốn giao dịch trong hộp', [
        'Chỉ vào ở 1/4 trên cùng hoặc dưới cùng của hộp, tuyệt đối không vào ở giữa. Mục tiêu là giữa hộp hoặc cạnh đối diện. SL ngoài hộp, có đệm.',
        'Hộp 3640-3656 cao 16 giá: Mua quanh 3642, SL 3637, mục tiêu 3652. Rủi ro 5, lời 10. Hộp cao dưới 8 giá thì spread và râu nến ăn hết phần lời.']),
        ('Lúc hộp vỡ', ['Chờ nến đóng cửa ra ngoài rồi quay lại chạm cạnh hộp. Nếu giá chui vào hộp trở lại, đó là phá vỡ giả.'])],
    'hai-dinh': [('Ví dụ bằng số', [
        'Hai đỉnh ở 3670, đường cổ 3658, chiều cao 12 giá. Đóng cửa dưới 3658 mới tính. Mục tiêu theo mô hình: 3658 − 12 = 3646.',
        'Vào 3657, SL 3664 (trên đỉnh nhỏ gần nhất) là rủi ro 7, lời 11: khoảng 1,6R. Đặt SL trên 3670 thì chưa tới 1R, không đáng.']),
        ('Lỗi hay gặp nhất', ['Bán ngay ở đỉnh thứ hai khi đường cổ chưa vỡ. Trong xu hướng tăng, hai đỉnh thường chỉ là một chỗ nghỉ trước khi đi tiếp.'])],
    'vai-dau-vai': [('Kiểm tra trước khi tin', [
        'Trước mô hình phải có một xu hướng tăng rõ để mà đảo. Đầu phải cao hơn hẳn hai vai. Vol ở đầu hoặc vai phải thường yếu hơn vai trái.',
        'Mắt người rất giỏi thấy hình quen trong hình lộn xộn. Nếu phải cố mới nhìn ra, coi như không có.']),
        ('Ví dụ bằng số', ['Đầu 3690, đường cổ 3670, cao 20 giá: mục tiêu 3650. Thực tế nên chốt một phần ở vùng hỗ trợ đầu tiên, vì nhiều mô hình không đi đủ mục tiêu.'])],
    'co-tam-giac': [('Ví dụ lá cờ', [
        'Cán cờ từ 3620 lên 3650 (30 giá). Lá cờ hồi về 3640, tức hồi 1/3: đạt. Vào khi nến đóng cửa trên cạnh trên lá cờ, SL dưới đáy lá cờ.',
        'Mục tiêu đo bằng độ dài cán cờ là mức lạc quan. Chốt một phần khi lời bằng rủi ro.']),
        ('Tam giác', ['Giá càng tới sát mũi tam giác càng yếu. Cú phá vỡ ở khoảng 2/3 chiều dài thường rõ ràng hơn cú phá ở tận mũi.'])],
    'da-khung': [('Mỗi khung một nhiệm vụ', [
        'H4: chọn chiều. H1: chọn vùng. M15: chờ vào lệnh. Đọc từ lớn xuống nhỏ và không quay lại khung nhỏ hơn để tìm cớ vào lệnh.',
        'Ví dụ: H4 tăng, H1 hồi về vùng cầu 3640, M15 đang giảm. Chưa vào. Khi M15 đóng cửa phá đỉnh nhỏ thì M15 đã quay lại cùng chiều H4: lúc này mới tính lệnh Mua.']),
        ('Khi các khung lệch nhau', ['H4 tăng, H1 giảm: hoặc đứng ngoài, hoặc giảm nửa khối lượng. Không cần ngày nào cũng có lệnh.'])],
    'dung-kim-chi-vang': [('Những điều chart KHÔNG biết', [
        'Chart không biết vốn của bạn, không biết bạn đang có lệnh khác, và không biết tin sắp ra làm giá nhảy bao xa. Ba việc này bạn phải tự kiểm tra.',
        'Tín hiệu chỉ chốt khi nến đóng cửa. Tổng kết trên Telegram tính chốt 1/3 ở mỗi TP, phần còn lại về hòa vốn sau TP1, chưa trừ spread: kết quả thật của bạn sẽ khác.']),
        ('Thử trong 2 tuần', ['Ghi lại mọi tín hiệu bạn thấy, kể cả lệnh không vào, theo R sau khi trừ spread. Tự đo rồi mới quyết định tin tới mức nào.'])],
    'ema': [('Ví dụ một lệnh', [
        'EMA 34 ở 3652, EMA 89 ở 3646, cả hai dốc lên. Giá hồi về 3649, tạo nến râu dưới dài đóng cửa 3651. Vào 3651, SL 3644, rủi ro 7 giá, mục tiêu 3665 trở lên.']),
        ('EMA luôn đi sau giá', ['EMA tính từ giá đã qua nên không dự báo gì. Trong thị trường đi ngang, hai đường quấn vào nhau và cho tín hiệu sai liên tục. Kiểm tra độ dốc trước: đường nằm ngang thì cất EMA đi.'])],
    'rt': [('POC trong vùng RT là gì?', [
        'POC là mức giá có nhiều khối lượng nhất bên trong cây nến tạo vùng, vẽ thành một đường trong vùng RT. Nó cho biết giao dịch tập trung ở đâu.',
        'Dùng POC để quan sát phản ứng, không đặt lệnh chờ mù ở đó. Khi chúng tôi đo thử trên dữ liệu vàng, đặt lệnh chờ sẵn ngay tại POC không có lãi.']),
        ('Phản ứng thế nào là đạt?', ['Giá vào vùng, tạo râu dài hoặc nến ngược chiều rồi đóng cửa ra khỏi vùng. Nằm lì trong vùng nhiều nến là vùng đang yếu.'])],
    'nhan-chim': [('Ví dụ bằng số', [
        'Nến đỏ mở 3652 đóng 3648. Nến xanh sau mở 3647,8 đóng 3654: thân 6,2 giá trùm hết thân 4 giá. Đáy cặp nến 3646, SL đặt 3645. Vào 3654 thì rủi ro 9 giá.',
        'Rủi ro 9 giá là rộng với M5. Có thể chờ hồi về giữa thân nến (khoảng 3651) để rủi ro còn 6 giá, đổi lại có khi lỡ lệnh.']),
        ('Bẫy', ['Nến nhấn chìm khổng lồ sau tin thường đã đi gần hết quãng đường. Nến càng lớn, chỗ vào càng xấu.'])],
    'pin-bar': [('Tiêu chuẩn đo được', [
        'Râu dài ít nhất gấp 2 lần thân, và chiếm khoảng 2/3 cả cây nến. Râu đối diện ngắn. Đầu râu phải chọc vào vùng đã vẽ từ trước.',
        'Ví dụ: cao 3661, thấp 3650, mở 3659, đóng 3660. Thân 1 giá, râu dưới 9 giá: đạt.']),
        ('Bài tập', ['Tìm 20 pin bar trên M15: 10 cây tại vùng, 10 cây giữa đường. Ghi kết quả sau 10 nến. So hai nhóm để tự thấy vị trí quan trọng thế nào.'])],
    'ba-nen': [('Đừng vào ở nến thứ ba', [
        'Sau ba nến cùng màu, giá đã đi xa. Ví dụ ba nến từ 3640 lên 3652: vào ngay ở 3652 với SL 3639 là rủi ro 13 giá. Chờ hồi về 3646 thì rủi ro còn 7 giá.',
        'Nếu giá không hồi thì bỏ lệnh. Lỡ một lệnh không mất tiền.']),
        ('Dấu hiệu yếu dần', ['Thân nến thứ hai và thứ ba nhỏ dần, râu trên dài dần: lực đang cạn, không phải đang mạnh.'])],
    'nen-full-luc': [('Đo lực', [
        'Thân chiếm từ 80% cây nến trở lên và lớn hơn khoảng 1,5 lần nến trung bình của 20 nến trước. Thiếu một trong hai thì chỉ là nến bình thường.']),
        ('Hai câu chuyện trái ngược', [
            'Mở đầu: nến full lực thoát khỏi vùng tích lũy, Vol tăng. Đây là lực mới.',
            'Kết thúc: nến full lực thứ tư, thứ năm sau một đợt chạy dài, Vol cực lớn, nến sau không đi tiếp được. Đây là lực cuối.'])],
    'no-supply-demand': [('Làm từng bước', [
        '1. Xu hướng H1 tăng. 2. M15 hồi xuống. 3. Xuất hiện nến giảm hẹp, Vol thấp hơn 2 nến trước: người bán đã vắng. 4. CHƯA vào. 5. Vào khi nến sau đóng cửa trên đỉnh nến đó.']),
        ('Bẫy giờ vắng', ['Phiên Á hầu như nến nào cũng nhỏ và Vol thấp. Mẫu này chỉ có ý nghĩa trong giờ thường đông người, khi Vol thấp là điều bất thường.'])],
    'quan-ly-von': [('Lỗ và đường về hòa vốn', [
        'Lỗ 10% cần lời 11% để về vốn. Lỗ 20% cần 25%. Lỗ 50% cần 100%. Lỗ 65% cần khoảng 186%. Vì vậy tránh lỗ sâu quan trọng hơn kiếm lệnh lớn.',
        'Thua 10 lệnh liền: rủi ro 1% còn khoảng 90% vốn, rủi ro 5% còn khoảng 60%, rủi ro 10% chỉ còn khoảng 35%.']),
        ('Phanh ba tầng', ['Mỗi lệnh tối đa 1%. Mỗi ngày lỗ 2-3% thì nghỉ. Từ đỉnh vốn giảm 10% thì giảm nửa khối lượng và xem lại nhật ký. Viết ba con số này ra trước khi mở máy.'])],
    'tinh-lot': [('Ba ví dụ', [
        'Vốn 500$, rủi ro 1% = 5$, SL 5 giá: 5 ÷ 500 = 0,01 lot. Vừa đủ.',
        'Vốn 500$, SL 12 giá: 5 ÷ 1.200 = 0,004 lot, nhỏ hơn mức tối thiểu. Vào 0,01 lot là rủi ro 12$, tức 2,4% vốn: bỏ lệnh.',
        'Vốn 5.000$, rủi ro 1% = 50$, SL 7 giá: 50 ÷ 700 = 0,071, làm tròn XUỐNG 0,07 lot.']),
        ('Cộng thêm phí', ['Lấy SL cộng spread khi tính. SL 5 giá, spread 0,3 thì tính như 5,3 giá. Với SL ngắn, bỏ qua spread làm rủi ro thật cao hơn bạn nghĩ.'])],
    'quan-ly-lenh': [('Một kế hoạch mẫu', [
        'Vào 3650, SL 3644 (1R = 6 giá). Tới 3656: chốt nửa, dời SL về 3650. Tới 3662 (2R): dời SL về 3656. Phần còn lại thoát khi M15 đóng cửa phá đáy gần nhất.',
        'Kết quả nếu dừng ở 3656 sau khi lên 3662: nửa đầu +1R, nửa sau +1R, cả lệnh +1R.']),
        ('Cái giá của hòa vốn', ['Dời SL về hòa vốn làm bớt lệnh lỗ nhưng cũng cắt mất nhiều lệnh sau đó chạy đúng hướng. Hãy đo cả hai cách trên nhật ký của bạn, đừng mặc định cách nào tốt hơn.'])],
    'ky-vong': [('Công thức và ví dụ', [
        'Kỳ vọng = tỷ lệ thắng × lời trung bình − tỷ lệ thua × lỗ trung bình − phí. Thắng 40%, lời 2R, thua 1R: 0,4 × 2 − 0,6 × 1 = +0,2R.',
        'Trừ phí: spread 0,3 giá với SL 6 giá là 0,05R mỗi lệnh, còn +0,15R. Với SL 2 giá, phí là 0,15R và gần như ăn hết lợi thế.']),
        ('Bao nhiêu lệnh mới đủ?', ['Hệ thống thắng 40% có trên 90% khả năng gặp ít nhất một chuỗi 5 lệnh thua trong 100 lệnh. 30 lệnh chỉ cho bạn ước lượng rất thô; từ 100 lệnh trở lên mới bắt đầu đáng tin.'])],
    'tam-ly': [('Ba cái bẫy và câu trả lời viết sẵn', [
        'FOMO: "Giá chạy rồi, vào ngay kẻo lỡ." → "Tôi chỉ vào ở vùng đã vẽ. Ngày mai vẫn có chart."',
        'Trả thù: "Phải gỡ ngay." → "Thua 2 lệnh, tắt máy tới mai."',
        'Gồng lỗ: "Chắc nó quay lại." → "SL là chỗ tôi đã sai. Không dời."']),
        ('Chấm điểm kỷ luật', ['Cuối ngày cho mình điểm 0-10 về việc làm đúng luật, không nhìn tới lời lỗ. Ngày lỗ mà 10 điểm là ngày tốt. Ngày lời mà 3 điểm là ngày đáng lo.'])],
    'tap-luyen': [('Backtest không tự lừa mình', [
        '1. Viết luật ra trước, đủ rõ để người khác làm theo ra cùng kết quả. 2. Ghi MỌI lệnh, kể cả lệnh xấu. 3. Trừ spread. 4. Chia dữ liệu làm hai: chỉnh luật ở nửa đầu, chỉ kiểm tra một lần ở nửa sau.',
        'Nửa đầu lãi mà nửa sau lỗ nghĩa là luật chỉ khớp với quá khứ.']),
        ('Lộ trình gợi ý', ['Replay 100 lệnh, rồi demo 1-2 tháng, rồi 0,01 lot 1-2 tháng. Chỉ tăng khối lượng khi kết quả vẫn dương sau phí và số lệnh phá luật gần bằng 0.'])],
    'quy-trinh': [('Mẫu kế hoạch một trang', [
        'Khung: H4, H1, M15. Giờ: 14:00-17:00. Mẫu được phép: retest hỗ trợ/kháng cự và RT cùng chiều H1. Rủi ro 1%. Tối đa 3 lệnh mỗi ngày, thua 2 thì nghỉ. Không giao dịch 30 phút trước và sau tin 3 sao.',
        'Dán cạnh màn hình. Lệnh nào không khớp với tờ giấy thì không vào.']),
        ('Cuối tuần 20 phút', ['Đếm số lệnh, tổng R, số lần phá luật. Chọn MỘT điều để sửa tuần sau, không sửa năm thứ cùng lúc.'])],
    'vi-du-mua': [('Tự hỏi lại', [
        'Nếu nến nhấn chìm xuất hiện nhưng H1 đang giảm thì sao? Bỏ. Nếu khoảng cách tới kháng cự gần nhất chỉ 1R thì sao? Bỏ. Nếu 10 phút nữa ra CPI thì sao? Bỏ.',
        'Một lệnh đẹp là lệnh vượt qua hết các câu hỏi "bỏ".'])],
    'vi-du-ban': [('So sánh hai cách thoát', [
        'Cách 1, giữ hết tới 3R: đúng thì +3R, quay đầu sau khi đạt 1R thì có thể −1R.',
        'Cách 2, chốt nửa ở 1R và dời SL về hòa vốn: đúng thì +2R, quay đầu thì +0,5R.',
        'Cách 2 nhẹ đầu hơn, cách 1 lời hơn khi xu hướng mạnh. Chọn theo số liệu nhật ký, không chọn theo cảm xúc của lệnh vừa rồi.'])],
    'vi-du-dung-ngoai': [('Ghi nhật ký cả lệnh KHÔNG vào', [
        'Mỗi lần đứng ngoài, ghi lý do và kết quả nếu đã vào. Sau 30 lần, bạn biết bộ lọc nào thật sự cứu tiền và bộ lọc nào chỉ làm lỡ lệnh.',
        'Đứng ngoài rồi thấy giá chạy đúng hướng không có nghĩa là quyết định sai. Một lần không nói lên điều gì.'])],
    'vi-du-lenh-thua': [('Mẫu ghi một lệnh thua', [
        'Ví dụ: "Bán 3662, SL 3667, −1R. Lý do vào: đủ 4 điều kiện. Kết quả: phá lên do phiên Mỹ mua mạnh. Phá luật: không. Bài học: không cần sửa gì."',
        'Lệnh thua đúng luật là chi phí kinh doanh. Lệnh thua do phá luật mới cần sửa, và cần ghi rõ luật nào.'])],
}
