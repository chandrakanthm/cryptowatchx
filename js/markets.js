/* ========================================
   Markets Overview Module
   ======================================== */

const Markets = (() => {
  let allTickers = [];
  let filtered = [];
  let sortField = 'volume';
  let sortDir = 'desc';
  let filterText = '';
  let filterExchange = 'all';
  let filterQuote = 'USDT';
  let starred = new Set(Utils.store.get('starred', []));

  // Popular pairs to show
  const popularPairs = [
    'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT',
    'ADAUSDT', 'DOGEUSDT', 'DOTUSDT', 'AVAXUSDT', 'MATICUSDT',
    'LINKUSDT', 'LTCUSDT', 'UNIUSDT', 'ATOMUSDT', 'ETCUSDT',
    'XLMUSDT', 'NEARUSDT', 'APTUSDT', 'ARBUSDT', 'OPUSDT',
    'BTCBUSD', 'ETHBUSD', 'ETHBTC', 'BNBBTC', 'SOLBTC',
    'XRPBTC', 'ADABTC', 'DOTBTC', 'LINKBTC', 'LTCBTC',
    'ETHBNB', 'BTCETH',
  ];

  function init() {
    // Filter input
    const filterInput = document.getElementById('market-filter-input');
    if (filterInput) {
      filterInput.addEventListener('input', Utils.debounce((e) => {
        filterText = e.target.value.toLowerCase();
        applyFilters();
      }, 200));
    }

    // Exchange filter
    Utils.$$('.exch-filter').forEach(btn => {
      btn.addEventListener('click', () => {
        Utils.$$('.exch-filter').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        filterExchange = btn.dataset.exchange;
        applyFilters();
      });
    });

    // Quote filter
    Utils.$$('.quote-filter').forEach(btn => {
      btn.addEventListener('click', () => {
        Utils.$$('.quote-filter').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        filterQuote = btn.dataset.quote;
        applyFilters();
      });
    });

    // Sort
    Utils.$$('#markets-table th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const field = th.dataset.sort;
        if (sortField === field) {
          sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          sortField = field;
          sortDir = 'desc';
        }
        Utils.$$('#markets-table th').forEach(t => t.classList.remove('sorted-asc', 'sorted-desc'));
        th.classList.add(sortDir === 'asc' ? 'sorted-asc' : 'sorted-desc');
        applyFilters();
      });
    });
  }

  async function load() {
    try {
      const tickers = await DataService.getAllTickers();
      allTickers = tickers
        .filter(t => popularPairs.includes(t.symbol) || parseFloat(t.quoteVolume) > 10000000)
        .map(t => ({
          symbol: t.symbol,
          price: parseFloat(t.lastPrice),
          change: parseFloat(t.priceChangePercent),
          high: parseFloat(t.highPrice),
          low: parseFloat(t.lowPrice),
          volume: parseFloat(t.quoteVolume),
          exchange: 'Binance',
        }));

      applyFilters();
    } catch (e) {
      console.error('Markets load error:', e);
    }
  }

  function updateTicker(ticker) {
    const idx = allTickers.findIndex(t => t.symbol === ticker.symbol);
    if (idx >= 0) {
      allTickers[idx].price = ticker.price;
      allTickers[idx].change = ticker.change;
      allTickers[idx].high = ticker.high;
      allTickers[idx].low = ticker.low;
      allTickers[idx].volume = ticker.quoteVolume;
    }
  }

  function applyFilters() {
    filtered = allTickers.filter(t => {
      if (filterText && !t.symbol.toLowerCase().includes(filterText)) return false;
      if (filterQuote === 'USDT' && !t.symbol.endsWith('USDT')) return false;
      if (filterQuote === 'BTC' && !t.symbol.endsWith('BTC')) return false;
      if (filterQuote === 'ETH' && !t.symbol.endsWith('ETH')) return false;
      return true;
    });

    // Sort
    filtered.sort((a, b) => {
      let av, bv;
      switch (sortField) {
        case 'star': av = starred.has(a.symbol) ? 1 : 0; bv = starred.has(b.symbol) ? 1 : 0; break;
        case 'pair': av = a.symbol; bv = b.symbol; break;
        case 'price': av = a.price; bv = b.price; break;
        case 'change': av = a.change; bv = b.change; break;
        case 'high': av = a.high; bv = b.high; break;
        case 'low': av = a.low; bv = b.low; break;
        case 'volume': av = a.volume; bv = b.volume; break;
        default: av = a.volume; bv = b.volume;
      }
      if (typeof av === 'string') {
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      return sortDir === 'asc' ? av - bv : bv - av;
    });

    renderTable();
  }

  function renderTable() {
    const tbody = document.getElementById('markets-tbody');
    if (!tbody) return;

    const frag = document.createDocumentFragment();
    filtered.forEach(t => {
      const tr = document.createElement('tr');

      // Star
      const starTd = document.createElement('td');
      starTd.className = `star-cell${starred.has(t.symbol) ? ' starred' : ''}`;
      starTd.textContent = starred.has(t.symbol) ? '\u2605' : '\u2606';
      starTd.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleStar(t.symbol);
      });
      tr.appendChild(starTd);

      // Pair
      const pairTd = document.createElement('td');
      pairTd.className = 'pair-cell';
      const base = t.symbol.replace(/(USDT|BUSD|BTC|ETH|BNB)$/, '');
      const quote = t.symbol.slice(base.length);
      pairTd.innerHTML = `${base}/<span style="color:var(--text-muted)">${quote}</span>
        <span class="exchange-tag">${t.exchange}</span>`;
      tr.appendChild(pairTd);

      // Price
      const priceTd = document.createElement('td');
      priceTd.textContent = Utils.formatPrice(t.price);
      tr.appendChild(priceTd);

      // Change
      const changeTd = document.createElement('td');
      changeTd.className = t.change >= 0 ? 'change-positive' : 'change-negative';
      changeTd.textContent = Utils.formatPct(t.change);
      tr.appendChild(changeTd);

      // High
      const highTd = document.createElement('td');
      highTd.textContent = Utils.formatPrice(t.high);
      tr.appendChild(highTd);

      // Low
      const lowTd = document.createElement('td');
      lowTd.textContent = Utils.formatPrice(t.low);
      tr.appendChild(lowTd);

      // Volume
      const volTd = document.createElement('td');
      volTd.textContent = '$' + Utils.formatVolume(t.volume);
      tr.appendChild(volTd);

      // Mini chart
      const chartTd = document.createElement('td');
      const miniDiv = document.createElement('div');
      miniDiv.className = 'mini-chart';
      const miniCanvas = document.createElement('canvas');
      miniDiv.appendChild(miniCanvas);
      chartTd.appendChild(miniDiv);
      tr.appendChild(chartTd);

      // Click to navigate
      tr.addEventListener('click', () => {
        if (window.App) App.switchToChart(t.symbol);
      });

      frag.appendChild(tr);
    });

    tbody.innerHTML = '';
    tbody.appendChild(frag);

    // Draw mini sparklines after DOM is ready
    requestAnimationFrame(() => {
      document.querySelectorAll('.mini-chart canvas').forEach((canvas, idx) => {
        if (idx < filtered.length) {
          drawSparkline(canvas, filtered[idx]);
        }
      });
    });
  }

  function drawSparkline(canvas, ticker) {
    const w = 80, h = 32;
    const c = Utils.setupCanvas(canvas, w, h);

    // Simple synthetic sparkline based on price/change
    const points = 20;
    const data = [];
    const base = ticker.price / (1 + ticker.change / 100);
    for (let i = 0; i < points; i++) {
      const t = i / (points - 1);
      const noise = (Math.sin(i * 1.5 + ticker.price) * 0.3 + Math.sin(i * 0.7) * 0.2);
      data.push(Utils.lerp(base, ticker.price, t) * (1 + noise * 0.01));
    }

    const minV = Math.min(...data);
    const maxV = Math.max(...data);
    const range = maxV - minV || 1;

    c.strokeStyle = ticker.change >= 0 ? '#26a69a' : '#ef5350';
    c.lineWidth = 1.5;
    c.beginPath();
    data.forEach((v, i) => {
      const x = (i / (points - 1)) * w;
      const y = h - ((v - minV) / range) * (h - 4) - 2;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    });
    c.stroke();
  }

  function toggleStar(symbol) {
    if (starred.has(symbol)) starred.delete(symbol);
    else starred.add(symbol);
    Utils.store.set('starred', [...starred]);
    applyFilters();
  }

  function getPairs() {
    return allTickers.map(t => ({
      symbol: t.symbol,
      price: t.price,
    }));
  }

  return { init, load, updateTicker, getPairs };
})();
