import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOW_ALL_TIME_SLOTS,
  MIN_DAY_MINUTE,
  MAX_DAY_MINUTE,
  LEAD_MINUTES,
  nextDays,
  minSelectableMinute,
  defaultSelectableMinute,
  isDayOutOfSlots,
  formatMinutesToSlotStr,
} from '../src/utils/dateTime.js';
import { vnTimestamp } from '../src/utils/vnTime.js';

test('dateTime: cấu hình khung giờ chuẩn (08:00 - 20:00, đặt trước tối thiểu 45 phút)', () => {
  assert.equal(ALLOW_ALL_TIME_SLOTS, false);
  assert.equal(MIN_DAY_MINUTE, 8 * 60); // 08:00
  assert.equal(MAX_DAY_MINUTE, 20 * 60); // 20:00
  assert.equal(LEAD_MINUTES, 45);
});

test('nextDays: tạo danh sách ngày hợp lệ', () => {
  const days = nextDays(7);
  assert.equal(days.length, 7);
  assert.equal(days[0].label, 'Hôm nay');
  assert.equal(days[1].label, 'Ngày mai');
  assert.match(days[0].key, /^\d{4}-\d{2}-\d{2}$/);
});

test('minSelectableMinute & isDayOutOfSlots: giữ khung 08:00 - 20:00 và lead 45 phút (giờ VN)', () => {
  const earlyMorning = new Date(vnTimestamp(2026, 11, 25, 1, 7));
  const midMorning = new Date(vnTimestamp(2026, 11, 25, 10, 7));
  const beforeCutoff = new Date(vnTimestamp(2026, 11, 25, 19, 15));
  const afterCutoff = new Date(vnTimestamp(2026, 11, 25, 19, 20));

  assert.equal(minSelectableMinute(0, earlyMorning), 8 * 60);
  assert.equal(minSelectableMinute(0, midMorning), 11 * 60);
  assert.equal(minSelectableMinute(1, afterCutoff), MIN_DAY_MINUTE);

  assert.equal(isDayOutOfSlots(0, beforeCutoff), false);
  assert.equal(isDayOutOfSlots(0, afterCutoff), true);
});

test('defaultSelectableMinute & formatMinutesToSlotStr: gợi ý mốc sắp tới và định dạng khung giờ', () => {
  const at1007 = new Date(vnTimestamp(2026, 11, 25, 10, 7));
  const at1830 = new Date(vnTimestamp(2026, 11, 25, 18, 30));

  assert.equal(defaultSelectableMinute(0, at1007), 14 * 60);
  assert.equal(defaultSelectableMinute(0, at1830), 19 * 60 + 15);
  assert.equal(defaultSelectableMinute(1, at1830), 14 * 60);

  assert.equal(formatMinutesToSlotStr(8 * 60), '08h00 - 10h00');
  assert.equal(formatMinutesToSlotStr(14 * 60), '14h00 - 16h00');
  assert.equal(formatMinutesToSlotStr(20 * 60), '20h00 - 22h00');
});
