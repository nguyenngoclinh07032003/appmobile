// Đối chiếu thay đổi backend đợt sửa lỗi UAT 10/12/2026 cho App mobile (khách / thợ).
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/register-loader.mjs';

const { authErrorMessage } = await import('../src/utils/authErrorMessages.js');
const { viServerMessage, viNotification } = await import('../src/utils/viText.js');
const { extractMaterialWarrantiesFromQuotations } = await import('../src/utils/materialWarranty.js');
const sync = await import('../src/services/syncService.js');

test('UAT 10/12 (C1/B4): vật tư kho HRMSS có mã bảo hành BHLK-... vẫn là hàng kho (isExternalPurchase=false), không nhầm sang mua ngoài', () => {
  const quotations = [{
    quotation_id: 101,
    quotation_type: 'SUPPLEMENTAL',
    quotation_status: 'APPROVED',
    customer_decision: 'APPROVED',
    items: [
      {
        quotation_item_id: 1,
        item_type: 'MATERIAL',
        material_id: 42,
        is_external_purchase: false,
        description_snapshot: 'Tụ đề 35uF (kho)',
        quantity: 1,
        unit_price: 120000,
        warranties: [
          {
            material_warranty_id: 501,
            warranty_code: 'BHLK-REQ-4821375612-1',
            external_warranty_code: null,
            warranty_days: 180,
            status: 'VALID',
          },
        ],
      },
      {
        quotation_item_id: 2,
        item_type: 'MATERIAL',
        material_id: 43,
        is_external_purchase: false,
        description_snapshot: 'Van tiết lưu (dữ liệu cũ)',
        quantity: 1,
        unit_price: 90000,
        warranties: [
          {
            material_warranty_id: 502,
            warranty_code: null,
            external_warranty_code: null,
            warranty_days: 90,
            status: 'VALID',
          },
        ],
      },
      {
        quotation_item_id: 3,
        item_type: 'MATERIAL',
        material_id: null,
        is_external_purchase: true,
        description_snapshot: 'Bo mạch inverter mua ngoài',
        quantity: 1,
        unit_price: 850000,
        warranties: [
          {
            material_warranty_id: 503,
            warranty_code: 'BHLK-REQ-4821375612-3',
            external_warranty_code: 'HANG-INV-88',
            warranty_days: 365,
            status: 'VALID',
          },
        ],
      },
    ],
  }];

  const list = extractMaterialWarrantiesFromQuotations(quotations);
  assert.equal(list.length, 3);

  // Vật tư kho mới: có mã BHLK-..., isExternalPurchase=false, externalWarrantyCode=null.
  assert.equal(list[0].isExternalPurchase, false);
  assert.equal(list[0].warrantyCode, 'BHLK-REQ-4821375612-1');
  assert.equal(list[0].externalWarrantyCode, null);

  // Vật tư kho cũ: warranty_code=null vẫn đọc hợp lệ, không vỡ UI.
  assert.equal(list[1].isExternalPurchase, false);
  assert.equal(list[1].warrantyCode, null);
  assert.equal(list[1].externalWarrantyCode, null);

  // Linh kiện mua ngoài: isExternalPurchase=true, có cả mã BHLK và mã hãng.
  assert.equal(list[2].isExternalPurchase, true);
  assert.equal(list[2].warrantyCode, 'BHLK-REQ-4821375612-3');
  assert.equal(list[2].externalWarrantyCode, 'HANG-INV-88');

  // Map chi tiết đơn khách giữ đủ mã BHLK cho cả dòng vật tư kho lẫn mua ngoài, và phân biệt đúng isCustom.
  const order = sync.mapBackendCustomerRequestToOrder({
    request_id: 9012,
    request_code: 'REQ-4821375612',
    request_status: 'COMPLETED',
    items: [{ request_service_id: 1, service_id: 1, service_name: 'Sửa máy lạnh', quantity: 1, selected_price: 200000 }],
    quotations,
  });
  const lines = order.quote?.lines || [];
  const whNew = lines.find((l) => /Tụ đề 35uF/.test(l.name));
  const whOld = lines.find((l) => /Van tiết lưu/.test(l.name));
  const extLine = lines.find((l) => /Bo mạch inverter/.test(l.name));

  assert.equal(whNew?.isCustom, false);
  assert.equal(whNew?.warrantyCode, 'BHLK-REQ-4821375612-1');
  assert.equal(whNew?.externalWarrantyCode, undefined);

  assert.equal(whOld?.isCustom, false);
  assert.equal(whOld?.warrantyCode, undefined);

  assert.equal(extLine?.isCustom, true);
  assert.equal(extLine?.warrantyCode, 'BHLK-REQ-4821375612-3');
  assert.equal(extLine?.externalWarrantyCode, 'HANG-INV-88');
});

test('UAT 10/12 (C2): lỗi 429 LOGIN_RATE_LIMIT hiển thị tiếng Việt kèm gợi ý Quên mật khẩu?', () => {
  const byCode = authErrorMessage({ code: 'LOGIN_RATE_LIMIT', status: 429, message: 'Too many failed attempts' }, 'login');
  assert.match(byCode, /Quên mật khẩu\?/);

  const byStatus = authErrorMessage({ status: 429, message: '' }, 'login');
  assert.match(byStatus, /Quên mật khẩu\?/);

  const byViServer = viServerMessage('Too many login attempts', 'LOGIN_RATE_LIMIT', 429);
  assert.match(byViServer, /Quên mật khẩu\?/);
});

test('UAT 10/12 (B1): thông báo WARRANTY_EXPIRING_SOON có fallback tiếng Việt hợp lệ', () => {
  const n = viNotification({ type: 'WARRANTY_EXPIRING_SOON', request_code: 'REQ-4821375612' });
  assert.match(n.title, /Bảo hành sắp hết hạn/);
  assert.match(n.body, /REQ-4821375612/);
});
