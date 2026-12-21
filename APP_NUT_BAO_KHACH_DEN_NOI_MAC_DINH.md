# App thợ: luôn hiện nút «Báo khách đã đến nơi» (cách xác nhận thứ 2)

Ngày: 21/12/2026 · Gửi: Linh (app khách/thợ) · Phạm vi: chỉ sửa app, backend không đổi.

## Bối cảnh

Hiện nút «Báo khách đã đến nơi» trong màn chi tiết việc của thợ (tham khảo `src/screens/tech/TechScreens.js`) chỉ hiện khi `gpsFailure` có giá trị. Tức là thợ phải bấm «Đã đến nơi (xác nhận vị trí)» trước, rồi máy không lấy được GPS thì nút mới hiện.

Thợ không biết trước lúc nào GPS sẽ lỗi, nên cần hiện nút này **ngay từ đầu** như cách xác nhận thứ 2.

Backend đã sẵn sàng: `POST /technician/jobs/{assignmentId}/arrival-confirmation` (body rỗng) không đòi lỗi GPS. API chỉ yêu cầu thợ đã bấm «Bắt đầu di chuyển», chưa check-in và đơn còn hoạt động. Lượt đến chỉ được ghi khi **khách bấm xác nhận** (`arrival_method = 'CUSTOMER_CONFIRMATION'`), nên thợ bấm từ xa cũng không được tính là đã đến.

## Việc cần làm

1. **Điều kiện hiện nút:** việc là của mình (`mine`), `o.status === 'onway'`, `!o.arrivedAt` và chưa gửi yêu cầu (`!waitingCustomerArrival`). Bỏ điều kiện `gpsFailure` trong `canRequestArrivalConfirm`.
2. **Thứ tự ưu tiên:** nút chính ở thanh dưới vẫn là «Đã đến nơi (xác nhận vị trí)». Nút «Báo khách đã đến nơi» dùng kiểu phụ (`variant="soft"` hoặc `ghost`), không dùng nút xanh đậm.
3. **Nội dung thẻ chứa nút:**
   - Khi chưa có lỗi GPS: tiêu đề «Không xác nhận được vị trí?», mô tả «Nếu đã có mặt tại nhà khách mà không xác nhận được vị trí, bấm để khách xác nhận trên ứng dụng.»
   - Khi đã có `gpsFailure`: vẫn hiện thông báo lỗi GPS như hiện tại.
4. **Lời nhắc dưới nút:** «Chỉ bấm khi đã có mặt tại nhà khách».
5. **Trạng thái chờ** «Chờ khách xác nhận» (`waitingCustomerArrival`) giữ nguyên. Trong lúc chờ, thợ vẫn có thể hoàn tất bằng GPS.
6. **Thợ phụ** đang chờ thợ chính (`isSupportWaitingForLead`) làm theo luồng hiện tại, không đổi.

## Mã lỗi cần xử lý

| HTTP | `code` | Xử lý trên app |
|------|--------|----------------|
| 409 | `CUSTOMER_ACCOUNT_REQUIRED` | Đơn hotline, khách không có tài khoản app. Báo: «Khách không dùng app, hãy xác nhận đến nơi bằng vị trí.» |
| 409 | `TRAVEL_NOT_STARTED` | Báo: «Bấm "Bắt đầu di chuyển" trước khi xác nhận đến nơi.» |
| 409 | `ALREADY_ARRIVED`, `ARRIVAL_CONFIRMATION_NOT_PENDING`, `INVALID_VISIT_STATE`, `JOB_NOT_ACTIVE` | Giữ cách xử lý hiện có: tải lại dữ liệu việc. |

Gửi lại khi đang chờ thì backend trả HTTP 200 với cùng yêu cầu cũ, không tạo thông báo mới.

## Kiểm tra

- [ ] Bấm «Bắt đầu di chuyển» khi GPS đang bật: thấy cả nút chính «Đã đến nơi (xác nhận vị trí)» và nút phụ «Báo khách đã đến nơi».
- [ ] Bấm «Báo khách đã đến nơi»: nút chuyển thành «Chờ khách xác nhận». App khách nhận thông báo `TECH_ARRIVAL_CONFIRMATION_REQUESTED` và hiện nút «Xác nhận thợ đã đến».
- [ ] Khách bấm xác nhận: app thợ nhận `TECH_ARRIVAL_CONFIRMED`, việc chuyển sang đã đến nơi.
- [ ] Đang chờ khách mà bấm «Đã đến nơi (xác nhận vị trí)» với GPS hợp lệ: check-in thành công, thẻ chờ biến mất.
- [ ] Đơn hotline: bấm nút thì hiện đúng thông báo của `CUSTOMER_ACCOUNT_REQUIRED`.
- [ ] Tắt GPS rồi bấm nút chính: vẫn hiện thông báo lỗi GPS như trước.

Tài liệu gốc của luồng: `docs/FE_APP_XAC_NHAN_THO_DEN_NOI_KHI_LOI_GPS.md` (repo server).
