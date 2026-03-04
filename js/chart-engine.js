/* ========================================
   Canvas-based Chart Engine
   High-performance candlestick/line/area
   ======================================== */

const ChartEngine = (() => {
  // State
  let canvas, ctx, overlayCanvas, overlayCtx;
  let volumeCanvas, volumeCtx;
  let priceScaleCanvas, priceScaleCtx;
  let timeScaleCanvas, timeScaleCtx;
  let container, mainPanel, volumePanel;

  let candles = [];
  let chartType = 'candle'; // candle, line, area
  let activeIndicators = []; // [{id, params, data, color}]

  // Viewport
  let viewStart = 0; // index of first visible candle
  let viewEnd = 0;   // index of last visible candle
  let candleWidth = 8;
  let candleSpacing = 3;
  let offsetX = 0; // pixel offset for smooth panning
  let minCandleWidth = 2;
  let maxCandleWidth = 40;

  // Interaction state
  let isDragging = false;
  let dragStartX = 0;
  let dragStartOffset = 0;
  let mouseX = -1, mouseY = -1;
  let showCrosshair = true;

  // Dimensions
  let W = 0, H = 0, VH = 100; // main chart width, height; volume height
  let PSW = 80; // price scale width
  let TSH = 28; // time scale height

  // Colors
  const colors = {
    bg: '#0a0e17',
    grid: '#151e2d',
    gridStrong: '#1a2636',
    greenBody: '#26a69a',
    greenWick: '#26a69a',
    redBody: '#ef5350',
    redWick: '#ef5350',
    greenVol: 'rgba(38, 166, 154, 0.4)',
    redVol: 'rgba(239, 83, 80, 0.4)',
    crosshair: '#485c7a',
    crosshairLabel: '#1e3350',
    text: '#5b6178',
    textBright: '#8a92a6',
    line: '#2196F3',
    areaFill: 'rgba(33, 150, 243, 0.08)',
    areaLine: '#2196F3',
  };

  const emitter = Utils.createEmitter();

  function init() {
    canvas = document.getElementById('main-chart');
    overlayCanvas = document.getElementById('chart-overlay');
    volumeCanvas = document.getElementById('volume-chart');
    priceScaleCanvas = document.getElementById('price-scale-canvas');
    timeScaleCanvas = document.getElementById('time-scale-canvas');
    container = document.getElementById('chart-container');
    mainPanel = document.getElementById('main-chart-panel');
    volumePanel = document.getElementById('volume-panel');

    resize();
    bindEvents();
  }

  function resize() {
    if (!container) return;
    const rect = mainPanel.getBoundingClientRect();
    W = Math.floor(rect.width);
    H = Math.floor(rect.height);

    ctx = Utils.setupCanvas(canvas, W, H);
    overlayCtx = Utils.setupCanvas(overlayCanvas, W, H);

    const vRect = volumePanel.getBoundingClientRect();
    VH = Math.floor(vRect.height);
    volumeCtx = Utils.setupCanvas(volumeCanvas, W, VH);

    const psRect = document.getElementById('price-scale').getBoundingClientRect();
    priceScaleCtx = Utils.setupCanvas(priceScaleCanvas, Math.floor(psRect.width), Math.floor(psRect.height));
    PSW = Math.floor(psRect.width);

    const tsRect = document.getElementById('time-scale').getBoundingClientRect();
    timeScaleCtx = Utils.setupCanvas(timeScaleCanvas, Math.floor(tsRect.width), Math.floor(tsRect.height));
    TSH = Math.floor(tsRect.height);

    if (candles.length > 0) {
      fitView();
      render();
    }
  }

  function setData(data) {
    candles = data;
    fitView();
    recalcIndicators();
    render();
  }

  function updateLastCandle(candle) {
    if (candles.length === 0) return;
    const last = candles[candles.length - 1];
    if (candle.time === last.time) {
      // Update existing
      last.open = candle.open;
      last.high = candle.high;
      last.low = candle.low;
      last.close = candle.close;
      last.volume = candle.volume;
    } else if (candle.time > last.time) {
      // New candle
      candles.push(candle);
      // Auto-scroll if at end
      if (viewEnd >= candles.length - 3) {
        viewEnd = candles.length - 1;
        viewStart = Math.max(0, viewEnd - visibleCandles() + 1);
      }
    }
    recalcIndicators();
    render();
  }

  function visibleCandles() {
    return Math.floor(W / (candleWidth + candleSpacing));
  }

  function fitView() {
    const vc = visibleCandles();
    viewEnd = candles.length - 1;
    viewStart = Math.max(0, viewEnd - vc + 1);
    offsetX = 0;
  }

  function setChartType(type) {
    chartType = type;
    render();
  }

  function setIndicators(indicators) {
    activeIndicators = indicators;
    recalcIndicators();
    render();
  }

  function recalcIndicators() {
    if (candles.length === 0) return;
    activeIndicators.forEach(ind => {
      const result = Indicators.calculate(ind.id, candles, ind.params);
      ind.data = result;
    });
  }

  // ---- Price range helpers ----
  function getVisibleRange() {
    let minP = Infinity, maxP = -Infinity;
    let maxVol = 0;
    const start = Math.max(0, viewStart);
    const end = Math.min(candles.length - 1, viewEnd);

    for (let i = start; i <= end; i++) {
      const c = candles[i];
      if (c.low < minP) minP = c.low;
      if (c.high > maxP) maxP = c.high;
      if (c.volume > maxVol) maxVol = c.volume;
    }

    // Include overlay indicators in price range
    activeIndicators.forEach(ind => {
      if (!ind.data) return;
      if (ind.data.type === 'line' || ind.data.type === 'bands') {
        for (let i = start; i <= end; i++) {
          if (ind.data.type === 'line') {
            const v = ind.data.values[i];
            if (v !== null) {
              if (v < minP) minP = v;
              if (v > maxP) maxP = v;
            }
          } else if (ind.data.type === 'bands') {
            const u = ind.data.upper[i], l = ind.data.lower[i];
            if (u !== null && u > maxP) maxP = u;
            if (l !== null && l < minP) minP = l;
          }
        }
      }
    });

    const padding = (maxP - minP) * 0.05;
    return { minP: minP - padding, maxP: maxP + padding, maxVol };
  }

  function priceToY(price, minP, maxP) {
    return H - ((price - minP) / (maxP - minP)) * H;
  }

  function yToPrice(y, minP, maxP) {
    return minP + ((H - y) / H) * (maxP - minP);
  }

  function indexToX(i) {
    return (i - viewStart) * (candleWidth + candleSpacing) + candleSpacing + offsetX;
  }

  function xToIndex(x) {
    return Math.round((x - candleSpacing - offsetX) / (candleWidth + candleSpacing) + viewStart);
  }

  // ---- Rendering ----
  function render() {
    if (candles.length === 0 || !ctx) return;

    const { minP, maxP, maxVol } = getVisibleRange();

    renderMainChart(minP, maxP);
    renderVolume(maxVol);
    renderPriceScale(minP, maxP);
    renderTimeScale();
    renderOverlay(minP, maxP);
  }

  function renderMainChart(minP, maxP) {
    ctx.clearRect(0, 0, W, H);

    // Background
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, W, H);

    // Grid lines
    drawGrid(ctx, W, H, minP, maxP);

    const start = Math.max(0, viewStart);
    const end = Math.min(candles.length - 1, viewEnd);

    if (chartType === 'candle') {
      renderCandles(ctx, start, end, minP, maxP);
    } else if (chartType === 'line') {
      renderLine(ctx, start, end, minP, maxP);
    } else if (chartType === 'area') {
      renderArea(ctx, start, end, minP, maxP);
    }

    // Overlay indicators
    renderOverlayIndicators(ctx, start, end, minP, maxP);
  }

  function drawGrid(c, w, h, minP, maxP) {
    c.strokeStyle = colors.grid;
    c.lineWidth = 1;

    // Horizontal grid lines
    const priceStep = niceStep(maxP - minP, 6);
    const startPrice = Math.ceil(minP / priceStep) * priceStep;
    for (let p = startPrice; p <= maxP; p += priceStep) {
      const y = Math.round(priceToY(p, minP, maxP)) + 0.5;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
    }
  }

  function niceStep(range, targetLines) {
    const rough = range / targetLines;
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const frac = rough / pow;
    let nice;
    if (frac <= 1) nice = 1;
    else if (frac <= 2) nice = 2;
    else if (frac <= 5) nice = 5;
    else nice = 10;
    return nice * pow;
  }

  function renderCandles(c, start, end, minP, maxP) {
    for (let i = start; i <= end; i++) {
      const candle = candles[i];
      const x = indexToX(i);
      const halfW = candleWidth / 2;

      const isGreen = candle.close >= candle.open;
      const bodyTop = priceToY(isGreen ? candle.close : candle.open, minP, maxP);
      const bodyBot = priceToY(isGreen ? candle.open : candle.close, minP, maxP);
      const wickTop = priceToY(candle.high, minP, maxP);
      const wickBot = priceToY(candle.low, minP, maxP);

      // Wick
      c.strokeStyle = isGreen ? colors.greenWick : colors.redWick;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x + halfW, wickTop);
      c.lineTo(x + halfW, wickBot);
      c.stroke();

      // Body
      c.fillStyle = isGreen ? colors.greenBody : colors.redBody;
      const bodyH = Math.max(1, bodyBot - bodyTop);
      c.fillRect(x, bodyTop, candleWidth, bodyH);
    }
  }

  function renderLine(c, start, end, minP, maxP) {
    c.strokeStyle = colors.line;
    c.lineWidth = 2;
    c.beginPath();
    let first = true;
    for (let i = start; i <= end; i++) {
      const x = indexToX(i) + candleWidth / 2;
      const y = priceToY(candles[i].close, minP, maxP);
      if (first) { c.moveTo(x, y); first = false; }
      else c.lineTo(x, y);
    }
    c.stroke();
  }

  function renderArea(c, start, end, minP, maxP) {
    // Fill
    c.beginPath();
    let firstX = 0;
    let first = true;
    for (let i = start; i <= end; i++) {
      const x = indexToX(i) + candleWidth / 2;
      const y = priceToY(candles[i].close, minP, maxP);
      if (first) { c.moveTo(x, y); firstX = x; first = false; }
      else c.lineTo(x, y);
    }
    const lastX = indexToX(end) + candleWidth / 2;
    c.lineTo(lastX, H);
    c.lineTo(firstX, H);
    c.closePath();

    const gradient = c.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, 'rgba(33, 150, 243, 0.15)');
    gradient.addColorStop(1, 'rgba(33, 150, 243, 0.0)');
    c.fillStyle = gradient;
    c.fill();

    // Line on top
    renderLine(c, start, end, minP, maxP);
  }

  function renderOverlayIndicators(c, start, end, minP, maxP) {
    activeIndicators.forEach(ind => {
      if (!ind.data) return;
      const reg = Indicators.registry.find(r => r.id === ind.id);
      if (!reg || !reg.overlay) return;

      c.lineWidth = 1.5;

      if (ind.data.type === 'line') {
        c.strokeStyle = ind.color || reg.color;
        c.beginPath();
        let first = true;
        for (let i = start; i <= end; i++) {
          const v = ind.data.values[i];
          if (v === null) { first = true; continue; }
          const x = indexToX(i) + candleWidth / 2;
          const y = priceToY(v, minP, maxP);
          if (first) { c.moveTo(x, y); first = false; }
          else c.lineTo(x, y);
        }
        c.stroke();
      } else if (ind.data.type === 'bands') {
        // Upper
        c.strokeStyle = ind.color || reg.color;
        c.setLineDash([4, 3]);
        c.beginPath();
        let first = true;
        for (let i = start; i <= end; i++) {
          const v = ind.data.upper[i];
          if (v === null) { first = true; continue; }
          const x = indexToX(i) + candleWidth / 2;
          const y = priceToY(v, minP, maxP);
          if (first) { c.moveTo(x, y); first = false; }
          else c.lineTo(x, y);
        }
        c.stroke();

        // Lower
        c.beginPath();
        first = true;
        for (let i = start; i <= end; i++) {
          const v = ind.data.lower[i];
          if (v === null) { first = true; continue; }
          const x = indexToX(i) + candleWidth / 2;
          const y = priceToY(v, minP, maxP);
          if (first) { c.moveTo(x, y); first = false; }
          else c.lineTo(x, y);
        }
        c.stroke();
        c.setLineDash([]);

        // Middle (SMA)
        c.strokeStyle = ind.color || reg.color;
        c.beginPath();
        first = true;
        for (let i = start; i <= end; i++) {
          const v = ind.data.middle[i];
          if (v === null) { first = true; continue; }
          const x = indexToX(i) + candleWidth / 2;
          const y = priceToY(v, minP, maxP);
          if (first) { c.moveTo(x, y); first = false; }
          else c.lineTo(x, y);
        }
        c.stroke();

        // Fill between bands
        c.fillStyle = (ind.color || reg.color).replace(')', ', 0.05)').replace('rgb', 'rgba');
        c.beginPath();
        for (let i = start; i <= end; i++) {
          if (ind.data.upper[i] === null) continue;
          const x = indexToX(i) + candleWidth / 2;
          c.lineTo(x, priceToY(ind.data.upper[i], minP, maxP));
        }
        for (let i = end; i >= start; i--) {
          if (ind.data.lower[i] === null) continue;
          const x = indexToX(i) + candleWidth / 2;
          c.lineTo(x, priceToY(ind.data.lower[i], minP, maxP));
        }
        c.closePath();
        c.fill();
      }
    });
  }

  function renderVolume(maxVol) {
    if (!volumeCtx) return;
    volumeCtx.clearRect(0, 0, W, VH);
    volumeCtx.fillStyle = colors.bg;
    volumeCtx.fillRect(0, 0, W, VH);

    const start = Math.max(0, viewStart);
    const end = Math.min(candles.length - 1, viewEnd);

    for (let i = start; i <= end; i++) {
      const c = candles[i];
      const x = indexToX(i);
      const isGreen = c.close >= c.open;
      const barH = (c.volume / maxVol) * VH * 0.85;
      const y = VH - barH;

      volumeCtx.fillStyle = isGreen ? colors.greenVol : colors.redVol;
      volumeCtx.fillRect(x, y, candleWidth, barH);
    }
  }

  function renderPriceScale(minP, maxP) {
    if (!priceScaleCtx) return;
    const c = priceScaleCtx;
    const h = parseInt(priceScaleCanvas.style.height);
    c.clearRect(0, 0, PSW, h);
    c.fillStyle = '#0f1923';
    c.fillRect(0, 0, PSW, h);

    c.fillStyle = colors.textBright;
    c.font = '11px -apple-system, sans-serif';
    c.textAlign = 'right';

    const priceStep = niceStep(maxP - minP, 6);
    const startPrice = Math.ceil(minP / priceStep) * priceStep;
    for (let p = startPrice; p <= maxP; p += priceStep) {
      const y = priceToY(p, minP, maxP);
      c.fillText(Utils.formatPrice(p), PSW - 8, y + 4);
    }

    // Current price marker
    if (candles.length > 0) {
      const lastPrice = candles[candles.length - 1].close;
      const y = priceToY(lastPrice, minP, maxP);
      const isGreen = candles[candles.length - 1].close >= candles[candles.length - 1].open;

      c.fillStyle = isGreen ? colors.greenBody : colors.redBody;
      c.fillRect(0, y - 10, PSW, 20);
      c.fillStyle = '#fff';
      c.font = 'bold 11px -apple-system, sans-serif';
      c.fillText(Utils.formatPrice(lastPrice), PSW - 8, y + 4);
    }
  }

  function renderTimeScale() {
    if (!timeScaleCtx) return;
    const c = timeScaleCtx;
    const w = parseInt(timeScaleCanvas.style.width);
    c.clearRect(0, 0, w, TSH);
    c.fillStyle = '#0f1923';
    c.fillRect(0, 0, w, TSH);

    c.fillStyle = colors.text;
    c.font = '10px -apple-system, sans-serif';
    c.textAlign = 'center';

    const start = Math.max(0, viewStart);
    const end = Math.min(candles.length - 1, viewEnd);
    const vc = end - start + 1;
    const labelEvery = Math.max(1, Math.floor(vc / 10));

    for (let i = start; i <= end; i += labelEvery) {
      const x = indexToX(i) + candleWidth / 2;
      const t = candles[i].time;
      const label = formatTimeLabel(t);

      // Tick
      c.strokeStyle = colors.grid;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, 4);
      c.stroke();

      c.fillText(label, x, 18);
    }
  }

  function formatTimeLabel(ts) {
    const d = new Date(ts);
    const tf = DataService.currentTf;
    if (tf === '1d' || tf === '1w') {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    if (tf === '4h' || tf === '1h') {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
        ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    }
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  function renderOverlay(minP, maxP) {
    if (!overlayCtx) return;
    overlayCtx.clearRect(0, 0, W, H);

    // Current price line
    if (candles.length > 0) {
      const lastPrice = candles[candles.length - 1].close;
      const y = Math.round(priceToY(lastPrice, minP, maxP)) + 0.5;
      const isGreen = candles[candles.length - 1].close >= candles[candles.length - 1].open;

      overlayCtx.strokeStyle = isGreen ? colors.greenBody : colors.redBody;
      overlayCtx.lineWidth = 1;
      overlayCtx.setLineDash([3, 3]);
      overlayCtx.beginPath();
      overlayCtx.moveTo(0, y);
      overlayCtx.lineTo(W, y);
      overlayCtx.stroke();
      overlayCtx.setLineDash([]);
    }

    // Crosshair
    if (showCrosshair && mouseX >= 0 && mouseY >= 0 && mouseX <= W && mouseY <= H) {
      overlayCtx.strokeStyle = colors.crosshair;
      overlayCtx.lineWidth = 1;
      overlayCtx.setLineDash([3, 3]);

      // Vertical
      overlayCtx.beginPath();
      overlayCtx.moveTo(mouseX + 0.5, 0);
      overlayCtx.lineTo(mouseX + 0.5, H);
      overlayCtx.stroke();

      // Horizontal
      overlayCtx.beginPath();
      overlayCtx.moveTo(0, mouseY + 0.5);
      overlayCtx.lineTo(W, mouseY + 0.5);
      overlayCtx.stroke();

      overlayCtx.setLineDash([]);

      // Price label at cursor
      const price = yToPrice(mouseY, minP, maxP);
      overlayCtx.fillStyle = colors.crosshairLabel;
      overlayCtx.fillRect(W - 75, mouseY - 10, 75, 20);
      overlayCtx.fillStyle = '#d1d4dc';
      overlayCtx.font = '11px -apple-system, sans-serif';
      overlayCtx.textAlign = 'right';
      overlayCtx.fillText(Utils.formatPrice(price), W - 8, mouseY + 4);

      // OHLCV info at top
      updateCrosshairInfo(mouseX, minP, maxP);
    }
  }

  function updateCrosshairInfo(x) {
    const idx = xToIndex(x);
    const infoEl = document.getElementById('chart-crosshair-info');
    if (!infoEl) return;
    if (idx < 0 || idx >= candles.length) { infoEl.innerHTML = ''; return; }

    const c = candles[idx];
    const isGreen = c.close >= c.open;
    const color = isGreen ? 'var(--green)' : 'var(--red)';

    infoEl.innerHTML =
      `<span class="ci-label">O</span><span style="color:${color}">${Utils.formatPrice(c.open)}</span>` +
      `<span class="ci-label">H</span><span style="color:${color}">${Utils.formatPrice(c.high)}</span>` +
      `<span class="ci-label">L</span><span style="color:${color}">${Utils.formatPrice(c.low)}</span>` +
      `<span class="ci-label">C</span><span style="color:${color}">${Utils.formatPrice(c.close)}</span>` +
      `<span class="ci-label">V</span><span>${Utils.formatVolume(c.volume)}</span>`;
  }

  // ---- Events ----
  function bindEvents() {
    const target = canvas;

    target.addEventListener('mousedown', onMouseDown);
    target.addEventListener('mousemove', Utils.throttle(onMouseMove, 16));
    target.addEventListener('mouseup', onMouseUp);
    target.addEventListener('mouseleave', onMouseLeave);
    target.addEventListener('wheel', onWheel, { passive: false });

    // Touch
    target.addEventListener('touchstart', onTouchStart, { passive: false });
    target.addEventListener('touchmove', onTouchMove, { passive: false });
    target.addEventListener('touchend', onTouchEnd);

    window.addEventListener('resize', Utils.debounce(resize, 200));
  }

  function onMouseDown(e) {
    isDragging = true;
    dragStartX = e.clientX;
    dragStartOffset = offsetX;
    canvas.style.cursor = 'grabbing';
  }

  function onMouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    mouseX = e.clientX - rect.left;
    mouseY = e.clientY - rect.top;

    if (isDragging) {
      const dx = e.clientX - dragStartX;
      const candlePx = candleWidth + candleSpacing;
      const indexShift = Math.round(dx / candlePx);

      if (indexShift !== 0) {
        const newStart = viewStart - indexShift;
        const vc = visibleCandles();
        viewStart = Utils.clamp(newStart, 0, Math.max(0, candles.length - vc));
        viewEnd = Math.min(candles.length - 1, viewStart + vc - 1);
        dragStartX = e.clientX;
        render();
      }
    } else {
      render();
    }
  }

  function onMouseUp() {
    isDragging = false;
    canvas.style.cursor = 'crosshair';
  }

  function onMouseLeave() {
    isDragging = false;
    mouseX = -1;
    mouseY = -1;
    canvas.style.cursor = 'crosshair';
    render();
  }

  function onWheel(e) {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 1 : -1;
    zoom(delta, e.clientX - canvas.getBoundingClientRect().left);
  }

  let touchStartX = 0;
  let touchStartDist = 0;

  function onTouchStart(e) {
    if (e.touches.length === 1) {
      isDragging = true;
      touchStartX = e.touches[0].clientX;
    } else if (e.touches.length === 2) {
      isDragging = false;
      touchStartDist = Math.abs(e.touches[0].clientX - e.touches[1].clientX);
    }
    e.preventDefault();
  }

  function onTouchMove(e) {
    if (e.touches.length === 1 && isDragging) {
      const dx = e.touches[0].clientX - touchStartX;
      const candlePx = candleWidth + candleSpacing;
      const indexShift = Math.round(dx / candlePx);
      if (indexShift !== 0) {
        const vc = visibleCandles();
        viewStart = Utils.clamp(viewStart - indexShift, 0, Math.max(0, candles.length - vc));
        viewEnd = Math.min(candles.length - 1, viewStart + vc - 1);
        touchStartX = e.touches[0].clientX;
        render();
      }
    } else if (e.touches.length === 2) {
      const dist = Math.abs(e.touches[0].clientX - e.touches[1].clientX);
      const delta = dist > touchStartDist ? -1 : 1;
      zoom(delta);
      touchStartDist = dist;
    }
    e.preventDefault();
  }

  function onTouchEnd() {
    isDragging = false;
  }

  function zoom(delta, centerX) {
    const oldWidth = candleWidth;
    candleWidth = Utils.clamp(candleWidth - delta, minCandleWidth, maxCandleWidth);
    if (candleWidth === oldWidth) return;

    // Recalculate view to keep center
    const vc = visibleCandles();
    const centerIndex = centerX ? xToIndex(centerX) : Math.floor((viewStart + viewEnd) / 2);
    viewStart = Utils.clamp(centerIndex - Math.floor(vc / 2), 0, Math.max(0, candles.length - vc));
    viewEnd = Math.min(candles.length - 1, viewStart + vc - 1);

    render();
  }

  function panLeft() {
    viewStart = Math.max(0, viewStart - 5);
    viewEnd = Math.min(candles.length - 1, viewStart + visibleCandles() - 1);
    render();
  }

  function panRight() {
    const vc = visibleCandles();
    viewEnd = Math.min(candles.length - 1, viewEnd + 5);
    viewStart = Math.max(0, viewEnd - vc + 1);
    render();
  }

  function resetView() {
    fitView();
    render();
  }

  function toggleCrosshair() {
    showCrosshair = !showCrosshair;
    render();
  }

  // ---- Sub-chart indicators ----
  function renderSubIndicators() {
    const panelsContainer = document.getElementById('indicator-panels');
    panelsContainer.innerHTML = '';

    activeIndicators.forEach(ind => {
      if (!ind.data) return;
      const reg = Indicators.registry.find(r => r.id === ind.id);
      if (!reg || reg.overlay) return;

      const panel = document.createElement('div');
      panel.className = 'chart-panel sub-panel';
      panel.style.height = '100px';
      panel.style.borderTop = '1px solid var(--border-primary)';

      const subCanvas = document.createElement('canvas');
      panel.appendChild(subCanvas);
      panelsContainer.appendChild(panel);

      const rect = panel.getBoundingClientRect();
      const sw = Math.floor(rect.width) || W;
      const sh = 100;
      const sc = Utils.setupCanvas(subCanvas, sw, sh);

      sc.fillStyle = colors.bg;
      sc.fillRect(0, 0, sw, sh);

      // Label
      sc.fillStyle = colors.textBright;
      sc.font = '10px -apple-system, sans-serif';
      sc.fillText(reg.name, 6, 14);

      const start = Math.max(0, viewStart);
      const end = Math.min(candles.length - 1, viewEnd);

      if (ind.data.type === 'oscillator') {
        renderOscillator(sc, sw, sh, ind, start, end);
      } else if (ind.data.type === 'macd') {
        renderMACD(sc, sw, sh, ind, start, end);
      } else if (ind.data.type === 'stochrsi') {
        renderStochRSI(sc, sw, sh, ind, start, end);
      }
    });
  }

  function renderOscillator(c, w, h, ind, start, end) {
    const values = ind.data.values;
    let minV = Infinity, maxV = -Infinity;

    if (ind.data.min !== undefined) {
      minV = ind.data.min;
      maxV = ind.data.max;
    } else {
      for (let i = start; i <= end; i++) {
        if (values[i] !== null) {
          if (values[i] < minV) minV = values[i];
          if (values[i] > maxV) maxV = values[i];
        }
      }
      const pad = (maxV - minV) * 0.1;
      minV -= pad;
      maxV += pad;
    }

    // Levels
    if (ind.data.levels) {
      c.strokeStyle = colors.grid;
      c.lineWidth = 1;
      c.setLineDash([3, 3]);
      ind.data.levels.forEach(level => {
        const y = h - ((level - minV) / (maxV - minV)) * h;
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(w, y);
        c.stroke();

        c.fillStyle = colors.text;
        c.font = '9px -apple-system, sans-serif';
        c.fillText(level.toString(), w - 25, y - 2);
      });
      c.setLineDash([]);
    }

    const reg = Indicators.registry.find(r => r.id === ind.id);
    c.strokeStyle = ind.color || reg.color;
    c.lineWidth = 1.5;
    c.beginPath();
    let first = true;
    for (let i = start; i <= end; i++) {
      if (values[i] === null) { first = true; continue; }
      const x = indexToX(i) + candleWidth / 2;
      const y = h - ((values[i] - minV) / (maxV - minV)) * h;
      if (first) { c.moveTo(x, y); first = false; }
      else c.lineTo(x, y);
    }
    c.stroke();
  }

  function renderMACD(c, w, h, ind, start, end) {
    const { macd, signal, histogram } = ind.data;
    let minV = Infinity, maxV = -Infinity;
    for (let i = start; i <= end; i++) {
      [macd[i], signal[i], histogram[i]].forEach(v => {
        if (v !== null) {
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      });
    }
    const pad = (maxV - minV) * 0.1;
    minV -= pad;
    maxV += pad;

    const toY = v => h - ((v - minV) / (maxV - minV)) * h;

    // Zero line
    const zeroY = toY(0);
    c.strokeStyle = colors.gridStrong;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, zeroY);
    c.lineTo(w, zeroY);
    c.stroke();

    // Histogram
    for (let i = start; i <= end; i++) {
      if (histogram[i] === null) continue;
      const x = indexToX(i);
      const y = toY(histogram[i]);
      const barH = Math.abs(y - zeroY);
      c.fillStyle = histogram[i] >= 0 ? 'rgba(38,166,154,0.5)' : 'rgba(239,83,80,0.5)';
      c.fillRect(x, Math.min(y, zeroY), candleWidth, barH);
    }

    // MACD line
    c.strokeStyle = '#2196F3';
    c.lineWidth = 1.5;
    c.beginPath();
    let first = true;
    for (let i = start; i <= end; i++) {
      if (macd[i] === null) { first = true; continue; }
      const x = indexToX(i) + candleWidth / 2;
      if (first) { c.moveTo(x, toY(macd[i])); first = false; }
      else c.lineTo(x, toY(macd[i]));
    }
    c.stroke();

    // Signal line
    c.strokeStyle = '#FF9800';
    c.beginPath();
    first = true;
    for (let i = start; i <= end; i++) {
      if (signal[i] === null) { first = true; continue; }
      const x = indexToX(i) + candleWidth / 2;
      if (first) { c.moveTo(x, toY(signal[i])); first = false; }
      else c.lineTo(x, toY(signal[i]));
    }
    c.stroke();
  }

  function renderStochRSI(c, w, h, ind, start, end) {
    const { k, d, min, max, levels } = ind.data;

    const toY = v => h - ((v - min) / (max - min)) * h;

    // Levels
    if (levels) {
      c.strokeStyle = colors.grid;
      c.lineWidth = 1;
      c.setLineDash([3, 3]);
      levels.forEach(level => {
        const y = toY(level);
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(w, y);
        c.stroke();
        c.fillStyle = colors.text;
        c.font = '9px -apple-system, sans-serif';
        c.fillText(level.toString(), w - 25, y - 2);
      });
      c.setLineDash([]);
    }

    // K line
    c.strokeStyle = '#E91E63';
    c.lineWidth = 1.5;
    c.beginPath();
    let first = true;
    for (let i = start; i <= end; i++) {
      if (k[i] === null) { first = true; continue; }
      const x = indexToX(i) + candleWidth / 2;
      if (first) { c.moveTo(x, toY(k[i])); first = false; }
      else c.lineTo(x, toY(k[i]));
    }
    c.stroke();

    // D line
    c.strokeStyle = '#2196F3';
    c.beginPath();
    first = true;
    for (let i = start; i <= end; i++) {
      if (d[i] === null) { first = true; continue; }
      const x = indexToX(i) + candleWidth / 2;
      if (first) { c.moveTo(x, toY(d[i])); first = false; }
      else c.lineTo(x, toY(d[i]));
    }
    c.stroke();
  }

  return {
    init,
    resize,
    setData,
    updateLastCandle,
    setChartType,
    setIndicators,
    recalcIndicators,
    render,
    renderSubIndicators,
    panLeft,
    panRight,
    resetView,
    zoom,
    toggleCrosshair,
    fitView,
    on: emitter.on.bind(emitter),
    get candles() { return candles; },
    get activeIndicators() { return activeIndicators; },
  };
})();
