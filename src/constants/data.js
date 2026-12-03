// Danh mục dịch vụ của app (giá được ghi đè bằng giá backend khi đồng bộ; điểm đánh giá lấy từ API, không lưu ở đây)
// File này KHÔNG import gì: test so khớp công thức của backend (backend/test) chép riêng file này ra để chạy.
// Danh mục dịch vụ: nạp từ backend (GET /service-categories) bằng syncCatalogFromBackend. id = "c<category_id>".
export const CATEGORIES = [];

// Dịch vụ: nạp từ backend (GET /customer/services). id = "s<service_id>", dbId = service_id.
// SERVICES = tab Bảo dưỡng (vệ sinh, nạp gas), REPAIR_SERVICES = tab Sửa chữa, LIFETIME_SERVICES = tab Trọn đời.
export const SERVICES = [];

export const COMMITMENTS = [
  {
    title: 'Đúng giờ',
    sub: 'Thợ đúng khung giờ đã hẹn trên ứng dụng',
    detail: 'Thợ cam kết đến đúng khung giờ. Trễ 21–45 phút: giảm 20% phí nhân công (tối đa 100.000đ). Trễ trên 45 phút: giảm 50% phí nhân công (tối đa 200.000đ). Dưới 10 phút được coi là đúng giờ.',
  },
  {
    title: 'Tay nghề giỏi',
    sub: '100% Thợ được tuyển chọn',
    detail: 'Thợ Minh Đức cam kết thợ có tay nghề chuyên môn cao mang đến cho Quý Khách dịch vụ chất lượng tốt và thẩm mỹ. Nếu Quý Khách không hài lòng về tay nghề của kỹ thuật viên Minh Đức, chúng tôi sẽ cử quản lý kỹ thuật viên làm lại hoàn toàn miễn phí cho Quý Khách như một lời xin lỗi chân thành và sẽ đưa nhân viên vào quy trình kèm cặp/huấn luyện nâng cao tay nghề.',
  },
  {
    title: 'Trung thực',
    sub: 'Báo giá rõ ràng trên ứng dụng trước khi thực hiện',
    detail: 'Thợ Minh Đức cam kết thợ trung thực và nghiêm túc. Nếu Minh Đức phát hiện bất kỳ gian lận nào của kỹ thuật viên chung, Thợ Minh Đức sẽ bồi thường 2 lần giá trị gian lận của Quý Khách.',
  },
  {
    title: 'Thân thiện & Vui vẻ',
    sub: 'Không tư vấn thêm dịch vụ hay linh kiện không cần thiết',
    detail: 'Được phục vụ Quý Khách là một vinh dự lớn với Thợ Minh Đức và Thợ Minh Đức luôn trân trọng. Thợ Minh Đức cam kết mang đến cho Quý Khách dịch vụ thân thiện và vui vẻ. Nhân viên chỉ nhận thanh toán đúng số tiền trên đơn hàng. Nhân viên sẽ không được xin hoặc gợi ý tiền bồi dưỡng của Quý Khách. Nếu Quý Khách cảm thấy không hài lòng với thái độ, hành vi xin tiền bồi dưỡng của nhân viên, xin vui lòng phản ánh cho Thợ Minh Đức để chúng tôi chấn chỉnh.',
  },
];

export const formatVND = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

