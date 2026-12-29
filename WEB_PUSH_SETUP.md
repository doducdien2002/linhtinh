# Bật thông báo màn hình khóa

CRAZII gửi thông báo đẩy của trình duyệt như một thông báo ứng dụng. Điện thoại cần cho phép thông báo của trình duyệt/ứng dụng; iPhone cần cài CRAZII vào Màn hình chính và mở bằng biểu tượng.

## Cấu hình máy chủ

Không cần làm gì: lần đầu chạy, máy chủ tự tạo cặp khóa VAPID và lưu trong Firestore (collection `craziiConfig`, document `webPush`). Đừng xóa document này: đổi khóa sẽ làm mọi thiết bị đã bật thông báo phải bật lại.

Muốn tự quản lý khóa thì đặt cả `VAPID_PUBLIC_KEY` và `VAPID_PRIVATE_KEY` (tạo bằng `npx web-push generate-vapid-keys --json`); khi đó máy chủ dùng khóa trong biến môi trường. `VAPID_SUBJECT` mặc định là `https://www.kimchivang.net`.

## Thông báo lệnh RT M30

Khi giá XAUUSD quay lại chạm ô RT SELL / RT BUY còn hiệu lực của khung M30 **và ô đó thuận xu hướng H1**, máy chủ gửi lệnh cho mọi thành viên VIP đã bấm 🔔, kể cả khi họ đã tắt web. Mỗi ô báo tối đa hai lần: lần 2 khi giá đã rời ô ít nhất 10 giá rồi quay lại (tiêu đề có chữ "lần 2"). Giá phá qua ô thì ô hết hiệu lực, không báo nữa. Lần chạm mà lệnh không được gửi (giờ nghỉ, ngược xu hướng H1, bị ô ngược chắn, lệnh trước chưa xong) vẫn tính là một lần.

- Xu hướng H1 là đường nét đứt "H1 đảo chiều" trên biểu đồ: nến H1 đóng vượt lên trên thì chỉ gửi BUY, đóng thủng xuống dưới thì chỉ gửi SELL. Râu nến không tính. Phần này là `rtTrend` trong `rt-alerts.js`. Lệnh đang chạy không bị đóng khi xu hướng đổi.
- Entry: vùng tính từ mép ô M30 gần giá, chạm là tính vào lệnh. SL: 100 pip. TP1–4: 50, 100, 200, 300 pip, đều tính từ đầu gần. Giá chạm cả đầu xa trước TP1 thì lệnh tính là khớp ở giá giữa vùng Entry: TP dời theo để vẫn là 50, 100, 200, 300 pip, SL giữ nguyên giá (thường còn 75 pip), và máy gửi tin "khớp" có SL, TP mới. Lệnh admin luôn tính từ mép giá chạm trước.
- Cách tính nằm ở `rtOrder` trong `rt-alerts.js`.
- Có ô ngược chiều đang vẽ trên M30 chắn trước TP1 (BUY mà ô SELL nằm ngay phía trên, SELL mà ô BUY nằm ngay phía dưới) thì lệnh tự động không được gửi. Lệnh admin tạo không bị chặn.
- Khi một lệnh tự động chưa chạm TP1 hay SL thì ô khác cùng chiều không bắn thêm lệnh (tránh hai lệnh sát nhau). Lệnh admin tạo không bị chặn và không chặn lệnh tự động.
- Mỗi lệnh có số trong ngày (Lệnh 1, Lệnh 2…). Lệnh hôm trước còn chạy thì tin báo kèm ngày, ví dụ "LỆNH 3 (28/12)", vì số đó hôm nay được dùng lại. Lệnh tính là khớp ngay khi giá chạm Entry, rồi máy chủ báo tiếp khi chạm từng TP hoặc SL. Lệnh tự động giữ nguyên SL sau TP1 và chạy tới TP4; tin TP1 nhắc khách chốt bớt một phần. Sau đó giá quay về SL thì lệnh đóng, không báo, vẫn tính TP cao nhất đã ăn. Lệnh admin thì sau TP1 dời SL về entry: giá quay về entry là lệnh đóng, không báo, vẫn tính TP đã ăn.
- Admin tạo lệnh bằng nút **Tạo lệnh** cạnh nút gắn ảnh trong Hộp kèo; dán cả kèo dạng chữ vào ô đầu thì các ô dưới tự điền (`order-text.js`). Entry là vùng thì tính pip từ mép giá chạm trước. Lệnh có số chung với lệnh tự động, chờ giá tới Entry mới tính là khớp (giá đang cách Entry không quá 1 giá thì khớp luôn), rồi được theo dõi và tổng kết như lệnh RT. Lệnh chưa khớp thì hủy được. Lệnh đã khớp mà xóa tin thì vẫn tính vào tổng kết.
- 23:00 hằng ngày gửi tổng kết: số thắng, thua, tổng pip (tính theo TP cao nhất đã chạm, chưa trừ spread). Từ 23:00 đến 6:00 sáng máy không tự gửi lệnh; lệnh đang chạy vẫn được theo dõi TP/SL. Lệnh đầu tiên từ 6:00 sáng là Lệnh 1. Lệnh admin tạo trong giờ nghỉ đánh số tiếp theo ngày cũ và hiện ở mục "Lệnh hôm trước vừa xong" của tổng kết sau. Phần này nằm ở `rt-journal.js`, lưu ở bảng `craziiRtOrders`.

