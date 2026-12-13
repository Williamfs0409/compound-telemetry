/**
 * QUANT ENGINE v2.4 — Trading Compounding vs Fixed Risk Simulator
 * Fixed-frame HTML5 Canvas engine with 60fps lerp interpolation,
 * fee impact modeling (ghost lines), RR < 1 support, and projection export.
 */

(() => {
  'use strict';

  const DEFAULTS = {
    initial: 12,
    risk: 4,
    rr: 10,
    winrate: 25,
    trades: 100,
    fee: 0.20,
    showGhost: true
  };

  const state = { ...DEFAULTS };

  // Smooth animated display values (lerp targets)
  const anim = {
    compCurve: [],
    fixedCurve: [],
    compGrossCurve: [],
    fixedGrossCurve: [],
    yMax: 2800,
    dispInitial: state.initial,
    dispComp: 0,
    dispFixed: 0,
    dispExp: 0,
    hoverActive: false,
    hoverTargetX: 0,
    hoverCurrX: 0,
    hoverIndex: 0,
    pulsePhase: 0
  };

  // Fixed canvas frame padding — axes never shift or jump
  const PAD = { left: 78, right: 24, top: 24, bottom: 44 };

  // DOM References
  const canvas = document.getElementById('simCanvas');
  const ctx = canvas.getContext('2d');
  const canvasStage = document.getElementById('canvasStage');
  const tooltipEl = document.getElementById('chartTooltip');

  const els = {
    liveClock: document.getElementById('liveClock'),
    feeLed: document.getElementById('feeLed'),
    feeStatusText: document.getElementById('feeStatusText'),
    toggleGhostBtn: document.getElementById('toggleGhostBtn'),
    legendGhostItem: document.getElementById('legendGhostItem'),
    resetBtn: document.getElementById('resetBtn'),
    valInitial: document.getElementById('valInitial'),
    subInitial: document.getElementById('subInitial'),
    riskPerTradeBadge: document.getElementById('riskPerTradeBadge'),
    valCompounding: document.getElementById('valCompounding'),
    compRoiBadge: document.getElementById('compRoiBadge'),
    subCompounding: document.getElementById('subCompounding'),
    valFixed: document.getElementById('valFixed'),
    fixedRoiBadge: document.getElementById('fixedRoiBadge'),
    subFixed: document.getElementById('subFixed'),
    valExpectancy: document.getElementById('valExpectancy'),
    expectancyBadge: document.getElementById('expectancyBadge'),
    subExpectancy: document.getElementById('subExpectancy'),
    legendComp: document.getElementById('legendComp'),
    legendFixed: document.getElementById('legendFixed'),
    dynamicFooter: document.getElementById('dynamicFooter'),
    projectionTbody: document.getElementById('projectionTbody'),
    exportCsvBtn: document.getElementById('exportCsvBtn')
  };

  const controls = {
    initial: {
      slider: document.getElementById('sliderInitial'),
      input: document.getElementById('inputInitial'),
      bubble: document.getElementById('bubbleInitial'),
      format: (v) => '$' + formatCompactNum(v)
    },
    risk: {
      slider: document.getElementById('sliderRisk'),
      input: document.getElementById('inputRisk'),
      bubble: document.getElementById('bubbleRisk'),
      format: (v) => trimZeros(v) + '%'
    },
    rr: {
      slider: document.getElementById('sliderRR'),
      input: document.getElementById('inputRR'),
      bubble: document.getElementById('bubbleRR'),
      format: (v) => '1:' + trimZeros(v)
    },
    winrate: {
      slider: document.getElementById('sliderWinrate'),
      input: document.getElementById('inputWinrate'),
      bubble: document.getElementById('bubbleWinrate'),
      format: (v) => Math.round(v) + '%'
    },
    trades: {
      slider: document.getElementById('sliderTrades'),
      input: document.getElementById('inputTrades'),
      bubble: document.getElementById('bubbleTrades'),
      format: (v) => Math.round(v).toString()
    },
    fee: {
      slider: document.getElementById('sliderFee'),
      input: document.getElementById('inputFee'),
      bubble: document.getElementById('bubbleFee'),
      format: (v) => Number(v).toFixed(2) + '%'
    }
  };

  let tableMode = 'milestone';
  let targetData = null;

  // ---------- Utility Formatters ----------
  function trimZeros(n) {
    return parseFloat(Number(n).toFixed(2)).toString();
  }

  function formatCompactNum(n) {
    if (!Number.isFinite(n)) return '∞';
    const abs = Math.abs(n);
    if (abs >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (abs >= 1e4) return (n / 1e3).toFixed(1) + 'K';
    return Math.round(n).toLocaleString('en-US');
  }

  function formatCurrency(val) {
    if (!Number.isFinite(val)) return '$∞';
    const abs = Math.abs(val);
    const sign = val < 0 ? '-' : '';
    if (abs >= 1e9) return sign + '$' + (abs / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return sign + '$' + (abs / 1e6).toFixed(2) + 'M';
    if (abs >= 1e5) return sign + '$' + (abs / 1e3).toFixed(1) + 'K';
    if (abs >= 1000) return sign + '$' + abs.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    return sign + '$' + abs.toFixed(2);
  }

  function formatAxisY(val) {
    if (!Number.isFinite(val)) return '$∞';
    if (val === 0) return '$0';
    if (val >= 1e9) return '$' + (val / 1e9).toFixed(1) + 'B';
    if (val >= 1e6) return '$' + (val / 1e6).toFixed(1) + 'M';
    if (val >= 1e3) return '$' + (val / 1e3).toFixed(val >= 1e4 ? 0 : 1) + 'K';
    if (val >= 10) return '$' + Math.round(val);
    return '$' + val.toFixed(1);
  }

  function formatPct(val) {
    if (!Number.isFinite(val)) return '∞%';
    const sign = val > 0 ? '+' : '';
    if (Math.abs(val) >= 1e5) return sign + (val / 1e3).toFixed(0) + 'K%';
    if (Math.abs(val) >= 1000) return sign + Math.round(val).toLocaleString('en-US') + '%';
    return sign + val.toFixed(1) + '%';
  }

  // ---------- Core Quant Simulation Math ----------
  function computeSimulation() {
    const P0 = Math.max(0.01, Number(state.initial) || 12);
    const r = Math.max(0.0001, (Number(state.risk) || 0) / 100);
    const R = Math.max(0.05, Number(state.rr) || 0.1);
    const w = Math.min(1, Math.max(0, (Number(state.winrate) || 0) / 100));
    const N = Math.max(1, Math.round(Number(state.trades) || 100));
    const f = Math.max(0, (Number(state.fee) || 0) / 100);

    const winMultGross = 1 + r * R;
    const lossMultGross = Math.max(0, 1 - r);
    const winMultNet = Math.max(0, 1 + r * R - f);
    const lossMultNet = Math.max(0, 1 - r - f);

    const compCurve = new Array(N + 1);
    const fixedCurve = new Array(N + 1);
    const compGrossCurve = new Array(N + 1);
    const fixedGrossCurve = new Array(N + 1);

    let maxVal = P0;

    for (let t = 0; t <= N; t++) {
      const wins = t * w;
      const losses = t * (1 - w);

      // Compounding Gross
      let cg = 0;
      if (lossMultGross > 0 || losses === 0) {
        cg = P0 * Math.pow(winMultGross, wins) * Math.pow(lossMultGross, losses);
      }

      // Compounding Net (with fee % of running capital)
      let cn = 0;
      if ((winMultNet > 0 || wins === 0) && (lossMultNet > 0 || losses === 0)) {
        cn = P0 * Math.pow(winMultNet, wins) * Math.pow(lossMultNet, losses);
      }

      // Cap astronomical values for canvas safety
      const CAP = 1e12;
      cg = Math.min(CAP, Number.isFinite(cg) ? cg : CAP);
      cn = Math.min(CAP, Number.isFinite(cn) ? cn : CAP);

      // Fixed Risk Gross & Net
      const fg = Math.max(0, P0 + wins * (P0 * r * R) - losses * (P0 * r));
      const fn = Math.max(0, fg - t * (P0 * f));

      compCurve[t] = cn;
      fixedCurve[t] = fn;
      compGrossCurve[t] = cg;
      fixedGrossCurve[t] = fg;

      const localMax = state.showGhost
        ? Math.max(cn, fn, cg, fg)
        : Math.max(cn, fn);
      if (localMax > maxVal) maxVal = localMax;
    }

    // Expected return per trade (% of account)
    const expectancyNetPct = (w * (r * R) - (1 - w) * r - f) * 100;
    const breakevenGross = (1 / (1 + R)) * 100;
    const breakevenNet = ((1 + f / r) / (1 + R)) * 100;

    return {
      P0, r, R, w, N, f,
      compCurve,
      fixedCurve,
      compGrossCurve,
      fixedGrossCurve,
      yMax: Math.max(P0 * 1.15, maxVal * 1.12),
      finalComp: compCurve[N],
      finalCompGross: compGrossCurve[N],
      finalFixed: fixedCurve[N],
      finalFixedGross: fixedGrossCurve[N],
      expectancyNetPct,
      breakevenGross,
      breakevenNet
    };
  }

  // ---------- Resample Curve for Smooth Lerp when Total Trades Changes ----------
  function resample(arr, targetLen) {
    if (!arr || arr.length === 0) return new Array(targetLen).fill(state.initial);
    if (arr.length === targetLen) return arr;
    const out = new Array(targetLen);
    const maxSrc = arr.length - 1;
    const maxDst = Math.max(1, targetLen - 1);
    for (let i = 0; i < targetLen; i++) {
      const pos = (i / maxDst) * maxSrc;
      const lo = Math.floor(pos);
      const hi = Math.min(maxSrc, Math.ceil(pos));
      const frac = pos - lo;
      out[i] = arr[lo] + (arr[hi] - arr[lo]) * frac;
    }
    return out;
  }

  function updateTarget(triggerPulse = false) {
    targetData = computeSimulation();
    const len = targetData.compCurve.length;

    anim.compCurve = resample(anim.compCurve, len);
    anim.fixedCurve = resample(anim.fixedCurve, len);
    anim.compGrossCurve = resample(anim.compGrossCurve, len);
    anim.fixedGrossCurve = resample(anim.fixedGrossCurve, len);

    updateStaticLabels(triggerPulse);
    renderTable();
  }

  // ---------- UI Labels & Telemetry Cards ----------
  function triggerMicroPulse(el) {
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
    setTimeout(() => el.classList.remove('pulse'), 150);
  }

  function updateStaticLabels(pulse = false) {
    const d = targetData;
    const riskUsd = d.P0 * d.r;

    els.riskPerTradeBadge.textContent = `Risk ${formatCurrency(riskUsd)}`;
    els.subInitial.textContent = `Basis ${d.N} trade · WR ${Math.round(d.w * 100)}% · RR 1:${trimZeros(d.R)}`;

    const compRoi = ((d.finalComp - d.P0) / d.P0) * 100;
    const fixedRoi = ((d.finalFixed - d.P0) / d.P0) * 100;

    els.compRoiBadge.textContent = formatPct(compRoi);
    els.fixedRoiBadge.textContent = formatPct(fixedRoi);

    const compFeeDrag = Math.max(0, d.finalCompGross - d.finalComp);
    const fixedFeeDrag = Math.max(0, d.finalFixedGross - d.finalFixed);

    els.subCompounding.textContent = d.f > 0
      ? `Tanpa biaya: ${formatCurrency(d.finalCompGross)} (−${formatCurrency(compFeeDrag)})`
      : `Profit bersih: ${formatCurrency(d.finalComp - d.P0)}`;

    els.subFixed.textContent = d.f > 0
      ? `Tanpa biaya: ${formatCurrency(d.finalFixedGross)} (−${formatCurrency(fixedFeeDrag)})`
      : `Profit bersih: ${formatCurrency(d.finalFixed - d.P0)}`;

    // Expectancy & Breakeven
    els.expectancyBadge.classList.remove('positive', 'negative', 'neutral');
    els.valExpectancy.classList.remove('value-emerald', 'value-red', 'value-amber');

    if (d.expectancyNetPct > 0.005) {
      els.expectancyBadge.textContent = 'POSITIF';
      els.expectancyBadge.classList.add('positive');
      els.valExpectancy.classList.add('value-emerald');
    } else if (d.expectancyNetPct < -0.005) {
      els.expectancyBadge.textContent = 'NEGATIF';
      els.expectancyBadge.classList.add('negative');
      els.valExpectancy.classList.add('value-red');
    } else {
      els.expectancyBadge.textContent = 'IMPAS';
      els.expectancyBadge.classList.add('neutral');
      els.valExpectancy.classList.add('value-amber');
    }

    const beNetStr = d.breakevenNet > 100 ? '>100%' : d.breakevenNet.toFixed(1) + '%';
    els.subExpectancy.textContent = d.f > 0
      ? `Breakeven WR: ${beNetStr} (Gross ${d.breakevenGross.toFixed(1)}%)`
      : `Breakeven WR: ${d.breakevenGross.toFixed(1)}%`;

    // Fee status LED in top bar
    if (d.f > 0) {
      els.feeLed.className = 'led led-amber';
      els.feeStatusText.textContent = `FEE:${(d.f * 100).toFixed(2)}%`;
    } else {
      els.feeLed.className = 'led led-off';
      els.feeStatusText.textContent = 'FEE:OFF';
    }

    // Legend & Footer
    els.legendComp.textContent = `Compounding (${trimZeros(state.risk)}% saldo berjalan)`;
    els.legendFixed.textContent = `Fixed Risk (${trimZeros(state.risk)}% modal awal)`;
    els.legendGhostItem.style.display = state.showGhost && d.f > 0 ? 'inline-flex' : 'none';

    els.dynamicFooter.textContent = d.f > 0
      ? `*Membandingkan compounding ${trimZeros(state.risk)}% terhadap fixed risk pada RR 1:${trimZeros(state.rr)}, win rate ${Math.round(state.winrate)}%, dan biaya ${(d.f * 100).toFixed(2)}% per trade dari modal. Garis putus-putus (Ghost Line) menunjukkan kurva sebelum biaya.`
      : `*Membandingkan compounding ${trimZeros(state.risk)}% terhadap fixed risk pada RR 1:${trimZeros(state.rr)} dan win rate ${Math.round(state.winrate)}% tanpa potongan biaya komisi/spread.`;

    // Highlight active RR preset
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      const val = parseFloat(btn.dataset.rr);
      btn.classList.toggle('active', Math.abs(val - Number(state.rr)) < 0.001);
    });

    if (pulse) {
      triggerMicroPulse(els.valCompounding);
      triggerMicroPulse(els.valFixed);
    }
  }

  // ---------- Projection Table ----------
  function renderTable() {
    const d = targetData;
    const rows = [];

    if (tableMode === 'all') {
      for (let t = 0; t <= d.N; t++) rows.push(t);
    } else {
      const step = Math.max(1, Math.round(d.N / 10));
      for (let t = 0; t < d.N; t += step) rows.push(t);
      if (rows[rows.length - 1] !== d.N) rows.push(d.N);
    }

    const html = rows.map((t) => {
      const estW = Math.round(t * d.w);
      const estL = t - estW;
      const runRisk = d.compCurve[t] * d.r;
      const feeDrag = Math.max(0, d.compGrossCurve[t] - d.compCurve[t]);
      return `
        <tr>
          <td>Trade #${t}</td>
          <td class="cell-muted">${estW} W / ${estL} L</td>
          <td>${formatCurrency(runRisk)}</td>
          <td class="cell-cyan">${formatCurrency(d.compCurve[t])}</td>
          <td class="cell-muted">${formatCurrency(d.compGrossCurve[t])}</td>
          <td class="cell-emerald">${formatCurrency(d.fixedCurve[t])}</td>
          <td class="cell-amber">${d.f > 0 ? '−' + formatCurrency(feeDrag) : '$0.00'}</td>
        </tr>
      `;
    }).join('');

    els.projectionTbody.innerHTML = html;
  }

  function exportCSV() {
    const d = targetData;
    const lines = [
      'Trade,Est_Win,Est_Loss,Running_Risk_USD,Compounding_Net_USD,Compounding_Gross_USD,Fixed_Risk_Net_USD,Compounding_Fee_Drag_USD'
    ];
    for (let t = 0; t <= d.N; t++) {
      const estW = (t * d.w).toFixed(2);
      const estL = (t * (1 - d.w)).toFixed(2);
      const runRisk = (d.compCurve[t] * d.r).toFixed(4);
      const cn = d.compCurve[t].toFixed(4);
      const cg = d.compGrossCurve[t].toFixed(4);
      const fn = d.fixedCurve[t].toFixed(4);
      const drag = Math.max(0, d.compGrossCurve[t] - d.compCurve[t]).toFixed(4);
      lines.push(`${t},${estW},${estL},${runRisk},${cn},${cg},${fn},${drag}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quant-simulasi-${d.N}trade-RR1_${trimZeros(d.R)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ---------- Canvas Sizing & Fixed-Frame Drawing ----------
  let cssWidth = 800;
  let cssHeight = 380;

  function resizeCanvas() {
    const rect = canvasStage.getBoundingClientRect();
    cssWidth = Math.max(300, rect.width);
    cssHeight = Math.max(260, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawScene() {
    const d = targetData;
    if (!d) return;

    const plotW = cssWidth - PAD.left - PAD.right;
    const plotH = cssHeight - PAD.top - PAD.bottom;
    const yMax = Math.max(1, anim.yMax);
    const N = Math.max(1, anim.compCurve.length - 1);

    const xOf = (i) => PAD.left + (i / N) * plotW;
    const yOf = (val) => PAD.top + plotH - (Math.max(0, Math.min(val, yMax * 1.02)) / yMax) * plotH;

    ctx.clearRect(0, 0, cssWidth, cssHeight);

    // 1. Horizontal Gridlines & Fixed Y-Axis Labels
    const yTicks = 5;
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= yTicks; i++) {
      const frac = i / yTicks;
      const val = yMax * (1 - frac);
      const y = PAD.top + frac * plotH;

      ctx.strokeStyle = i === yTicks ? '#2c3d57' : 'rgba(29, 40, 58, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(PAD.left, Math.round(y) + 0.5);
      ctx.lineTo(PAD.left + plotW, Math.round(y) + 0.5);
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.fillText(formatAxisY(val), PAD.left - 10, y);
    }

    // 2. Fixed Left Y-Axis Spine
    ctx.strokeStyle = '#2c3d57';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD.left + 0.5, PAD.top);
    ctx.lineTo(PAD.left + 0.5, PAD.top + plotH);
    ctx.stroke();

    // 3. Fixed X-Axis Labels (never overlapping)
    const xTickCount = Math.min(N, plotW < 480 ? 5 : 8);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#94a3b8';

    for (let i = 0; i <= xTickCount; i++) {
      const idx = Math.round((i / xTickCount) * N);
      const x = xOf(idx);

      ctx.strokeStyle = 'rgba(29, 40, 58, 0.55)';
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, PAD.top);
      ctx.lineTo(Math.round(x) + 0.5, PAD.top + plotH);
      ctx.stroke();

      ctx.fillText(String(idx), x, PAD.top + plotH + 10);
    }

    // X-Axis Caption
    ctx.fillStyle = '#7b8ba1';
    ctx.font = '500 11px "Inter", sans-serif';
    ctx.fillText('Jumlah Trade', PAD.left + plotW / 2, cssHeight - 14);

    // 4. Initial Capital Reference Line
    const yInit = yOf(d.P0);
    ctx.save();
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD.left, yInit);
    ctx.lineTo(PAD.left + plotW, yInit);
    ctx.stroke();
    ctx.restore();

    // Helper to draw a curve
    function strokeCurve(arr, color, lineWidth, dashed = false, fillGrad = false) {
      if (!arr || arr.length < 2) return;
      ctx.save();
      if (dashed) ctx.setLineDash([5, 5]);

      ctx.beginPath();
      for (let i = 0; i < arr.length; i++) {
        const px = xOf(i);
        const py = yOf(arr[i]);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.stroke();

      if (fillGrad) {
        ctx.lineTo(xOf(arr.length - 1), PAD.top + plotH);
        ctx.lineTo(xOf(0), PAD.top + plotH);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + plotH);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.01)');
        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. Ghost Curves (No-Fee Reference)
    if (state.showGhost && d.f > 0) {
      strokeCurve(anim.compGrossCurve, 'rgba(56, 189, 248, 0.42)', 1.5, true, false);
      strokeCurve(anim.fixedGrossCurve, 'rgba(34, 197, 94, 0.35)', 1.3, true, false);
    }

    // 6. Main Curves
    strokeCurve(anim.fixedCurve, '#22c55e', 2, false, false);
    strokeCurve(anim.compCurve, '#38bdf8', 2.4, false, true);

    // 7. Pulsing Endpoint Indicator on Compounding Curve
    const endX = xOf(N);
    const endY = yOf(anim.compCurve[N]);
    const pulseR = 5 + Math.sin(anim.pulsePhase) * 3.5;
    const pulseAlpha = 0.42 - Math.sin(anim.pulsePhase) * 0.22;

    ctx.beginPath();
    ctx.arc(endX, endY, Math.max(4, pulseR), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(56, 189, 248, ${pulseAlpha.toFixed(3)})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(endX, endY, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fill();

    // 8. Interactive Smooth Crosshair
    if (anim.hoverActive) {
      const clampedX = Math.max(PAD.left, Math.min(PAD.left + plotW, anim.hoverCurrX));
      const ratio = (clampedX - PAD.left) / plotW;
      const idx = Math.max(0, Math.min(N, Math.round(ratio * N)));
      const snapX = xOf(idx);

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(snapX, PAD.top);
      ctx.lineTo(snapX, PAD.top + plotH);
      ctx.stroke();
      ctx.restore();

      // Highlight Dots
      const cy = yOf(anim.compCurve[idx]);
      const fy = yOf(anim.fixedCurve[idx]);

      ctx.beginPath();
      ctx.arc(snapX, fy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#070a0f';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#22c55e';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(snapX, cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#070a0f';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#38bdf8';
      ctx.stroke();

      updateTooltipContent(idx, snapX, cy);
    }
  }

  function updateTooltipContent(idx, snapX, cy) {
    const d = targetData;
    const cn = d.compCurve[idx];
    const cg = d.compGrossCurve[idx];
    const fn = d.fixedCurve[idx];
    const drag = Math.max(0, cg - cn);

    tooltipEl.innerHTML = `
      <div class="tt-head">
        <span>Trade #${idx}</span>
        <span>WR ${Math.round(d.w * 100)}%</span>
      </div>
      <div class="tt-row">
        <span class="tt-label">Compounding:</span>
        <span class="tt-val-cyan">${formatCurrency(cn)}</span>
      </div>
      <div class="tt-row">
        <span class="tt-label">Fixed Risk:</span>
        <span class="tt-val-emerald">${formatCurrency(fn)}</span>
      </div>
      ${d.f > 0 ? `
      <div class="tt-row">
        <span class="tt-label">Tanpa Biaya:</span>
        <span>${formatCurrency(cg)}</span>
      </div>
      <div class="tt-row">
        <span class="tt-label">Gerusan Biaya:</span>
        <span class="tt-val-amber">−${formatCurrency(drag)}</span>
      </div>` : ''}
    `;

    const ttW = tooltipEl.offsetWidth || 225;
    const ttH = tooltipEl.offsetHeight || 110;
    let left = snapX + 14;
    if (left + ttW > cssWidth - 10) {
      left = snapX - ttW - 14;
    }
    let top = Math.max(12, Math.min(cssHeight - ttH - 12, cy - ttH / 2));

    tooltipEl.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    tooltipEl.classList.add('visible');
  }

  // ---------- 60fps Animation Loop ----------
  function tick() {
    const lerp = 0.16;
    if (targetData) {
      anim.yMax += (targetData.yMax - anim.yMax) * lerp;
      anim.dispInitial += (targetData.P0 - anim.dispInitial) * lerp;
      anim.dispComp += (targetData.finalComp - anim.dispComp) * lerp;
      anim.dispFixed += (targetData.finalFixed - anim.dispFixed) * lerp;
      anim.dispExp += (targetData.expectancyNetPct - anim.dispExp) * lerp;

      for (let i = 0; i < targetData.compCurve.length; i++) {
        anim.compCurve[i] += (targetData.compCurve[i] - anim.compCurve[i]) * lerp;
        anim.fixedCurve[i] += (targetData.fixedCurve[i] - anim.fixedCurve[i]) * lerp;
        anim.compGrossCurve[i] += (targetData.compGrossCurve[i] - anim.compGrossCurve[i]) * lerp;
        anim.fixedGrossCurve[i] += (targetData.fixedGrossCurve[i] - anim.fixedGrossCurve[i]) * lerp;
      }

      if (anim.hoverActive) {
        anim.hoverCurrX += (anim.hoverTargetX - anim.hoverCurrX) * 0.28;
      }

      anim.pulsePhase = (anim.pulsePhase + 0.055) % (Math.PI * 2);

      // Update animated KPI readouts
      els.valInitial.textContent = formatCurrency(anim.dispInitial);
      els.valCompounding.textContent = formatCurrency(anim.dispComp);
      els.valFixed.textContent = formatCurrency(anim.dispFixed);
      const expSign = anim.dispExp > 0.005 ? '+' : '';
      els.valExpectancy.textContent = `${expSign}${anim.dispExp.toFixed(2)}%`;

      drawScene();
    }
    requestAnimationFrame(tick);
  }

  // ---------- Slider Visual Fill & Floating Bubble ----------
  function syncSliderVisual(key) {
    const c = controls[key];
    const slider = c.slider;
    const min = parseFloat(slider.min);
    const max = parseFloat(slider.max);
    const val = Math.min(max, Math.max(min, Number(state[key])));
    const pct = ((val - min) / (max - min)) * 100;

    slider.style.background = `linear-gradient(90deg, #38bdf8 ${pct}%, #121926 ${pct}%)`;
    c.bubble.textContent = c.format(state[key]);
    c.bubble.style.left = `calc(${pct}% + ${9 - pct * 0.18}px)`;
  }

  function syncAllInputs() {
    Object.keys(controls).forEach((key) => {
      const c = controls[key];
      const v = state[key];
      c.input.value = key === 'fee' ? Number(v).toFixed(2) : trimZeros(v);
      const sMin = parseFloat(c.slider.min);
      const sMax = parseFloat(c.slider.max);
      c.slider.value = Math.min(sMax, Math.max(sMin, v));
      syncSliderVisual(key);
    });
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    Object.keys(controls).forEach((key) => {
      const c = controls[key];
      const wrap = c.slider.closest('.slider-wrap');

      c.slider.addEventListener('input', () => {
        state[key] = parseFloat(c.slider.value);
        c.input.value = key === 'fee' ? state[key].toFixed(2) : trimZeros(state[key]);
        syncSliderVisual(key);
        updateTarget(false);
      });

      const startDrag = () => wrap.classList.add('dragging');
      const endDrag = () => wrap.classList.remove('dragging');
      c.slider.addEventListener('pointerdown', startDrag);
      c.slider.addEventListener('pointerup', endDrag);
      c.slider.addEventListener('pointercancel', endDrag);
      c.slider.addEventListener('blur', endDrag);

      c.input.addEventListener('input', () => {
        const parsed = parseFloat(c.input.value);
        if (!Number.isFinite(parsed)) return;
        const minAttr = parseFloat(c.input.min);
        const maxAttr = parseFloat(c.input.max);
        state[key] = Math.min(maxAttr, Math.max(minAttr, parsed));
        const sMin = parseFloat(c.slider.min);
        const sMax = parseFloat(c.slider.max);
        c.slider.value = Math.min(sMax, Math.max(sMin, state[key]));
        syncSliderVisual(key);
        updateTarget(true);
      });
    });

    // RR Presets
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.rr = parseFloat(btn.dataset.rr);
        syncAllInputs();
        updateTarget(true);
      });
    });

    // Top Navigation Tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach((b) => {
          const active = b.dataset.tab === target;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        const chartSec = document.getElementById('viewChart');
        const tableSec = document.getElementById('viewTable');
        if (target === 'chart') {
          chartSec.classList.add('active');
          chartSec.hidden = false;
          tableSec.classList.remove('active');
          tableSec.hidden = true;
          resizeCanvas();
        } else {
          tableSec.classList.add('active');
          tableSec.hidden = false;
          chartSec.classList.remove('active');
          chartSec.hidden = true;
        }
      });
    });

    // Table Mode Switcher
    document.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        tableMode = btn.dataset.step;
        document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderTable();
      });
    });

    // Ghost Line Toggle
    els.toggleGhostBtn.addEventListener('click', () => {
      state.showGhost = !state.showGhost;
      els.toggleGhostBtn.classList.toggle('active', state.showGhost);
      updateTarget(false);
    });

    // Reset Button
    els.resetBtn.addEventListener('click', () => {
      Object.assign(state, DEFAULTS);
      els.toggleGhostBtn.classList.toggle('active', state.showGhost);
      syncAllInputs();
      updateTarget(true);
    });

    // CSV Export
    els.exportCsvBtn.addEventListener('click', exportCSV);

    // Canvas Hover Crosshair
    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const plotRight = cssWidth - PAD.right;
      if (x >= PAD.left && x <= plotRight) {
        if (!anim.hoverActive) anim.hoverCurrX = x;
        anim.hoverActive = true;
        anim.hoverTargetX = x;
      } else {
        anim.hoverActive = false;
        tooltipEl.classList.remove('visible');
      }
    });

    canvas.addEventListener('pointerleave', () => {
      anim.hoverActive = false;
      tooltipEl.classList.remove('visible');
    });

    window.addEventListener('resize', resizeCanvas);
  }

  // ---------- Live WIB Clock ----------
  function updateClock() {
    try {
      const now = new Date();
      const formatted = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).format(now);
      els.liveClock.textContent = formatted;
    } catch {
      const now = new Date();
      els.liveClock.textContent = now.toTimeString().slice(0, 8);
    }
  }

  // ---------- Bootstrap ----------
  resizeCanvas();
  syncAllInputs();
  bindEvents();
  updateTarget(false);

  // Snap initial animation values on first load
  anim.yMax = targetData.yMax;
  anim.dispInitial = targetData.P0;
  anim.dispComp = targetData.finalComp;
  anim.dispFixed = targetData.finalFixed;
  anim.dispExp = targetData.expectancyNetPct;
  anim.compCurve = [...targetData.compCurve];
  anim.fixedCurve = [...targetData.fixedCurve];
  anim.compGrossCurve = [...targetData.compGrossCurve];
  anim.fixedGrossCurve = [...targetData.fixedGrossCurve];

  updateClock();
  setInterval(updateClock, 1000);
  requestAnimationFrame(tick);
})();
