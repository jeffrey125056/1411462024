(() => {
  'use strict';

  const { useEffect, useMemo, useRef, useState } = React;
  const h = React.createElement;
  const INITIAL_CASH = 1000000;
  const TOTAL_TICKS = 120;
  const STORAGE_KEY = 'stock-god-simulator-v2';
  const CRASH_TICKS = [34, 88];
  const FEE_RATE = 0.001425;
  const MIN_FEE = 20;
  const STOCKS = [
    { id: '星河科技', ticker: '星河', sector: '高成長科技', start: 120, pe: 42, yield: 0.3, volatility: 0.105, beta: 1.48, drift: 0.018, color: '#8b9cff' },
    { id: '擎天晶片', ticker: '擎天', sector: '半導體龍頭', start: 265, pe: 29, yield: 1.4, volatility: 0.083, beta: 1.2, drift: 0.014, color: '#55d6be' },
    { id: '永豐民生', ticker: '永豐', sector: '穩定高股息', start: 78, pe: 15, yield: 5.7, volatility: 0.038, beta: 0.58, drift: 0.006, color: '#e5bd72' },
    { id: '安泰金控', ticker: '安泰', sector: '金融高股息', start: 44, pe: 11, yield: 6.1, volatility: 0.043, beta: 0.62, drift: 0.005, color: '#71b8ed' },
    { id: '寰宇能源', ticker: '寰宇', sector: '景氣循環', start: 96, pe: 13, yield: 2.8, volatility: 0.092, beta: 1.12, drift: 0.01, color: '#f1a86c' },
    { id: '鋼鐵巨擘', ticker: '鋼鐵', sector: '原物料循環', start: 65, pe: 9, yield: 3.6, volatility: 0.115, beta: 1.26, drift: 0.008, color: '#b8c5d5' },
    { id: '元氣生技', ticker: '元氣', sector: '高波動題材', start: 38, pe: 68, yield: 0, volatility: 0.19, beta: 1.72, drift: 0.012, color: '#eb7e9c' },
    { id: '藍海電動', ticker: '藍海', sector: '新能源科技', start: 182, pe: 51, yield: 0.5, volatility: 0.15, beta: 1.55, drift: 0.016, color: '#8dd17e' }
  ];
  const REGIMES = {
    bull: { label: '牛市', color: 'text-rose-300', drift: 0.038, volatility: 0.052 },
    flat: { label: '盤整', color: 'text-slate-300', drift: 0.004, volatility: 0.033 },
    bear: { label: '升息熊市', color: 'text-emerald-300', drift: -0.025, volatility: 0.051 },
    crash: { label: '黑天鵝股災', color: 'text-amber-300', drift: -0.43, volatility: 0.09 }
  };
  const money = (value, decimals = 0) => `NT$ ${Number.isFinite(value) ? value.toLocaleString('zh-TW', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : '0'}`;
  const pct = (value, digits = 1) => `${value >= 0 ? '+' : ''}${Number(value || 0).toFixed(digits)}%`;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const randn = () => {
    const u = Math.max(Math.random(), 0.000001);
    const v = Math.max(Math.random(), 0.000001);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  function initialGame() {
    const prices = {};
    const stockHistory = {};
    const holdings = {};
    STOCKS.forEach((stock) => {
      prices[stock.id] = stock.start;
      stockHistory[stock.id] = [{ tick: 0, value: 100 }];
      holdings[stock.id] = { shares: 0, avgCost: 0, debt: 0, shortShares: 0, shortAvgCost: 0, openedAt: 0, shortOpenedAt: 0 };
    });
    return {
      tick: 0,
      cash: INITIAL_CASH,
      prices,
      stockHistory,
      holdings,
      benchmark: 10000,
      benchmarkHistory: [{ tick: 0, value: 100 }],
      portfolioHistory: [{ tick: 0, value: INITIAL_CASH }],
      yearStartValue: INITIAL_CASH,
      yearStartBenchmark: 10000,
      annualRecords: [],
      trades: [],
      tradeCount: 0,
      realized: { long: 0, short: 0 },
      tradeStats: { closedUnits: 0, heldUnitMonths: 0, wins: 0, closed: 0, maxLossPct: 0 },
      peakValue: INITIAL_CASH,
      maxDrawdown: 0,
      hasMarginCall: false,
      marginCallCount: 0,
      pressure: 0,
      regime: 'flat',
      crashYears: [],
      news: [{ tick: 0, text: '十年投資挑戰開始：先熟悉基本面，再決定你的第一筆交易。', kind: 'normal' }],
      settled: false,
      bankrupt: false,
      speed: 0,
      selected: STOCKS[0].id,
      orderSide: 'buy',
      quantity: '',
      leverage: 1,
      showBenchmark: true,
      showResult: false
    };
  }

  function loadGame() {
    const fresh = initialGame();
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || !Number.isInteger(saved.tick) || saved.tick < 0 || saved.tick > TOTAL_TICKS ||
          !Number.isFinite(saved.cash) || !saved.prices || !saved.holdings) return fresh;
      const loaded = { ...fresh, ...saved };
      loaded.prices = { ...fresh.prices, ...saved.prices };
      loaded.holdings = { ...fresh.holdings };
      loaded.stockHistory = { ...fresh.stockHistory };
      STOCKS.forEach(({ id }) => {
        loaded.holdings[id] = { ...fresh.holdings[id], ...(saved.holdings[id] || {}) };
        if (Array.isArray(saved.stockHistory && saved.stockHistory[id])) loaded.stockHistory[id] = saved.stockHistory[id];
      });
      loaded.speed = 0;
      loaded.showResult = false;
      if (loaded.tick >= TOTAL_TICKS || loaded.bankrupt) loaded.settled = true;
      return loaded;
    } catch (error) {
      console.warn('讀取遊戲存檔失敗，已建立新遊戲。', error);
      return fresh;
    }
  }

  function netWorth(game) {
    return game.cash + STOCKS.reduce((total, stock) => {
      const position = game.holdings[stock.id];
      return total + position.shares * game.prices[stock.id] - position.debt - position.shortShares * game.prices[stock.id];
    }, 0);
  }

  function exposure(game) {
    return STOCKS.reduce((total, stock) => {
      const position = game.holdings[stock.id];
      return total + position.shares * game.prices[stock.id] + position.shortShares * game.prices[stock.id];
    }, 0);
  }

  function availableCash(game) {
    const shortExposure = STOCKS.reduce((sum, stock) => sum + game.holdings[stock.id].shortShares * game.prices[stock.id], 0);
    return game.cash - shortExposure * 1.5;
  }

  function tradeSlippage(game, gross) {
    const worth = Math.max(1, netWorth(game));
    if (worth <= 20000000 || gross <= Math.max(1000000, worth * 0.05)) return 0;
    return Math.min(0.03, 0.001 + Math.max(0, gross / worth - 0.05) * 0.025);
  }

  function estimatedOrder(game, side, quantity, leverage = game.leverage) {
    const price = game.prices[game.selected];
    const gross = Math.max(0, Number(quantity) || 0) * price;
    const slip = tradeSlippage(game, gross);
    const executionPrice = price * (side === 'buy' || side === 'cover' ? 1 + slip : 1 - slip);
    const executionGross = Math.max(0, Number(quantity) || 0) * executionPrice;
    const fee = quantity > 0 ? Math.max(MIN_FEE, Math.floor(executionGross * FEE_RATE)) : 0;
    const tax = side === 'sell' ? Math.floor(executionGross * 0.003) : 0;
    const cashRequired = side === 'buy' ? executionGross / Math.max(1, leverage) + fee :
      side === 'cover' ? executionGross + fee : side === 'short' ? executionGross * 0.5 + fee : 0;
    return { gross: executionGross, price: executionPrice, fee, tax, slip, cashRequired };
  }

  function selectRegime(previous) {
    if (previous === 'crash') return Math.random() < 0.7 ? 'bear' : 'flat';
    if (Math.random() > 0.13) return previous;
    const roll = Math.random();
    if (roll < 0.43) return 'bull';
    if (roll < 0.72) return 'flat';
    return 'bear';
  }

  function addNews(game, text, kind = 'normal') {
    game.news = [{ tick: game.tick, text, kind }, ...game.news].slice(0, 7);
  }

  function recordTrade(game, details) {
    const trade = { tick: game.tick, ...details };
    game.trades = [trade, ...game.trades].slice(0, 200);
    game.tradeCount = (game.tradeCount || 0) + 1;
    return trade;
  }

  function tradeCloseStats(game, units, months, pnl, entryValue) {
    game.tradeStats.closedUnits += units;
    game.tradeStats.heldUnitMonths += units * Math.max(0, months);
    game.tradeStats.closed += 1;
    if (pnl > 0) game.tradeStats.wins += 1;
    if (entryValue > 0 && pnl < 0) game.tradeStats.maxLossPct = Math.max(game.tradeStats.maxLossPct, -pnl / entryValue * 100);
  }

  function executeOrder(game, side, rawQuantity) {
    const quantity = Number(rawQuantity);
    if (!Number.isInteger(quantity) || quantity <= 0) return { error: '請輸入大於 0 的整數股數。' };
    if (game.settled) return { error: '本局已結算，請重新開始新挑戰。' };
    const stockId = game.selected;
    const stock = STOCKS.find((item) => item.id === stockId);
    const position = game.holdings[stockId];
    const quote = game.prices[stockId];
    if ((side === 'sell' && quantity > position.shares) || (side === 'cover' && quantity > position.shortShares)) {
      return { error: side === 'sell' ? '持股數量不足，無法賣出。' : '放空股數不足，無法回補。' };
    }
    const costs = estimatedOrder(game, side, quantity);
    const required = side === 'buy' ? costs.gross / game.leverage + costs.fee :
      side === 'short' ? costs.gross * 0.5 + costs.fee : side === 'cover' ? costs.gross + costs.fee : 0;
    if (side === 'buy' && required > availableCash(game)) return { error: '可用現金不足，請降低股數或槓桿。' };
    if (side === 'short' && required > availableCash(game)) return { error: '放空保證金不足，請降低股數。' };
    if (side === 'cover' && costs.gross + costs.fee > game.cash) return { error: '現金不足以回補，請先降低其他部位風險。' };

    const next = {
      ...game,
      cash: game.cash,
      holdings: { ...game.holdings, [stockId]: { ...position } },
      trades: [...game.trades],
      tradeCount: game.tradeCount || game.trades.length,
      realized: { ...game.realized },
      tradeStats: { ...game.tradeStats },
      quantity: ''
    };
    const p = next.holdings[stockId];
    const shares = quantity;
    if (side === 'buy') {
      const debit = costs.gross / game.leverage + costs.fee;
      p.avgCost = (p.avgCost * p.shares + costs.gross) / (p.shares + shares);
      p.debt += costs.gross * (1 - 1 / game.leverage);
      if (!p.shares) p.openedAt = game.tick;
      p.shares += shares;
      next.cash -= debit;
    } else if (side === 'sell') {
      const debtRelease = p.debt * shares / p.shares;
      const pnl = (costs.gross - p.avgCost * shares) - costs.fee - costs.tax;
      const heldMonths = game.tick - p.openedAt;
      p.shares -= shares;
      p.debt -= debtRelease;
      next.cash += costs.gross - costs.fee - costs.tax - debtRelease;
      next.realized.long += pnl;
      tradeCloseStats(next, shares, heldMonths, pnl, p.avgCost * shares);
      if (!p.shares) { p.avgCost = 0; p.debt = 0; }
    } else if (side === 'short') {
      p.shortAvgCost = (p.shortAvgCost * p.shortShares + costs.gross) / (p.shortShares + shares);
      if (!p.shortShares) p.shortOpenedAt = game.tick;
      p.shortShares += shares;
      next.cash += costs.gross - costs.fee;
    } else {
      const pnl = (p.shortAvgCost * shares - costs.gross) - costs.fee;
      const heldMonths = game.tick - p.shortOpenedAt;
      p.shortShares -= shares;
      next.cash -= costs.gross + costs.fee;
      next.realized.short += pnl;
      tradeCloseStats(next, shares, heldMonths, pnl, p.shortAvgCost * shares);
      if (!p.shortShares) p.shortAvgCost = 0;
    }
    recordTrade(next, {
      stockId, side, shares, price: costs.price, fee: costs.fee, tax: costs.tax,
      slippage: costs.slip, realizedPnl: side === 'sell' || side === 'cover' ?
        (side === 'sell' ? (costs.gross - position.avgCost * shares) - costs.fee - costs.tax :
          (position.shortAvgCost * shares - costs.gross) - costs.fee) : 0
    });
    const action = { buy: '買進', sell: '賣出', short: '融券放空', cover: '回補' }[side];
    addNews(next, `${action} ${stock.id} ${shares.toLocaleString()} 股，成交價 ${money(costs.price, 2)}。`);
    return { game: next, message: `已${action} ${stock.id} ${shares.toLocaleString()} 股。` };
  }

  function forceLiquidation(game) {
    STOCKS.forEach((stock) => {
      const p = game.holdings[stock.id];
      const price = game.prices[stock.id];
      if (p.shares > 0) {
        const quantity = p.shares;
        const gross = quantity * price;
        const fee = Math.max(MIN_FEE, Math.floor(gross * FEE_RATE));
        const tax = Math.floor(gross * 0.003);
        const pnl = gross - p.avgCost * quantity - fee - tax;
        const debtRelease = p.debt;
        game.cash += gross - fee - tax - debtRelease;
        game.realized.long += pnl;
        tradeCloseStats(game, quantity, game.tick - p.openedAt, pnl, p.avgCost * quantity);
        recordTrade(game, { stockId: stock.id, side: 'sell', shares: quantity, price, fee, tax, slippage: 0, realizedPnl: pnl, forced: true });
        p.shares = 0; p.avgCost = 0; p.debt = 0;
      }
      if (p.shortShares > 0) {
        const quantity = p.shortShares;
        const gross = quantity * price;
        const fee = Math.max(MIN_FEE, Math.floor(gross * FEE_RATE));
        const pnl = p.shortAvgCost * quantity - gross - fee;
        game.cash -= gross + fee;
        game.realized.short += pnl;
        tradeCloseStats(game, quantity, game.tick - p.shortOpenedAt, pnl, p.shortAvgCost * quantity);
        recordTrade(game, { stockId: stock.id, side: 'cover', shares: quantity, price, fee, tax: 0, slippage: 0, realizedPnl: pnl, forced: true });
        p.shortShares = 0; p.shortAvgCost = 0;
      }
    });
    game.hasMarginCall = true;
    game.marginCallCount += 1;
    addNews(game, '維持率跌破 25%：系統已強制平倉，斷頭紀錄已登錄。', 'danger');
  }

  function advanceMonth(previous) {
    if (previous.settled) return previous;
    const next = {
      ...previous,
      tick: previous.tick + 1,
      prices: { ...previous.prices },
      holdings: Object.fromEntries(STOCKS.map((stock) => [stock.id, { ...previous.holdings[stock.id] }])),
      stockHistory: { ...previous.stockHistory },
      benchmarkHistory: [...previous.benchmarkHistory],
      portfolioHistory: [...previous.portfolioHistory],
      annualRecords: [...previous.annualRecords],
      trades: [...previous.trades],
      realized: { ...previous.realized },
      tradeStats: { ...previous.tradeStats },
      crashYears: [...previous.crashYears],
      news: [...previous.news]
    };
    const scheduledCrash = CRASH_TICKS.includes(next.tick);
    next.regime = scheduledCrash ? 'crash' : selectRegime(previous.regime);
    const regime = REGIMES[next.regime];
    let marketReturn = regime.drift + randn() * regime.volatility;
    if (scheduledCrash) {
      marketReturn = -0.43;
      const year = Math.ceil(next.tick / 12);
      next.crashYears = [...new Set([...next.crashYears, year])];
      addNews(next, '黑天鵝股災爆發：大盤加權指數單月重挫 43%，系統性風險急升！', 'danger');
    } else {
      marketReturn = clamp(marketReturn, -0.24, 0.19);
    }
    const previousWorth = netWorth(previous);
    next.benchmark = Math.max(100, previous.benchmark * (1 + marketReturn));
    next.benchmarkHistory.push({ tick: next.tick, value: next.benchmark / 10000 * 100 });
    STOCKS.forEach((stock) => {
      const noise = randn() * stock.volatility;
      const stockReturn = scheduledCrash
        ? clamp(marketReturn * stock.beta + noise * 0.42, -0.82, 0.45)
        : clamp(marketReturn * stock.beta + stock.drift + noise, -0.48, 0.42);
      const oldPrice = previous.prices[stock.id];
      const newPrice = Math.max(0.25, oldPrice * (1 + stockReturn));
      next.prices[stock.id] = newPrice;
      const p = next.holdings[stock.id];
      const dividend = newPrice * stock.yield / 100 / 12;
      next.cash += p.shares * dividend - p.shortShares * dividend;
      next.stockHistory[stock.id] = [...previous.stockHistory[stock.id], { tick: next.tick, value: newPrice / stock.start * 100 }];
    });
    if (!scheduledCrash && next.tick % 3 === 0 && Math.random() < 0.28) {
      const stock = STOCKS[Math.floor(Math.random() * STOCKS.length)];
      const positive = Math.random() > 0.48;
      const headline = positive ? '財報優於市場預期，法人調升獲利展望。' : '營收低於預期，市場重新評估公司前景。';
      addNews(next, `${stock.id}：${headline}`, positive ? 'good' : 'warning');
    }
    if (next.tick < TOTAL_TICKS && CRASH_TICKS.includes(next.tick + 1)) {
      addNews(next, '風險警示：下月市場將遭遇重大系統性衝擊，請檢視槓桿與部位。', 'warning');
    }
    const currentWorth = netWorth(next);
    const grossExposure = exposure(next);
    const debt = STOCKS.reduce((sum, stock) => sum + next.holdings[stock.id].debt, 0);
    const shortLiability = STOCKS.reduce((sum, stock) => sum + next.holdings[stock.id].shortShares * next.prices[stock.id], 0);
    if (debt + shortLiability > 0 && currentWorth < (debt + shortLiability) * 0.25) forceLiquidation(next);
    const worthAfterRisk = netWorth(next);
    next.peakValue = Math.max(previous.peakValue, worthAfterRisk);
    const drawdown = next.peakValue > 0 ? (next.peakValue - worthAfterRisk) / next.peakValue : 1;
    next.maxDrawdown = Math.max(previous.maxDrawdown, drawdown);
    const portfolioExposureRatio = worthAfterRisk > 0 ? grossExposure / worthAfterRisk : 2;
    const monthlyLoss = previousWorth > 0 ? (previousWorth - worthAfterRisk) / previousWorth : 0;
    next.pressure = clamp(previous.pressure +
      (portfolioExposureRatio > 0.85 ? 8 : 0) +
      (debt > Math.max(0, worthAfterRisk) * 0.35 ? 10 : 0) +
      (monthlyLoss > 0.08 ? 13 : 0) -
      (portfolioExposureRatio < 0.35 && monthlyLoss < 0.02 ? 6 : 0), 0, 100);
    if (!scheduledCrash && next.pressure >= 55 && Math.random() < 0.36) {
      const rumors = [
        '網路傳聞：神秘資金即將全面進場（未經證實）。',
        '市場耳語：某公司可能獲得獨家大單，消息尚未確認。',
        '社群瘋傳：分析師預測大盤下週必定反彈，請審慎查證。'
      ];
      addNews(next, rumors[Math.floor(Math.random() * rumors.length)], 'rumor');
    }
    next.portfolioHistory.push({ tick: next.tick, value: worthAfterRisk });
    if (worthAfterRisk <= 0) {
      next.bankrupt = true;
      next.settled = true;
      next.speed = 0;
      next.showResult = true;
      addNews(next, '淨資產已歸零，本局提前結束。', 'danger');
    }
    if (next.tick % 12 === 0) {
      const year = next.tick / 12;
      const playerReturn = next.yearStartValue ? (worthAfterRisk / next.yearStartValue - 1) * 100 : -100;
      const marketReturnYear = next.yearStartBenchmark ? (next.benchmark / next.yearStartBenchmark - 1) * 100 : 0;
      next.annualRecords.push({
        year,
        playerReturn,
        benchmarkReturn: marketReturnYear,
        beat: playerReturn > marketReturnYear,
        crashYear: next.crashYears.includes(year)
      });
      next.yearStartValue = worthAfterRisk;
      next.yearStartBenchmark = next.benchmark;
      addNews(next, `第 ${year} 年結算：你的年報酬 ${pct(playerReturn)}，大盤 ${pct(marketReturnYear)}。`, 'normal');
    }
    if (next.tick >= TOTAL_TICKS) {
      next.settled = true;
      next.speed = 0;
      next.showResult = true;
      addNews(next, '十年投資挑戰結束，開始檢視你的績效與投資紀律。', 'good');
    }
    return next;
  }

  function finalMetrics(game) {
    const value = netWorth(game);
    const alphaYears = game.annualRecords.filter((row) => row.beat).length;
    const winRate = game.tradeStats.closed ? game.tradeStats.wins / game.tradeStats.closed : 0;
    const openUnits = STOCKS.reduce((units, stock) => units + game.holdings[stock.id].shares + game.holdings[stock.id].shortShares, 0);
    const openUnitMonths = STOCKS.reduce((months, stock) => {
      const position = game.holdings[stock.id];
      return months + position.shares * Math.max(0, game.tick - position.openedAt) +
        position.shortShares * Math.max(0, game.tick - position.shortOpenedAt);
    }, 0);
    const totalHeldUnits = game.tradeStats.closedUnits + openUnits;
    const avgHoldingMonths = totalHeldUnits
      ? (game.tradeStats.heldUnitMonths + openUnitMonths) / totalHeldUnits
      : 0;
    const years = Math.max(1, game.tick / 12);
    const totalProfit = value - INITIAL_CASH;
    const openShortProfit = STOCKS.reduce((profit, stock) => {
      const position = game.holdings[stock.id];
      return profit + (position.shortAvgCost - game.prices[stock.id]) * position.shortShares;
    }, 0);
    const shortShare = totalProfit > 0 ? (game.realized.short + openShortProfit) / totalProfit : 0;
    const crashBest = game.annualRecords.filter((row) => row.crashYear).reduce((best, row) => Math.max(best, row.playerReturn), -Infinity);
    const bestYear = game.annualRecords.reduce((best, row) => Math.max(best, row.playerReturn), -Infinity);
    const gates = [
      { label: '最終總資產突破 1 億元', pass: value > 100000000, value: money(value) },
      { label: '至少 7 個年度擊敗大盤', pass: alphaYears >= 7, value: `${alphaYears} / ${game.annualRecords.length} 年` },
      { label: '最大回撤不超過 25%', pass: game.maxDrawdown <= 0.25, value: `${(game.maxDrawdown * 100).toFixed(1)}%` },
      { label: '零斷頭紀錄', pass: !game.hasMarginCall, value: game.hasMarginCall ? `${game.marginCallCount} 次` : '完美' }
    ];
    let title = '韭菜散戶';
    if (game.bankrupt) title = '傾家蕩產';
    else if (value >= INITIAL_CASH * 20) title = '傳奇賭徒';
    else if (value >= INITIAL_CASH) title = '穩健投資人';
    if (gates.every((gate) => gate.pass)) {
      if (avgHoldingMonths > 36 && (game.tradeCount || game.trades.length) / years < 8) title = '價值投資之神';
      else if (game.tradeStats.maxLossPct <= 5 && bestYear > 45) title = '趨勢波段之神';
      else if (shortShare > 0.4 && crashBest === bestYear) title = '危機大空頭';
      else if ((game.tradeCount || game.trades.length) >= 120 && avgHoldingMonths <= 1 && winRate > 0.55) title = '極速當沖之神';
      else title = '全方位股神';
    }
    const scores = [
      clamp(35 + Math.max(-35, Math.log10(Math.max(0.01, value / INITIAL_CASH)) * 30), 0, 100),
      clamp(100 - game.maxDrawdown * 220 - (game.hasMarginCall ? 35 : 0), 0, 100),
      clamp(25 + alphaYears * 9 + winRate * 20, 0, 100),
      clamp(45 + (game.crashYears.length ? 15 : 0) + (crashBest > 0 ? Math.min(35, crashBest * 0.35) : 0) - game.marginCallCount * 20, 0, 100),
      clamp(100 - game.marginCallCount * 35 - Math.max(0, game.pressure - 50) * 0.5 - Math.max(0, (game.tradeCount || game.trades.length) / Math.max(1, game.tick) - 5) * 5, 0, 100)
    ];
    return { value, alphaYears, winRate, avgHoldingMonths, gates, title, scores };
  }

  function Icon({ name, size = 16, className = '' }) {
    return h('i', { 'data-lucide': name, className: `inline-block align-middle ${className}`, style: { width: size, height: size } });
  }

  function App() {
    const [game, setGame] = useState(loadGame);
    const [toast, setToast] = useState('');
    const [confirmReset, setConfirmReset] = useState(false);
    const chartRef = useRef(null);
    const radarRef = useRef(null);
    const lineChart = useRef(null);
    const radarChart = useRef(null);
    const stock = STOCKS.find((item) => item.id === game.selected) || STOCKS[0];
    const selectedPosition = game.holdings[stock.id];
    const worth = netWorth(game);
    const totalReturn = (worth / INITIAL_CASH - 1) * 100;
    const benchmarkReturn = (game.benchmark / 10000 - 1) * 100;
    const currentYear = Math.min(10, Math.floor(game.tick / 12) + (game.tick % 12 === 0 && game.tick > 0 ? 0 : 1));
    const currentMonth = game.tick % 12 === 0 && game.tick > 0 ? 12 : game.tick % 12;
    const activeCount = STOCKS.filter((item) => game.holdings[item.id].shares || game.holdings[item.id].shortShares).length;
    const orderEstimate = estimatedOrder(game, game.orderSide, Number(game.quantity) || 0);
    const perf = game.settled ? finalMetrics(game) : null;
    const holdingsRows = useMemo(() => STOCKS.map((item) => {
      const p = game.holdings[item.id];
      const price = game.prices[item.id];
      const longPnl = (price - p.avgCost) * p.shares;
      const shortPnl = (p.shortAvgCost - price) * p.shortShares;
      return { stock: item, position: p, price, longPnl, shortPnl, marketValue: p.shares * price + p.shortShares * price };
    }).filter((row) => row.position.shares || row.position.shortShares), [game.holdings, game.prices]);

    useEffect(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(game)); }
      catch (error) { console.error('儲存遊戲資料失敗。', error); setToast('無法儲存進度，請檢查瀏覽器儲存空間。'); }
    }, [game]);

    useEffect(() => {
      if (!game.speed || game.settled) return undefined;
      const timer = window.setInterval(() => setGame((current) => advanceMonth(current)), Math.max(120, 1100 / game.speed));
      return () => window.clearInterval(timer);
    }, [game.speed, game.settled]);

    useEffect(() => {
      if (!chartRef.current || !window.Chart) return;
      const history = game.stockHistory[game.selected] || [];
      const benchmark = game.benchmarkHistory;
      const datasets = [{
        label: stock.id,
        data: history.map((point) => ({ x: point.tick, y: point.value })),
        borderColor: stock.color,
        backgroundColor: `${stock.color}20`,
        fill: true,
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.25
      }];
      if (game.showBenchmark) datasets.push({
        label: '大盤加權指數',
        data: benchmark.map((point) => ({ x: point.tick, y: point.value })),
        borderColor: '#75869d',
        borderDash: [5, 5],
        borderWidth: 1.5,
        pointRadius: 0,
        fill: false,
        tension: 0.2
      });
      if (!lineChart.current) {
        lineChart.current = new Chart(chartRef.current, {
          type: 'line',
          data: { datasets },
          options: {
            responsive: true, maintainAspectRatio: false, animation: false,
            interaction: { intersect: false, mode: 'index' },
            plugins: { legend: { display: false }, tooltip: { backgroundColor: '#111827', titleColor: '#9aa9bd', bodyColor: '#e7edf5', displayColors: true, callbacks: { title: (items) => `第 ${items[0]?.parsed.x || 0} 個月` } } },
            scales: {
              x: { type: 'linear', min: Math.max(0, game.tick - 48), max: Math.max(48, game.tick), grid: { color: '#1e2938' }, ticks: { color: '#718096', stepSize: 12, callback: (v) => v === 0 ? '起點' : `${Math.ceil(v / 12)}年` } },
              y: { grid: { color: '#1e2938' }, ticks: { color: '#718096', callback: (v) => `${v}` }, title: { display: true, text: '報酬走勢（起始 = 100）', color: '#6f8095', font: { size: 10 } } }
            }
          }
        });
      } else {
        lineChart.current.data.datasets = datasets;
        lineChart.current.options.scales.x.min = Math.max(0, game.tick - 48);
        lineChart.current.options.scales.x.max = Math.max(48, game.tick);
        lineChart.current.update('none');
      }
    }, [game.stockHistory, game.benchmarkHistory, game.selected, game.showBenchmark, game.tick, stock]);

    useEffect(() => {
      if (!game.showResult || !perf || !radarRef.current || !window.Chart) return undefined;
      if (radarChart.current) radarChart.current.destroy();
      radarChart.current = new Chart(radarRef.current, {
        type: 'radar',
        data: {
          labels: ['獲利能力', '風險控管', '選股眼光', '逆境生存', '交易紀律'],
          datasets: [{ data: perf.scores, backgroundColor: 'rgba(94, 234, 212, .16)', borderColor: '#5eead4', pointBackgroundColor: '#e4bd70', pointRadius: 3, borderWidth: 2 }]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { r: { min: 0, max: 100, ticks: { display: false, stepSize: 20 }, grid: { color: '#263447' }, angleLines: { color: '#263447' }, pointLabels: { color: '#bac6d6', font: { size: 11 } } } }
        }
      });
      return () => { if (radarChart.current) radarChart.current.destroy(); radarChart.current = null; };
    }, [game.showResult, perf && perf.title]);

    useEffect(() => {
      if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons();
    });

    useEffect(() => {
      if (!toast) return undefined;
      const timer = window.setTimeout(() => setToast(''), 3000);
      return () => window.clearTimeout(timer);
    }, [toast]);

    const update = (key, value) => setGame((current) => ({ ...current, [key]: value }));
    const notifyOrder = () => {
      const result = executeOrder(game, game.orderSide, game.quantity);
      if (result.error) { setToast(result.error); return; }
      setGame(result.game);
      setToast(result.message);
    };
    const changeSide = (side) => update('orderSide', side);
    const setQuickQty = (ratio) => {
      const price = game.prices[game.selected];
      const freeCash = Math.max(0, availableCash(game));
      let max = game.orderSide === 'buy' ? Math.floor(freeCash * game.leverage / price) :
        game.orderSide === 'short' ? Math.floor(freeCash * 2 / price) :
          game.orderSide === 'sell' ? selectedPosition.shares : selectedPosition.shortShares;
      while (max > 0 && game.orderSide === 'buy' && estimatedOrder(game, 'buy', max).cashRequired > freeCash) max -= 1;
      while (max > 0 && game.orderSide === 'short' && estimatedOrder(game, 'short', max).cashRequired > freeCash) max -= 1;
      const value = ratio === 'all' ? max : Math.floor(max * ratio);
      update('quantity', value > 0 ? String(value) : '');
    };
    const nextTick = () => setGame((current) => advanceMonth(current));
    const restart = () => {
      if (confirmReset) {
        localStorage.removeItem(STORAGE_KEY);
        setGame(initialGame());
        setConfirmReset(false);
        setToast('新挑戰已開始，祝你投資順利。');
      } else setConfirmReset(true);
    };
    const sideLabels = { buy: '買進', sell: '賣出', short: '融券放空', cover: '回補' };
    const sideColors = { buy: 'bg-rose-500 hover:bg-rose-400', sell: 'bg-emerald-600 hover:bg-emerald-500', short: 'bg-amber-500 hover:bg-amber-400', cover: 'bg-sky-600 hover:bg-sky-500' };
    const yearProgress = game.tick / TOTAL_TICKS * 100;
    const leverage = STOCKS.reduce((sum, item) => sum + game.holdings[item.id].debt, 0);
    const shortValue = STOCKS.reduce((sum, item) => sum + game.holdings[item.id].shortShares * game.prices[item.id], 0);
    const maintenance = leverage + shortValue > 0 ? clamp(worth / (leverage + shortValue) * 100, 0, 100) : 100;
    const estimatedFeeAndSlip = orderEstimate.fee + orderEstimate.gross * orderEstimate.slip + orderEstimate.tax;

    return h(React.Fragment, null,
      h('div', { className: 'min-h-screen bg-[#090e17] text-slate-100' },
        h('header', { className: 'sticky top-0 z-30 border-b border-slate-800/90 bg-[#0b111c]/95 backdrop-blur-xl' },
          h('div', { className: 'mx-auto flex max-w-[1700px] flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-7' },
            h('div', { className: 'flex items-center gap-3' },
              h('div', { className: 'grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-amber-200 to-amber-600 text-lg font-black text-slate-950' }, '股'),
              h('div', null, h('div', { className: 'font-extrabold tracking-wide' }, '股神模擬器'), h('div', { className: 'text-[10px] tracking-[.22em] text-slate-500' }, '十年投資挑戰'))
            ),
            h('div', { className: 'flex flex-wrap items-center gap-2 text-xs' },
              h('span', { className: 'rounded-full border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-300' }, `第 ${currentYear} 年 · ${currentMonth || (game.tick === TOTAL_TICKS ? 12 : 1)} 月`),
              h('span', { className: `rounded-full border border-slate-700 bg-slate-900 px-3 py-1.5 ${REGIMES[game.regime].color}` }, REGIMES[game.regime].label),
              game.tick < TOTAL_TICKS && CRASH_TICKS.includes(game.tick + 1) && h('span', { className: 'animate-pulse rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-amber-200' }, '下月系統性風險警示')
            ),
            h('div', { className: 'flex items-center gap-2' },
              h('div', { className: 'hidden items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1 sm:flex' },
                [[0, '暫停'], [1, '1×'], [2, '2×'], [5, '5×']].map(([speed, label]) =>
                  h('button', { key: speed, onClick: () => update('speed', speed), disabled: game.settled, className: `rounded-md px-2.5 py-1.5 text-xs transition ${game.speed === speed ? 'bg-teal-400/15 text-teal-200' : 'text-slate-500 hover:text-white'} disabled:opacity-40` }, label))
              ),
              h('button', { onClick: restart, className: 'grid h-9 w-9 place-items-center rounded-lg border border-slate-700 text-slate-400 hover:border-rose-400/50 hover:text-rose-200', title: confirmReset ? '再次點擊確認重置' : '重新開始' }, h(Icon, { name: 'rotate-ccw' })),
              game.settled && h('button', { onClick: () => update('showResult', true), className: 'rounded-lg border border-teal-300/30 bg-teal-300/10 px-3 py-2 text-xs font-semibold text-teal-100 hover:bg-teal-300/20' }, '查看結算')
            )
          ),
          h('div', { className: 'h-0.5 bg-slate-900' }, h('div', { className: 'h-full bg-gradient-to-r from-teal-400 to-sky-400 transition-all', style: { width: `${yearProgress}%` } }))
        ),
        h('main', { className: 'mx-auto grid max-w-[1700px] gap-4 px-3 py-4 sm:px-5 lg:grid-cols-[minmax(245px,290px)_minmax(400px,1fr)_minmax(290px,340px)] lg:px-7 lg:py-6' },
          h('aside', { className: 'order-2 space-y-4 lg:order-1' },
            h('section', { className: 'panel overflow-hidden' },
              h('div', { className: 'flex items-center justify-between border-b border-slate-800 px-4 py-4' },
                h('div', null, h('div', { className: 'eyebrow' }, '市場觀察'), h('h2', { className: 'mt-1 text-sm font-bold' }, '虛擬股票清單')),
                h('span', { className: 'rounded-full bg-slate-800 px-2 py-1 text-[10px] text-slate-400' }, `${STOCKS.length} 檔`)
              ),
              h('div', { className: 'max-h-[690px] overflow-auto' }, STOCKS.map((item) => {
                const change = (game.prices[item.id] / item.start - 1) * 100;
                const selected = item.id === game.selected;
                return h('button', { key: item.id, onClick: () => update('selected', item.id), className: `w-full border-b border-slate-800/70 px-4 py-3 text-left transition hover:bg-slate-800/50 ${selected ? 'bg-teal-400/[.07] shadow-[inset_2px_0_0_#5eead4]' : ''}` },
                  h('div', { className: 'flex items-start justify-between gap-2' },
                    h('div', null, h('div', { className: 'flex items-center gap-2 text-xs font-bold' }, h('span', { className: 'h-2 w-2 rounded-full', style: { backgroundColor: item.color } }), item.id), h('div', { className: 'mt-1 text-[10px] text-slate-500' }, item.sector)),
                    h('div', { className: 'text-right' }, h('div', { className: 'font-mono text-xs' }, money(game.prices[item.id], 2)), h('div', { className: `mt-1 font-mono text-[10px] ${change >= 0 ? 'text-rose-300' : 'text-emerald-300'}` }, pct(change)))
                  ),
                  h('div', { className: 'mt-3 grid grid-cols-3 gap-1 text-[9px] text-slate-500' },
                    h('span', null, `本益比 ${item.pe}×`), h('span', null, `殖利率 ${item.yield}%`), h('span', null, `波動 ${(item.volatility * 100).toFixed(1)}%`)
                  )
                );
              }))
            ),
            h('section', { className: 'panel p-4' },
              h('div', { className: 'flex items-center justify-between' }, h('div', null, h('div', { className: 'eyebrow' }, '風險監控'), h('h2', { className: 'mt-1 text-sm font-bold' }, '槓桿維持率')), h(Icon, { name: 'shield-alert', className: maintenance < 50 ? 'text-rose-300' : 'text-teal-300' })),
              h('div', { className: 'mt-4 flex items-end justify-between' }, h('strong', { className: `font-mono text-2xl ${maintenance < 25 ? 'text-rose-300' : 'text-slate-100'}` }, `${maintenance.toFixed(0)}%`), h('span', { className: 'text-[10px] text-slate-500' }, '強制平倉門檻 25%')),
              h('div', { className: 'mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800' }, h('div', { className: `h-full rounded-full ${maintenance < 35 ? 'bg-rose-400' : 'bg-teal-400'}`, style: { width: `${clamp(maintenance, 0, 100)}%` } })),
              h('p', { className: 'mt-3 text-[10px] leading-relaxed text-slate-500' }, `壓力指數 ${game.pressure}/100 · ${game.hasMarginCall ? `已有 ${game.marginCallCount} 次斷頭` : '尚無斷頭紀錄'}`)
            )
          ),
          h('section', { className: 'order-1 min-w-0 space-y-4 lg:order-2' },
            h('section', { className: 'grid grid-cols-2 gap-3 xl:grid-cols-4' },
              [
                ['總資產', money(worth), totalReturn >= 0 ? `累計 ${pct(totalReturn)}` : `累計 ${pct(totalReturn)}`, 'wallet', totalReturn >= 0 ? 'text-rose-300' : 'text-emerald-300'],
                ['可用現金', money(Math.max(0, availableCash(game))), `現金餘額 ${money(game.cash)}`, 'banknote', 'text-sky-300'],
                ['即時最大回撤', `${(game.maxDrawdown * 100).toFixed(1)}%`, `歷史高點 ${money(game.peakValue)}`, 'trending-down', game.maxDrawdown > 0.25 ? 'text-rose-300' : 'text-amber-200'],
                ['大盤 / 玩家報酬', `${pct(benchmarkReturn)} / ${pct(totalReturn)}`, `大盤指數 ${game.benchmark.toFixed(0)}`, 'chart-no-axes-combined', 'text-teal-200']
              ].map(([label, value, sub, icon, color]) => h('div', { className: 'panel min-w-0 p-3 sm:p-4', key: label },
                h('div', { className: 'flex items-center justify-between gap-2 text-[10px] text-slate-500' }, label, h(Icon, { name: icon, size: 14, className: color })),
                h('div', { className: 'mt-2 truncate font-mono text-base font-semibold sm:text-lg' }, value),
                h('div', { className: 'mt-1 truncate text-[9px] text-slate-500' }, sub)
              ))
            ),
            h('section', { className: 'panel p-4 sm:p-5' },
              h('div', { className: 'flex flex-wrap items-start justify-between gap-3' },
                h('div', null, h('div', { className: 'eyebrow' }, '個股走勢'), h('h1', { className: 'mt-1 text-lg font-bold sm:text-xl' }, stock.id), h('div', { className: 'mt-1 text-[11px] text-slate-500' }, `${stock.sector} · ${stock.id}`)),
                h('div', { className: 'text-right' }, h('div', { className: 'font-mono text-xl font-semibold sm:text-2xl' }, money(game.prices[stock.id], 2)), h('div', { className: `mt-1 font-mono text-xs ${(game.prices[stock.id] / stock.start - 1) >= 0 ? 'text-rose-300' : 'text-emerald-300'}` }, `自遊戲開始 ${pct((game.prices[stock.id] / stock.start - 1) * 100)}`))
              ),
              h('div', { className: 'mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3' },
                h('div', { className: 'flex flex-wrap gap-3 text-[10px] text-slate-400' }, h('span', null, `PE ${stock.pe}×`), h('span', null, `殖利率 ${stock.yield}%`), h('span', null, `月波動 ${(stock.volatility * 100).toFixed(1)}%`)),
                h('label', { className: 'flex cursor-pointer items-center gap-2 text-[10px] text-slate-400' }, h('input', { type: 'checkbox', checked: game.showBenchmark, onChange: (event) => update('showBenchmark', event.target.checked), className: 'accent-teal-300' }), '大盤對照')
              ),
              h('div', { className: 'chart-wrap mt-3' }, h('canvas', { ref: chartRef, 'aria-label': '個股與大盤報酬走勢圖' }))
            ),
            h('section', { className: 'panel overflow-hidden' },
              h('div', { className: 'flex items-center justify-between border-b border-slate-800 px-4 py-3' }, h('div', { className: 'flex items-center gap-2 text-xs font-bold' }, h(Icon, { name: 'radio', size: 14, className: 'text-amber-200' }), '財經快訊'), h('span', { className: 'text-[9px] text-slate-600' }, '市場情緒 · 公司財報')),
              h('div', { className: 'divide-y divide-slate-800/70' }, game.news.slice(0, 4).map((item, index) =>
                h('div', { key: `${item.tick}-${index}`, className: 'flex gap-3 px-4 py-2.5' },
                  h('span', { className: `mt-1.5 h-1.5 w-1.5 flex-none rounded-full ${item.kind === 'danger' ? 'bg-rose-400' : item.kind === 'rumor' ? 'bg-amber-300' : item.kind === 'good' ? 'bg-teal-300' : 'bg-slate-500'}` }),
                  h('div', { className: `text-[10px] leading-relaxed ${item.kind === 'danger' ? 'text-rose-200' : item.kind === 'rumor' ? 'text-amber-200' : 'text-slate-400'}` }, item.text)
                )
              ))
            ),
            h('section', { className: 'panel overflow-hidden' },
              h('div', { className: 'flex items-center justify-between px-4 py-3' }, h('h2', { className: 'text-xs font-bold' }, '年度績效紀錄'), h('span', { className: 'text-[10px] text-slate-500' }, `${game.annualRecords.filter((row) => row.beat).length} 年跑贏大盤`)),
              h('div', { className: 'overflow-x-auto' }, h('table', { className: 'w-full min-w-[470px] text-left text-[10px]' },
                h('thead', { className: 'bg-slate-950/50 text-slate-500' }, h('tr', null, ['年度', '玩家報酬', '大盤報酬', '超額表現'].map((label) => h('th', { key: label, className: 'px-4 py-2 font-medium' }, label)))),
                h('tbody', null, game.annualRecords.length ? game.annualRecords.map((row) => h('tr', { key: row.year, className: 'border-t border-slate-800/70' },
                  h('td', { className: 'px-4 py-2.5 text-slate-300' }, `第 ${row.year} 年`, row.crashYear && h('span', { className: 'ml-2 text-amber-200' }, '股災')),
                  h('td', { className: `px-4 py-2.5 font-mono ${row.playerReturn >= 0 ? 'text-rose-300' : 'text-emerald-300'}` }, pct(row.playerReturn)),
                  h('td', { className: `px-4 py-2.5 font-mono ${row.benchmarkReturn >= 0 ? 'text-rose-300' : 'text-emerald-300'}` }, pct(row.benchmarkReturn)),
                  h('td', { className: `px-4 py-2.5 ${row.beat ? 'text-teal-200' : 'text-slate-600'}` }, row.beat ? '跑贏' : '落後')
                )) : h('tr', null, h('td', { colSpan: 4, className: 'px-4 py-5 text-center text-slate-600' }, '每滿 12 個月結算一次年度績效。')))
              ))
            )
          ),
          h('aside', { className: 'order-3 space-y-4' },
            h('section', { className: 'panel p-4 sm:p-5' },
              h('div', { className: 'flex items-start justify-between' }, h('div', null, h('div', { className: 'eyebrow' }, '資產配置'), h('h2', { className: 'mt-1 text-sm font-bold' }, '下單交易')), h(Icon, { name: 'arrow-left-right', className: 'text-slate-500' })),
              h('div', { className: 'mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3' }, h('div', { className: 'flex justify-between gap-2 text-xs' }, h('span', { className: 'text-slate-400' }, stock.id), h('strong', { className: 'font-mono' }, money(game.prices[stock.id], 2))), h('div', { className: 'mt-1 text-[9px] text-slate-600' }, `${stock.sector} · PE ${stock.pe} · 殖利率 ${stock.yield}%`)),
              h('div', { className: 'mt-3 grid grid-cols-2 gap-1 rounded-lg bg-slate-950 p-1' }, [['buy', '買進'], ['sell', '賣出'], ['short', '融券放空'], ['cover', '回補']].map(([side, label]) =>
                h('button', { key: side, onClick: () => changeSide(side), className: `rounded-md px-2 py-2 text-[10px] transition ${game.orderSide === side ? side === 'buy' ? 'bg-rose-500/15 text-rose-200' : side === 'sell' ? 'bg-emerald-500/15 text-emerald-200' : side === 'short' ? 'bg-amber-500/15 text-amber-200' : 'bg-sky-500/15 text-sky-200' : 'text-slate-500 hover:text-slate-200'}` }, label)
              )),
              h('label', { className: 'mt-4 flex items-center justify-between text-[10px] text-slate-400', htmlFor: 'quantity' }, '委託股數', h('span', { className: 'text-slate-600' }, '整股')),
              h('input', { id: 'quantity', type: 'number', min: '1', step: '1', value: game.quantity, onChange: (event) => update('quantity', event.target.value), placeholder: '輸入股數', className: 'mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 font-mono text-sm outline-none transition focus:border-teal-400/70' }),
              h('div', { className: 'mt-2 grid grid-cols-3 gap-2' }, [['25%', 0.25], ['50%', 0.5], ['全數', 'all']].map(([label, ratio]) => h('button', { key: label, onClick: () => setQuickQty(ratio), className: 'rounded-md border border-slate-800 bg-slate-900 py-1.5 text-[10px] text-slate-400 hover:border-slate-600 hover:text-white' }, label))),
              h('div', { className: `mt-4 rounded-lg border p-3 ${game.orderSide === 'buy' ? 'border-rose-400/20 bg-rose-400/[.04]' : game.orderSide === 'short' ? 'border-amber-400/20 bg-amber-400/[.04]' : 'border-slate-800 bg-slate-950/50'}` },
                h('div', { className: 'flex items-center justify-between text-[10px] text-slate-500' }, '融資槓桿', h('strong', { className: 'font-mono text-amber-200' }, `${Number(game.leverage).toFixed(1)}×`)),
                h('input', { type: 'range', min: '1', max: '3', step: '0.5', value: game.leverage, onChange: (event) => update('leverage', Number(event.target.value)), className: 'mt-2 w-full accent-amber-300', 'aria-label': '融資槓桿倍數' }),
                h('div', { className: 'flex justify-between text-[9px] text-slate-600' }, h('span', null, '現股 1×'), h('span', null, '融資 3×'))
              ),
              h('div', { className: 'mt-4 space-y-2 border-t border-slate-800 pt-3 text-[10px]' },
                h('div', { className: 'flex justify-between text-slate-500' }, h('span', null, '預估成交金額'), h('span', { className: 'font-mono text-slate-300' }, money(orderEstimate.gross))),
                h('div', { className: 'flex justify-between text-slate-500' }, h('span', null, '手續費 / 證交稅'), h('span', { className: 'font-mono text-slate-300' }, `${money(orderEstimate.fee)} / ${money(orderEstimate.tax)}`)),
                h('div', { className: 'flex justify-between text-slate-500' }, h('span', null, '預估滑價成本'), h('span', { className: `font-mono ${orderEstimate.slip ? 'text-amber-200' : 'text-slate-400'}` }, `${money(orderEstimate.gross * orderEstimate.slip)}${orderEstimate.slip ? ` (${(orderEstimate.slip * 100).toFixed(2)}%)` : ' —'}`)),
                h('div', { className: 'flex justify-between border-t border-slate-800 pt-2 text-slate-400' }, h('span', null, game.orderSide === 'sell' || game.orderSide === 'short' ? '預估費用合計' : '預估所需現金'), h('strong', { className: 'font-mono text-slate-100' }, game.orderSide === 'sell' ? money(orderEstimate.fee + orderEstimate.tax + orderEstimate.gross * orderEstimate.slip) : money(game.orderSide === 'short' ? orderEstimate.cashRequired : game.orderSide === 'cover' ? orderEstimate.cashRequired : orderEstimate.cashRequired)))
              ),
              h('button', { onClick: notifyOrder, disabled: game.settled || !game.quantity, className: `mt-4 w-full rounded-lg py-3 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${sideColors[game.orderSide]}` }, `確認${sideLabels[game.orderSide]}`),
              h('p', { className: 'mt-2 text-center text-[9px] leading-relaxed text-slate-600' }, '大資產（超過 2,000 萬）且單筆委託過大時將產生額外滑價。')
            ),
            h('section', { className: 'panel p-4' },
              h('div', { className: 'flex items-center justify-between' }, h('div', null, h('div', { className: 'eyebrow' }, '持倉與損益'), h('h2', { className: 'mt-1 text-sm font-bold' }, '目前持倉')), h('span', { className: 'rounded-full border border-slate-700 px-2 py-1 text-[9px] text-slate-500' }, `${activeCount} 檔`)),
              holdingsRows.length ? h('div', { className: 'mt-3 space-y-2' }, holdingsRows.map(({ stock: item, position, price, longPnl, shortPnl }) => h('div', { key: item.id, className: 'rounded-lg border border-slate-800 bg-slate-950/50 p-3' },
                h('div', { className: 'flex justify-between gap-2' }, h('strong', { className: 'text-[10px]' }, item.id), h('span', { className: 'font-mono text-[10px] text-slate-400' }, money(price, 2))),
                position.shares > 0 && h('div', { className: 'mt-2 flex justify-between text-[9px]' }, h('span', { className: 'text-slate-500' }, `多單 ${position.shares.toLocaleString()} 股 · 均價 ${money(position.avgCost, 2)}`), h('span', { className: longPnl >= 0 ? 'text-rose-300' : 'text-emerald-300' }, money(longPnl))),
                position.shortShares > 0 && h('div', { className: 'mt-2 flex justify-between text-[9px]' }, h('span', { className: 'text-slate-500' }, `空單 ${position.shortShares.toLocaleString()} 股 · 均價 ${money(position.shortAvgCost, 2)}`), h('span', { className: shortPnl >= 0 ? 'text-rose-300' : 'text-emerald-300' }, money(shortPnl)))
              ))) : h('div', { className: 'mt-3 rounded-lg border border-dashed border-slate-800 py-6 text-center text-[10px] text-slate-600' }, '尚無持倉，挑選標的開始你的投資策略。'),
              h('div', { className: 'mt-3 grid grid-cols-2 gap-2 border-t border-slate-800 pt-3 text-[9px]' }, h('div', null, h('div', { className: 'text-slate-600' }, '融資負債'), h('div', { className: 'mt-1 font-mono text-slate-300' }, money(leverage))), h('div', null, h('div', { className: 'text-slate-600' }, '空單市值'), h('div', { className: 'mt-1 font-mono text-slate-300' }, money(shortValue)))
              )
            ),
            h('section', { className: 'panel p-4' },
              h('div', { className: 'flex items-center justify-between' }, h('div', null, h('div', { className: 'eyebrow' }, '操作紀錄'), h('h2', { className: 'mt-1 text-sm font-bold' }, '最近交易')), h('span', { className: 'text-[9px] text-slate-600' }, `${game.tradeCount || game.trades.length} 筆`)),
              game.trades.length ? h('div', { className: 'mt-3 max-h-48 space-y-2 overflow-auto' }, game.trades.slice(0, 8).map((trade, index) => h('div', { key: `${trade.tick}-${index}`, className: 'flex items-center justify-between gap-2 border-b border-slate-800/70 pb-2 text-[9px]' },
                h('div', null, h('div', { className: 'text-slate-300' }, `${trade.stockId} · ${{ buy: '買進', sell: '賣出', short: '放空', cover: '回補' }[trade.side]}`), h('div', { className: 'mt-1 text-slate-600' }, `第 ${Math.ceil(Math.max(1, trade.tick) / 12)} 年 · ${trade.shares} 股${trade.forced ? ' · 強制平倉' : ''}`)),
                h('div', { className: 'text-right font-mono text-slate-400' }, money(trade.price, 2), trade.realizedPnl !== 0 && h('div', { className: trade.realizedPnl >= 0 ? 'mt-1 text-rose-300' : 'mt-1 text-emerald-300' }, money(trade.realizedPnl)))
              ))) : h('div', { className: 'mt-4 text-center text-[10px] text-slate-600' }, '交易紀錄會顯示在這裡。')
            ),
            h('section', { className: 'panel p-4' },
              h('div', { className: 'flex items-center justify-between gap-2' }, h('div', null, h('div', { className: 'eyebrow' }, '市場時間'), h('div', { className: 'mt-1 text-xs font-semibold' }, game.tick >= TOTAL_TICKS ? '十年挑戰完成' : `第 ${currentYear} 年第 ${currentMonth || 1} 月`)), h('button', { onClick: nextTick, disabled: game.settled, className: 'rounded-lg border border-teal-300/30 bg-teal-300/10 px-3 py-2 text-[10px] font-semibold text-teal-100 hover:bg-teal-300/20 disabled:opacity-40' }, '前進一個月 →')),
              h('div', { className: 'mt-3 grid grid-cols-4 gap-1 sm:hidden' }, [[0, '暫停'], [1, '1×'], [2, '2×'], [5, '5×']].map(([speed, label]) => h('button', { key: speed, onClick: () => update('speed', speed), className: `rounded-md py-2 text-[10px] ${game.speed === speed ? 'bg-teal-400/15 text-teal-200' : 'bg-slate-900 text-slate-500'}` }, label))),
              h('p', { className: 'mt-3 text-[9px] leading-relaxed text-slate-600' }, '初始資金 100 萬 · 每月一個 Tick · 遊戲最長 10 年。年末自動比較你的報酬與大盤。')
            ),
            h('p', { className: 'px-1 text-center text-[9px] leading-relaxed text-slate-600' }, '所有行情與公司均為虛構模擬資料，僅供遊戲與教育用途，不構成投資建議。')
          )
        ),
        toast && h('div', { role: 'status', className: 'fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-slate-600 bg-slate-900 px-4 py-3 text-xs text-slate-100 shadow-2xl' }, toast),
        confirmReset && h('div', { className: 'fixed inset-0 z-40 grid place-items-center bg-black/70 p-4' }, h('div', { className: 'panel max-w-sm p-5' }, h('h2', { className: 'font-bold' }, '重新開始挑戰？'), h('p', { className: 'mt-2 text-xs leading-relaxed text-slate-400' }, '再次點擊重置將清除目前十年進度、持倉與交易紀錄。'), h('div', { className: 'mt-4 flex justify-end gap-2' }, h('button', { onClick: () => setConfirmReset(false), className: 'rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300' }, '取消'), h('button', { onClick: restart, className: 'rounded-lg bg-rose-500 px-3 py-2 text-xs font-semibold text-white' }, '確認重置'))))
      ),
      game.showResult && perf && h('div', { className: 'fixed inset-0 z-[60] overflow-y-auto bg-[#070b12]/90 p-3 backdrop-blur-md sm:grid sm:place-items-center sm:p-6' },
        h('section', { className: 'panel mx-auto my-2 max-w-5xl overflow-hidden sm:my-0' },
          h('div', { className: 'flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4 sm:px-7' }, h('div', null, h('div', { className: 'eyebrow' }, '十年挑戰結算'), h('h2', { className: 'mt-1 text-xl font-bold sm:text-2xl' }, '投資生涯總結')), h('button', { onClick: () => update('showResult', false), className: 'rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-400 hover:text-white' }, '返回市場')),
          h('div', { className: 'grid gap-6 p-5 sm:p-7 lg:grid-cols-[1.05fr_.95fr]' },
            h('div', null,
              h('div', { className: 'rounded-2xl border border-amber-300/20 bg-gradient-to-br from-amber-300/10 to-transparent p-5' }, h('div', { className: 'text-[10px] uppercase tracking-[.2em] text-amber-200/70' }, '最終稱號'), h('div', { className: 'mt-2 text-3xl font-extrabold text-amber-100' }, perf.title), h('div', { className: 'mt-3 flex flex-wrap gap-4 text-xs text-slate-300' }, h('span', null, `最終資產 ${money(perf.value)}`), h('span', null, `累計報酬 ${pct((perf.value / INITIAL_CASH - 1) * 100)}`))),
              h('h3', { className: 'mb-3 mt-6 text-sm font-bold' }, '股神四項硬門檻'),
              h('div', { className: 'space-y-2' }, perf.gates.map((gate) => h('div', { key: gate.label, className: `flex items-center justify-between gap-3 rounded-lg border px-3 py-3 ${gate.pass ? 'border-teal-400/20 bg-teal-400/[.05]' : 'border-rose-400/20 bg-rose-400/[.04]'}` }, h('div', { className: 'flex items-center gap-2 text-xs' }, h(Icon, { name: gate.pass ? 'circle-check' : 'circle-x', size: 15, className: gate.pass ? 'text-teal-300' : 'text-rose-300' }), gate.label), h('span', { className: `font-mono text-[10px] ${gate.pass ? 'text-teal-200' : 'text-rose-200'}` }, gate.value)))),
              h('div', { className: 'mt-4 grid grid-cols-2 gap-2 text-[10px]' }, h('div', { className: 'rounded-lg bg-slate-950 p-3 text-slate-500' }, '跑贏大盤年度', h('div', { className: 'mt-1 font-mono text-base text-slate-100' }, `${perf.alphaYears} 年`)), h('div', { className: 'rounded-lg bg-slate-950 p-3 text-slate-500' }, '平均持有期間', h('div', { className: 'mt-1 font-mono text-base text-slate-100' }, `${perf.avgHoldingMonths.toFixed(1)} 個月`)), h('div', { className: 'rounded-lg bg-slate-950 p-3 text-slate-500' }, '已實現勝率', h('div', { className: 'mt-1 font-mono text-base text-slate-100' }, pct(perf.winRate * 100))), h('div', { className: 'rounded-lg bg-slate-950 p-3 text-slate-500' }, '最大回撤', h('div', { className: 'mt-1 font-mono text-base text-slate-100' }, `${(game.maxDrawdown * 100).toFixed(1)}%`))
              )
            ),
            h('div', null, h('h3', { className: 'text-sm font-bold' }, '五維投資能力雷達'), h('p', { className: 'mt-1 text-[10px] text-slate-500' }, '獲利、風險、選股、逆境與交易紀律綜合評分'), h('div', { className: 'radar-wrap mt-3' }, h('canvas', { ref: radarRef, 'aria-label': '投資能力雷達圖' })), h('div', { className: 'mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-[10px] leading-relaxed text-slate-500' }, '股神稱號須同時通過全部四項硬門檻；未通過時依最終表現頒發一般結局。市場含兩次預定系統性股災，投資有風險，槓桿可能導致強制平倉。'))
          )
        )
      )
    );
  }

  const root = ReactDOM.createRoot(document.getElementById('root'));
  root.render(h(App));
})();
