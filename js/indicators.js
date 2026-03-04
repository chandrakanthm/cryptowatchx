/* ========================================
   Technical Indicators Library
   ======================================== */

const Indicators = (() => {

  // Simple Moving Average
  function SMA(data, period) {
    const result = [];
    for (let i = 0; i < data.length; i++) {
      if (i < period - 1) {
        result.push(null);
        continue;
      }
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) {
        sum += data[j].close;
      }
      result.push(sum / period);
    }
    return result;
  }

  // Exponential Moving Average
  function EMA(data, period) {
    const result = [];
    const k = 2 / (period + 1);
    let ema = null;

    for (let i = 0; i < data.length; i++) {
      if (i < period - 1) {
        result.push(null);
        continue;
      }
      if (ema === null) {
        // First EMA = SMA
        let sum = 0;
        for (let j = i - period + 1; j <= i; j++) sum += data[j].close;
        ema = sum / period;
      } else {
        ema = data[i].close * k + ema * (1 - k);
      }
      result.push(ema);
    }
    return result;
  }

  // RSI
  function RSI(data, period = 14) {
    const result = [];
    let avgGain = 0, avgLoss = 0;

    for (let i = 0; i < data.length; i++) {
      if (i === 0) { result.push(null); continue; }

      const change = data[i].close - data[i - 1].close;
      const gain = change > 0 ? change : 0;
      const loss = change < 0 ? -change : 0;

      if (i < period) {
        avgGain += gain;
        avgLoss += loss;
        result.push(null);
        continue;
      }

      if (i === period) {
        avgGain = avgGain / period;
        avgLoss = avgLoss / period;
      } else {
        avgGain = (avgGain * (period - 1) + gain) / period;
        avgLoss = (avgLoss * (period - 1) + loss) / period;
      }

      const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      result.push(100 - 100 / (1 + rs));
    }
    return result;
  }

  // MACD
  function MACD(data, fast = 12, slow = 26, signal = 9) {
    const emaFast = EMA(data, fast);
    const emaSlow = EMA(data, slow);

    const macdLine = [];
    const macdData = [];
    for (let i = 0; i < data.length; i++) {
      if (emaFast[i] === null || emaSlow[i] === null) {
        macdLine.push(null);
        macdData.push({ close: 0 });
      } else {
        const val = emaFast[i] - emaSlow[i];
        macdLine.push(val);
        macdData.push({ close: val });
      }
    }

    // Signal line = EMA of MACD line
    const signalLine = [];
    const k = 2 / (signal + 1);
    let ema = null;
    let count = 0;
    let sum = 0;

    for (let i = 0; i < macdLine.length; i++) {
      if (macdLine[i] === null) {
        signalLine.push(null);
        continue;
      }
      count++;
      if (count < signal) {
        sum += macdLine[i];
        signalLine.push(null);
        continue;
      }
      if (count === signal) {
        sum += macdLine[i];
        ema = sum / signal;
      } else {
        ema = macdLine[i] * k + ema * (1 - k);
      }
      signalLine.push(ema);
    }

    const histogram = [];
    for (let i = 0; i < macdLine.length; i++) {
      if (macdLine[i] === null || signalLine[i] === null) {
        histogram.push(null);
      } else {
        histogram.push(macdLine[i] - signalLine[i]);
      }
    }

    return { macd: macdLine, signal: signalLine, histogram };
  }

  // Bollinger Bands
  function BollingerBands(data, period = 20, mult = 2) {
    const sma = SMA(data, period);
    const upper = [];
    const lower = [];

    for (let i = 0; i < data.length; i++) {
      if (sma[i] === null) {
        upper.push(null);
        lower.push(null);
        continue;
      }
      let variance = 0;
      for (let j = i - period + 1; j <= i; j++) {
        variance += Math.pow(data[j].close - sma[i], 2);
      }
      const stddev = Math.sqrt(variance / period);
      upper.push(sma[i] + mult * stddev);
      lower.push(sma[i] - mult * stddev);
    }

    return { middle: sma, upper, lower };
  }

  // VWAP
  function VWAP(data) {
    const result = [];
    let cumVP = 0;
    let cumVol = 0;
    let prevDay = null;

    for (let i = 0; i < data.length; i++) {
      const d = new Date(data[i].time);
      const day = d.toDateString();

      if (day !== prevDay) {
        cumVP = 0;
        cumVol = 0;
        prevDay = day;
      }

      const tp = (data[i].high + data[i].low + data[i].close) / 3;
      cumVP += tp * data[i].volume;
      cumVol += data[i].volume;
      result.push(cumVol === 0 ? null : cumVP / cumVol);
    }
    return result;
  }

  // Stochastic RSI
  function StochRSI(data, rsiPeriod = 14, stochPeriod = 14, kSmooth = 3, dSmooth = 3) {
    const rsi = RSI(data, rsiPeriod);
    const kLine = [];
    const dLine = [];

    for (let i = 0; i < rsi.length; i++) {
      if (i < stochPeriod - 1 || rsi[i] === null) {
        kLine.push(null);
        continue;
      }

      let minRSI = Infinity, maxRSI = -Infinity;
      let valid = true;
      for (let j = i - stochPeriod + 1; j <= i; j++) {
        if (rsi[j] === null) { valid = false; break; }
        minRSI = Math.min(minRSI, rsi[j]);
        maxRSI = Math.max(maxRSI, rsi[j]);
      }

      if (!valid || maxRSI === minRSI) {
        kLine.push(null);
      } else {
        kLine.push((rsi[i] - minRSI) / (maxRSI - minRSI) * 100);
      }
    }

    // Smooth K
    const kSmoothed = smoothLine(kLine, kSmooth);
    // D = SMA of smoothed K
    const dSmoothed = smoothLine(kSmoothed, dSmooth);

    return { k: kSmoothed, d: dSmoothed };
  }

  function smoothLine(line, period) {
    const result = [];
    for (let i = 0; i < line.length; i++) {
      if (i < period - 1 || line[i] === null) {
        result.push(null);
        continue;
      }
      let sum = 0, count = 0;
      for (let j = i - period + 1; j <= i; j++) {
        if (line[j] !== null) { sum += line[j]; count++; }
      }
      result.push(count > 0 ? sum / count : null);
    }
    return result;
  }

  // ATR
  function ATR(data, period = 14) {
    const result = [];
    const tr = [];

    for (let i = 0; i < data.length; i++) {
      if (i === 0) {
        tr.push(data[i].high - data[i].low);
        result.push(null);
        continue;
      }
      const hl = data[i].high - data[i].low;
      const hc = Math.abs(data[i].high - data[i - 1].close);
      const lc = Math.abs(data[i].low - data[i - 1].close);
      tr.push(Math.max(hl, hc, lc));

      if (i < period) { result.push(null); continue; }
      if (i === period) {
        let sum = 0;
        for (let j = 1; j <= period; j++) sum += tr[j];
        result.push(sum / period);
      } else {
        const prev = result[i - 1];
        result.push((prev * (period - 1) + tr[i]) / period);
      }
    }
    return result;
  }

  // OBV
  function OBV(data) {
    const result = [];
    let obv = 0;
    for (let i = 0; i < data.length; i++) {
      if (i === 0) { result.push(0); continue; }
      if (data[i].close > data[i - 1].close) obv += data[i].volume;
      else if (data[i].close < data[i - 1].close) obv -= data[i].volume;
      result.push(obv);
    }
    return result;
  }

  // Available indicators registry
  const registry = [
    { id: 'sma', name: 'SMA', desc: 'Simple Moving Average', overlay: true, params: [{ name: 'Period', default: 20 }], color: '#2196F3' },
    { id: 'ema', name: 'EMA', desc: 'Exponential Moving Average', overlay: true, params: [{ name: 'Period', default: 20 }], color: '#FF9800' },
    { id: 'bb', name: 'Bollinger Bands', desc: 'Bollinger Bands', overlay: true, params: [{ name: 'Period', default: 20 }, { name: 'StdDev', default: 2 }], color: '#9C27B0' },
    { id: 'vwap', name: 'VWAP', desc: 'Volume Weighted Average Price', overlay: true, params: [], color: '#00BCD4' },
    { id: 'rsi', name: 'RSI', desc: 'Relative Strength Index', overlay: false, params: [{ name: 'Period', default: 14 }], color: '#FF5722' },
    { id: 'macd', name: 'MACD', desc: 'Moving Avg Convergence/Divergence', overlay: false, params: [{ name: 'Fast', default: 12 }, { name: 'Slow', default: 26 }, { name: 'Signal', default: 9 }], color: '#4CAF50' },
    { id: 'stochrsi', name: 'Stoch RSI', desc: 'Stochastic RSI', overlay: false, params: [{ name: 'Period', default: 14 }], color: '#E91E63' },
    { id: 'atr', name: 'ATR', desc: 'Average True Range', overlay: false, params: [{ name: 'Period', default: 14 }], color: '#795548' },
    { id: 'obv', name: 'OBV', desc: 'On-Balance Volume', overlay: false, params: [], color: '#607D8B' },
  ];

  function calculate(id, data, params = []) {
    switch (id) {
      case 'sma': return { type: 'line', values: SMA(data, params[0] || 20) };
      case 'ema': return { type: 'line', values: EMA(data, params[0] || 20) };
      case 'bb': {
        const bb = BollingerBands(data, params[0] || 20, params[1] || 2);
        return { type: 'bands', upper: bb.upper, middle: bb.middle, lower: bb.lower };
      }
      case 'vwap': return { type: 'line', values: VWAP(data) };
      case 'rsi': return { type: 'oscillator', values: RSI(data, params[0] || 14), min: 0, max: 100, levels: [30, 70] };
      case 'macd': {
        const m = MACD(data, params[0] || 12, params[1] || 26, params[2] || 9);
        return { type: 'macd', macd: m.macd, signal: m.signal, histogram: m.histogram };
      }
      case 'stochrsi': {
        const s = StochRSI(data, params[0] || 14);
        return { type: 'stochrsi', k: s.k, d: s.d, min: 0, max: 100, levels: [20, 80] };
      }
      case 'atr': return { type: 'oscillator', values: ATR(data, params[0] || 14) };
      case 'obv': return { type: 'oscillator', values: OBV(data) };
      default: return null;
    }
  }

  return { registry, calculate, SMA, EMA, RSI, MACD, BollingerBands, VWAP, StochRSI, ATR, OBV };
})();
