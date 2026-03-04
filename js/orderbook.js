/* ========================================
   Order Book Module
   ======================================== */

const OrderBook = (() => {
  let bids = []; // [[price, qty], ...]
  let asks = [];
  let groupSize = 0.01;
  let maxTotal = 0;

  const bidsEl = document.getElementById('orderbook-bids');
  const asksEl = document.getElementById('orderbook-asks');
  const spreadValEl = document.getElementById('spread-value');
  const spreadPctEl = document.getElementById('spread-pct');

  function init() {
    // Grouping buttons
    Utils.$$('.ob-group-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        Utils.$$('.ob-group-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        groupSize = parseFloat(btn.dataset.group);
        renderFull();
      });
    });
  }

  async function load(symbol) {
    try {
      const data = await DataService.getOrderBook(symbol, 100);
      bids = data.bids.map(([p, q]) => [parseFloat(p), parseFloat(q)]);
      asks = data.asks.map(([p, q]) => [parseFloat(p), parseFloat(q)]);
      renderFull();
    } catch (e) {
      console.error('OrderBook load error:', e);
    }
  }

  function update(data) {
    // Apply depth update
    data.bids.forEach(([price, qty]) => {
      const idx = bids.findIndex(b => b[0] === price);
      if (qty === 0) {
        if (idx >= 0) bids.splice(idx, 1);
      } else {
        if (idx >= 0) bids[idx][1] = qty;
        else bids.push([price, qty]);
      }
    });

    data.asks.forEach(([price, qty]) => {
      const idx = asks.findIndex(a => a[0] === price);
      if (qty === 0) {
        if (idx >= 0) asks.splice(idx, 1);
      } else {
        if (idx >= 0) asks[idx][1] = qty;
        else asks.push([price, qty]);
      }
    });

    bids.sort((a, b) => b[0] - a[0]);
    asks.sort((a, b) => a[0] - b[0]);

    renderFull();
  }

  function groupOrders(orders, isAsks) {
    const grouped = new Map();
    orders.forEach(([price, qty]) => {
      const key = isAsks
        ? Math.ceil(price / groupSize) * groupSize
        : Math.floor(price / groupSize) * groupSize;
      grouped.set(key, (grouped.get(key) || 0) + qty);
    });

    const result = [];
    grouped.forEach((qty, price) => result.push([price, qty]));
    result.sort((a, b) => isAsks ? a[0] - b[0] : b[0] - a[0]);
    return result.slice(0, 25);
  }

  function renderFull() {
    const groupedBids = groupOrders(bids, false);
    const groupedAsks = groupOrders(asks, true);

    // Calculate totals
    let bidTotal = 0, askTotal = 0;
    const bidRows = groupedBids.map(([p, q]) => {
      bidTotal += q;
      return [p, q, bidTotal];
    });
    const askRows = groupedAsks.map(([p, q]) => {
      askTotal += q;
      return [p, q, askTotal];
    });

    maxTotal = Math.max(bidTotal, askTotal);

    // Render asks (reversed so lowest at bottom)
    asksEl.innerHTML = '';
    askRows.forEach(([price, qty, total]) => {
      asksEl.appendChild(createRow(price, qty, total, 'ask'));
    });

    // Render bids
    bidsEl.innerHTML = '';
    bidRows.forEach(([price, qty, total]) => {
      bidsEl.appendChild(createRow(price, qty, total, 'bid'));
    });

    // Spread
    if (groupedAsks.length > 0 && groupedBids.length > 0) {
      const bestAsk = groupedAsks[0][0];
      const bestBid = groupedBids[0][0];
      const spread = bestAsk - bestBid;
      const spreadPct = (spread / bestAsk) * 100;
      spreadValEl.textContent = Utils.formatPrice(spread);
      spreadPctEl.textContent = `(${spreadPct.toFixed(3)}%)`;
    }
  }

  function createRow(price, qty, total, side) {
    const row = document.createElement('div');
    row.className = 'ob-row';

    const depthPct = (total / maxTotal) * 100;
    const depthBar = document.createElement('div');
    depthBar.className = 'ob-depth';
    depthBar.style.width = depthPct + '%';
    row.appendChild(depthBar);

    const priceSpan = document.createElement('span');
    priceSpan.className = 'price';
    priceSpan.textContent = Utils.formatPrice(price);
    row.appendChild(priceSpan);

    const qtySpan = document.createElement('span');
    qtySpan.textContent = qty.toFixed(4);
    row.appendChild(qtySpan);

    const totalSpan = document.createElement('span');
    totalSpan.textContent = total.toFixed(4);
    row.appendChild(totalSpan);

    // Click to fill trade price
    row.addEventListener('click', () => {
      const priceInput = document.getElementById('trade-price');
      if (priceInput) priceInput.value = price;
    });

    return row;
  }

  return { init, load, update };
})();
