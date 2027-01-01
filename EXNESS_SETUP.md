# Tự duyệt ID MT5 qua Exness

Khách nhập ID MT5, máy chủ hỏi Exness xem ID đó có thuộc tài khoản đối tác của
bạn không. Có thì tài khoản được mở ngay.

1. Vào Exness Personal Area > API Management, tạo API key với quyền
   **Partnership: Read-only**. Không bật Trading, không bật Transfers.
2. Ở mục DNS Hostnames, lấy hostname.
3. Trong Render > Environment, thêm ba biến rồi lưu:

| Biến | Giá trị |
| --- | --- |
| `EXNESS_API_HOST` | Hostname ở bước 2 |
| `EXNESS_API_KEY` | Mã API key |
| `EXNESS_PRIVATE_KEY` | Private key: dãy 128 ký tự Exness đưa, hoặc PEM |

4. Mở web > QL TK > ID MT5 > "Thử một ID", nhập ID của một khách đã có.

Nếu key giới hạn IP, thêm các Outbound IP của dịch vụ trên Render.
Không gửi private key qua chat và không đưa lên GitHub.

Chưa có ba biến này thì web chỉ so với danh sách ID thêm tay.

## Hai kiểu khóa

- **Khóa**: chỉ admin mở lại được.
- **Khóa Exness**: khách thấy "ID MT5 không hợp lệ" và video, nhập ID hợp lệ thì
  tự mở. ID cũ của họ bị chặn, phải dùng ID khác.
