import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/register-loader.mjs';

const {
  mapBackendCustomerRequestToOrder,
  mapBackendTechJobToOrder,
  mergeBackendOrdersWithLocal,
  mapBackendNotification,
  resolveArrivalConfirmationTechnician,
} = await import('../src/services/syncService.js');
const { viNotification, viServerMessage } = await import('../src/utils/viText.js');
const { describeLocationFailure, LOCATION_REASON } = await import('../src/utils/geoCore.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

test('Tech job mapper: chờ khách xác nhận khi arrival_confirmation_requested_at có giá trị và arrived_at = null', () => {
  const mapped = mapBackendTechJobToOrder({
    assignment_id: '500',
    assignment_status: 'ACTIVE',
    assignment_role: 'LEAD',
    travel_started_at: '2026-12-07T02:20:00.000Z',
    arrived_at: null,
    arrival_confirmation_requested_at: '2026-12-07T02:30:00.000Z',
    arrival_method: null,
    check_in: null,
    visit: { visit_number: 1, visit_status: 'SCHEDULED' },
    request: {
      request_id: 100,
      request_code: 'REQ-500',
      request_status: 'ASSIGNED',
      items: [{ service_id: 1, service_name: 'Sửa điều hoà', quantity: 1, unit_price: 250000 }],
    },
  });

  assert.equal(mapped.dbAssignmentId, '500');
  assert.equal(mapped.status, 'onway');
  assert.equal(mapped.arrivedAt, null);
  assert.equal(mapped.arrivalConfirmationRequestedAt, Date.parse('2026-12-07T02:30:00.000Z'));
  assert.equal(mapped.arrivalMethod, null);
});

test('Tech job mapper: sau khi khách xác nhận (thợ chính) -> arrivedAt có giá trị, arrivalConfirmationRequestedAt = null, arrivalMethod = CUSTOMER_CONFIRMATION, check_in = null', () => {
  const localWaiting = mapBackendTechJobToOrder({
    assignment_id: 500,
    assignment_status: 'ACTIVE',
    assignment_role: 'LEAD',
    travel_started_at: '2026-12-07T02:20:00.000Z',
    arrived_at: null,
    arrival_confirmation_requested_at: '2026-12-07T02:30:00.000Z',
    arrival_method: null,
    check_in: null,
    visit: { visit_number: 1, visit_status: 'SCHEDULED' },
    request: { request_id: 100, request_code: 'REQ-500', request_status: 'ASSIGNED', items: [] },
  });

  const remoteConfirmed = mapBackendTechJobToOrder({
    assignment_id: 500,
    assignment_status: 'ACTIVE',
    assignment_role: 'LEAD',
    travel_started_at: '2026-12-07T02:20:00.000Z',
    arrived_at: '2026-12-07T02:31:00.000Z',
    arrival_confirmation_requested_at: null,
    arrival_method: 'CUSTOMER_CONFIRMATION',
    check_in: null,
    visit: { visit_number: 1, visit_status: 'IN_PROGRESS', actual_start: '2026-12-07T02:31:00.000Z' },
    request: { request_id: 100, request_code: 'REQ-500', request_status: 'IN_PROGRESS', items: [] },
  });

  assert.equal(remoteConfirmed.status, 'diagnosing');
  assert.equal(remoteConfirmed.arrivedAt, Date.parse('2026-12-07T02:31:00.000Z'));
  assert.equal(remoteConfirmed.arrivalConfirmationRequestedAt, null);
  assert.equal(remoteConfirmed.arrivalMethod, 'CUSTOMER_CONFIRMATION');
  assert.equal(remoteConfirmed.checkIn?.lat, null);
  assert.equal(remoteConfirmed.checkIn?.method, 'CUSTOMER_CONFIRMATION');

  const [merged] = mergeBackendOrdersWithLocal([localWaiting], [remoteConfirmed]);
  assert.equal(merged.status, 'diagnosing');
  assert.equal(merged.arrivalConfirmationRequestedAt, null);
  assert.equal(merged.arrivalMethod, 'CUSTOMER_CONFIRMATION');
});

test('Tech job mapper: thợ phụ được khách xác nhận khi lượt vẫn SCHEDULED -> giữ confirmed + arrivedAt để chờ thợ chính', () => {
  const localSupportOnway = mapBackendTechJobToOrder({
    assignment_id: '501',
    assignment_status: 'ACTIVE',
    assignment_role: 'SUPPORT',
    travel_started_at: '2026-12-07T02:20:00.000Z',
    arrived_at: null,
    arrival_confirmation_requested_at: '2026-12-07T02:30:00.000Z',
    visit: { visit_number: 1, visit_status: 'SCHEDULED' },
    request: { request_id: 100, request_code: 'REQ-500', request_status: 'ASSIGNED', items: [] },
  });
  const remoteSupportConfirmed = mapBackendTechJobToOrder({
    assignment_id: '501',
    assignment_status: 'ACTIVE',
    assignment_role: 'SUPPORT',
    travel_started_at: '2026-12-07T02:20:00.000Z',
    arrived_at: '2026-12-07T02:31:00.000Z',
    arrival_confirmation_requested_at: null,
    arrival_method: 'CUSTOMER_CONFIRMATION',
    check_in: null,
    visit: { visit_number: 1, visit_status: 'SCHEDULED' },
    request: { request_id: 100, request_code: 'REQ-500', request_status: 'ASSIGNED', items: [] },
  });

  const [merged] = mergeBackendOrdersWithLocal([localSupportOnway], [remoteSupportConfirmed]);
  assert.equal(merged.status, 'confirmed');
  assert.equal(merged.visitStatus, 'SCHEDULED');
  assert.equal(merged.arrivedAt, Date.parse('2026-12-07T02:31:00.000Z'));
  assert.equal(merged.arrivalConfirmationRequestedAt, null);
});

test('Customer mapper & resolveArrivalConfirmationTechnician: giữ nguyên kiểu ID và ghép đúng tên thợ chính / thợ phụ', () => {
  const mapped = mapBackendCustomerRequestToOrder({
    request_id: 100,
    request_code: 'REQ-500',
    request_status: 'ASSIGNED',
    technician: { technician_id: 30, full_name: 'Nguyễn Văn A', phone: '0901234567' },
    support_technicians: [{ technician_id: '31', full_name: 'Trần Văn B', category_ids: [2] }],
    journey: { on_the_way: true, travel_started_at: '2026-12-07T02:20:00.000Z', arrived_at: null },
    arrival_confirmation_requests: [
      { assignment_id: 500, technician_id: 30, requested_at: '2026-12-07T02:30:00.000Z' },
      { assignment_id: '501', technician_id: '31', requested_at: '2026-12-07T02:30:30.000Z' },
    ],
    items: [],
  });

  assert.equal(mapped.arrivalConfirmationRequests.length, 2);
  assert.strictEqual(mapped.arrivalConfirmationRequests[0].assignmentId, 500);
  assert.strictEqual(mapped.arrivalConfirmationRequests[1].assignmentId, '501');

  assert.deepEqual(resolveArrivalConfirmationTechnician(mapped.arrivalConfirmationRequests[0], mapped), {
    name: 'Nguyễn Văn A',
    isSupport: false,
  });
  assert.deepEqual(resolveArrivalConfirmationTechnician(mapped.arrivalConfirmationRequests[1], mapped), {
    name: 'Trần Văn B',
    isSupport: true,
  });

  // Khi server trả mảng rỗng -> merge xóa nút xác nhận cũ.
  const remoteEmpty = mapBackendCustomerRequestToOrder({
    request_id: 100,
    request_code: 'REQ-500',
    request_status: 'IN_PROGRESS',
    technician: { technician_id: 30, full_name: 'Nguyễn Văn A' },
    journey: { on_the_way: false, arrived_at: '2026-12-07T02:31:00.000Z' },
    arrival_confirmation_requests: [],
    items: [],
  });
  const [merged] = mergeBackendOrdersWithLocal([mapped], [remoteEmpty]);
  assert.deepEqual(merged.arrivalConfirmationRequests, []);
  assert.equal(merged.arrivedAt, Date.parse('2026-12-07T02:31:00.000Z'));
});

test('Thông báo realtime & mã lỗi mới được Việt hoá và gắn link mở đúng đơn', () => {
  const nCust = viNotification({ type: 'TECH_ARRIVAL_CONFIRMATION_REQUESTED', request_code: 'REQ-500' });
  assert.match(nCust.title, /Xác nhận thợ đã đến/i);
  assert.match(nCust.body, /Chỉ xác nhận khi thợ đã có mặt/i);

  const nTech = viNotification({ type: 'TECH_ARRIVAL_CONFIRMED', request_code: 'REQ-500' });
  assert.match(nTech.title, /Khách đã xác nhận/i);

  assert.match(viServerMessage('', 'CUSTOMER_ACCOUNT_REQUIRED', 409), /tài khoản/i);
  assert.match(viServerMessage('', 'ARRIVAL_CONFIRMATION_NOT_PENDING', 409), /không còn hiệu lực/i);
  assert.match(viServerMessage('', 'JOB_NOT_ACTIVE', 409), /không còn được giao/i);
  assert.match(viServerMessage('', 'INVALID_VISIT_STATE', 409), /Chưa xác nhận đến nơi/i);
  assert.match(viServerMessage('', 'QUOTATION_PENDING', 409), /báo giá/i);

  const orders = [{ dbRequestId: 100, code: 'REQ-500' }];
  const mappedCustNotif = mapBackendNotification(
    { notification_id: 1, type: 'TECH_ARRIVAL_CONFIRMATION_REQUESTED', request_id: 100, created_at: '2026-12-07T02:30:00.000Z' },
    orders,
    'order',
  );
  assert.deepEqual(mappedCustNotif.link, { name: 'order', params: { code: 'REQ-500' } });

  const mappedTechNotif = mapBackendNotification(
    { notification_id: 2, type: 'TECH_ARRIVAL_CONFIRMED', request_id: 100, created_at: '2026-12-07T02:31:00.000Z' },
    orders,
    'tech-job',
  );
  assert.deepEqual(mappedTechNotif.link, { name: 'tech-job', params: { code: 'REQ-500' } });
});

test('Contract wiring: API routes, UI labels & reminder khớp đúng tài liệu FE_APP_XAC_NHAN_THO_DEN_NOI_KHI_LOI_GPS', () => {
  const apiSrc = fs.readFileSync(path.join(root, 'src/services/api.js'), 'utf8');
  assert.match(apiSrc, /\/technician\/jobs\/\$\{encodeURIComponent\(assignmentId\)\}\/arrival-confirmation/);
  assert.match(apiSrc, /\/customer\/requests\/\$\{encodeURIComponent\(requestId\)\}\/arrival-confirmation\/\$\{encodeURIComponent\(assignmentId\)\}/);

  const techSrc = fs.readFileSync(path.join(root, 'src/screens/tech/TechScreens.js'), 'utf8');
  assert.match(techSrc, /Báo khách đã đến nơi/);
  assert.match(techSrc, /Chờ khách xác nhận/);
  assert.match(techSrc, /requestArrivalConfirmation/);

  const custSrc = fs.readFileSync(path.join(root, 'src/screens/misc/MiscScreens.js'), 'utf8');
  assert.match(custSrc, /Chỉ xác nhận khi thợ đã có mặt/);
  assert.match(custSrc, /Xác nhận thợ đã đến/);
  assert.match(custSrc, /confirmTechnicianArrival/);

  const nextSrc = fs.readFileSync(path.join(root, 'src/screens/tech/components/nextAction.js'), 'utf8');
  assert.match(nextSrc, /export function formatArrivalGpsFailure/);
  // Không bao giờ truyền thẳng object từ describeLocationFailure vào React Text
  for (const reason of Object.values(LOCATION_REASON)) {
    const described = describeLocationFailure(reason, { platformOS: 'android' });
    assert.equal(typeof described, 'object');
    assert.equal(typeof described.message, 'string');
    const describedWeb = describeLocationFailure(reason, { platformOS: 'web' });
    assert.equal(typeof describedWeb.message, 'string');
  }
});
