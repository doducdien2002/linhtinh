# Bật thông báo màn hình khóa

CRAZII gửi thông báo đẩy của trình duyệt như một thông báo ứng dụng. Điện thoại cần cho phép thông báo của trình duyệt/ứng dụng; iPhone cần cài CRAZII vào Màn hình chính và mở bằng biểu tượng.

## Cấu hình máy chủ

Không cần làm gì: lần đầu chạy, máy chủ tự tạo cặp khóa VAPID và lưu trong Firestore (collection `craziiConfig`, document `webPush`). Đừng xóa document này: đổi khóa sẽ làm mọi thiết bị đã bật thông báo phải bật lại.

Muốn tự quản lý khóa thì đặt cả `VAPID_PUBLIC_KEY` và `VAPID_PRIVATE_KEY` (tạo bằng `npx web-push generate-vapid-keys --json`); khi đó máy chủ dùng khóa trong biến môi trường. `VAPID_SUBJECT` mặc định là `https://www.kimchivang.net`.

## Thông báo lệnh RT M30

Khi giá XAUUSD quay lại chạm ô RT SELL / RT BUY còn hiệu lực của khung M30, máy chủ gửi lệnh cho mọi thành viên VIP đã bấm 🔔, kể cả khi họ đã tắt web. Mỗi ô chỉ báo một lần.

- Entry: vùng tính từ mép ô M30 gần giá; chờ nến M5 đóng cùng chiều rồi mới vào. SL: sau ô 2 giá, trong khoảng 10–15 giá. TP1/TP2/TP3: 10/20/30 giá.
- Cách tính nằm ở `rtOrder` trong `rt-alerts.js`.

Kèo theo mũi tên BUY/SELL không gửi về điện thoại nữa, chỉ còn gửi Telegram.

## Hộp kèo

Nút **Hộp kèo** (chỉ VIP) mở khung chat có mọi lệnh RT M30 và tin admin nhắn. Admin nhắn chữ, gắn ảnh, sửa và xóa được; để biểu tượng chuông trong ô nhập sáng vàng thì mọi tài khoản VIP đã bật 🔔 được báo, kể cả admin vừa gửi. Sửa tin không báo lại. Ai cũng thả cảm xúc được. Bấm vào thông báo là mở Hộp kèo. Trên điện thoại, nút tròn vàng ở góc trái dưới biểu đồ cũng mở Hộp kèo.

🔔 bật tắt riêng cho từng máy, nên mỗi điện thoại phải bấm bật một lần. Trong Hộp kèo, nút ba chấm có công tắc **Tiếng kêu**: tắt thì mọi thông báo của máy đó vẫn hiện nhưng không kêu, không rung.

Admin bấm nút ba chấm rồi gạt **Mở chat cho thành viên** để thành viên VIP nhắn được (mặc định tắt). Tin của thành viên không báo về điện thoại; mỗi người gửi tối đa 8 tin một phút.

Hiện 100 kèo và 100 tin thành viên mới nhất. Dữ liệu nằm trong Firestore: `craziiSignalFeed`, `craziiMemberChat` và ảnh ở `craziiSignalFeedImages`, `craziiMemberChatImages`.

## Bật trên điện thoại

1. Đăng nhập CRAZII trên điện thoại.
2. Android: mở bằng Chrome. iPhone/iPad: trong Safari chọn Chia sẻ → Thêm vào Màn hình chính, rồi mở CRAZII từ biểu tượng mới.
3. Nhấn biểu tượng chuông trên thanh công cụ và cho phép thông báo. Một thông báo thử sẽ xác nhận thiết lập.
4. Kiểm tra phần cài đặt thông báo của điện thoại nếu thông báo không xuất hiện trên màn hình khóa.

Tín hiệu giao dịch mới được tạo khi trang biểu đồ đang chạy; kết quả TP/SL của tín hiệu đã lưu được máy chủ theo dõi và gửi kể cả khi điện thoại đóng CRAZII.