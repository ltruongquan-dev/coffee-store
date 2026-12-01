/**
 * FOXTAIL - MENU PAGE SCRIPT (MOBILE-FIRST)
 * - Tối ưu tốc độ tải dữ liệu (in-memory & session cache, lean queries)
 * - Trạng thái tải: "Đang tải..."
 * - Thẻ món: Bỏ like/số like, bỏ nút giỏ hàng và mua ngay
 * - Thẻ món chỉ có 1 nút "+" mở Modal / Bottom Sheet chi tiết món
 * - Modal chi tiết món: Chọn size (S/M/L), tăng giảm số lượng (+/-),
 *   tình trạng còn hàng / hết hàng, thêm ghi chú, nút Thêm vào giỏ và Mua ngay.
 */
// Kiểm tra món có áp dụng phụ thu kích cỡ hay không.
function hasSize(item) {
  if (!item) return false;

  const group = (item.productGroup || '').toLowerCase().trim();
  const category = (item.category || '').toLowerCase().trim();

  // Bánh và combo giữ nguyên giá, không cộng phụ thu size.
  if (
    group === 'bánh' ||
    group === 'combo' ||
    category.includes('bánh') ||
    category.includes('combo')
  ) {
    return false;
  }

  return group === 'nước' || category !== '';
}

let allMenuItems = [];
let searchResults = null;
let currentProductGroup = 'drink'; // 'drink' | 'bakery' | 'combo'
let currentCategory = 'all';
let onlyBestseller = false;

// Trạng thái của Modal chi tiết món
let currentModalItem = null;
let currentModalSize = 'M';
let currentModalQty = 1;
let currentModalToppings = [];

const SIZE_OPTIONS = [
  { key: 'S', label: 'Size S', extra: 0 },
  { key: 'M', label: 'Size M', extra: 6000 },
  { key: 'L', label: 'Size L', extra: 12000 }
];

function getSizeOptions(item) {
  const category = (item?.category || '').toLowerCase().trim();
  const name = (item?.name || '').normalize('NFC').toLowerCase().trim();

  if (category === 'trà trái cây') {
    return [
      { key: 'S', label: 'Size S', extra: 0 },
      { key: 'M', label: 'Size M', extra: 10000 },
      { key: 'L', label: 'Size L', extra: 17000 }
    ];
  }

  // Giá đầy đủ theo từng size của mỗi món cà phê.
  const coffeePrices = {
    'phin sữa đá':       { S: 29000, M: 39000, L: 45000 },
    'phin đen đá':       { S: 29000, M: 35000, L: 39000 },
    'phindi hạnh nhân':  { S: 45000, M: 49000, L: 55000 },
    'caramel macchiato': { S: 55000, M: 60000, L: 65000 },
    'cappucino':         { M: 60000 },
    'espresso':          { S: 40000, M: 45000, L: 55000 },
    'americano':         { S: 39000, M: 49000, L: 55000 },
    'cà phê muối':       { S: 29000, M: 39000, L: 45000 },
    'latte':             { S: 39000, M: 49000, L: 55000 }
  };

  if (category === 'trà sữa') {
  const prices = name === 'yến mạch matcha latte'
    ? { M: 55000, L: 60000 }
    : { M: 45000, L: 55000 };

  return Object.entries(prices).map(([key, price]) => ({
    key,
    label: `Size ${key}`,
    extra: price - Number(item.price)
  }));
}

if (category === 'đá xay & pha chế') {
  const prices = name === 'chanh đá xay'
    ? { M: 40000, L: 45000 }
    : { M: 55000, L: 60000 };

  return Object.entries(prices).map(([key, price]) => ({
    key,
    label: `Size ${key}`,
    extra: price - Number(item.price)
  }));
}

if (category === 'sinh tố & nước ép') {
  const prices = name.startsWith('sinh tố')
    ? { M: 40000, L: 50000 }
    : { M: 30000, L: 40000 };

  return Object.entries(prices).map(([key, price]) => ({
    key,
    label: `Size ${key}`,
    extra: price - Number(item.price)
  }));
}

  const prices = coffeePrices[name];

  if (category === 'cà phê' && prices) {
    return Object.entries(prices).map(([key, price]) => ({
      key,
      label: `Size ${key}`,
      extra: price - Number(item.price)
    }));
  }

  return SIZE_OPTIONS;
}