Kèo theo mũi tên BUY/SELL không gửi về điện thoại nữa, chỉ còn gửi Telegram.

## Hộp kèo

Nút **Hộp kèo** (chỉ VIP) mở khung chat có mọi lệnh RT M30 và tin admin nhắn. Admin nhắn chữ, gắn ảnh, sửa và xóa được; để biểu tượng chuông trong ô nhập sáng vàng thì mọi tài khoản VIP đã bật 🔔 được báo, kể cả admin vừa gửi. Sửa tin không báo lại. Ai cũng thả cảm xúc được. Ai nhắn được thì cũng trả lời được một tin cụ thể (bấm mặt cười cạnh tin → Trả lời); bấm phần trích là nhảy về tin gốc. Mọi tài khoản đổi được ảnh đại diện ở vòng tròn cạnh tên, hoặc nút ba chấm trong Hộp kèo. Bấm vào thông báo là mở Hộp kèo. Trên điện thoại, nút tròn vàng ở góc trái dưới biểu đồ cũng mở Hộp kèo.

🔔 bật tắt riêng cho từng máy, nên mỗi điện thoại phải bấm bật một lần. Trong Hộp kèo, nút ba chấm có công tắc **Tiếng kêu**: tắt thì mọi thông báo của máy đó vẫn hiện nhưng không kêu, không rung.

Admin bấm nút ba chấm rồi gạt **Mở chat cho thành viên** để thành viên VIP nhắn được (mặc định tắt). Tin của thành viên không báo về điện thoại; mỗi người gửi tối đa 8 tin một phút.

Admin bấm nút ba chấm → **Xóa kèo cũ, dựng lại hôm qua và hôm nay** (bấm hai lần) để xóa mọi kèo cũ hơn và tính lại lệnh RT của hai ngày này từ nến thật theo luật hiện tại (`rt-rebuild.js`), kèm tổng kết 23:00 của hôm qua. Sau ngày nghỉ, hôm qua không có nến thì chỉ dựng hôm nay. Kèo admin của hai ngày và kèo admin cũ còn chạy được giữ, trừ kèo admin đã xóa thẻ: nó bị bỏ hẳn, không còn trong số lệnh và tổng kết; lệnh đánh số chung theo giờ gửi. Tin nhắn thường không bị xóa. Lệnh tính lại có chữ "tính lại", không báo về điện thoại. Bản cũ được chép sang `craziiOrderBackups` trước khi xóa.

Hiện 100 kèo và 100 tin thành viên mới nhất. Dữ liệu nằm trong Firestore: `craziiSignalFeed`, `craziiMemberChat` và ảnh ở `craziiSignalFeedImages`, `craziiMemberChatImages`.

## Bật trên điện thoại

1. Đăng nhập CRAZII trên điện thoại.
2. Android: mở bằng Chrome. iPhone/iPad: trong Safari chọn Chia sẻ → Thêm vào Màn hình chính, rồi mở CRAZII từ biểu tượng mới.
3. Nhấn biểu tượng chuông trên thanh công cụ và cho phép thông báo. Một thông báo thử sẽ xác nhận thiết lập.
4. Kiểm tra phần cài đặt thông báo của điện thoại nếu thông báo không xuất hiện trên màn hình khóa.

Tín hiệu giao dịch mới được tạo khi trang biểu đồ đang chạy; kết quả TP/SL của tín hiệu đã lưu được máy chủ theo dõi và gửi kể cả khi điện thoại đóng CRAZII.