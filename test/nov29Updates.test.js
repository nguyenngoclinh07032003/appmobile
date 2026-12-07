import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/register-loader.mjs';

const { viServerMessage, viBookingWindowDetail } = await import('../src/utils/viText.js');
const { authErrorMessage } = await import('../src/utils/authErrorMessages.js');
const { applyServerWarrantyEligibility } = await import('../src/utils/warrantyPolicy.js');
const { mergeBackendOrdersWithLocal } = await import('../src/services/syncService.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('viServerMessage ánh xạ mã lỗi QUOTATION_DUPLICATE sang tiếng Việt', () => {
  const msg = viServerMessage('Duplicate quotation', 'QUOTATION_DUPLICATE', 409);
  assert.match(msg, /giống báo giá khách đã duyệt/i);
});

test('warrantyPolicy: eligible=true nhưng available_dates=[] -> noWorkingDaysLeft=true và availableDates rỗng', () => {
  const baseInfo = {
    ok: true,
    totalDays: 60,
    daysLeft: 1,
    isFinalDay: true,
    isCutoff: false,
    availableDates: ['2026-12-06'],
    availableSlots: ['08:00 - 10:00'],
  };
  const res = applyServerWarrantyEligibility(
    baseInfo,
    {
      eligible: true,
      warranty_days: 60,
      days_remaining: 1,
      warranty_start_date: '2026-10-07',
      warranty_end_date: '2026-12-06',
      available_dates: [],
      available_slots_today: [],
    },
    null,
    new Date('2026-12-06T09:00:00+07:00'),
  );
  assert.equal(res.ok, true);
  assert.equal(res.noWorkingDaysLeft, true);
  assert.deepEqual(res.availableDates, []);
  assert.deepEqual(res.availableSlots, []);
});

test('mergeBackendOrdersWithLocal: đổi backendStatus thì reset _detailHydrated / detailsBillLoaded để tải lại hoá đơn mới', () => {
  const local = [
    {
      dbRequestId: 99,
      code: 'MD-99',
      status: 'quoted',
      backendStatus: 'DIAGNOSED_PENDING_QUOTATION',
      _detailHydrated: true,
      detailsBillLoaded: true,
      detailsTrackingLoaded: true,
      procedure: { done_steps: 1, total_steps: 3, services: [{ request_service_id: 1, service_name: 'Sửa điều hòa', steps: [] }] },
    },
  ];
  const remoteListSync = [
    {
      dbRequestId: 99,
      code: 'MD-99',
      status: 'repairing',
      backendStatus: 'IN_PROGRESS',
    },
  ];
  const [merged] = mergeBackendOrdersWithLocal(local, remoteListSync);
  assert.equal(merged.backendStatus, 'IN_PROGRESS');
  assert.equal(merged._detailHydrated, false);
  assert.equal(merged.detailsBillLoaded, false);
  assert.equal(merged.detailsTrackingLoaded, false);
  // Đồng bộ danh sách không ghi đè procedure đã tải của khách
  assert.equal(merged.procedure?.done_steps, 1);
  assert.equal(merged.procedure?.total_steps, 3);
});

test('ProcedureServices, TechScreens, MiscScreens, AppContext có đủ các tích hợp 29/11/2026', () => {
  const procSvcSrc = fs.readFileSync(path.join(rootDir, 'src/components/order/ProcedureServices.js'), 'utf8');
  assert.match(procSvcSrc, /export function ProcedureServices/);
  assert.match(procSvcSrc, /export function ProcedureStepRow/);
  assert.match(procSvcSrc, /useState\(\(\) => new Set\(\)\)/);

  const techSrc = fs.readFileSync(path.join(rootDir, 'src/screens/tech/TechScreens.js'), 'utf8');
  assert.match(techSrc, /<ProcedureServices/);
  assert.match(techSrc, /loadTechnicianJobDetails/);

  const miscSrc = fs.readFileSync(path.join(rootDir, 'src/screens/misc/MiscScreens.js'), 'utf8');
  assert.match(miscSrc, /Dịch vụ & các bước thực hiện/);
  assert.match(miscSrc, /<ProcedureServices/);
  assert.match(miscSrc, /PROCEDURE_STEP_UPDATED/);
  assert.match(miscSrc, /loadCustomerOrderProcedure/);

  const ctxSrc = fs.readFileSync(path.join(rootDir, 'src/context/AppContext.js'), 'utf8');
  assert.match(ctxSrc, /loadCustomerOrderProcedure:/);
  assert.match(ctxSrc, /ev\?\.type === "PROCEDURE_STEP_UPDATED"/);
  assert.match(ctxSrc, /QUOTATION_DUPLICATE/);
  // Chỉ bỏ qua poll GET /tracking khi socket đang kết nối VÀ đã có toạ độ thực (lat/lng) của thợ.
  assert.match(ctxSrc, /if \(isSocketConnected\(\) && o\.tracking\?\.lat != null && o\.tracking\?\.lng != null\) return;/);
  assert.doesNotMatch(ctxSrc, /billJobIds\.map\(\(id\) =>\s*hrmssApi\.getTechnicianJobBill/);
});

test('Cập nhật mã lỗi 30/11-01/12/2026: authErrorMessage, viServerMessage và viBookingWindowDetail', () => {
  assert.match(authErrorMessage({ code: 'ACCOUNT_LOCKED', status: 403 }), /bị khóa/i);
  assert.match(authErrorMessage({ code: 'ACCOUNT_INACTIVE', status: 403 }), /ngừng hoạt động/i);
  assert.match(authErrorMessage({ code: 'UNAUTHENTICATED', status: 401 }), /Sai tên đăng nhập hoặc mật khẩu/i);
  assert.match(authErrorMessage({ code: 'INVALID_CURRENT_PASSWORD', status: 400 }), /Mật khẩu hiện tại không đúng/i);
  assert.match(authErrorMessage({ code: 'INVALID_PASSWORD', status: 400 }), /Mật khẩu không đúng/i);

  assert.match(viServerMessage('Voucher not started', 'VOUCHER_NOT_STARTED', 409), /chưa đến thời gian áp dụng/i);
  assert.match(viServerMessage('Not own record', 'NOT_OWN_RECORD', 403), /người khác/i);
  assert.match(viServerMessage('Bank transfer unavailable', 'PAYOS_NOT_CONFIGURED', 503), /tạm thời không khả dụng/i);
  assert.match(viServerMessage('Quotation not approved', 'QUOTATION_NOT_APPROVED', 409), /chưa được khách duyệt/i);

  assert.match(viBookingWindowDetail([{ message: 'TOO_SOON' }]), /quá sát/i);
  assert.match(viBookingWindowDetail([{ message: 'OUTSIDE_HOURS' }]), /Ngoài khung giờ/i);
  assert.match(viBookingWindowDetail([{ message: 'TOO_FAR' }]), /quá xa/i);
});
