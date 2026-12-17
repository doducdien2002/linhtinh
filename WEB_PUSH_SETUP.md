# Bật thông báo màn hình khóa

CRAZII gửi thông báo đẩy của trình duyệt như một thông báo ứng dụng. Điện thoại cần cho phép thông báo của trình duyệt/ứng dụng; iPhone cần cài CRAZII vào Màn hình chính và mở bằng biểu tượng.

## Cấu hình máy chủ

Không cần làm gì: lần đầu chạy, máy chủ tự tạo cặp khóa VAPID và lưu trong Firestore (collection `craziiConfig`, document `webPush`). Đừng xóa document này: đổi khóa sẽ làm mọi thiết bị đã bật thông báo phải bật lại.

Muốn tự quản lý khóa thì đặt cả `VAPID_PUBLIC_KEY` và `VAPID_PRIVATE_KEY` (tạo bằng `npx web-push generate-vapid-keys --json`); khi đó máy chủ dùng khóa trong biến môi trường. `VAPID_SUBJECT` mặc định là `https://www.kimchivang.net`.

## Thông báo kèo

Mỗi khi nến 5m XAUUSD đóng mà có kèo BUY/SELL mới được vẽ trên chart, máy chủ gửi thông báo (Entry, SL, TP1–TP3) cho mọi thành viên VIP đã bấm 🔔 để bật, kể cả khi họ đã tắt web.

## Bật trên điện thoại

1. Đăng nhập CRAZII trên điện thoại.
2. Android: mở bằng Chrome. iPhone/iPad: trong Safari chọn Chia sẻ → Thêm vào Màn hình chính, rồi mở CRAZII từ biểu tượng mới.
3. Nhấn biểu tượng chuông trên thanh công cụ và cho phép thông báo. Một thông báo thử sẽ xác nhận thiết lập.
4. Kiểm tra phần cài đặt thông báo của điện thoại nếu thông báo không xuất hiện trên màn hình khóa.

Tín hiệu giao dịch mới được tạo khi trang biểu đồ đang chạy; kết quả TP/SL của tín hiệu đã lưu được máy chủ theo dõi và gửi kể cả khi điện thoại đóng CRAZII.