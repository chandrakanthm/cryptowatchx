/* ========================================
   Price Alerts Module
   ======================================== */

const Alerts = (() => {
  let alerts = Utils.store.get('alerts', []);
  // alerts: [{id, pair, condition, price, status, createdAt}]

  const listEl = document.getElementById('alerts-list');
  let checkInterval = null;

  function init() {
    const addBtn = document.getElementById('add-alert-btn');
    const modal = document.getElementById('add-alert-modal');
    const cancelBtn = document.getElementById('alert-modal-cancel');
    const saveBtn = document.getElementById('alert-modal-save');

    if (addBtn) addBtn.addEventListener('click', () => modal.classList.remove('hidden'));
    if (cancelBtn) cancelBtn.addEventListener('click', () => modal.classList.add('hidden'));
    if (saveBtn) saveBtn.addEventListener('click', createAlert);

    render();

    // Check alerts periodically
    checkInterval = setInterval(checkAlerts, 5000);
  }

  function createAlert() {
    const pair = document.getElementById('alert-pair').value.toUpperCase().trim();
    const condition = document.getElementById('alert-condition').value;
    const price = parseFloat(document.getElementById('alert-price').value);

    if (!pair || isNaN(price)) {
      Utils.toast('Please fill in all fields', 'error');
      return;
    }

    const alert = {
      id: Date.now(),
      pair,
      condition,
      price,
      status: 'active',
      createdAt: Date.now(),
    };

    alerts.push(alert);
    save();

    document.getElementById('alert-pair').value = '';
    document.getElementById('alert-price').value = '';
    document.getElementById('add-alert-modal').classList.add('hidden');

    render();
    Utils.toast(`Alert created for ${pair}`, 'success');
  }

  function deleteAlert(id) {
    alerts = alerts.filter(a => a.id !== id);
    save();
    render();
  }

  function save() {
    Utils.store.set('alerts', alerts);
  }

  async function checkAlerts() {
    const active = alerts.filter(a => a.status === 'active');
    if (active.length === 0) return;

    try {
      const tickers = await DataService.getAllTickers();
      const priceMap = {};
      tickers.forEach(t => priceMap[t.symbol] = parseFloat(t.lastPrice));

      let changed = false;
      active.forEach(alert => {
        const currentPrice = priceMap[alert.pair];
        if (!currentPrice) return;

        let triggered = false;
        if (alert.condition === 'above' && currentPrice >= alert.price) triggered = true;
        if (alert.condition === 'below' && currentPrice <= alert.price) triggered = true;
        if (alert.condition === 'cross') {
          // Simple cross check - triggered if within 0.1%
          if (Math.abs(currentPrice - alert.price) / alert.price < 0.001) triggered = true;
        }

        if (triggered) {
          alert.status = 'triggered';
          changed = true;
          Utils.toast(
            `Alert: ${alert.pair} ${alert.condition} $${Utils.formatPrice(alert.price)}`,
            'info',
            5000
          );

          // Play sound
          if (document.getElementById('sound-alerts')?.checked) {
            playAlertSound();
          }
        }
      });

      if (changed) {
        save();
        render();
      }
    } catch { /* ignore */ }
  }

  function playAlertSound() {
    try {
      const actx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = actx.createOscillator();
      const gain = actx.createGain();
      osc.connect(gain);
      gain.connect(actx.destination);
      osc.frequency.value = 800;
      gain.gain.value = 0.1;
      osc.start();
      gain.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.3);
      osc.stop(actx.currentTime + 0.3);
    } catch { /* no audio context */ }
  }

  function render() {
    if (!listEl) return;

    if (alerts.length === 0) {
      listEl.innerHTML = '<div class="empty-state"><div class="empty-icon">&#128276;</div><p>No active alerts</p><p>Click "+ New Alert" to create one</p></div>';
      return;
    }

    const frag = document.createDocumentFragment();
    alerts.forEach(alert => {
      const item = document.createElement('div');
      item.className = 'alert-item';

      const pair = document.createElement('span');
      pair.className = 'alert-pair';
      pair.textContent = alert.pair;
      item.appendChild(pair);

      const cond = document.createElement('span');
      cond.className = 'alert-condition';
      const condText = alert.condition === 'above' ? 'Price Above' :
        alert.condition === 'below' ? 'Price Below' : 'Price Crosses';
      cond.textContent = condText;
      item.appendChild(cond);

      const target = document.createElement('span');
      target.className = 'alert-target';
      target.textContent = '$' + Utils.formatPrice(alert.price);
      item.appendChild(target);

      const status = document.createElement('span');
      status.className = `alert-status ${alert.status}`;
      status.textContent = alert.status === 'active' ? 'Active' : 'Triggered';
      item.appendChild(status);

      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'alert-delete';
      deleteBtn.textContent = '\u2715';
      deleteBtn.addEventListener('click', () => deleteAlert(alert.id));
      item.appendChild(deleteBtn);

      frag.appendChild(item);
    });

    listEl.innerHTML = '';
    listEl.appendChild(frag);
  }

  function checkPrice(symbol, price) {
    const active = alerts.filter(a => a.status === 'active' && a.pair === symbol);
    active.forEach(alert => {
      let triggered = false;
      if (alert.condition === 'above' && price >= alert.price) triggered = true;
      if (alert.condition === 'below' && price <= alert.price) triggered = true;

      if (triggered) {
        alert.status = 'triggered';
        Utils.toast(`Alert: ${alert.pair} ${alert.condition} $${Utils.formatPrice(alert.price)}`, 'info', 5000);
        if (document.getElementById('sound-alerts')?.checked) playAlertSound();
        save();
        render();
      }
    });
  }

  return { init, render, checkPrice };
})();
