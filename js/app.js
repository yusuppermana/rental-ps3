/**
 * PS3 Rental Master - Core Application Engine
 * Handles real-time timers, station state, notifications, billing, & reports.
 */

// Default Configuration & Storage Key
const STORAGE_KEY = 'PS3_RENTAL_MASTER_DATA';

class AppState {
  constructor() {
    this.settings = {
      storeName: 'GAMEZONE PS3 RENTAL',
      storeAddress: 'Jl. Pemuda No. 88, Kota Rental',
      hourlyRate: 10000,
      extraStickRate: 2000,
      notifySound: true,
      notifyDesktop: true,
      stationCount: 6
    };

    this.stations = [];
    this.transactions = [];
    this.snacksCatalog = [
      { id: 'snack-1', name: 'Indomie Goreng / Kuah', price: 6000 },
      { id: 'snack-2', name: 'Es Teh Manis', price: 4000 },
      { id: 'snack-3', name: 'Kopi Hitam / Milk', price: 5000 },
      { id: 'snack-4', name: 'Air Mineral 600ml', price: 3000 },
      { id: 'snack-5', name: 'Softdrink Can', price: 7000 },
      { id: 'snack-6', name: 'Keripik / Snack Pack', price: 5000 }
    ];

    this.activeModal = null;
    this.currentReceiptData = null;
    this.tickerInterval = null;
  }

  init() {
    this.loadFromStorage();
    this.ensureDefaultStations();
    this.startTicker();
    this.requestDesktopNotificationPermission();
  }

  ensureDefaultStations() {
    if (this.stations.length === 0) {
      for (let i = 1; i <= this.settings.stationCount; i++) {
        this.stations.push({
          id: `ps3-${i}`,
          name: `PS3 Unit ${String(i).padStart(2, '0')}`,
          status: 'available', // available | active | warning | expired
          mode: 'package',     // package | loss
          startTime: null,
          endTime: null,
          durationMinutes: 0,
          customerName: '',
          sticks: 2,
          snacks: [],
          notifiedWarning: false,
          notifiedExpired: false
        });
      }
      this.saveToStorage();
    }
  }