const TOPPING_OPTIONS = [
  { key: 'pearl_black', label: 'Trân châu đường đen', price: 5000 },
  { key: 'pearl_white', label: 'Trân châu trắng 3Q', price: 5000 },
  { key: 'pudding', label: 'Pudding trứng', price: 6000 },
  { key: 'cheese_foam', label: 'Kem Macchiato Cheese', price: 10000 },
  { key: 'full_topping', label: 'Full Topping', price: 15000, isFull: true }
];

function formatVND(num) {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(num || 0);
}

function formatDateVN(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' +
         d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Tải dữ liệu thực đơn từ server
 * Tối ưu tốc độ: tải từ cache trước, sau đó fetch API đồng bộ ngầm
 */
async function fetchMenuData() {
  const gridContainer = document.getElementById('menu-items-grid');
  if (!gridContainer) return;

  // Kiểm tra cache để render ngay lập tức nếu đã có dữ liệu
  try {
    const cached = sessionStorage.getItem('cf_menu_cache');
    if (cached) {
      allMenuItems = JSON.parse(cached);
      if (allMenuItems && allMenuItems.length > 0) {
        renderMenuCards(false);
      }
    }
  } catch (e) {
    // Bỏ qua lỗi cache nếu có
  }

  // Nếu chưa có dữ liệu trong cache, hiển thị thông báo "Đang tải..."
  if (!allMenuItems || allMenuItems.length === 0) {
    gridContainer.innerHTML = '<div class="menu-loading-spinner"><div class="spinner-circle"></div><span>Đang tải...</span></div>';
  }

  try {
    const res = await fetch('/api/menu');
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) {
      allMenuItems = json.data;
      try {
        sessionStorage.setItem('cf_menu_cache', JSON.stringify(allMenuItems));
      } catch (e) {}
      renderMenuCards(false);
      checkAdminPermissionsUI();
    }
  } catch (err) {
    console.error('Lỗi khi tải thực đơn:', err);
    if (!allMenuItems || allMenuItems.length === 0) {
      gridContainer.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: #000000; font-weight: 700; padding: 2.5rem 0;">Không thể kết nối máy chủ để tải thực đơn. Vui lòng thử lại sau!</div>';
    }
  }
}

function checkAdminPermissionsUI() {
  const adminBtnContainer = document.getElementById('admin-actions-bar');
  if (adminBtnContainer) {
    const isAuthorized = typeof isUserAuthorized === 'function' ? isUserAuthorized() : false;
    adminBtnContainer.style.display = isAuthorized ? 'block' : 'none';
  }
}

function filterItems() {
  // Ưu tiên kết quả tìm kiếm từ API
  if (searchResults !== null) {
    return searchResults;
  }

  let list = allMenuItems;

  // 1. Lọc theo Nhóm sản phẩm lớn (Nước, Bánh, Combo Bánh Nước)

  // 1. Lọc theo Nhóm sản phẩm lớn (Nước, Bánh, Combo Bánh Nước)
  if (currentProductGroup === 'drink') {
    list = list.filter(item => {
      const group = (item.productGroup || '').toLowerCase().trim();
      const cat = (item.category || '').toLowerCase().trim();
      if (group === 'combo' || cat.includes('combo')) return false;
      if (group === 'bánh' || cat.includes('bánh')) return false;
      return true;
    });

    if (currentCategory !== 'all') {
      list = list.filter(item => {
        const cat = (item.category || '').toLowerCase().trim();
        return cat === currentCategory || cat.includes(currentCategory);
      });
    }
  } else if (currentProductGroup === 'bakery') {
    list = list.filter(item => {
      const group = (item.productGroup || '').toLowerCase().trim();
      const cat = (item.category || '').toLowerCase().trim();
      if (group === 'combo' || cat.includes('combo')) return false;
      return group === 'bánh' || cat === 'bánh' || cat.includes('bánh');
    });
  } else if (currentProductGroup === 'combo') {
    list = list.filter(item => {
      const group = (item.productGroup || '').toLowerCase().trim();
      const cat = (item.category || '').toLowerCase().trim();
      return group === 'combo' || cat.includes('combo');
    });
  }

  // 2. Lọc theo Best seller nếu được chọn
  if (onlyBestseller) {
    list = list.filter(item => !!item.isBestseller);
  }

  return list;
}


/**
 * Hiển thị danh sách thẻ món (Mobile First):
 * - Không có icon like, không có số like
 * - Không có nút Giỏ hàng và Mua ngay ở thẻ
 * - Chỉ có 1 dấu "+" để mở Modal chi tiết món
 */

