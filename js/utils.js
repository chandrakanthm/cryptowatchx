/* ========================================
   Utility Functions
   ======================================== */

const Utils = {
  // Number formatting
  formatPrice(price, decimals) {
    if (price == null || isNaN(price)) return '--';
    if (decimals === undefined) {
      if (price >= 1000) decimals = 2;
      else if (price >= 1) decimals = 4;
      else if (price >= 0.01) decimals = 6;
      else decimals = 8;
    }
    return parseFloat(price).toFixed(decimals);
  },

  formatVolume(vol) {
    if (vol == null || isNaN(vol)) return '--';
    vol = parseFloat(vol);
    if (vol >= 1e9) return (vol / 1e9).toFixed(2) + 'B';
    if (vol >= 1e6) return (vol / 1e6).toFixed(2) + 'M';
    if (vol >= 1e3) return (vol / 1e3).toFixed(2) + 'K';
    return vol.toFixed(2);
  },

  formatMcap(val) {
    if (!val) return '--';
    if (val >= 1e12) return '$' + (val / 1e12).toFixed(2) + 'T';
    if (val >= 1e9) return '$' + (val / 1e9).toFixed(2) + 'B';
    if (val >= 1e6) return '$' + (val / 1e6).toFixed(2) + 'M';
    return '$' + val.toFixed(2);
  },

  formatPct(pct) {
    if (pct == null || isNaN(pct)) return '--';
    const sign = pct >= 0 ? '+' : '';
    return sign + parseFloat(pct).toFixed(2) + '%';
  },

  formatTime(ts) {
    const d = new Date(ts);
    return d.toLocaleTimeString('en-US', { hour12: false });
  },

  formatDate(ts) {
    const d = new Date(ts);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  },

  formatDateTime(ts) {
    const d = new Date(ts);
    return d.toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
    });
  },

  // Throttle function for performance
  throttle(fn, delay) {
    let last = 0;
    let timer = null;
    return function(...args) {
      const now = Date.now();
      if (now - last >= delay) {
        last = now;
        fn.apply(this, args);
      } else {
        clearTimeout(timer);
        timer = setTimeout(() => {
          last = Date.now();
          fn.apply(this, args);
        }, delay - (now - last));
      }
    };
  },

  // Debounce
  debounce(fn, delay) {
    let timer;
    return function(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  },

  // DOM helpers
  $(sel, ctx = document) { return ctx.querySelector(sel); },
  $$(sel, ctx = document) { return [...ctx.querySelectorAll(sel)]; },

  createElement(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  },

  // Toast notification
  toast(message, type = 'info', duration = 3000) {
    const container = document.getElementById('toast-container');
    const toast = this.createElement('div', `toast ${type}`);
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(100%)';
      toast.style.transition = 'all 0.3s';
      setTimeout(() => toast.remove(), 300);
    }, duration);
  },

  // Canvas DPI scaling
  setupCanvas(canvas, width, height) {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    return ctx;
  },

  // Clamp value
  clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  },

  // Linear interpolation
  lerp(a, b, t) {
    return a + (b - a) * t;
  },

  // Map value from one range to another
  mapRange(val, inMin, inMax, outMin, outMax) {
    return outMin + (val - inMin) / (inMax - inMin) * (outMax - outMin);
  },

  // LocalStorage helpers
  store: {
    get(key, fallback) {
      try {
        const val = localStorage.getItem('cw_' + key);
        return val ? JSON.parse(val) : fallback;
      } catch { return fallback; }
    },
    set(key, val) {
      try { localStorage.setItem('cw_' + key, JSON.stringify(val)); } catch {}
    }
  },

  // Event emitter
  createEmitter() {
    const listeners = {};
    return {
      on(event, fn) {
        (listeners[event] = listeners[event] || []).push(fn);
      },
      off(event, fn) {
        if (listeners[event]) {
          listeners[event] = listeners[event].filter(f => f !== fn);
        }
      },
      emit(event, ...args) {
        if (listeners[event]) {
          listeners[event].forEach(fn => fn(...args));
        }
      }
    };
  },

  // Timeframe to milliseconds
  tfToMs(tf) {
    const map = {
      '1m': 60000,
      '5m': 300000,
      '15m': 900000,
      '1h': 3600000,
      '4h': 14400000,
      '1d': 86400000,
      '1w': 604800000,
    };
    return map[tf] || 3600000;
  },

  // Timeframe to Binance interval
  tfToBinance(tf) {
    const map = {
      '1m': '1m',
      '5m': '5m',
      '15m': '15m',
      '1h': '1h',
      '4h': '4h',
      '1d': '1d',
      '1w': '1w',
    };
    return map[tf] || '1h';
  }
};
