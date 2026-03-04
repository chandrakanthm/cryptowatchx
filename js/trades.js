/* ========================================
   Recent Trades Module
   ======================================== */

const RecentTrades = (() => {
  let trades = [];
  const MAX_TRADES = 100;
  const listEl = document.getElementById('trades-list');

  async function load(symbol) {
    try {
      const data = await DataService.getRecentTrades(symbol, 50);
      trades = data.map(t => ({
        id: t.id,
        price: parseFloat(t.price),
        qty: parseFloat(t.qty),
        time: t.time,
        isBuyerMaker: t.isBuyerMaker,
      }));
      renderAll();
    } catch (e) {
      console.error('Trades load error:', e);
    }
  }

  function addTrade(trade) {
    trades.unshift(trade);
    if (trades.length > MAX_TRADES) trades.pop();

    // Efficient DOM update - prepend new row, remove last
    const row = createRow(trade);
    row.style.animation = 'none';
    row.offsetHeight; // trigger reflow
    row.style.animation = null;
    row.classList.add('new-trade');

    if (listEl.firstChild) {
      listEl.insertBefore(row, listEl.firstChild);
    } else {
      listEl.appendChild(row);
    }

    // Remove excess
    while (listEl.children.length > MAX_TRADES) {
      listEl.removeChild(listEl.lastChild);
    }

    // Remove animation class
    requestAnimationFrame(() => {
      setTimeout(() => row.classList.remove('new-trade'), 300);
    });
  }

  function renderAll() {
    // Use DocumentFragment for performance
    const frag = document.createDocumentFragment();
    trades.forEach(t => frag.appendChild(createRow(t)));
    listEl.innerHTML = '';
    listEl.appendChild(frag);
  }

  function createRow(trade) {
    const row = document.createElement('div');
    row.className = `trade-row ${trade.isBuyerMaker ? 'sell' : 'buy'}`;

    const priceSpan = document.createElement('span');
    priceSpan.className = 'price';
    priceSpan.textContent = Utils.formatPrice(trade.price);
    row.appendChild(priceSpan);

    const qtySpan = document.createElement('span');
    qtySpan.textContent = trade.qty.toFixed(4);
    row.appendChild(qtySpan);

    const timeSpan = document.createElement('span');
    timeSpan.className = 'time';
    timeSpan.textContent = Utils.formatTime(trade.time);
    row.appendChild(timeSpan);

    return row;
  }

  return { load, addTrade };
})();