// TÌM KIẾM SẢN PHẨM BẰNG API
async function searchMenuItems() {
    const input = document.getElementById('menu-search-input');
    const keyword = input.value.trim();

    // Nếu ô tìm kiếm trống, hiển thị thực đơn bình thường
    if (!keyword) {
        searchResults = null;
        renderMenuCards(true);
        return;
    }

    try {
        const response = await fetch(
            `/api/menu/search?q=${encodeURIComponent(keyword)}`
        );

        if (!response.ok) {
            throw new Error('Không thể kết nối API tìm kiếm');
        }

        const result = await response.json();

        if (!result.success) {
            throw new Error('Tìm kiếm không thành công');
        }

        // Lưu kết quả từ Backend
        searchResults = result.data;

        // Hiển thị sản phẩm tìm được
        renderMenuCards(true);

    } catch (error) {
        console.error('Lỗi tìm kiếm:', error);
        alert('Không thể tìm kiếm sản phẩm. Vui lòng thử lại!');
    }
}

function renderMenuCards(animate = false) {
  const gridContainer = document.getElementById('menu-items-grid');
  if (!gridContainer) return;

  if (animate) {
    gridContainer.style.opacity = '0.4';
  }

  const filtered = filterItems();

  if (filtered.length === 0) {
    gridContainer.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 3rem 0; color: #000000; font-size: 1rem; font-weight: 600;">Không tìm thấy món nào trong danh mục này.</div>';
    if (animate) {
      setTimeout(() => { gridContainer.style.opacity = '1'; }, 100);
    }
    return;
  }

  const isAuthorized = typeof isUserAuthorized === 'function' ? isUserAuthorized() : false;
  let html = '';

  filtered.forEach(item => {
    const itemId = item._id || item.id;
    const isBs = !!item.isBestseller;
    const isAvailable = item.status !== 'out_of_stock' && item.isAvailable !== false && item.inStock !== false;
    const changer = item.updatedBy || item.createdBy || 'Admin Quản Trị';
    const updatedTime = formatDateVN(item.updatedAt || item.createdAt);

    html += `
      <div class="menu-card ${isBs ? 'is-bestseller-card' : ''}" data-category="${item.category}" data-id="${itemId}" onclick="openItemDetailModal('${itemId}')">
        <div class="menu-card-img-wrap">
          <img src="${item.image || '/assets/images/home/home-bg.avif'}" alt="${item.name}" loading="lazy" onerror="this.onerror=null; this.src='/assets/images/home/foxtail-logo.png';">
          ${isBs ? '<span class="card-bestseller-badge">Best seller</span>' : ''}
          ${!isAvailable ? '<span class="card-soldout-badge">Hết hàng</span>' : ''}
        </div>
        <div class="menu-card-body">
          <h3 class="menu-card-title">${item.name}</h3>

          <div class="card-meta-row">
            ${isBs ? '<span class="card-bestseller-label">Best seller</span>' : '<span class="card-meta-spacer"></span>'}
          </div>

          <!-- Dòng đáy thẻ: Giá nổi bật và duy nhất 1 dấu + để chọn món -->
          <div class="menu-card-bottom-row">
            <div class="menu-price">${formatVND(item.price)}</div>
            <button type="button" class="btn-card-plus" onclick="event.stopPropagation(); openItemDetailModal('${itemId}')" title="Chọn món ${item.name}" aria-label="Thêm ${item.name}">
              <i class="fa-solid fa-plus"></i>
            </button>
          </div>

          ${isAuthorized ? `
            <div class="admin-audit-info" title="Lưu trữ trong MongoDB">
              <div>Ngày chỉnh sửa: <strong>${updatedTime}</strong></div>
              <div>Bởi: <strong>${changer}</strong></div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  });

  gridContainer.innerHTML = html;

  if (animate) {
    setTimeout(() => {
      gridContainer.style.opacity = '1';
    }, 120);
  }
}

/**
 * =========================================================================
 * MODAL / BOTTOM SHEET CHI TIẾT MÓN ĂN (MOBILE FIRST)
 * =========================================================================
 */
