/* ========================================
   Data Service - Binance REST + WebSocket
   ======================================== */

const DataService = (() => {
  const BASE_URL = 'https://api.binance.com/api/v3';
  const WS_URL = 'wss://stream.binance.com:9443/ws';

  const emitter = Utils.createEmitter();
  let ws = null;
  let wsStreams = [];
  let reconnectAttempts = 0;
  const MAX_RECONNECT = 5;
  let pingInterval = null;

  // Cache
  const cache = {
    klines: {},
    tickers: {},
    orderbook: null,
  };

  // Current state
  let currentSymbol = 'BTCUSDT';
  let currentTf = '1h';

  // ---- REST API ----
  async function fetchJSON(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.json();
  }

  async function getKlines(symbol, interval, limit = 500) {
    const key = `${symbol}_${interval}`;
    const url = `${BASE_URL}/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
    const data = await fetchJSON(url);
    const klines = data.map(k => ({
      time: k[0],
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4]),
      volume: parseFloat(k[5]),
      closeTime: k[6],
    }));
    cache.klines[key] = klines;
    return klines;
  }

  async function get24hrTicker(symbol) {
    const url = symbol
      ? `${BASE_URL}/ticker/24hr?symbol=${symbol}`
      : `${BASE_URL}/ticker/24hr`;
    return fetchJSON(url);
  }

  async function getOrderBook(symbol, limit = 50) {
    const url = `${BASE_URL}/depth?symbol=${symbol}&limit=${limit}`;
    return fetchJSON(url);
  }

  async function getRecentTrades(symbol, limit = 50) {
    const url = `${BASE_URL}/trades?symbol=${symbol}&limit=${limit}`;
    return fetchJSON(url);
  }

  async function getExchangeInfo() {
    const url = `${BASE_URL}/exchangeInfo`;
    return fetchJSON(url);
  }

  async function getAllTickers() {
    return get24hrTicker();
  }

  // ---- WebSocket ----
  function connectWS(streams) {
    if (ws) {
      ws.onclose = null;
      ws.close();
    }

    wsStreams = streams;
    const streamStr = streams.join('/');
    ws = new WebSocket(`${WS_URL}/${streamStr}`);

    ws.onopen = () => {
      reconnectAttempts = 0;
      emitter.emit('ws:connected');
      // Keep alive
      clearInterval(pingInterval);
      pingInterval = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ method: 'ping' }));
        }
      }, 30000);
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleWSMessage(data);
      } catch (e) { /* ignore parse errors */ }
    };

    ws.onerror = () => {};

    ws.onclose = () => {
      clearInterval(pingInterval);
      if (reconnectAttempts < MAX_RECONNECT) {
        reconnectAttempts++;
        const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 30000);
        setTimeout(() => connectWS(wsStreams), delay);
        emitter.emit('ws:reconnecting', reconnectAttempts);
      } else {
        emitter.emit('ws:disconnected');
      }
    };
  }

  function handleWSMessage(data) {
    if (!data.e) return;

    switch (data.e) {
      case 'kline': {
        const k = data.k;
        const candle = {
          time: k.t,
          open: parseFloat(k.o),
          high: parseFloat(k.h),
          low: parseFloat(k.l),
          close: parseFloat(k.c),
          volume: parseFloat(k.v),
          closed: k.x,
        };
        emitter.emit('kline', candle);
        break;
      }
      case 'depthUpdate': {
        emitter.emit('depth', {
          bids: data.b.map(([p, q]) => [parseFloat(p), parseFloat(q)]),
          asks: data.a.map(([p, q]) => [parseFloat(p), parseFloat(q)]),
        });
        break;
      }
      case 'trade': {
        emitter.emit('trade', {
          id: data.t,
          price: parseFloat(data.p),
          qty: parseFloat(data.q),
          time: data.T,
          isBuyerMaker: data.m,
        });
        break;
      }
      case '24hrMiniTicker':
      case '24hrTicker': {
        emitter.emit('ticker', {
          symbol: data.s,
          price: parseFloat(data.c),
          change: parseFloat(data.P),
          high: parseFloat(data.h),
          low: parseFloat(data.l),
          volume: parseFloat(data.v),
          quoteVolume: parseFloat(data.q),
        });
        break;
      }
    }
  }

  function subscribeChart(symbol, tf) {
    currentSymbol = symbol;
    currentTf = tf;
    const sym = symbol.toLowerCase();
    const interval = Utils.tfToBinance(tf);
    connectWS([
      `${sym}@kline_${interval}`,
      `${sym}@depth@100ms`,
      `${sym}@trade`,
      `${sym}@ticker`,
    ]);
  }

  function disconnect() {
    if (ws) {
      ws.onclose = null;
      ws.close();
      ws = null;
    }
    clearInterval(pingInterval);
  }

  return {
    on: emitter.on.bind(emitter),
    off: emitter.off.bind(emitter),
    emit: emitter.emit.bind(emitter),
    getKlines,
    get24hrTicker,
    getOrderBook,
    getRecentTrades,
    getExchangeInfo,
    getAllTickers,
    subscribeChart,
    disconnect,
    get currentSymbol() { return currentSymbol; },
    get currentTf() { return currentTf; },
    cache,
  };
})();
