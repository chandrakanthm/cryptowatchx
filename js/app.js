/* ========================================
   Main Application - CryptoWatch Clone
   ======================================== */

const App = (() => {
  let currentView = 'chart';
  let currentSymbol = 'BTCUSDT';
  let currentTf = '1h';
  let currentChartType = 'candle';
  let activeIndicatorConfigs = []; // [{id, params, color}]

  // DOM refs
  const views = {};
  const loading = document.getElementById('loading-overlay');

  async function init() {
    // Cache view elements
    ['chart', 'markets', 'portfolio', 'alerts'].forEach(v => {
      views[v] = document.getElementById(`${v}-view`);
    });

    // Fix layout: wrap chart-container and side-panels in a flex row
    fixChartLayout();

    // Initialize modules
    ChartEngine.init();
    OrderBook.init();
    Markets.init();
    Portfolio.init();
    Alerts.init();

    // Bind navigation
    bindNavigation();
    bindInstrumentBar();
    bindChartControls();
    bindIndicatorsModal();
    bindSettingsModal();
    bindKeyboardShortcuts();
    bindSearchBar();
    bindPairSelector();
    bindTradingPanel();
    bindShortcutsModal();

    // Load initial data
    try {
      await loadChart(currentSymbol, currentTf);
      await Promise.all([
        loadSideData(currentSymbol),
        Markets.load(),
        loadGlobalStats(),
      ]);
    } catch (e) {
      console.error('Init error:', e);
      Utils.toast('Failed to load data. Check your connection.', 'error');
    }

    // Hide loading
    loading.classList.add('hidden');
    setTimeout(() => loading.style.display = 'none', 300);

    // Start WebSocket
    subscribeWS(currentSymbol, currentTf);

    // Periodic refresh
    setInterval(loadGlobalStats, 60000);
  }

  function fixChartLayout() {
    const chartView = document.getElementById('chart-view');
    const instrumentBar = document.getElementById('instrument-bar');
    const chartContainer = document.getElementById('chart-container');
    const sidePanels = document.getElementById('side-panels');

    // Create a flex row wrapper for chart + side panels
    const row = document.createElement('div');
    row.id = 'chart-row';
    row.style.cssText = 'display:flex;flex:1;overflow:hidden;';

    chartView.removeChild(chartContainer);
    chartView.removeChild(sidePanels);
    row.appendChild(chartContainer);
    row.appendChild(sidePanels);
    chartView.appendChild(row);
  }

  // ---- Navigation ----
  function bindNavigation() {
    Utils.$$('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
  }

  function switchView(view) {
    currentView = view;
    Utils.$$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    Object.entries(views).forEach(([k, el]) => el.classList.toggle('active', k === view));

    if (view === 'chart') {
      setTimeout(() => ChartEngine.resize(), 50);
    } else if (view === 'markets') {
      Markets.load();
    } else if (view === 'portfolio') {
      Portfolio.render();
    }
  }

  // ---- Chart Loading ----
  async function loadChart(symbol, tf) {
    const klines = await DataService.getKlines(symbol, Utils.tfToBinance(tf), 500);
    ChartEngine.setData(klines);
    ChartEngine.renderSubIndicators();
    updateInstrumentPrice(klines[klines.length - 1]);
  }

  async function loadSideData(symbol) {
    await Promise.all([
      OrderBook.load(symbol),
      RecentTrades.load(symbol),
    ]);
  }

  async function loadGlobalStats() {
    try {
      const btcTicker = await DataService.get24hrTicker('BTCUSDT');
      const ethTicker = await DataService.get24hrTicker('ETHUSDT');

      // BTC dominance (approximate)
      const btcPrice = parseFloat(btcTicker.lastPrice);
      const btcVol = parseFloat(btcTicker.quoteVolume);
      document.querySelector('#btc-dom .val').textContent = '~54%';
      document.querySelector('#total-mcap .val').textContent = Utils.formatMcap(btcPrice * 19600000);
      document.querySelector('#total-vol .val').textContent = '$' + Utils.formatVolume(btcVol * 5);
    } catch { /* ignore */ }
  }

  // ---- WebSocket ----
  function subscribeWS(symbol, tf) {
    DataService.subscribeChart(symbol, tf);

    DataService.on('kline', (candle) => {
      ChartEngine.updateLastCandle(candle);
      updateInstrumentPrice(candle);
    });

    DataService.on('depth', (data) => {
      OrderBook.update(data);
    });

    DataService.on('trade', (trade) => {
      RecentTrades.addTrade(trade);
      Alerts.checkPrice(currentSymbol, trade.price);
    });

    DataService.on('ticker', (ticker) => {
      if (ticker.symbol === currentSymbol) {
        updateTickerStats(ticker);
      }
      Markets.updateTicker(ticker);
    });

    DataService.on('ws:reconnecting', (attempt) => {
      Utils.toast(`Reconnecting... (${attempt})`, 'info', 2000);
    });

    DataService.on('ws:disconnected', () => {
      Utils.toast('Connection lost. Please refresh.', 'error', 10000);
    });
  }

  function updateInstrumentPrice(candle) {
    const priceEl = document.getElementById('current-price');
    const changeEl = document.getElementById('price-change');

    if (priceEl) priceEl.textContent = Utils.formatPrice(candle.close);

    // Fill trade price input
    const tradePrice = document.getElementById('trade-price');
    if (tradePrice && !tradePrice.value) tradePrice.value = candle.close;
  }

  function updateTickerStats(ticker) {
    const changeEl = document.getElementById('price-change');
    if (changeEl) {
      changeEl.textContent = Utils.formatPct(ticker.change);
      changeEl.className = `change ${ticker.change >= 0 ? 'up' : 'down'}`;
    }

    const highEl = document.getElementById('high-24h');
    const lowEl = document.getElementById('low-24h');
    const volEl = document.getElementById('vol-24h');
    const openEl = document.getElementById('open-price');

    if (highEl) highEl.textContent = Utils.formatPrice(ticker.high);
    if (lowEl) lowEl.textContent = Utils.formatPrice(ticker.low);
    if (volEl) volEl.textContent = Utils.formatVolume(ticker.volume);
    if (openEl) openEl.textContent = Utils.formatPrice(ticker.price / (1 + ticker.change / 100));
  }

  // ---- Instrument Bar ----
  function bindInstrumentBar() {
    // Timeframe buttons
    Utils.$$('.tf-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        Utils.$$('.tf-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTf = btn.dataset.tf;
        switchTimeframe(currentTf);
      });
    });

    // Chart type buttons
    Utils.$$('.ct-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        Utils.$$('.ct-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentChartType = btn.dataset.type;
        ChartEngine.setChartType(currentChartType);
      });
    });
  }

  async function switchTimeframe(tf) {
    try {
      await loadChart(currentSymbol, tf);
      DataService.subscribeChart(currentSymbol, tf);
    } catch (e) {
      Utils.toast('Failed to load chart data', 'error');
    }
  }

  // ---- Chart Controls ----
  function bindChartControls() {
    const crosshairBtn = document.getElementById('crosshair-btn');
    if (crosshairBtn) {
      crosshairBtn.addEventListener('click', () => {
        ChartEngine.toggleCrosshair();
        crosshairBtn.classList.toggle('active');
      });
    }
  }

  // ---- Indicators Modal ----
  function bindIndicatorsModal() {
    const btn = document.getElementById('indicators-btn');
    const modal = document.getElementById('indicators-modal');
    const closeBtn = document.getElementById('indicators-close');
    const searchInput = document.getElementById('indicator-search-input');
    const listEl = document.getElementById('indicator-list');

    if (btn) btn.addEventListener('click', () => {
      modal.classList.remove('hidden');
      renderIndicatorList('');
    });

    if (closeBtn) closeBtn.addEventListener('click', () => modal.classList.add('hidden'));

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        renderIndicatorList(e.target.value.toLowerCase());
      });
    }

    function renderIndicatorList(filter) {
      const items = Indicators.registry.filter(ind =>
        !filter || ind.name.toLowerCase().includes(filter) || ind.desc.toLowerCase().includes(filter)
      );

      listEl.innerHTML = '';
      items.forEach(ind => {
        const isActive = activeIndicatorConfigs.some(a => a.id === ind.id);
        const item = document.createElement('div');
        item.className = `indicator-item${isActive ? ' active' : ''}`;

        item.innerHTML = `
          <div>
            <div class="ind-name">${ind.name}</div>
            <div class="ind-desc">${ind.desc}</div>
          </div>
          <div class="ind-toggle"></div>
        `;

        item.addEventListener('click', () => {
          toggleIndicator(ind.id);
          renderIndicatorList(filter);
        });

        listEl.appendChild(item);
      });
    }
  }

  function toggleIndicator(id) {
    const idx = activeIndicatorConfigs.findIndex(a => a.id === id);
    if (idx >= 0) {
      activeIndicatorConfigs.splice(idx, 1);
    } else {
      const reg = Indicators.registry.find(r => r.id === id);
      activeIndicatorConfigs.push({
        id,
        params: reg.params.map(p => p.default),
        color: reg.color,
      });
    }
    ChartEngine.setIndicators(activeIndicatorConfigs);
    ChartEngine.renderSubIndicators();
  }

  // ---- Pair Selector ----
  function bindPairSelector() {
    const btn = document.getElementById('pair-selector');
    const dropdown = document.getElementById('pair-dropdown');
    const searchInput = document.getElementById('pair-search');
    const listEl = document.getElementById('pair-list');

    if (!btn) return;

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdown.classList.toggle('hidden');
      if (!dropdown.classList.contains('hidden')) {
        const rect = btn.getBoundingClientRect();
        dropdown.style.top = rect.bottom + 4 + 'px';
        dropdown.style.left = rect.left + 'px';
        searchInput.focus();
        renderPairList('');
      }
    });

    document.addEventListener('click', () => dropdown.classList.add('hidden'));
    dropdown.addEventListener('click', (e) => e.stopPropagation());

    searchInput.addEventListener('input', (e) => {
      renderPairList(e.target.value.toLowerCase());
    });

    function renderPairList(filter) {
      const pairs = Markets.getPairs();
      const filtered = pairs.filter(p =>
        !filter || p.symbol.toLowerCase().includes(filter)
      ).slice(0, 50);

      listEl.innerHTML = '';
      filtered.forEach(p => {
        const item = document.createElement('div');
        item.className = 'pair-list-item';
        item.innerHTML = `<span class="pair">${p.symbol}</span><span class="pair-price">${Utils.formatPrice(p.price)}</span>`;
        item.addEventListener('click', () => {
          switchToChart(p.symbol);
          dropdown.classList.add('hidden');
        });
        listEl.appendChild(item);
      });
    }
  }

  async function switchToChart(symbol) {
    currentSymbol = symbol;

    // Update UI
    const pairName = document.querySelector('.pair-name');
    if (pairName) {
      const base = symbol.replace(/(USDT|BUSD|BTC|ETH|BNB)$/, '');
      const quote = symbol.slice(base.length);
      pairName.textContent = `${base}/${quote}`;
    }

    switchView('chart');

    try {
      DataService.disconnect();
      await loadChart(symbol, currentTf);
      await loadSideData(symbol);
      subscribeWS(symbol, currentTf);
    } catch (e) {
      Utils.toast('Failed to load ' + symbol, 'error');
    }
  }

  // ---- Search Bar ----
  function bindSearchBar() {
    const input = document.getElementById('search-input');
    if (!input) return;

    input.addEventListener('input', Utils.debounce((e) => {
      const val = e.target.value.toUpperCase().trim();
      if (val.length >= 2) {
        const pairs = Markets.getPairs().filter(p => p.symbol.includes(val));
        if (pairs.length > 0) {
          // Show quick dropdown
          const dropdown = document.getElementById('pair-dropdown');
          const listEl = document.getElementById('pair-list');
          dropdown.classList.remove('hidden');
          const rect = input.getBoundingClientRect();
          dropdown.style.top = rect.bottom + 4 + 'px';
          dropdown.style.left = rect.left + 'px';

          listEl.innerHTML = '';
          pairs.slice(0, 20).forEach(p => {
            const item = document.createElement('div');
            item.className = 'pair-list-item';
            item.innerHTML = `<span class="pair">${p.symbol}</span><span class="pair-price">${Utils.formatPrice(p.price)}</span>`;
            item.addEventListener('click', () => {
              switchToChart(p.symbol);
              dropdown.classList.add('hidden');
              input.value = '';
              input.blur();
            });
            listEl.appendChild(item);
          });
        }
      }
    }, 300));

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        input.blur();
        document.getElementById('pair-dropdown').classList.add('hidden');
      } else if (e.key === 'Enter') {
        const val = input.value.toUpperCase().trim();
        if (val) {
          switchToChart(val);
          input.value = '';
          input.blur();
        }
      }
    });
  }

  // ---- Trading Panel ----
  function bindTradingPanel() {
    // Side panel tabs
    Utils.$$('.sp-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        Utils.$$('.sp-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        Utils.$$('.side-panel').forEach(p => p.classList.remove('active'));
        document.getElementById(`${tab.dataset.panel}-panel`).classList.add('active');
      });
    });

    // Buy/Sell tabs
    Utils.$$('.trade-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        Utils.$$('.trade-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const submitBtn = document.getElementById('trade-submit');
        const side = tab.dataset.side;
        submitBtn.className = `trade-submit-btn ${side}`;
        const base = currentSymbol.replace(/(USDT|BUSD|BTC|ETH|BNB)$/, '');
        submitBtn.textContent = `${side === 'buy' ? 'Buy' : 'Sell'} ${base}`;
      });
    });

    // Order type tabs
    Utils.$$('.order-type-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        Utils.$$('.order-type-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    // Percentage buttons
    Utils.$$('.trade-pct-btns button').forEach(btn => {
      btn.addEventListener('click', () => {
        // Simulate setting amount based on percentage
        Utils.toast(`Set ${btn.dataset.pct}% of balance`, 'info', 1500);
      });
    });

    // Trade amount/price calculation
    const priceInput = document.getElementById('trade-price');
    const amountInput = document.getElementById('trade-amount');
    const totalInput = document.getElementById('trade-total');

    function calcTotal() {
      const price = parseFloat(priceInput.value) || 0;
      const amount = parseFloat(amountInput.value) || 0;
      totalInput.value = (price * amount).toFixed(2);
    }

    if (priceInput) priceInput.addEventListener('input', calcTotal);
    if (amountInput) amountInput.addEventListener('input', calcTotal);
    if (totalInput) totalInput.addEventListener('input', () => {
      const price = parseFloat(priceInput.value) || 0;
      const total = parseFloat(totalInput.value) || 0;
      if (price > 0) amountInput.value = (total / price).toFixed(6);
    });

    // Submit button
    const submitBtn = document.getElementById('trade-submit');
    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        Utils.toast('Trading is simulated - connect your exchange API to trade', 'info', 4000);
      });
    }
  }

  // ---- Settings Modal ----
  function bindSettingsModal() {
    const btn = document.getElementById('settings-btn');
    const modal = document.getElementById('settings-modal');
    const closeBtn = document.getElementById('settings-close');

    if (btn) btn.addEventListener('click', () => modal.classList.remove('hidden'));
    if (closeBtn) closeBtn.addEventListener('click', () => modal.classList.add('hidden'));

    // Theme
    const themeSelect = document.getElementById('theme-select');
    if (themeSelect) {
      themeSelect.addEventListener('change', (e) => {
        const theme = e.target.value;
        document.body.dataset.theme = theme;
        Utils.store.set('theme', theme);
      });
      const savedTheme = Utils.store.get('theme', 'dark');
      themeSelect.value = savedTheme;
      document.body.dataset.theme = savedTheme;
    }
  }

  // ---- Keyboard Shortcuts ----
  function bindKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      // Ignore if typing in input
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;

      switch (e.key) {
        case '/':
          e.preventDefault();
          document.getElementById('search-input').focus();
          break;
        case 'f':
        case 'F':
          toggleFullscreen();
          break;
        case ',':
          document.getElementById('settings-modal').classList.toggle('hidden');
          break;
        case 'i':
        case 'I':
          document.getElementById('indicators-modal').classList.toggle('hidden');
          break;
        case '?':
          document.getElementById('shortcuts-modal').classList.toggle('hidden');
          break;
        case 'Escape':
          Utils.$$('.modal').forEach(m => m.classList.add('hidden'));
          document.getElementById('pair-dropdown').classList.add('hidden');
          break;
        case '1': selectTimeframe('1m'); break;
        case '2': selectTimeframe('5m'); break;
        case '3': selectTimeframe('15m'); break;
        case '4': selectTimeframe('1h'); break;
        case '5': selectTimeframe('4h'); break;
        case '6': selectTimeframe('1d'); break;
        case '7': selectTimeframe('1w'); break;
        case '+':
        case '=':
          ChartEngine.zoom(-1);
          break;
        case '-':
          ChartEngine.zoom(1);
          break;
        case 'ArrowLeft':
          ChartEngine.panLeft();
          break;
        case 'ArrowRight':
          ChartEngine.panRight();
          break;
        case 'Home':
          ChartEngine.resetView();
          break;
      }
    });
  }

  function selectTimeframe(tf) {
    Utils.$$('.tf-btn').forEach(b => b.classList.toggle('active', b.dataset.tf === tf));
    currentTf = tf;
    switchTimeframe(tf);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  // ---- Shortcuts Modal ----
  function bindShortcutsModal() {
    const closeBtn = document.getElementById('shortcuts-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        document.getElementById('shortcuts-modal').classList.add('hidden');
      });
    }
  }

  // ---- Close modals on backdrop click ----
  Utils.$$('.modal').forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  });

  return {
    init,
    switchToChart,
    switchView,
    get currentSymbol() { return currentSymbol; },
    get currentTf() { return currentTf; },
  };
})();

// ---- Start Application ----
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