function openItemDetailModal(itemId) {
  const item = allMenuItems.find(i => String(i._id || i.id) === String(itemId));
  if (!item) return;

  currentModalItem = item;
  currentModalSize = 'M';
  currentModalQty = 1;
  currentModalToppings = [];

  renderItemDetailModal();

  const overlay = document.getElementById('item-detail-modal-overlay');
  if (overlay) {
    overlay.classList.add('active');
    document.body.style.overflow = 'hidden';
  }
}

function closeItemDetailModal() {
  const overlay = document.getElementById('item-detail-modal-overlay');
  if (overlay) {
    overlay.classList.remove('active');
    document.body.style.overflow = '';
  }
  currentModalItem = null;
  currentModalToppings = [];
}

function updateModalQty(delta) {
  currentModalQty = Math.max(1, currentModalQty + delta);
  const qtyVal = document.getElementById('modal-qty-val');
  if (qtyVal) qtyVal.textContent = currentModalQty;
  updateModalPriceDisplay();
}

function selectModalSize(sizeKey) {
  currentModalSize = sizeKey;
  const chips = document.querySelectorAll('.modal-size-chip');
  chips.forEach(chip => {
    chip.classList.toggle('active', chip.getAttribute('data-size') === sizeKey);
  });
  updateModalPriceDisplay();
}

function toggleModalTopping(toppingKey) {
  if (toppingKey === 'full_topping') {
    if (currentModalToppings.includes('full_topping')) {
      currentModalToppings = [];
    } else {
      currentModalToppings = ['full_topping'];
    }
  } else {
    // Nếu đang chọn full_topping mà bấm topping lẻ thì chuyển sang danh sách lẻ
    currentModalToppings = currentModalToppings.filter(k => k !== 'full_topping');
    const idx = currentModalToppings.indexOf(toppingKey);
    if (idx > -1) {
      currentModalToppings.splice(idx, 1);
    } else {
      currentModalToppings.push(toppingKey);
    }
  }

  const chips = document.querySelectorAll('.modal-topping-chip');
  chips.forEach(chip => {
    const key = chip.getAttribute('data-topping');
    chip.classList.toggle('active', currentModalToppings.includes(key));
  });

  updateModalPriceDisplay();
}

function calculateCurrentPrice() {
  if (!currentModalItem) return 0;
  const base = Number(currentModalItem.price) || 0;
  const sizeObj = hasSize(currentModalItem)
  ? getSizeOptions(currentModalItem).find(s => s.key === currentModalSize)
  : null;
  const extra = sizeObj ? sizeObj.extra : 0;

  let toppingsExtra = 0;
  currentModalToppings.forEach(tKey => {
    const tObj = TOPPING_OPTIONS.find(t => t.key === tKey);
    if (tObj) toppingsExtra += tObj.price;
  });

  return (base + extra + toppingsExtra) * currentModalQty;
}

function updateModalPriceDisplay() {
  const priceEl = document.getElementById('modal-total-price');
  if (priceEl) {
    priceEl.textContent = formatVND(calculateCurrentPrice());
  }
}