export const formatNumberInput = (val) => {
  if (val == null) return '';
  const clean = String(val).replace(/[^0-9]/g, '');
  if (!clean) return '';
  const normalized = clean.replace(/^0+(?=\d)/, '');
  return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

export const serviceKind = (item) => {
  if (item?.kind) return item.kind;
  const id = item?.id || '';
  if (id.startsWith('ld-')) return 'install';
  if (id.startsWith('sc-')) return 'repair';
  if (id.startsWith('td-')) return 'lifetime';
  if (id.startsWith('gas-')) return 'gas';
  return 'clean';
};

export const isEstimate = (item) => ['install', 'repair', 'lifetime'].includes(serviceKind(item));

const CLEAN_STEPS = {
  'may-giat': [
    { title: 'Kiểm tra máy trước khi vệ sinh', items: ['Ghi nhận tình trạng lồng giặt và cửa', 'Chụp hình vị trí máy'] },
    { title: 'Vệ sinh lồng giặt và gioăng cửa', items: ['Tháo khay bột, ngâm và chà cặn', 'Vệ sinh gioăng cao su'] },
    { title: 'Vệ sinh bộ lọc và hộp bột', items: ['Rửa lưới lọc', 'Lau khô bộ phận tháo ra'] },
    { title: 'Chạy thử và bàn giao', items: ['Chạy không tải kiểm tra rung', 'Dọn khu vực và nghiệm thu'] },
  ],
  'tu-lanh': [
    { title: 'Kiểm tra trước vệ sinh', items: ['Ghi nhận nhiệt độ ngăn mát và ngăn đá', 'Chụp hình lượng đá, cặn'] },
    { title: 'Vệ sinh ngăn mát và ngăn đá', items: ['Lau khay, gioăng cửa', 'Thông lỗ thoát nước'] },
    { title: 'Vệ sinh dàn nóng', items: ['Hút bụi mặt sau và quạt tản nhiệt'] },
    { title: 'Kiểm tra sau vệ sinh và bàn giao', items: ['Đo lại nhiệt độ', 'Dọn khu vực và nghiệm thu'] },
  ],
};

const KIND_STEPS = {
  clean: [
    { title: 'Kiểm tra trước khi làm', items: ['Ghi nhận tình trạng thiết bị', 'Chụp hình khu vực làm việc'] },
    { title: 'Vệ sinh các bộ phận chính', items: ['Tháo bộ phận dễ tháo, ngâm và chà', 'Xịt rửa đúng kỹ thuật'] },
    { title: 'Lắp lại và kiểm tra', items: ['Lắp đúng vị trí ban đầu', 'Chạy thử thiết bị'] },
    { title: 'Dọn khu vực và bàn giao', items: ['Lau khô sàn', 'Nghiệm thu với khách'] },
  ],
  gas: [
    { title: 'Kiểm tra áp suất và rò rỉ', items: ['Đo gas hiện có', 'Kiểm tra mối nối'] },
    { title: 'Hút chân không nếu cần', items: ['Xả gas cũ khi hệ thống không kín'] },
    { title: 'Nạp gas đúng chủng loại', items: ['Nạp theo tải máy', 'Đo dòng điện và nhiệt độ gió'] },
    { title: 'Bàn giao', items: ['Giải thích lượng gas đã nạp', 'Dọn khu vực'] },
  ],
  install: [
    { title: 'Khảo sát vị trí lắp', items: ['Đo khoảng cách dàn nóng và dàn lạnh', 'Xác nhận vật tư phát sinh'] },
    { title: 'Lắp đặt thiết bị', items: ['Đục lỗ, đi ống hoặc định vị máy', 'Cố định chắc chắn'] },
    { title: 'Chạy thử', items: ['Kiểm tra rò rỉ, rung, thoát nước', 'Đo thông số vận hành'] },
    { title: 'Bàn giao và dọn khu vực', items: ['Hướng dẫn sử dụng', 'Chốt giá cuối sau khảo sát'] },
  ],
  repair: [
    { title: 'Chẩn đoán lỗi', items: ['Nghe mô tả và kiểm tra thực tế', 'Xác định nguyên nhân'] },
    { title: 'Báo giá trước khi sửa', items: ['Nêu rõ nhân công và linh kiện', 'Chỉ làm khi khách đồng ý'] },
    { title: 'Sửa và chạy thử', items: ['Thay hoặc chỉnh bộ phận lỗi', 'Kiểm tra máy chạy ổn'] },
    { title: 'Bàn giao', items: ['Giải thích việc đã làm', 'Ghi nhận bảo hành phần đã sửa'] },
  ],
  lifetime: [
    { title: 'Ghi nhận thiết bị vào gói', items: ['Loại máy, hãng, công suất', 'Lịch sử bảo dưỡng nếu có'] },
    { title: 'Bảo dưỡng lần này', items: ['Làm theo quy trình vệ sinh của loại máy', 'Ghi chỉ số trước và sau'] },
    { title: 'Hẹn kỳ tiếp theo', items: ['Thống nhất mốc nhắc lịch', 'Gửi biên bản cho khách'] },
  ],
};

export const stepsFor = (item) => {
  const kind = serviceKind(item);
  if (kind === 'clean') return CLEAN_STEPS[categorySlugOf(item?.category, item?.name)] || KIND_STEPS.clean;
  return KIND_STEPS[kind] || KIND_STEPS.clean;
};

export const featureFor = (item) => {
  const kind = serviceKind(item);
  const name = item?.name || 'Dịch vụ';
  const slug = categorySlugOf(item?.category, item?.name);
  if (kind === 'install') return `${name}.\n\nThợ khảo sát tại nhà trước khi lắp. Giá trên ứng dụng là giá tham khảo cho nhân công cơ bản, chưa gồm vật tư phát sinh như ống đồng, giá đỡ hay khoan tường. Thợ báo giá cuối và chỉ làm khi bạn đồng ý.`;
  if (kind === 'repair') return `${name}.\n\nPhí hiển thị là phí kiểm tra. Linh kiện hỏng được báo riêng trước khi thay. Thợ không sửa nếu bạn chưa xác nhận giá.`;
  if (kind === 'lifetime') return `${name}.\n\nGiá gói là mức tham khảo cho một chu kỳ bảo dưỡng định kỳ. Lịch các lần sau được hẹn sau lần đầu. Vật tư thay thế tính riêng.`;
  if (kind === 'gas') return `${name}.\n\nGiá gồm công nạp gas đúng chủng loại máy. Nếu hệ thống thủng hoặc hết gas do rò rỉ, thợ báo phát sinh trước khi xử lý. Sau khi nạp, thợ đo nhiệt độ gió và dòng điện.`;
  if (slug === 'may-giat') return `${name}.\n\nVệ sinh lồng giặt, gioăng cửa, khay bột và lưới lọc. Giá gồm nhân công, chưa gồm hóa chất đặc biệt nếu máy bám cặn nặng. Thợ chạy thử không tải trước khi bàn giao.`;
  if (slug === 'tu-lanh') return `${name}.\n\nVệ sinh ngăn mát, ngăn đá, gioăng và dàn nóng. Giá gồm nhân công. Nếu máy không lạnh do hết gas hoặc hỏng lốc máy, đó là việc sửa chữa và được báo giá riêng.`;
  if (slug === 'may-lanh') return `${name}.\n\nGiúp máy lạnh sạch sâu, mát nhanh và vận hành ổn định hơn. Phù hợp với gia đình, căn hộ, văn phòng và cửa hàng.\n\nVệ sinh đúng kỹ thuật: dàn lạnh, lưới lọc và dàn nóng theo điều kiện thực tế. Kiểm tra máy trước và sau khi làm, rồi bàn giao.\n\nGiá gồm nhân công vệ sinh, chưa gồm vật tư hoặc gas phát sinh. Thợ kiểm tra thực tế tại nhà.`;
  return `${name}.\n\nGiá gồm nhân công thực hiện tại nhà. Vật tư hoặc lỗi phát sinh được báo trước khi làm thêm. Thợ dọn khu vực và nghiệm thu trước khi kết thúc.`;
};

export const videoFor = (item) => {
  if (!item) return null;
  const kind = serviceKind(item);
  const cat = catLabel(item.category).toLowerCase();
  if (kind === 'install') {
    return {
      title: `Quy trình khảo sát & lắp đặt ${cat}`,
      sub: 'Tiêu chuẩn kỹ thuật Thợ Minh Đức · 4 bước an toàn',
      duration: '45 – 90 phút',
      tools: ['Máy khoan chuyên dụng', 'Thước thủy cân bằng', 'Đồng hồ đo áp suất & dòng điện', 'Bộ dụng cụ bảo hộ & bạt che bụi'],
    };
  }
  if (kind === 'repair') {
    return {
      title: `Quy trình kiểm tra & chẩn đoán ${cat}`,
      sub: 'Báo giá minh bạch trước khi sửa · Linh kiện chính hãng',
      duration: '30 – 60 phút',
      tools: ['Đồng hồ vạn năng đo điện', 'Thiết bị đo nhiệt độ & áp suất', 'Bộ dụng cụ tháo lắp chuyên dụng', 'Tem bảo hành điện tử Minh Đức'],
    };
  }
  if (kind === 'gas') {
    const bhText = item?.warrantyDays > 0 ? ` · Bảo hành ${item.warrantyDays} ngày` : '';
    return {
      title: 'Quy trình kiểm tra rò rỉ & nạp gas máy lạnh',
      sub: `Đo áp suất chuẩn hãng${bhText || ' · Kiểm tra an toàn'}`,
      duration: '30 – 45 phút',
      tools: ['Đồng hồ đo áp suất gas đôi', 'Máy hút chân không chuyên dụng', 'Bình gas chính hãng R32/R410A/R22', 'Ampe kìm & máy đo nhiệt độ gió'],
    };
  }
  const bhText = item?.warrantyDays > 0 ? ` · BH ${item.warrantyDays} ngày` : '';
  return {
    title: `Quy trình vệ sinh & bảo dưỡng ${cat} tại nhà`,
    sub: `Sạch sâu đúng kỹ thuật · Dọn dẹp gọn gàng${bhText}`,
    duration: durationText(item.id),
    tools: ['Máy xịt rửa áp lực có chỉnh áp', 'Áo trùm hứng nước bẩn chuyên dụng', 'Dung dịch khử khuẩn an toàn', 'Đồng hồ đo dòng điện & nhiệt độ gió'],
  };
};

export const noteFor = (items) => {
  const kinds = [...new Set((items || []).map((it) => serviceKind(it.service)))];
  if (kinds.length !== 1) return '';
  if (kinds[0] === 'clean') return 'Tôi muốn vệ sinh';
  if (kinds[0] === 'repair') return 'Máy đang gặp sự cố, cần thợ kiểm tra sửa chữa';
  if (kinds[0] === 'gas') return 'Máy lạnh yếu lạnh, cần kiểm tra gas';
  if (kinds[0] === 'lifetime') return 'Tôi muốn đăng ký bảo dưỡng định kỳ';
  return '';
};

// Bảng giá dịch vụ sửa chữa & bảo dưỡng định kỳ chính hãng Thợ Minh Đức (Hệ thống không cung cấp lắp đặt mới).
export const REPAIR_SERVICES = [];
export const LIFETIME_SERVICES = [];
export const TIME_SLOTS = ['08h00 - 10h00', '10h00 - 12h00', '12h00 - 14h00', '14h00 - 16h00', '16h00 - 18h00', '18h00 - 20h00'];
// 2 ca làm việc / chấm công chính thức của kỹ thuật viên:
// - Ca 1: 08h00 - 12h00
// - Ca 2: 13h30 - 17h30
export const TECH_WORK_SHIFTS = [
  {
    id: 'ca1',
    code: 'CA1',
    label: 'Ca 1',
    shortTime: '08h00 - 12h00',
    startTime: '08:00',
    endTime: '12:00',
    startMinutes: 8 * 60,
    endMinutes: 12 * 60,
  },
  {
    id: 'ca2',
    code: 'CA2',
    label: 'Ca 2',
    shortTime: '13h30 - 17h30',
    startTime: '13:30',
    endTime: '17:30',
    startMinutes: 13 * 60 + 30,
    endMinutes: 17 * 60 + 30,
  },
];

// ---------------------------------------------------------------------------
// Dữ liệu dùng chung cho bản giao diện mới (liên kết giữa các chức năng)
// ---------------------------------------------------------------------------
export const ALL_SERVICES = [];
const SERVICE_MAP = {};
const SERVICE_BY_DB_ID = {};

export const getService = (id) => {
  if (id == null) return undefined;
  return SERVICE_MAP[id] || SERVICE_BY_DB_ID[String(id)];
};

// Tên ngắn của danh mục (điền khi đồng bộ danh mục từ backend).
export const CAT_SHORT = {};
export const catLabel = (id) => CATEGORIES.find((c) => c.id === id)?.label || CAT_SHORT[id] || 'Thiết bị';
export const catIcon = (id) => CATEGORIES.find((c) => c.id === id)?.icon || 'wrench';

export const SERVICE_TYPES = [
  { id: 'bao-duong', label: 'Bảo dưỡng', icon: 'spray-can', desc: 'Vệ sinh định kỳ' },
  { id: 'sua-chua', label: 'Sửa chữa', icon: 'wrench', desc: 'Báo giá trước' },
  { id: 'bao-hanh', label: 'Bảo hành', icon: 'shield-check', desc: 'Tra cứu bảo hành' },
  { id: 'tron-doi', label: 'Trọn đời', icon: 'infinity', desc: 'Gói định kỳ' },
];

export const TIPS = [
  {
    id: 'tip-1', title: '5 cách dùng tủ lạnh giúp tăng tuổi thọ máy', icon: 'refrigerator', category: 'tu-lanh', keyword: 'tu lanh',
    body: '1. Không để thức ăn còn nóng vào tủ.\n2. Đặt tủ cách tường ít nhất 10 cm để dàn nóng tản nhiệt.\n3. Không chất đầy quá 3/4 dung tích.\n4. Kiểm tra gioăng cửa định kỳ, gioăng hở làm tủ chạy liên tục.\n5. Vệ sinh tủ 6 tháng/lần để khử mùi và giữ dàn lạnh sạch.',
  },
  {
    id: 'tip-2', title: 'Máy lạnh kém mát? 3 dấu hiệu cần vệ sinh ngay', icon: 'snowflake', category: 'may-lanh', keyword: 'may lanh',
    body: '• Gió thổi ra yếu hoặc có mùi hôi.\n• Dàn lạnh chảy nước, đọng sương.\n• Tiền điện tăng bất thường dù dùng như cũ.\n\nNếu gặp một trong các dấu hiệu trên, hãy đặt lịch vệ sinh để máy mát nhanh và tiết kiệm điện hơn.',
  },
  {
    id: 'tip-3', title: 'Vì sao máy giặt có mùi hôi và cách xử lý', icon: 'washing-machine', category: 'may-giat', keyword: 'may giat',
    body: 'Cặn bột giặt và nước tồn đọng trong lồng là nơi vi khuẩn phát triển. Hãy mở cửa máy sau khi giặt, vệ sinh khay bột hàng tháng và vệ sinh lồng giặt chuyên sâu 6 tháng/lần.',
  },
];

export const FAQ = [
  { q: 'Thợ có đến đúng giờ không?', a: 'Cam kết đúng khung giờ. Trễ 21–45 phút: giảm 20% phí nhân công (tối đa 100.000đ). Trễ trên 45 phút: giảm 50% (tối đa 200.000đ). Trễ ≤10 phút không bị trừ. Thợ đến muộn còn bị trừ điểm uy tín.' },
  { q: 'Tôi có thể huỷ hoặc đổi lịch không?', a: 'Khi đơn còn chờ thợ nhận, vào Chi tiết đơn → "Sửa yêu cầu" để đổi ngày/giờ, mô tả và ảnh. Bạn được huỷ miễn phí khi đơn chưa có thợ nhận hoặc trước giờ hẹn ít nhất 1 tiếng (khi thợ chưa di chuyển). Trong vòng 1 tiếng trước giờ hẹn hoặc khi thợ đang đến thì vui lòng liên hệ tổng đài.' },
  { q: 'Chính sách bảo hành được tính thế nào?', a: 'Thời hạn bảo hành áp dụng theo từng dịch vụ (hiển thị chi tiết trên từng dịch vụ và đơn hàng) và tính từ lúc đơn hoàn thành. Vào Dịch vụ › Bảo hành hoặc Chi tiết đơn hàng để tra cứu và gửi yêu cầu bảo hành miễn phí.' },
  { q: 'Điểm tích luỹ dùng để làm gì?', a: 'Mỗi 10.000đ thanh toán = 1 điểm, đánh giá đơn hàng được thêm 20 điểm. Dùng điểm để đổi mã giảm giá ở mục Quyền lợi của tôi.' },
  { q: 'Phương thức thanh toán nào được hỗ trợ?', a: 'Quý khách có thể thanh toán bằng Chuyển khoản VietQR (MBBank) hoặc Tiền mặt trực tiếp cho thợ sau khi hoàn thành nghiệm thu.' },
];

export const TIERS = [
  {
    id: 'member',
    label: 'Thành viên',
    min: 0,
    color: '#64748B',
    bg: '#F1F5F9',
    summary: 'Quyền lợi tiêu chuẩn bảo vệ khách hàng ngay từ đơn đầu tiên',
    condition: 'Đăng ký tài khoản miễn phí trên ứng dụng Thợ Minh Đức (từ 0 điểm tích luỹ).',
    pointRule: '10.000đ thanh toán = 1 điểm · Đánh giá đơn = +20 điểm',
    warrantyDays: 60,
    partDiscountPercent: 0,
    benefits: [
      '🎁 Dùng mã ưu đãi công khai đang mở (mục Ưu đãi) cho đơn đặt lịch',
      '💰 Tích luỹ 1 điểm cho mỗi 10.000đ thanh toán dịch vụ hoàn tất',
      '⭐ Thưởng thêm điểm mỗi khi gửi đánh giá chất lượng thợ sau nghiệm thu',
      '🛡️ Bảo hành điện tử theo đúng thời hạn từng dịch vụ hiển thị trên đơn',
      '🔍 Khảo sát & báo giá minh bạch tại nhà — từ chối báo giá hoàn toàn miễn phí',
    ],
    terms: [
      'Cam kết đúng giờ: Tự động giảm 20%–50% phí nhân công (tối đa 200.000đ) nếu thợ đến trễ giờ hẹn.',
      'Linh hoạt đổi lịch & huỷ đơn: Miễn phí 100% khi sửa yêu cầu (lúc chờ thợ nhận) hoặc huỷ đơn trước giờ hẹn ít nhất 1 tiếng khi thợ chưa di chuyển.',
      'Chu kỳ xét hạng: Điểm tích luỹ được tính trong chu kỳ 12 tháng. Đổi điểm lấy mã giảm giá KHÔNG làm giảm điểm xét hạng.',
    ],
  },
  {
    id: 'silver',
    label: 'Bạc',
    min: 200,
    color: '#475569',
    bg: '#E2E8F0',
    summary: 'Ưu tiên điều phối thợ giỏi & ưu tiên tiếp nhận bảo hành tận nhà',
    condition: 'Đạt từ 200 điểm tích luỹ trong 12 tháng (tương đương ~2.000.000đ chi tiêu hoặc hoàn thành đơn kèm đánh giá).',
    pointRule: 'Duy trì hạng 12 tháng · Đổi mã giảm giá không ảnh hưởng hạng',
    warrantyDays: 75,
    partDiscountPercent: 0,
    benefits: [
      '⚡ Ưu tiên điều phối thợ tay nghề cao (★ 4.8+) trong khu vực gần nhà bạn nhất',
      '🛡️ Ưu tiên tiếp nhận yêu cầu bảo hành theo đúng thời hạn của từng dịch vụ',
      '🎟️ Mở khoá đổi điểm lấy Mã giảm giá trực tiếp 20.000đ – 50.000đ không giới hạn dịch vụ',
      '🔔 Nhắc lịch bảo dưỡng thiết bị định kỳ kèm mã ưu đãi riêng theo mùa',
      '🔄 Miễn phí 100% chi phí kiểm tra lại tận nơi nếu thiết bị phát sinh lỗi trong thời gian bảo hành',
    ],
    terms: [
      'Bảo toàn thứ hạng 12 tháng: Thứ hạng Bạc được duy trì trọn vẹn trong 12 tháng kể từ ngày đạt hạng. Khách hàng dùng điểm đổi mã giảm giá thoải mái mà không bị tụt hạng.',
      'Gia hạn thứ hạng: Chỉ cần tích luỹ đủ 200 điểm trong chu kỳ 12 tháng tiếp theo để tự động gia hạn hạng Bạc.',
      'Quyền yêu cầu báo giá lại: Khách có quyền yêu cầu thợ điều chỉnh phương án/vật tư ngay trên ứng dụng mà không mất phí.',
    ],
  },
  {
    id: 'gold',
    label: 'Vàng',
    min: 500,
    color: '#92400E',
    bg: '#FEF3C7',
    summary: 'Đặc quyền giảm giá linh kiện chính hãng & ưu tiên giữ khung giờ hẹn',
    condition: 'Đạt từ 500 điểm tích luỹ trong 12 tháng trên hệ thống Thợ Minh Đức.',
    pointRule: 'Duy trì hạng 12 tháng · Ưu tiên giờ cao điểm · Giảm 5% linh kiện',
    warrantyDays: 90,
    partDiscountPercent: 5,
    benefits: [
      '💎 Mở khoá đổi Mã giảm giá đặc quyền giảm 15% (tối đa 100.000đ) áp dụng cho mọi đơn hàng',
      '🔩 Ưu đãi giảm 5% chi phí vật tư & linh kiện thay thế chính hãng trên bảng báo giá',
      '🛡️ Ưu tiên sắp xếp kỹ thuật viên kiểm tra bảo hành nhanh theo thời hạn từng dịch vụ',
      '🚀 Ưu tiên giữ chỗ khung giờ cao điểm (cuối tuần, ngày lễ, mùa nắng nóng cao điểm)',
      '🧰 Miễn phí kiểm tra tổng quát thêm 01 thiết bị điện máy khác trong cùng lần thợ đến nhà',
    ],
    terms: [
      'Bảo toàn thứ hạng 12 tháng: Đổi điểm lấy mã giảm giá không làm trừ điểm xét hạng Vàng.',
      'Bảo vệ giá 100%: Tuyệt đối không phát sinh bất kỳ phụ phí nào ngoài bảng báo giá điện tử đã được bạn phê duyệt trên ứng dụng.',
      'Gia hạn thứ hạng: Tích luỹ đủ 500 điểm trong 12 tháng tiếp theo để tiếp tục duy trì đặc quyền hạng Vàng.',
    ],
  },
  {
    id: 'diamond',
    label: 'Kim cương',
    min: 1000,
    color: '#0062E0',
    bg: '#EFF6FF',
    summary: 'Chăm sóc đặc quyền cao cấp, giảm 10% linh kiện & Thợ Trưởng phụ trách',
    condition: 'Đạt từ 1.000 điểm tích luỹ trong 12 tháng — Hạng thành viên danh giá nhất của Thợ Minh Đức.',
    pointRule: 'Duy trì hạng 12 tháng · Thợ Trưởng ★ 4.9+ · Giảm 10% linh kiện',
    warrantyDays: 120,
    partDiscountPercent: 10,
    benefits: [
      '👑 Chỉ định ưu tiên Thợ Trưởng (Kỹ thuật viên cao cấp ★ 4.9–5.0) cho mọi đơn đặt lịch',
      '🛡️ Đặc quyền xử lý bảo hành khẩn cấp trong 2 giờ đối với các dịch vụ còn hạn bảo hành',
      '🔩 Giảm 10% chi phí vật tư, linh kiện chính hãng & miễn phí 100% công khảo sát mọi hạng mục',
      '🧹 Tặng 01 suất kiểm tra an toàn điện & vệ sinh lưới lọc máy lạnh định kỳ mỗi năm',
      '📞 Đường dây nóng chăm sóc khách hàng đặc quyền ưu tiên hỗ trợ 24/7 và giải quyết yêu cầu tức thì',
    ],
    terms: [
      'Chu kỳ duy trì hạng Kim Cương: Quyền lợi Kim Cương được bảo lưu trọn vẹn trong chu kỳ 12 tháng.',
      'Cam kết hài lòng 100%: Hỗ trợ cử Thợ Trưởng kiểm tra và xử lý lại hoàn toàn miễn phí trong 48 giờ nếu bạn chưa hài lòng khi nghiệm thu.',
      'Ưu tiên bồi thường cao nhất: Nhân đôi giá trị Mã giảm giá đền bù nếu xảy ra bất kỳ sự cố trễ hẹn hoặc đổi lịch nào từ phía kỹ thuật.',
    ],
  },
];
export const tierOf = (lifetimePoints) => {
  let cur = TIERS[0];
  TIERS.forEach((t) => { if (lifetimePoints >= t.min) cur = t; });
  const next = TIERS[TIERS.indexOf(cur) + 1] || null;
  return { cur, next };
};

export const ORDER_STEPS = [
  { key: 'pending', label: 'Đã đặt lịch', desc: 'Đơn đã gửi, chờ điều phối thợ' },
  { key: 'confirmed', label: 'Thợ đã nhận đơn', desc: 'Thợ sẽ gọi cho bạn trước khi đến' },
  { key: 'onway', label: 'Thợ đang đến', desc: 'Thợ đang di chuyển tới địa chỉ của bạn' },
  { key: 'diagnosing', label: 'Kiểm tra thiết bị', desc: 'Thợ kiểm tra và lập chẩn đoán' },
  { key: 'quoted', label: 'Chờ duyệt báo giá', desc: 'Thợ đã gửi báo giá, chờ bạn quyết định' },
  { key: 'repairing', label: 'Đang thực hiện', desc: 'Thợ đang sửa chữa / vệ sinh' },
  { key: 'pending_payment', label: 'Chờ thanh toán', desc: 'Thợ đã hoàn thành, vui lòng kiểm tra số tiền và thanh toán' },
  { key: 'done', label: 'Hoàn thành', desc: 'Đã thanh toán, dịch vụ hoàn tất' },
];
// Timeline thợ gọn hơn (gộp báo giá vào bước kiểm tra)
export const TECH_ORDER_STEPS = ORDER_STEPS.filter((s) => s.key !== 'quoted').map((s) => (
  s.key === 'diagnosing' ? { ...s, label: 'Kiểm tra & báo giá', desc: 'Chẩn đoán và gửi báo giá trước khi làm' } : s
));
export const stepIndexOf = (statusOrOrder) => {
  const isObj = statusOrOrder && typeof statusOrOrder === 'object';
  const status = isObj ? statusOrOrder.status : statusOrOrder;
  const isFinalBillStage = isObj && Boolean(statusOrOrder.quote?.isExternalFinalization) && (
    status === 'quoted' || (status === 'diagnosing' && statusOrOrder.quote?.revisionRequested)
  );
  const hasPriorApprovalRevision = isObj && Boolean(
    status === 'diagnosing' &&
    statusOrOrder.quote?.revisionRequested &&
    statusOrOrder.quote?.approvedTotal != null &&
    (statusOrOrder.arrivedAt || statusOrOrder.checkIn || statusOrOrder.quote?.quotationType === 'SUPPLEMENTAL')
  );
  if (isFinalBillStage || hasPriorApprovalRevision) return ORDER_STEPS.findIndex((x) => x.key === 'repairing');
  if (status === 'quoted') return ORDER_STEPS.findIndex((x) => x.key === 'quoted');
  if (status === 'warranty_pending') return 0;
  if (status === 'out_of_warranty') return ORDER_STEPS.findIndex((x) => x.key === 'diagnosing');
  return ORDER_STEPS.findIndex((x) => x.key === status);
};
/** Index bước trên timeline thợ (không có bước quoted riêng) */
export const techStepIndexOf = (statusOrOrder) => {
  const isObj = statusOrOrder && typeof statusOrOrder === 'object';
  const status = isObj ? statusOrOrder.status : statusOrOrder;
  const isFinalBillStage = isObj && Boolean(statusOrOrder.quote?.isExternalFinalization) && (
    status === 'quoted' || (status === 'diagnosing' && statusOrOrder.quote?.revisionRequested)
  );
  const hasPriorApprovalRevision = isObj && Boolean(
    status === 'diagnosing' &&
    statusOrOrder.quote?.revisionRequested &&
    statusOrOrder.quote?.approvedTotal != null &&
    (statusOrOrder.arrivedAt || statusOrOrder.checkIn || statusOrOrder.quote?.quotationType === 'SUPPLEMENTAL')
  );
  if (isFinalBillStage || hasPriorApprovalRevision) return TECH_ORDER_STEPS.findIndex((x) => x.key === 'repairing');
  if (status === 'quoted') return TECH_ORDER_STEPS.findIndex((x) => x.key === 'diagnosing');
  if (status === 'warranty_pending') return 0;
  if (status === 'out_of_warranty') return TECH_ORDER_STEPS.findIndex((x) => x.key === 'diagnosing');
  return TECH_ORDER_STEPS.findIndex((x) => x.key === status);
};

export const PAYMENT_METHODS = [
  {
    id: 'vietqr',
    apiMethod: 'BANK_TRANSFER', // service_request.preferred_payment_method
    label: 'Chuyển khoản VietQR (MBBank)',
    shortLabel: 'VietQR (MBBank)',
    icon: 'qr-code',
    desc: 'Quét mã QR thanh toán sau nghiệm thu · Kích hoạt bảo hành điện tử tự động (với dịch vụ có bảo hành)',
    badge: 'Khuyên dùng',
    badgeBg: '#EFF6FF',
    badgeFg: '#0062E0',
    timing: 'Thanh toán sau khi thợ hoàn thành & nghiệm thu',
  },
  {
    id: 'cash',
    apiMethod: 'CASH',
    label: 'Tiền mặt cho thợ tại nhà',
    shortLabel: 'Tiền mặt tại nhà',
    icon: 'banknote',
    desc: 'Trả tiền mặt trực tiếp cho thợ sau khi kiểm tra thiết bị chạy tốt & ký nghiệm thu',
    badge: 'Phổ biến',
    badgeBg: '#F1F5F9',
    badgeFg: '#475569',
    timing: 'Thanh toán sau khi thợ hoàn thành & nghiệm thu',
  },
];

export const PAYMENTS = PAYMENT_METHODS.map((p) => p.label);
export const HOTLINE = '1900 232 461';
export const POPULAR_SEARCHES = ['Vệ sinh máy lạnh', 'Sạc gas', 'Máy giặt', 'Tủ lạnh', 'Sửa chữa', 'Bình nước nóng'];

// Bỏ dấu tiếng Việt để tìm kiếm không phân biệt dấu
export const normalize = (s) => (s || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/Đ/g, 'D')
  .toLowerCase();

export const discountOf = (item) => (item?.oldPrice ? Math.round((1 - item.price / item.oldPrice) * 100) : 0);
export const isClean = (item) => /vệ sinh/i.test(item?.name || '');

const KNOWN_CATEGORY_SLUGS = ['may-lanh', 'may-giat', 'tu-lanh', 'nuoc-nong', 'loc-khong-khi', 'hut-mui', 'quat'];
export const categorySlugOf = (categoryOrLabel, serviceName = '') => {
  const raw = String(categoryOrLabel || '').trim();
  if (KNOWN_CATEGORY_SLUGS.includes(raw)) return raw;
  const label = CATEGORIES.find((c) => c.id === raw)?.label || CAT_SHORT[raw] || '';
  const n = normalize(`${raw} ${label} ${serviceName}`);
  if (/may lanh|dieu hoa|may-lanh/.test(n)) return 'may-lanh';
  if (/may giat|may-giat/.test(n)) return 'may-giat';
  if (/tu lanh|tu dong|tu mat|tu-lanh/.test(n)) return 'tu-lanh';
  if (/nuoc nong|binh nong lanh|may tam|nuoc-nong/.test(n)) return 'nuoc-nong';
  if (/loc khong khi|loc-khong-khi/.test(n)) return 'loc-khong-khi';
  if (/hut mui|hut-mui/.test(n)) return 'hut-mui';
  if (/quat/.test(n)) return 'quat';
  return raw;
};

export const durationText = (idOrItem) => {
  const svc = idOrItem && typeof idOrItem === 'object' ? idOrItem : getService(idOrItem);
  const id = typeof idOrItem === 'object' ? idOrItem?.id : idOrItem;
  if (id === 'vs-mg-truoc' || /may giat.*(cua truoc|long ngang)/.test(normalize(svc?.name || ''))) {
    return '90 phút';
  }
  return '60 phút';
};

export const voucherDiscount = (voucher, subtotal) => {
  if (!voucher) return 0;
  if (voucher.min && subtotal < voucher.min) return 0;
  if (voucher.discount) return Math.min(voucher.discount, subtotal);
  if (voucher.percent) return Math.min(Math.round((subtotal * voucher.percent) / 100), voucher.max || Infinity);
  return 0;
};

// ---------------------------------------------------------------------------
// PHÍA THỢ (Technician) — Hệ thống điều phối kỹ thuật viên Thợ Minh Đức:
//   Thợ → Hệ thống: chẩn đoán, tiến độ sửa chữa, vật tư sử dụng, ảnh minh chứng, biên bản hoàn thành
//   Hệ thống → Thợ: việc được giao, địa chỉ & liên hệ khách, lịch làm việc, báo giá, thông báo
// ---------------------------------------------------------------------------
// Hồ sơ thợ khi chưa tải được từ backend: để trống, không dùng tên/SĐT giả.
// Chuyên môn do admin gán, nạp từ GET /technician/profile (readTechnicianSpecialties): specialties, specialtyCategoryIds, acceptsAllCategories.
export const TECH_ME = { name: '', code: '', rating: null, jobs: 0, phone: '', area: 'Hà Nội', skills: [], specialties: [], specialtyCategoryIds: [], acceptsAllCategories: false };

// Trạng thái đơn đầy đủ (khách ↔ thợ)
export const STATUS_FLOW = ['pending', 'confirmed', 'onway', 'diagnosing', 'quoted', 'repairing', 'pending_payment', 'done'];
export const STATUS_DESC = {
  pending: 'Đơn đã gửi, đang chờ thợ nhận',
  confirmed: 'Thợ sẽ gọi cho bạn trước khi đến',
  onway: 'Thợ đang di chuyển tới địa chỉ của bạn',
  diagnosing: 'Thợ đang kiểm tra thiết bị và lập báo giá',
  quoted: 'Thợ đã gửi báo giá — mở đơn để đồng ý, yêu cầu sửa hoặc từ chối',
  repairing: 'Thợ đang thực hiện dịch vụ',
  pending_payment: 'Thợ đã hoàn thành. Vui lòng kiểm tra số tiền cần thanh toán và thanh toán.',
  warranty_pending: 'Văn phòng Minh Đức đang thẩm định hồ sơ bảo hành theo lịch sử cũ.',
  out_of_warranty: 'Thiết bị lỗi do ngoại lực/người dùng. Đã chuyển sang báo giá dịch vụ có phí.',
  done: 'Đã thanh toán & dịch vụ hoàn tất. Cảm ơn bạn!',
  cancelled: 'Đơn đã huỷ',
};
// Copy hướng thợ (thao tác hiện trường) — khác với STATUS_DESC phía khách
export const TECH_STATUS_DESC = {
  pending: 'Việc mới — xác nhận lịch rồi nhận hoặc từ chối.',
  confirmed: 'Đã nhận. Gọi khách nếu cần, rồi bắt đầu di chuyển đúng giờ hẹn.',
  onway: 'Đang trên đường. Xác nhận đến nơi khi tới địa chỉ khách.',
  diagnosing: 'Kiểm tra thiết bị, ghi chẩn đoán và gửi báo giá trước khi làm.',
  quoted: 'Đã gửi báo giá. Chờ khách duyệt trên ứng dụng để tiếp tục.',
  repairing: 'Đang làm việc — ghi chú sửa chữa, vật tư và ảnh minh chứng.',
  pending_payment: 'Đã hoàn thành. Chờ khách kiểm tra số tiền và thanh toán.',
  warranty_pending: 'Đơn bảo hành mới — chờ Văn phòng thẩm định hồ sơ gốc.',
  out_of_warranty: 'Đã xác định ngoài phạm vi bảo hành — chuyển sang báo giá có phí.',
  done: 'Khách đã thanh toán, việc hoàn tất.',
  cancelled: 'Việc đã kết thúc / bị huỷ.',
};

// Vật tư / linh kiện: nạp từ backend khi đồng bộ (syncCatalogFromBackend), có sẵn danh mục 18 vật tư chuẩn làm fallback.
export const DEFAULT_MATERIALS = [
  { id: 'm-db-1', dbId: 1, name: 'Gas R32', unit: 'kg', price: 250000, category: 'all' },
  { id: 'm-db-2', dbId: 2, name: 'Gas R410A', unit: 'kg', price: 280000, category: 'all' },
  { id: 'm-db-3', dbId: 3, name: 'Gas R22', unit: 'kg', price: 220000, category: 'all' },
  { id: 'm-db-4', dbId: 4, name: 'Tụ điện lốc máy lạnh', unit: 'cái', price: 350000, category: 'all' },
  { id: 'm-db-5', dbId: 5, name: 'Ống đồng + bảo ôn', unit: 'm', price: 180000, category: 'all' },
  { id: 'm-db-6', dbId: 6, name: 'Ống thoát nước', unit: 'm', price: 20000, category: 'all' },
  { id: 'm-db-7', dbId: 7, name: 'Van xả máy giặt', unit: 'cái', price: 220000, category: 'all' },
  { id: 'm-db-8', dbId: 8, name: 'Dây curoa máy giặt', unit: 'sợi', price: 180000, category: 'all' },
  { id: 'm-db-9', dbId: 9, name: 'Bơm xả máy giặt cửa trước', unit: 'cái', price: 450000, category: 'all' },
  { id: 'm-db-10', dbId: 10, name: 'Gioăng cửa tủ lạnh', unit: 'bộ', price: 350000, category: 'all' },
  { id: 'm-db-11', dbId: 11, name: 'Rơ-le khởi động tủ lạnh', unit: 'cái', price: 120000, category: 'all' },
  { id: 'm-db-12', dbId: 12, name: 'Cảm biến nhiệt tủ lạnh', unit: 'cái', price: 160000, category: 'all' },
  { id: 'm-db-13', dbId: 13, name: 'Thanh nhiệt bình nóng lạnh', unit: 'cái', price: 280000, category: 'all' },
  { id: 'm-db-14', dbId: 14, name: 'Thanh magie chống cặn', unit: 'cái', price: 150000, category: 'all' },
  { id: 'm-db-15', dbId: 15, name: 'Lưới lọc máy hút mùi', unit: 'tấm', price: 190000, category: 'all' },
  { id: 'm-db-16', dbId: 16, name: 'Màng lọc HEPA', unit: 'tấm', price: 450000, category: 'all' },
  { id: 'm-db-17', dbId: 17, name: 'Dung dịch vệ sinh chuyên dụng', unit: 'chai', price: 60000, category: 'all' },
  { id: 'm-db-18', dbId: 18, name: 'Dây điện + CB', unit: 'bộ', price: 120000, category: 'all' },
];
export const MATERIALS = [...DEFAULT_MATERIALS];
let materialsSyncedFromServer = false;

// Ánh xạ giữa mã App Mobile ("s<service_id>") và service_id trong PostgreSQL.
export const resolveDbServiceId = (serviceSlugOrId) => {
  const raw = String(serviceSlugOrId || '').trim();
  if (/^[1-9]\d*$/.test(raw)) return Number(raw);
  const m = /^s([1-9]\d*)$/.exec(raw);
  if (m) return Number(m[1]);
  return getService(raw)?.dbId ?? null;
};

export const resolveServiceSlugFromBackend = (serviceId, serviceName = '') => {
  if (serviceId != null && /^[1-9]\d*$/.test(String(serviceId))) return serviceKey(serviceId);
  const byName = ALL_SERVICES.find((x) => normalize(x.name) === normalize(serviceName));
  return byName ? byName.id : null;
};

export const resolveDbMaterialId = (matIdOrSlug, matName = '') => {
  const raw = String(matIdOrSlug || '').trim();
  if (/^[1-9]\d*$/.test(raw)) return raw;
  const m = /^m-db-([1-9]\d*)$/.exec(raw);
  if (m) return m[1];
  const found = MATERIALS.find((m) => m.id === raw || normalize(m.name) === normalize(matName));
  return found?.dbId ? String(found.dbId) : null;
};

// Cập nhật ngưỡng điểm, số ngày bảo hành, % giảm vật tư của từng hạng theo backend (GET /config/public -> loyalty.tiers).
export const syncPolicyFromBackend = (config) => {
  const tiers = config?.loyalty?.tiers;
  if (!Array.isArray(tiers)) return;
  tiers.forEach((t) => {
    const local = TIERS.find((x) => x.id === t.tier_code);
    if (!local) return;
    if (t.min_lifetime_points != null) local.min = Number(t.min_lifetime_points);
    if (t.warranty_days != null) local.warrantyDays = Number(t.warranty_days);
    if (t.part_discount_percent != null) local.partDiscountPercent = Number(t.part_discount_percent);
    if (t.tier_name) local.label = t.tier_name;
  });
  TIERS.sort((x, y) => x.min - y.min);
};

// Suy loại dịch vụ từ tên (backend không có cột loại): sửa chữa / lắp đặt / gói định kỳ / nạp gas / vệ sinh.
export const kindFromName = (name) => {
  const n = normalize(name);
  if (/sua|chan doan|kiem tra|xu ly su co|thay /.test(n)) return 'repair';
  if (/lap dat|thao lap|di chuyen may/.test(n)) return 'install';
  if (/tron doi|dinh ky|goi bao duong|\d+\s*lan\s*(trong\s*)?\d*\s*nam/.test(n)) return 'lifetime';
  if (/gas/.test(n)) return 'gas';
  return 'clean';
};
const categoryKey = (categoryId) => `c${categoryId}`;
const serviceKey = (serviceId) => `s${serviceId}`;
const replaceAll = (arr, items) => { arr.splice(0, arr.length, ...items); };

export const parseWarrantyDays = (raw) => {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

export const formatWarrantyTag = (days) => (
  typeof days === 'number' && days > 0 ? `BH ${days} ngày` : ''
);

export const resolveServiceWarrantyDays = (service, detail = null) => {
  if (detail && detail.warrantyDays !== undefined) return detail.warrantyDays;
  if (service && service.warrantyDays !== undefined) return service.warrantyDays;
  return undefined;
};

export const setServiceWarrantyDays = (dbId, rawWarrantyDays) => {
  if (rawWarrantyDays === undefined || dbId == null) return false;
  const svc = SERVICE_BY_DB_ID[String(dbId)];
  if (!svc) return false;
  const parsed = parseWarrantyDays(rawWarrantyDays);
  const nextTag = formatWarrantyTag(parsed);
  const changed = svc.warrantyDays !== parsed || svc.warranty !== nextTag;
  svc.warrantyDays = parsed;
  svc.warranty = nextTag;
  if (svc.id && SERVICE_MAP[svc.id]) {
    SERVICE_MAP[svc.id].warrantyDays = parsed;
    SERVICE_MAP[svc.id].warranty = nextTag;
  }
  return changed;
};

const hasOwn = (obj, k) => Boolean(obj && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, k));

// Dịch vụ có trong đơn cũ nhưng không còn trong danh mục đang mở (đã ẩn): thêm vào bảng tra cứu, không hiện trên danh sách.
export const ensureServiceFromOrderItem = (it) => {
  const id = Number(it?.service_id);
  if (!id) return null;
  const key = serviceKey(id);
  let warrantyDays;
  if (hasOwn(it, 'warranty_days')) warrantyDays = parseWarrantyDays(it.warranty_days);
  else if (hasOwn(it, 'warrantyDays')) warrantyDays = parseWarrantyDays(it.warrantyDays);
  else if (hasOwn(it, 'service_warranty_days')) warrantyDays = parseWarrantyDays(it.service_warranty_days);
  if (SERVICE_MAP[key]) {
    if (SERVICE_MAP[key].warrantyDays === undefined && warrantyDays !== undefined) {
      SERVICE_MAP[key].warrantyDays = warrantyDays;
      SERVICE_MAP[key].warranty = formatWarrantyTag(warrantyDays);
    }
    return SERVICE_MAP[key];
  }
  const name = it.service_name || it.service_name_snapshot || 'Dịch vụ';
  const svc = {
    id: key,
    dbId: id,
    category: it.category_id ? categoryKey(it.category_id) : 'all',
    name,
    price: Number(it.selected_price) || 0,
    kind: kindFromName(name),
    icon: 'wrench',
    warrantyDays,
    warranty: formatWarrantyTag(warrantyDays),
    hidden: true,
  };
  SERVICE_MAP[key] = svc;
  SERVICE_BY_DB_ID[String(id)] = svc;
  return svc;
};

export const syncCatalogFromBackend = ({ categories = null, services = null, materials = [] } = {}) => {
  if (Array.isArray(categories)) {
    const cats = categories
      .filter((c) => c && c.is_active !== false)
      .map((c) => ({ id: categoryKey(c.category_id), dbId: Number(c.category_id), label: c.category_name, icon: c.icon || c.type_icon || 'wrench' }));
    replaceAll(CATEGORIES, cats);
    Object.keys(CAT_SHORT).forEach((k) => { delete CAT_SHORT[k]; });
    cats.forEach((c) => { CAT_SHORT[c.id] = c.label; });
  }
  if (Array.isArray(services)) {
    const items = services.filter(Boolean).map((r) => {
      const name = r.service_name || 'Dịch vụ';
      let warrantyDays;
      if (hasOwn(r, 'warranty_days')) warrantyDays = parseWarrantyDays(r.warranty_days);
      else if (hasOwn(r, 'warrantyDays')) warrantyDays = parseWarrantyDays(r.warrantyDays);
      return {
        id: serviceKey(r.service_id),
        dbId: Number(r.service_id),
        category: categoryKey(r.category_id),
        name,
        price: Number(r.base_price) || 0,
        kind: kindFromName(name),
        icon: r.category_icon || r.category_type_icon || 'wrench',
        // Ảnh đại diện web quản trị đã tải lên (đường dẫn server "/api/v1/media/..."; Media ghép domain khi hiển thị).
        // null -> thẻ dịch vụ hiện icon danh mục như cũ.
        imagePath: typeof r.primary_image_url === 'string' && r.primary_image_url ? r.primary_image_url : null,
        warrantyDays,
        warranty: formatWarrantyTag(warrantyDays),
      };
    });
    replaceAll(SERVICES, items.filter((x) => x.kind === 'clean' || x.kind === 'gas'));
    replaceAll(REPAIR_SERVICES, items.filter((x) => x.kind === 'repair' || x.kind === 'install'));
    replaceAll(LIFETIME_SERVICES, items.filter((x) => x.kind === 'lifetime'));
    replaceAll(ALL_SERVICES, [...SERVICES, ...REPAIR_SERVICES, ...LIFETIME_SERVICES]);
    Object.keys(SERVICE_MAP).forEach((k) => { if (!SERVICE_MAP[k].hidden) delete SERVICE_MAP[k]; });
    Object.keys(SERVICE_BY_DB_ID).forEach((k) => { if (!SERVICE_BY_DB_ID[k].hidden) delete SERVICE_BY_DB_ID[k]; });
    ALL_SERVICES.forEach((x) => { SERVICE_MAP[x.id] = x; SERVICE_BY_DB_ID[String(x.dbId)] = x; });
  }
  if (Array.isArray(materials) && materials.length > 0) {
    // Chỉ giữ giá theo dbId từ danh mục server đã nạp (tránh nhầm giá mẫu DEFAULT_MATERIALS theo ID 1..18 khi API thợ không trả giá).
    const prevById = new Map();
    const prevByName = new Map();
    if (materialsSyncedFromServer) {
      MATERIALS.forEach((m) => {
        const p = Number(m?.price);
        if (m?.dbId && Number.isFinite(p) && p > 0) prevById.set(Number(m.dbId), p);
      });
    }
    [...DEFAULT_MATERIALS, ...MATERIALS].forEach((m) => {
      const p = Number(m?.price);
      if (m?.name && Number.isFinite(p) && p > 0) prevByName.set(normalize(m.name), p);
    });
    const hasServerPrices = materials.some((dbMat) => {
      const rp = dbMat?.unit_price ?? dbMat?.price ?? dbMat?.selling_price ?? dbMat?.reference_price ?? dbMat?.default_price;
      const np = rp == null || rp === '' ? NaN : Number(rp);
      return Number.isFinite(np) && np > 0;
    });

    const list = materials.filter(Boolean).map((dbMat) => {
      const matIdNum = Number(dbMat.material_id);
      if (!matIdNum) return null;
      const name = dbMat.material_name || `Vật tư #${matIdNum}`;
      const rawPrice =
        dbMat.unit_price ??
        dbMat.price ??
        dbMat.selling_price ??
        dbMat.reference_price ??
        dbMat.default_price;
      const numPrice = rawPrice == null || rawPrice === '' ? NaN : Number(rawPrice);
      const resolvedPrice =
        Number.isFinite(numPrice) && numPrice > 0
          ? numPrice
          : (prevById.get(matIdNum) ?? prevByName.get(normalize(name)) ?? 0);
      return {
        id: `m-db-${matIdNum}`,
        dbId: matIdNum,
        name,
        unit: dbMat.unit_of_measure || 'cái',
        price: resolvedPrice,
        unpricedInCatalog: !(resolvedPrice > 0),
        category: 'all',
      };
    }).filter(Boolean);
    if (list.length > 0) {
      replaceAll(MATERIALS, list.sort((x, y) => x.dbId - y.dbId));
      if (hasServerPrices) materialsSyncedFromServer = true;
    }
  }
};

// Gợi ý nhanh khi chẩn đoán
export const DIAG_TAGS = {
  'may-lanh': ['Dàn lạnh bám bụi', 'Thiếu gas', 'Rò gas mối nối', 'Hỏng tụ', 'Nghẹt ống thoát nước'],
  'may-giat': ['Lồng giặt bám cặn', 'Kẹt van xả', 'Mòn dây curoa', 'Lỗi bơm xả'],
  'tu-lanh': ['Gioăng cửa hở', 'Dàn nóng bám bụi', 'Hỏng rơ-le', 'Đóng tuyết ngăn đá'],
  'nuoc-nong': ['Bám cặn thanh nhiệt', 'Thanh magie mòn', 'Rò rỉ nước'],
  'loc-khong-khi': ['Màng lọc HEPA bẩn', 'Màng than hoạt tính hết hạn', 'Quạt hút yếu', 'Có mùi khi hoạt động'],
  quat: ['Bình nước bám cặn', 'Tấm làm mát bẩn', 'Không phun hơi nước', 'Động cơ quay yếu'],
  'hut-mui': ['Lưới lọc bám dầu mỡ', 'Động cơ hút yếu', 'Đèn không sáng'],
  all: ['Thiết bị hoạt động bình thường', 'Cần vệ sinh định kỳ', 'Nguồn điện không ổn định', 'Kêu to / rung bất thường', 'Không lên nguồn'],
};
// Cụm từ gợi ý cho "Kết luận chẩn đoán" và "Đề xuất xử lý" (thợ chạm để chèn, đỡ phải gõ).
export const DIAG_FINDINGS = {
  'may-lanh': ['Dàn lạnh bẩn làm giảm hiệu suất làm lạnh', 'Áp suất gas thấp'],
  'tu-lanh': ['Tủ làm lạnh kém do dàn nóng bẩn'],
  'loc-khong-khi': ['Màng lọc đã quá hạn sử dụng'],
  all: ['Thiết bị bẩn, hiệu suất giảm', 'Linh kiện hao mòn theo thời gian', 'Lắp đặt chưa đúng kỹ thuật', 'Do nguồn điện chập chờn', 'Thiết bị hoạt động ổn định'],
};
export const DIAG_ACTIONS = {
  'may-lanh': ['Vệ sinh dàn lạnh, dàn nóng', 'Bổ sung gas', 'Thông ống thoát nước'],
  'loc-khong-khi': ['Thay màng lọc mới'],
  'nuoc-nong': ['Thay thanh magie'],
  all: ['Vệ sinh tổng thể', 'Thay linh kiện hỏng', 'Siết lại mối nối', 'Kiểm tra lại nguồn điện', 'Theo dõi thêm, chưa cần thay'],
};

// Đối chiếu chuyên môn & khu vực. Chuyên môn = danh mục admin gán cho thợ
// (GET /technician/profile -> specialties, lưu ở techProfile.specialtyCategoryIds).
export const matchJobForTech = (order, techProfile) => {
  const me = techProfile || TECH_ME;
  const areaTokens = String(me.area || TECH_ME.area || '')
    .split(/[,;/·|-]+/)
    .map((x) => normalize(x.trim()))
    .filter((x) => x.length >= 3);

  const items = order?.items || [];
  const neededCats = new Set();
  items.forEach((it) => {
    const sv = getService(it.id);
    if (sv?.category && sv.category !== 'all') neededCats.add(sv.category);
  });
  const neededArr = [...neededCats];
  // Chuyên môn do admin gán (GET /technician/profile, đọc bằng readTechnicianSpecialties):
  // chưa gán chuyên môn (accepts_all_categories) = nhận mọi loại; app cũ chưa nạp được thì không chặn.
  const backendCategoryIds = (me.specialtyCategoryIds || []).map(String);
  const skillMatch = neededArr.length === 0
    || !me.specialtiesAvailable
    || me.acceptsAllCategories
    || neededArr.some((c) => backendCategoryIds.includes(String(c).replace(/^c/i, '')));

  const orderAddrNorm = normalize(`${order?.address?.area || ''} ${order?.address?.full || ''}`);
  const areaMatch = areaTokens.length === 0 || areaTokens.some((tok) => orderAddrNorm.includes(tok));

  const assignedToMe = Boolean(
    order?.workerCode && String(order.workerCode).trim().toUpperCase() === String(me.code || '').toUpperCase(),
  );
  const matchScore = (assignedToMe ? 4 : 0) + (skillMatch ? 2 : 0) + (areaMatch ? 1 : 0);
  return {
    skillMatch,
    areaMatch,
    assignedToMe,
    matchScore,
    neededSkills: neededArr.map(catLabel),
  };
};

// Điều kiện vị trí thi công chuẩn Minh Đức (để thợ chuẩn bị thang, giấy đăng ký BQL, đồ bảo hộ)
export const SITE_CONDITIONS = [
  { id: 'nha-pho', label: 'Nhà phố / Tầng trệt', note: 'Vị trí dễ tiếp cận, thi công tiêu chuẩn' },
  { id: 'chung-cu', label: 'Chung cư / Căn hộ', note: 'Thợ đăng ký với BQL toà nhà' },
  { id: 'vi-tri-cao', label: 'Vị trí cao / Cần thang', note: 'Thợ mang theo thang chuyên dụng và dây an toàn' },
  { id: 'van-phong', label: 'Văn phòng / Cửa hàng', note: 'Thi công gọn gàng, hạn chế tiếng ồn' },
];

// Checklist an toàn điện & nghiệm thu bắt buộc của Thợ Minh Đức trước khi đóng đơn
export const SAFETY_CHECKLIST_ITEMS = [
  'Đã đo kiểm dòng điện & áp suất hoạt động an toàn',
  'Đã vận hành chạy thử thiết bị ổn định (≥15 phút)',
  'Đã thu dọn & vệ sinh sạch sẽ khu vực thi công',
  'Đã kích hoạt bảo hành điện tử & hướng dẫn khách sử dụng',
];

// Ưu đãi Combo nhiều máy chuẩn Minh Đức: đặt từ 2 máy giảm 5% (tối đa 50k), từ 3 máy giảm 10% (tối đa 120k)
export const comboDiscountFor = (items = []) => {
  const totalQty = items.reduce((s, it) => s + (Number(it.qty) || 0), 0);
  if (totalQty < 2) return { qty: totalQty, percent: 0, amount: 0, label: '' };
  const sub = items.reduce((s, it) => {
    const sv = getService(it.id);
    return s + (sv?.price || 0) * (Number(it.qty) || 0);
  }, 0);
  if (totalQty === 2) {
    const amount = Math.min(50000, Math.round(sub * 0.05));
    return { qty: totalQty, percent: 5, amount, label: 'Gói gộp 2 thiết bị (-5%)' };
  }
  const amount = Math.min(120000, Math.round(sub * 0.1));
  return { qty: totalQty, percent: 10, amount, label: `Gói gộp ${totalQty} thiết bị (-10%)` };
};