  saveToStorage() {
    const payload = {
      settings: this.settings,
      stations: this.stations,
      transactions: this.transactions,
      snacksCatalog: this.snacksCatalog
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }

  loadFromStorage() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const data = JSON.parse(raw);
        if (data.settings) this.settings = { ...this.settings, ...data.settings };
        if (data.stations) this.stations = data.stations;
        if (data.transactions) this.transactions = data.transactions;
        if (data.snacksCatalog) this.snacksCatalog = data.snacksCatalog;
      } catch (e) {
        console.error('Failed to parse saved state:', e);
      }
    }
  }

  requestDesktopNotificationPermission() {
    if ('Notification' in window && Notification.permission !== 'granted' && Notification.permission !== 'denied') {
      Notification.requestPermission();
    }
  }

  sendDesktopNotification(title, body) {
    if (this.settings.notifyDesktop && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, {
          body: body,
          icon: 'https://cdn-icons-png.flaticon.com/512/686/686589.png'
        });
      } catch (e) {
        console.warn('Desktop notification error:', e);
      }
    }
  }

  // --- TIMER TICKER LOOP ---
  startTicker() {
    if (this.tickerInterval) clearInterval(this.tickerInterval);
    this.tickerInterval = setInterval(() => this.tick(), 1000);
    this.tick(); // Immediate first tick
  }

  tick() {
    const now = Date.now();
    let updated = false;

    this.stations.forEach(station => {
      if (station.status === 'available') return;

      if (station.mode === 'package') {
        const remainingMs = station.endTime - now;
        const remainingSec = Math.ceil(remainingMs / 1000);

        if (remainingSec <= 0) {
          if (station.status !== 'expired') {
            station.status = 'expired';
            updated = true;

            // Trigger Expired Alerts (Sound, Notification, Toast)
            if (!station.notifiedExpired) {
              station.notifiedExpired = true;
              if (window.soundEngine) window.soundEngine.playAlarm();
              this.sendDesktopNotification(
                '⏰ WAKTU HABIS!',
                `${station.name} (${station.customerName || 'Pelanggan'}) telah selesai bermain!`
              );
              this.showBannerAlert(`WAKTU HABIS: ${station.name} (${station.customerName || 'Pelanggan'}) telah selesai!`);
            }
          }
        } else if (remainingSec <= 300) { // 5 minutes warning
          if (station.status !== 'warning' && station.status !== 'expired') {
            station.status = 'warning';
            updated = true;
          }
          if (!station.notifiedWarning) {
            station.notifiedWarning = true;
            if (window.soundEngine) window.soundEngine.playWarning();
            this.sendDesktopNotification(
              '⚠️ Sisa Waktu 5 Menit',
              `${station.name} tersisa 5 menit lagi.`
            );
          }
        } else {
          if (station.status !== 'active') {
            station.status = 'active';
            updated = true;
          }
        }
      } else if (station.mode === 'loss') {
        if (station.status !== 'active') {
          station.status = 'active';
          updated = true;
        }
      }
    });

    this.renderStations();
    this.updateHeaderStats();
    if (updated) this.saveToStorage();
  }

  // --- STATION OPERATIONS ---
  startSession(stationId, mode, durationMinutes, customerName, sticks) {
    const station = this.stations.find(s => s.id === stationId);
    if (!station) return;

    const now = Date.now();
    station.status = 'active';
    station.mode = mode;
    station.startTime = now;
    station.customerName = customerName || 'Pelanggan';
    station.sticks = parseInt(sticks) || 2;
    station.notifiedWarning = false;
    station.notifiedExpired = false;
    station.snacks = [];

    if (mode === 'package') {
      station.durationMinutes = parseInt(durationMinutes) || 60;
      station.endTime = now + (station.durationMinutes * 60 * 1000);
    } else {
      station.durationMinutes = 0;
      station.endTime = null;
    }

    this.saveToStorage();
    this.tick();
    if (window.soundEngine) window.soundEngine.playClick();
  }

  addTime(stationId, extraMinutes) {
    const station = this.stations.find(s => s.id === stationId);
    if (!station || station.status === 'available') return;

    const now = Date.now();
    station.durationMinutes += parseInt(extraMinutes);

    // If it was already expired or close to end, extend from current end time or current time
    const baseTime = (station.endTime && station.endTime > now) ? station.endTime : now;
    station.endTime = baseTime + (parseInt(extraMinutes) * 60 * 1000);

    station.notifiedWarning = false;
    station.notifiedExpired = false;
    station.status = 'active';

    this.saveToStorage();
    this.tick();
    if (window.soundEngine) window.soundEngine.playClick();
  }

  addSnackToStation(stationId, snackId, qty) {
    const station = this.stations.find(s => s.id === stationId);
    const snackItem = this.snacksCatalog.find(s => s.id === snackId);
    if (!station || !snackItem) return;

    const existing = station.snacks.find(s => s.id === snackId);
    if (existing) {
      existing.qty += parseInt(qty);
    } else {
      station.snacks.push({
        id: snackItem.id,
        name: snackItem.name,
        price: snackItem.price,
        qty: parseInt(qty)
      });
    }

    this.saveToStorage();
    this.renderStations();
    if (window.soundEngine) window.soundEngine.playClick();
  }

  removeSnackFromStation(stationId, snackId) {
    const station = this.stations.find(s => s.id === stationId);
    if (!station) return;
    station.snacks = station.snacks.filter(s => s.id !== snackId);
    this.saveToStorage();
    this.renderStations();
  }

  // --- BILLING & CALCULATIONS ---
  calculateBilling(station) {
    if (!station || !station.startTime) {
      return { rentalFee: 0, snackFee: 0, totalFee: 0, elapsedMinutes: 0, formattedElapsed: '00:00:00' };
    }

    const now = Date.now();
    let elapsedMs = 0;

    if (station.mode === 'package') {
      const plannedMs = station.durationMinutes * 60 * 1000;
      const actualMs = now - station.startTime;
      // Cap rental calculation to durationMinutes or actual elapsed if loss
      elapsedMs = Math.min(plannedMs, actualMs);
    } else {
      elapsedMs = now - station.startTime;
    }

    const elapsedMinutes = Math.max(1, Math.ceil(elapsedMs / (1000 * 60)));

    // Calculate hourly rate + extra stick fee if > 2 sticks
    let hourlyPrice = this.settings.hourlyRate;
    if (station.sticks > 2) {
      hourlyPrice += (station.sticks - 2) * this.settings.extraStickRate;
    }

    let rentalFee = 0;
    if (station.mode === 'package') {
      rentalFee = Math.round((station.durationMinutes / 60) * hourlyPrice);
    } else {
      // Loss mode rounded per minute or 15-min blocks
      rentalFee = Math.round((elapsedMinutes / 60) * hourlyPrice);
    }

    let snackFee = 0;
    if (station.snacks && station.snacks.length > 0) {
      snackFee = station.snacks.reduce((acc, item) => acc + (item.price * item.qty), 0);
    }

    return {
      rentalFee,
      snackFee,
      totalFee: rentalFee + snackFee,
      elapsedMinutes,
      formattedElapsed: this.formatMsToHMS(elapsedMs)
    };
  }

  finishSessionAndCheckout(stationId, amountPaid) {
    const station = this.stations.find(s => s.id === stationId);
    if (!station) return null;

    const billing = this.calculateBilling(station);
    const paid = parseFloat(amountPaid) || billing.totalFee;
    const change = Math.max(0, paid - billing.totalFee);

    const transaction = {
      id: 'TRX-' + Date.now(),
      stationId: station.id,
      stationName: station.name,
      customerName: station.customerName || 'Pelanggan',
      mode: station.mode,
      startTime: station.startTime,
      endTime: Date.now(),
      durationMinutes: billing.elapsedMinutes,
      rentalFee: billing.rentalFee,
      snackFee: billing.snackFee,
      totalFee: billing.totalFee,
      amountPaid: paid,
      change: change,
      snacks: [...station.snacks],
      date: new Date().toISOString()
    };

    this.transactions.unshift(transaction);

    // Reset station
    station.status = 'available';
    station.startTime = null;
    station.endTime = null;
    station.durationMinutes = 0;
    station.customerName = '';
    station.sticks = 2;
    station.snacks = [];
    station.notifiedWarning = false;
    station.notifiedExpired = false;

    this.saveToStorage();
    this.tick();
    return transaction;
  }

  // --- HELPERS & FORMATTERS ---
  formatMsToHMS(ms) {
    if (ms <= 0) return '00:00:00';
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  formatRupiah(amount) {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount || 0);
  }

  formatDate(isoString) {
    const d = new Date(isoString);
    return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  }

  // --- UI RENDERERS ---
  renderStations() {
    const grid = document.getElementById('stationsGrid');
    if (!grid) return;

    grid.innerHTML = this.stations.map(st => this.createStationCardHTML(st)).join('');
  }

  createStationCardHTML(st) {
    const now = Date.now();
    let statusClass = 'status-available';
    let statusBadge = '<span class="px-3 py-1 text-xs font-semibold rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">● KOSONG</span>';
    let timerDisplay = '00:00:00';
    let timerLabel = 'Waktu';
    let progressPercent = 0;
    let billing = { rentalFee: 0, totalFee: 0 };

    if (st.status !== 'available') {
      billing = this.calculateBilling(st);

      if (st.mode === 'package') {
        const totalDurationMs = st.durationMinutes * 60 * 1000;
        const remainingMs = Math.max(0, st.endTime - now);
        const elapsedMs = totalDurationMs - remainingMs;
        progressPercent = Math.min(100, Math.max(0, (elapsedMs / totalDurationMs) * 100));

        timerDisplay = this.formatMsToHMS(remainingMs);
        timerLabel = 'Sisa Waktu';

        if (st.status === 'expired') {
          statusClass = 'status-expired';
          statusBadge = '<span class="px-3 py-1 text-xs font-bold rounded-full bg-red-500/30 text-red-300 border border-red-500/50 animate-pulse">⏰ WAKTU HABIS</span>';
        } else if (st.status === 'warning') {
          statusClass = 'status-warning';
          statusBadge = '<span class="px-3 py-1 text-xs font-semibold rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">⚠️ HAMPIR HABIS</span>';
        } else {
          statusClass = 'status-active';
          statusBadge = '<span class="px-3 py-1 text-xs font-semibold rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">🎮 MAIN (PAKET)</span>';
        }
      } else {
        // Loss / Open Play mode
        const elapsedMs = now - st.startTime;
        timerDisplay = this.formatMsToHMS(elapsedMs);
        timerLabel = 'Waktu Berjalan';
        progressPercent = 100;
        statusClass = 'status-active';
        statusBadge = '<span class="px-3 py-1 text-xs font-semibold rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40">♾️ MAIN (SEPUASNYA)</span>';
      }
    }

    const snackCount = st.snacks ? st.snacks.reduce((a, b) => a + b.qty, 0) : 0;

    return `
      <div class="glass-panel station-card rounded-2xl p-5 flex flex-col justify-between relative overflow-hidden ${statusClass}">
        <!-- Top Row: Title & Badge -->
        <div class="flex items-center justify-between mb-4">
          <div class="flex items-center space-x-3">
            <div class="w-10 h-10 rounded-xl bg-indigo-600/30 border border-indigo-500/40 flex items-center justify-center text-indigo-400 font-bold">
              🎮
            </div>
            <div>
              <h3 class="font-bold text-lg text-white leading-tight">${st.name}</h3>
              <p class="text-xs text-gray-400">${st.status === 'available' ? 'Siap digunakan' : st.customerName || 'Pelanggan'} • ${st.sticks} Stick</p>
            </div>
          </div>
          <div>${statusBadge}</div>
        </div>

        <!-- Middle Row: Timer & Progress -->
        <div class="my-3 bg-gray-950/60 rounded-xl p-4 border border-gray-800/80">
          <div class="flex items-center justify-between text-xs text-gray-400 mb-1">
            <span>${timerLabel}</span>
            <span class="font-semibold text-gray-300">${st.status === 'available' ? '-' : (st.mode === 'package' ? st.durationMinutes + ' Menit' : 'Open Play')}</span>
          </div>
          <div class="font-mono font-extrabold text-3xl tracking-wider text-center py-1 ${st.status === 'expired' ? 'text-red-400 animate-pulse' : (st.status === 'warning' ? 'text-amber-400' : 'text-cyan-400')}">
            ${timerDisplay}
          </div>
          
          ${st.status !== 'available' ? `
            <div class="w-full bg-gray-800 rounded-full h-2 mt-2 overflow-hidden">
              <div class="progress-bar-inner h-full ${st.status === 'expired' ? 'bg-red-500' : (st.status === 'warning' ? 'bg-amber-500' : 'bg-cyan-500')}" style="width: ${progressPercent}%"></div>
            </div>
            
            <div class="flex justify-between items-center text-xs mt-3 pt-2 border-t border-gray-800 text-gray-400">
              <span>Estimasi Biaya:</span>
              <span class="font-bold text-emerald-400 font-mono text-sm">${this.formatRupiah(billing.totalFee)}</span>
            </div>
          ` : ''}
        </div>

        <!-- Action Buttons -->
        <div class="mt-2 grid grid-cols-2 gap-2">
          ${st.status === 'available' ? `
            <button onclick="app.openStartModal('${st.id}')" class="col-span-2 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-sm transition-all shadow-lg shadow-indigo-600/30 flex items-center justify-center space-x-2">
              <span>▶ Mulai Rental</span>
            </button>
          ` : `
            <button onclick="app.openAddTimeModal('${st.id}')" class="py-2 px-3 bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-semibold rounded-xl border border-gray-700 flex items-center justify-center space-x-1 transition-all">
              <span>➕ Tambah Jam</span>
            </button>

            <button onclick="app.openSnackModal('${st.id}')" class="py-2 px-3 bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-semibold rounded-xl border border-gray-700 flex items-center justify-center space-x-1 transition-all relative">
              <span>🍿 Snack (${snackCount})</span>
            </button>

            <button onclick="app.openCheckoutModal('${st.id}')" class="col-span-2 mt-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-sm transition-all shadow-lg shadow-emerald-600/30 flex items-center justify-center space-x-2">
              <span>💳 Selesai & Bayar (${this.formatRupiah(billing.totalFee)})</span>
            </button>
          `}
        </div>
      </div>
    `;
  }

  updateHeaderStats() {
    const activeCount = this.stations.filter(s => s.status !== 'available').length;
    const availableCount = this.stations.length - activeCount;

    const todayStr = new Date().toISOString().split('T')[0];
    const todayTrx = this.transactions.filter(t => t.date.startsWith(todayStr));
    const todayIncome = todayTrx.reduce((acc, t) => acc + (t.totalFee || 0), 0);

    const elActive = document.getElementById('statActive');
    const elAvailable = document.getElementById('statAvailable');
    const elTodayIncome = document.getElementById('statTodayIncome');

    if (elActive) elActive.textContent = activeCount;
    if (elAvailable) elAvailable.textContent = availableCount;
    if (elTodayIncome) elTodayIncome.textContent = this.formatRupiah(todayIncome);
  }

  showBannerAlert(msg) {
    const banner = document.getElementById('alertBanner');
    const msgEl = document.getElementById('alertBannerMsg');
    if (banner && msgEl) {
      msgEl.textContent = msg;
      banner.classList.remove('hidden');
    }
  }

  hideBannerAlert() {
    const banner = document.getElementById('alertBanner');
    if (banner) banner.classList.add('hidden');
  }

  // --- MODAL CONTROLLERS ---
  closeAllModals() {
    document.querySelectorAll('.modal-wrapper').forEach(el => el.classList.add('hidden'));
  }

  openStartModal(stationId) {
    const station = this.stations.find(s => s.id === stationId);
    if (!station) return;

    document.getElementById('startStationId').value = stationId;
    document.getElementById('startStationTitle').textContent = `Mulai Rental - ${station.name}`;
    document.getElementById('startCustomerName').value = '';
    document.getElementById('startDuration').value = '60';
    document.getElementById('startMode').value = 'package';
    document.getElementById('startSticks').value = '2';
    this.toggleDurationInput();

    document.getElementById('modalStartSession').classList.remove('hidden');
  }

  toggleDurationInput() {
    const mode = document.getElementById('startMode').value;
    const durationGroup = document.getElementById('durationGroup');
    if (mode === 'loss') {
      durationGroup.classList.add('hidden');
    } else {
      durationGroup.classList.remove('hidden');
    }
  }

  submitStartSession(e) {
    e.preventDefault();
    const stationId = document.getElementById('startStationId').value;
    const mode = document.getElementById('startMode').value;
    const duration = document.getElementById('startDuration').value;
    const customer = document.getElementById('startCustomerName').value;
    const sticks = document.getElementById('startSticks').value;

    this.startSession(stationId, mode, duration, customer, sticks);
    this.closeAllModals();
  }

  openAddTimeModal(stationId) {
    const station = this.stations.find(s => s.id === stationId);
    if (!station) return;

    document.getElementById('addTimeStationId').value = stationId;
    document.getElementById('addTimeStationTitle').textContent = `Tambah Jam - ${station.name}`;
    document.getElementById('modalAddTime').classList.remove('hidden');
  }

  submitAddTime(extraMinutes) {
    const stationId = document.getElementById('addTimeStationId').value;
    this.addTime(stationId, extraMinutes);
    this.closeAllModals();
  }

  openSnackModal(stationId) {
    const station = this.stations.find(s => s.id === stationId);
    if (!station) return;

    document.getElementById('snackStationId').value = stationId;
    document.getElementById('snackStationTitle').textContent = `Pesan Makanan/Minuman - ${station.name}`;
    this.renderSnackModalContent(station);

    document.getElementById('modalSnack').classList.remove('hidden');
  }

  renderSnackModalContent(station) {
    const catalogList = document.getElementById('snackCatalogList');
    const activeList = document.getElementById('stationSnackList');

    if (catalogList) {
      catalogList.innerHTML = this.snacksCatalog.map(snack => `
        <div class="flex items-center justify-between p-3 bg-gray-900/80 rounded-xl border border-gray-800">
          <div>
            <p class="font-semibold text-sm text-white">${snack.name}</p>
            <p class="text-xs text-emerald-400 font-mono">${this.formatRupiah(snack.price)}</p>
          </div>
          <button onclick="app.addSnackToStation('${station.id}', '${snack.id}', 1); app.renderSnackModalContent(app.stations.find(s=>s.id==='${station.id}'))" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-xs transition-all">
            + Tambah
          </button>
        </div>
      `).join('');
    }

    if (activeList) {
      if (!station.snacks || station.snacks.length === 0) {
        activeList.innerHTML = `<p class="text-xs text-gray-500 italic text-center py-4">Belum ada pesanan snack</p>`;
      } else {
        activeList.innerHTML = station.snacks.map(snack => `
          <div class="flex items-center justify-between p-2.5 bg-gray-800/60 rounded-xl">
            <div>
              <p class="text-xs font-semibold text-gray-200">${snack.name}</p>
              <p class="text-[11px] text-gray-400 font-mono">${snack.qty} x ${this.formatRupiah(snack.price)} = ${this.formatRupiah(snack.qty * snack.price)}</p>
            </div>
            <button onclick="app.removeSnackFromStation('${station.id}', '${snack.id}'); app.renderSnackModalContent(app.stations.find(s=>s.id==='${station.id}'))" class="text-red-400 hover:text-red-300 text-xs px-2 py-1 bg-red-500/10 rounded">
              Hapus
            </button>
          </div>
        `).join('');
      }
    }
  }

  openCheckoutModal(stationId) {
    const station = this.stations.find(s => s.id === stationId);
    if (!station) return;

    const billing = this.calculateBilling(station);
    document.getElementById('checkoutStationId').value = stationId;
    document.getElementById('checkoutTitle').textContent = `Kasir & Struk - ${station.name}`;
    document.getElementById('checkoutCustomer').textContent = station.customerName || 'Pelanggan';
    document.getElementById('checkoutDuration').textContent = `${billing.elapsedMinutes} Menit (${billing.formattedElapsed})`;
    document.getElementById('checkoutRentalFee').textContent = this.formatRupiah(billing.rentalFee);
    document.getElementById('checkoutSnackFee').textContent = this.formatRupiah(billing.snackFee);
    document.getElementById('checkoutTotalFee').textContent = this.formatRupiah(billing.totalFee);
    
    const payInput = document.getElementById('checkoutAmountPaid');
    payInput.value = billing.totalFee;
    this.calculateChange();

    document.getElementById('modalCheckout').classList.remove('hidden');
  }

  calculateChange() {
    const totalText = document.getElementById('checkoutTotalFee').textContent;
    const total = parseFloat(totalText.replace(/[^0-9]/g, '')) || 0;
    const paid = parseFloat(document.getElementById('checkoutAmountPaid').value) || 0;
    const change = Math.max(0, paid - total);

    document.getElementById('checkoutChange').textContent = this.formatRupiah(change);
  }

  submitCheckout(e) {
    e.preventDefault();
    const stationId = document.getElementById('checkoutStationId').value;
    const paid = document.getElementById('checkoutAmountPaid').value;

    const trx = this.finishSessionAndCheckout(stationId, paid);
    this.closeAllModals();

    if (trx) {
      this.openReceiptModal(trx);
    }
  }

  openReceiptModal(trx) {
    this.currentReceiptData = trx;
    document.getElementById('rcStoreName').textContent = this.settings.storeName;
    document.getElementById('rcStoreAddress').textContent = this.settings.storeAddress;
    document.getElementById('rcTrxId').textContent = trx.id;
    document.getElementById('rcDate').textContent = this.formatDate(trx.date);
    document.getElementById('rcCustomer').textContent = trx.customerName;
    document.getElementById('rcStation').textContent = trx.stationName;
    document.getElementById('rcDuration').textContent = `${trx.durationMinutes} Menit`;
    document.getElementById('rcRentalFee').textContent = this.formatRupiah(trx.rentalFee);
    document.getElementById('rcSnackFee').textContent = this.formatRupiah(trx.snackFee);
    document.getElementById('rcTotalFee').textContent = this.formatRupiah(trx.totalFee);
    document.getElementById('rcPaid').textContent = this.formatRupiah(trx.amountPaid);
    document.getElementById('rcChange').textContent = this.formatRupiah(trx.change);

    const snackItemsEl = document.getElementById('rcSnackItems');
    if (snackItemsEl) {
      if (trx.snacks && trx.snacks.length > 0) {
        snackItemsEl.innerHTML = trx.snacks.map(s => `
          <div class="flex justify-between text-xs py-0.5 text-gray-700">
            <span>${s.name} (x${s.qty})</span>
            <span>${this.formatRupiah(s.price * s.qty)}</span>
          </div>
        `).join('');
      } else {
        snackItemsEl.innerHTML = '';
      }
    }

    document.getElementById('modalReceipt').classList.remove('hidden');
  }

  printReceipt() {
    window.print();
  }

  // --- SETTINGS & HISTORY ---
  openSettingsModal() {
    document.getElementById('setStoreName').value = this.settings.storeName;
    document.getElementById('setStoreAddress').value = this.settings.storeAddress;
    document.getElementById('setHourlyRate').value = this.settings.hourlyRate;
    document.getElementById('setExtraStickRate').value = this.settings.extraStickRate;
    document.getElementById('setNotifySound').checked = this.settings.notifySound;
    document.getElementById('setNotifyDesktop').checked = this.settings.notifyDesktop;

    document.getElementById('modalSettings').classList.remove('hidden');
  }

  saveSettings(e) {
    e.preventDefault();
    this.settings.storeName = document.getElementById('setStoreName').value;
    this.settings.storeAddress = document.getElementById('setStoreAddress').value;
    this.settings.hourlyRate = parseInt(document.getElementById('setHourlyRate').value) || 10000;
    this.settings.extraStickRate = parseInt(document.getElementById('setExtraStickRate').value) || 2000;
    this.settings.notifySound = document.getElementById('setNotifySound').checked;
    this.settings.notifyDesktop = document.getElementById('setNotifyDesktop').checked;

    if (window.soundEngine) window.soundEngine.enabled = this.settings.notifySound;

    this.saveToStorage();
    this.closeAllModals();
    this.tick();
  }

  openHistoryModal() {
    const tbody = document.getElementById('historyTableBody');
    if (!tbody) return;

    if (this.transactions.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-6 text-gray-500 text-sm">Belum ada riwayat transaksi</td></tr>`;
    } else {
      tbody.innerHTML = this.transactions.map(t => `
        <tr class="border-b border-gray-800/60 hover:bg-gray-800/30 text-xs text-gray-300">
          <td class="py-3 px-4 font-mono">${t.id}</td>
          <td class="py-3 px-4">${this.formatDate(t.date)}</td>
          <td class="py-3 px-4 font-semibold text-white">${t.stationName} (${t.customerName})</td>
          <td class="py-3 px-4 font-mono">${t.durationMinutes} m</td>
          <td class="py-3 px-4 font-mono">${this.formatRupiah(t.rentalFee)}</td>
          <td class="py-3 px-4 font-mono">${this.formatRupiah(t.snackFee)}</td>
          <td class="py-3 px-4 font-mono font-bold text-emerald-400">${this.formatRupiah(t.totalFee)}</td>
        </tr>
      `).join('');
    }

    document.getElementById('modalHistory').classList.remove('hidden');
  }

  exportTransactionsCSV() {
    if (this.transactions.length === 0) {
      alert('Belum ada data transaksi untuk diexport');
      return;
    }

    let csv = 'ID,Tanggal,Unit,Pelanggan,Durasi (Menit),Biaya Rental,Biaya Snack,Total\n';
    this.transactions.forEach(t => {
      csv += `"${t.id}","${t.date}","${t.stationName}","${t.customerName}",${t.durationMinutes},${t.rentalFee},${t.snackFee},${t.totalFee}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan_Rental_PS3_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  }
}

// Initialize Application Instance
window.app = new AppState();
document.addEventListener('DOMContentLoaded', () => {
  window.app.init();
});