function renderItemDetailModal() {
  const content = document.getElementById('modal-body-content');
  if (!content || !currentModalItem) return;

  const item = currentModalItem;
  const isAvailable = item.status !== 'out_of_stock' && item.isAvailable !== false && item.inStock !== false;
  const isBs = !!item.isBestseller;
  const isDrink = currentProductGroup === 'drink' || (item.productGroup === 'nước') || (item.category && !item.category.includes('bánh') && !item.category.includes('combo'));
  const isMilkTea = isDrink && item.category && (
    item.category.toLowerCase().includes('trà sữa') ||
    item.category.toLowerCase().includes('tra sua') ||
    item.name.toLowerCase().includes('trà sữa') ||
    item.name.toLowerCase().includes('tra sua')
  );

  const basePrice = Number(item.price) || 0;

  content.innerHTML = `
    <div class="modal-detail-img-wrap">
      <img src="${item.image || '/assets/images/home/home-bg.avif'}" alt="${item.name}" onerror="this.onerror=null; this.src='/assets/images/home/foxtail-logo.png';">
      ${isBs ? '<span class="modal-bestseller-badge">Best seller</span>' : ''}
    </div>

    <div class="modal-detail-body">
      <div class="modal-detail-header">
        <div class="modal-title-group">
          <h2 class="modal-detail-title">${item.name}</h2>
          <div style="display: flex; gap: 8px; align-items: center; margin-top: 4px;">
            <span class="modal-detail-cat">${item.category || 'Món đặc trưng'}</span>
          </div>
        </div>
        <div class="modal-stock-status ${isAvailable ? 'in-stock' : 'out-of-stock'}">
          <i class="fa-solid ${isAvailable ? 'fa-circle-check' : 'fa-circle-xmark'}"></i>
          <span>${isAvailable ? 'Còn hàng' : 'Đã hết hàng'}</span>
        </div>
      </div>

      ${item.description ? `<p class="modal-detail-desc">${item.description}</p>` : ''}

      <!-- Chọn kích cỡ (Size S, M, L hiển thị giá chuẩn, không dùng dấu +) -->
      ${isDrink ? `
        <div class="modal-section">
          <label class="modal-section-title">Chọn kích cỡ (Size):</label>
          <div class="modal-sizes-grid">
            ${getSizeOptions(currentModalItem).map(opt => {
              const fullPrice = basePrice + opt.extra;
              return `
                <button type="button" class="modal-size-chip ${currentModalSize === opt.key ? 'active' : ''}" data-size="${opt.key}" onclick="selectModalSize('${opt.key}')">
                  <span class="size-name">${opt.label}</span>
                  <span class="size-price">${formatVND(fullPrice)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}

      <!-- Chọn Topping & Full Topping (dành cho phần Trà Sữa) -->
      ${isMilkTea ? `
        <div class="modal-section">
          <div style="display: flex; justify-content: space-between; align-items: baseline;">
            <label class="modal-section-title">Chọn Topping:</label>
            <span style="font-size: 0.75rem; color: #666;">(Có thể chọn nhiều)</span>
          </div>
          <div class="modal-toppings-grid">
            ${TOPPING_OPTIONS.map(top => `
              <button type="button" 
                class="modal-topping-chip ${top.isFull ? 'full-topping-chip' : ''} ${currentModalToppings.includes(top.key) ? 'active' : ''}" 
                data-topping="${top.key}" 
                onclick="toggleModalTopping('${top.key}')">
                <span class="topping-name">${top.label}</span>
                <span class="topping-price">${formatVND(top.price)}</span>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <!-- Thay đổi số lượng bằng nút +, - -->
      <div class="modal-section modal-qty-section">
        <label class="modal-section-title">Số lượng:</label>
        <div class="modal-qty-counter">
          <button type="button" class="modal-qty-btn" onclick="updateModalQty(-1)" aria-label="Giảm số lượng"><i class="fa-solid fa-minus"></i></button>
          <span class="modal-qty-val" id="modal-qty-val">${currentModalQty}</span>
          <button type="button" class="modal-qty-btn" onclick="updateModalQty(1)" aria-label="Tăng số lượng"><i class="fa-solid fa-plus"></i></button>
        </div>
      </div>

      <!-- Thêm ghi chú -->
      <div class="modal-section">
        <label for="modal-item-note" class="modal-section-title">Thêm ghi chú cho quán:</label>
        <textarea id="modal-item-note" class="modal-note-input" rows="2" placeholder="Ghi chú thêm"></textarea>
      </div>

      <!-- Tổng tiền tạm tính -->
      <div class="modal-summary-row">
        <span>Tổng cộng:</span>
        <span class="modal-total-price" id="modal-total-price">${formatVND(calculateCurrentPrice())}</span>
      </div>

      <!-- 2 Nút hành động: Thêm vào giỏ hàng và Mua ngay -->
      <div class="modal-actions-row">
        ${isAvailable ? `
          <button type="button" class="btn-modal-cart" onclick="confirmModalAddToCart()">
            <i class="fa-solid fa-cart-shopping"></i> Thêm vào giỏ
          </button>
          <button type="button" class="btn-modal-buy" onclick="confirmModalBuyNow()">
            Mua ngay
          </button>
        ` : `
          <button type="button" class="btn-modal-disabled" disabled>
            <i class="fa-solid fa-ban"></i> Món hiện đã hết hàng
          </button>
        `}
      </div>
    </div>
  `;
}

function getModalPayload() {
  if (!currentModalItem) return null;
  const noteEl = document.getElementById('modal-item-note');
  const note = noteEl ? noteEl.value.trim() : '';
  const sizeObj = hasSize(currentModalItem)
  ? getSizeOptions(currentModalItem).find(s => s.key === currentModalSize)
  : null;
  const sizeExtra = sizeObj ? sizeObj.extra : 0;

  let toppingsExtra = 0;
  const toppingNames = [];
  currentModalToppings.forEach(tKey => {
    const tObj = TOPPING_OPTIONS.find(t => t.key === tKey);
    if (tObj) {
      toppingsExtra += tObj.price;
      toppingNames.push(tObj.label);
    }
  });

  const unitPrice = (Number(currentModalItem.price) || 0) + sizeExtra + toppingsExtra;
  const itemId = currentModalItem._id || currentModalItem.id;
  const isDrink = currentProductGroup === 'drink' || (currentModalItem.productGroup === 'nước') || (currentModalItem.category && !currentModalItem.category.includes('bánh') && !currentModalItem.category.includes('combo'));

  const toppingKeyPart = currentModalToppings.length ? `_${currentModalToppings.slice().sort().join('-')}` : '';
  const cartKey = isDrink ? `${itemId}_${currentModalSize}${toppingKeyPart}` : itemId;

  let displayName = currentModalItem.name;
  if (isDrink) {
    displayName += ` (${currentModalSize}`;
    if (toppingNames.length > 0) {
      displayName += ` • ${toppingNames.join(', ')}`;
    }
    displayName += `)`;
  }

  return {
    id: itemId,
    cartKey: cartKey,
    name: displayName,
    price: unitPrice,
    size: isDrink ? currentModalSize : '',
    toppings: toppingNames.join(', '),
    note: note,
    quantity: currentModalQty,
    image: currentModalItem.image || '/assets/images/home/home-bg.avif'
  };
}

function confirmModalAddToCart() {
  const payload = getModalPayload();
  if (!payload) return;
  if (typeof addToCart === 'function') {
    addToCart(payload);
  }
  closeItemDetailModal();
}

function confirmModalBuyNow() {
  const payload = getModalPayload();
  if (!payload) return;
  if (typeof addToCart === 'function') {
    addToCart(payload);
  }
  closeItemDetailModal();
  setTimeout(() => {
    window.location.href = '/cart/';
  }, 200);
}

// =========================================================================
// KHỞI TẠO SỰ KIỆN TRANG THỰC ĐƠN
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  
// SỰ KIỆN THANH TÌM KIẾM
const searchInput = document.getElementById('menu-search-input');
const searchBtn = document.getElementById('menu-search-btn');

// Nhấn nút Tìm kiếm
searchBtn?.addEventListener('click', searchMenuItems);

// Nhấn Enter để tìm kiếm
searchInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        searchMenuItems();
    }
});

// Xóa hết từ khóa thì hiển thị lại thực đơn
searchInput?.addEventListener('input', () => {
    if (!searchInput.value.trim()) {
        searchResults = null;
        renderMenuCards(true);
    }
});

  fetchMenuData();

  // 1. Nhóm sản phẩm lớn (Nước | Bánh | Combo Bánh Nước)
  const groupBtns = document.querySelectorAll('.group-tab-btn[data-group]');
  const drinksSubtabs = document.getElementById('drinks-subtabs');

  groupBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      groupBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentProductGroup = btn.getAttribute('data-group');

      if (currentProductGroup === 'drink') {
        if (drinksSubtabs) drinksSubtabs.style.display = 'flex';
      } else {
        if (drinksSubtabs) drinksSubtabs.style.display = 'none';
      }

      renderMenuCards(true);
    });
  });

  // 2. Danh mục con trong nhóm Nước
  const tabs = document.querySelectorAll('.tab-btn[data-cat]');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentCategory = tab.getAttribute('data-cat');
      onlyBestseller = false;

      document
      .getElementById('btn-filter-bestseller')
      ?.classList.remove('active');

    renderMenuCards(true);
    });
  });

  // 3. Best seller toggle tab
  const bsBtn = document.getElementById('btn-filter-bestseller');
  if (bsBtn) {
    bsBtn.addEventListener('click', () => {
      onlyBestseller = !onlyBestseller;
      bsBtn.classList.toggle('active', onlyBestseller);
      renderMenuCards(true);
    });
  }

  // 4. Modal Close Listener
  const closeBtn = document.getElementById('modal-close-btn');
  if (closeBtn) {
    closeBtn.addEventListener('click', closeItemDetailModal);
  }

  const modalOverlay = document.getElementById('item-detail-modal-overlay');
  if (modalOverlay) {
    modalOverlay.addEventListener('click', (e) => {
      if (e.target === modalOverlay) {
        closeItemDetailModal();
      }
    });
  }

  // Phím ESC để đóng modal
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeItemDetailModal();
    }
  });
});
