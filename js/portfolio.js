/* ========================================
   Portfolio Tracker Module
   ======================================== */

const Portfolio = (() => {
  let assets = Utils.store.get('portfolio', []);
  // assets: [{symbol, amount, avgCost}]

  function init() {
    const addBtn = document.getElementById('add-asset-btn');
    const modal = document.getElementById('add-asset-modal');
    const cancelBtn = document.getElementById('modal-cancel');
    const saveBtn = document.getElementById('modal-save');

    if (addBtn) addBtn.addEventListener('click', () => modal.classList.remove('hidden'));
    if (cancelBtn) cancelBtn.addEventListener('click', () => modal.classList.add('hidden'));
    if (saveBtn) saveBtn.addEventListener('click', addAsset);

    render();
  }

  function addAsset() {
    const symbol = document.getElementById('modal-asset').value.toUpperCase().trim();
    const amount = parseFloat(document.getElementById('modal-amount').value);
    const avgCost = parseFloat(document.getElementById('modal-cost').value);

    if (!symbol || isNaN(amount) || isNaN(avgCost)) {
      Utils.toast('Please fill in all fields', 'error');
      return;
    }

    assets.push({ symbol, amount, avgCost });
    Utils.store.set('portfolio', assets);

    document.getElementById('modal-asset').value = '';
    document.getElementById('modal-amount').value = '';
    document.getElementById('modal-cost').value = '';
    document.getElementById('add-asset-modal').classList.add('hidden');

    render();
    Utils.toast(`Added ${symbol} to portfolio`, 'success');
  }

  function removeAsset(index) {
    assets.splice(index, 1);
    Utils.store.set('portfolio', assets);
    render();
  }

  async function render() {
    const tbody = document.getElementById('portfolio-tbody');
    if (!tbody) return;

    let totalValue = 0;
    let totalCost = 0;

    // Fetch current prices
    const prices = {};
    try {
      const tickers = await DataService.getAllTickers();
      tickers.forEach(t => {
        prices[t.symbol.replace('USDT', '')] = parseFloat(t.lastPrice);
      });
    } catch { /* use cached */ }

    const rows = assets.map((asset, idx) => {
      const currentPrice = prices[asset.symbol] || 0;
      const value = asset.amount * currentPrice;
      const cost = asset.amount * asset.avgCost;
      const pnl = value - cost;
      const pnlPct = cost > 0 ? ((value - cost) / cost) * 100 : 0;

      totalValue += value;
      totalCost += cost;

      return { ...asset, currentPrice, value, cost, pnl, pnlPct, idx };
    });

    // Update summary
    const totalVal = document.getElementById('portfolio-total-val');
    const pnlVal = document.getElementById('portfolio-pnl-val');
    if (totalVal) totalVal.textContent = '$' + totalValue.toFixed(2);
    if (pnlVal) {
      const totalPnl = totalValue - totalCost;
      pnlVal.textContent = (totalPnl >= 0 ? '+' : '') + '$' + totalPnl.toFixed(2);
      pnlVal.className = totalPnl >= 0 ? 'change-positive' : 'change-negative';
    }

    // Render table
    const frag = document.createDocumentFragment();
    if (rows.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.innerHTML = '<div class="empty-state"><div class="empty-icon">&#128188;</div><p>No assets in portfolio</p><p>Click "+ Add Asset" to get started</p></div>';
      tr.appendChild(td);
      frag.appendChild(tr);
    } else {
      rows.forEach(row => {
        const tr = document.createElement('tr');

        const assetTd = document.createElement('td');
        assetTd.className = 'asset-cell';
        assetTd.textContent = row.symbol;
        tr.appendChild(assetTd);

        const holdTd = document.createElement('td');
        holdTd.textContent = row.amount.toFixed(6);
        tr.appendChild(holdTd);

        const costTd = document.createElement('td');
        costTd.textContent = '$' + row.avgCost.toFixed(2);
        tr.appendChild(costTd);

        const priceTd = document.createElement('td');
        priceTd.textContent = '$' + Utils.formatPrice(row.currentPrice);
        tr.appendChild(priceTd);

        const valueTd = document.createElement('td');
        valueTd.textContent = '$' + row.value.toFixed(2);
        tr.appendChild(valueTd);

        const pnlTd = document.createElement('td');
        pnlTd.className = row.pnl >= 0 ? 'change-positive' : 'change-negative';
        pnlTd.textContent = (row.pnl >= 0 ? '+' : '') + '$' + row.pnl.toFixed(2) +
          ` (${row.pnlPct >= 0 ? '+' : ''}${row.pnlPct.toFixed(2)}%)`;
        tr.appendChild(pnlTd);

        const allocTd = document.createElement('td');
        allocTd.textContent = totalValue > 0 ? ((row.value / totalValue) * 100).toFixed(1) + '%' : '0%';
        tr.appendChild(allocTd);

        const actionTd = document.createElement('td');
        const removeBtn = document.createElement('button');
        removeBtn.className = 'remove-asset-btn';
        removeBtn.textContent = '\u2715';
        removeBtn.addEventListener('click', () => removeAsset(row.idx));
        actionTd.appendChild(removeBtn);
        tr.appendChild(actionTd);

        frag.appendChild(tr);
      });
    }

    tbody.innerHTML = '';
    tbody.appendChild(frag);

    // Draw pie chart
    drawPieChart(rows, totalValue);
  }

  function drawPieChart(rows, totalValue) {
    const canvas = document.getElementById('portfolio-pie');
    if (!canvas || rows.length === 0) return;

    const size = 200;
    const c = Utils.setupCanvas(canvas, size, size);
    const cx = size / 2, cy = size / 2, r = 70;

    const chartColors = ['#2196F3', '#FF9800', '#4CAF50', '#E91E63', '#9C27B0', '#00BCD4', '#FF5722', '#795548'];

    let startAngle = -Math.PI / 2;
    rows.forEach((row, i) => {
      const slice = totalValue > 0 ? (row.value / totalValue) * Math.PI * 2 : 0;
      if (slice <= 0) return;

      c.fillStyle = chartColors[i % chartColors.length];
      c.beginPath();
      c.moveTo(cx, cy);
      c.arc(cx, cy, r, startAngle, startAngle + slice);
      c.closePath();
      c.fill();

      // Label
      const midAngle = startAngle + slice / 2;
      const lx = cx + (r + 18) * Math.cos(midAngle);
      const ly = cy + (r + 18) * Math.sin(midAngle);
      c.fillStyle = '#d1d4dc';
      c.font = '10px -apple-system, sans-serif';
      c.textAlign = 'center';
      c.fillText(row.symbol, lx, ly);

      startAngle += slice;
    });

    // Center hole (donut)
    c.fillStyle = '#0f1923';
    c.beginPath();
    c.arc(cx, cy, 40, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#d1d4dc';
    c.font = 'bold 14px -apple-system, sans-serif';
    c.textAlign = 'center';
    c.fillText('$' + Utils.formatVolume(totalValue), cx, cy + 5);
  }

  return { init, render };
})();
