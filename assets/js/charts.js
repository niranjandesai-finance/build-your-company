/* ---------------------------------------------------------------------
 * charts.js — the results-screen trajectory chart: Revenue and EBITDA
 * (bars, left axis) against Cash and Debt (lines, right axis) across
 * every simulated year. Same dark-terminal chart styling as the sibling
 * dashboards.
 * ------------------------------------------------------------------- */

const ChartsModule = (() => {
  let chart = null;

  const TOOLTIP_THEME = {
    backgroundColor: '#0d1119', borderColor: '#1f2937', borderWidth: 1,
    titleColor: '#e6edf7', bodyColor: '#9fb0c3',
  };
  const AXIS_TICK = { color: '#6b7a8f', font: { size: 10 } };
  const AXIS_GRID = { color: 'rgba(255,255,255,0.06)' };

  function fmtL(v) { return '₹' + (Math.round(v * 10) / 10).toLocaleString('en-IN') + 'L'; }

  function renderTrajectory(canvasId, history) {
    if (chart) { chart.destroy(); chart = null; }
    const el = document.getElementById(canvasId);
    if (!el) return;
    const ctx = el.getContext('2d');

    const labels = history.map((h) => `Y${h.year}`);
    const revenue = history.map((h) => h.income.revenue);
    const ebitda = history.map((h) => h.income.ebitda);
    const cash = history.map((h) => h.balanceSheet.cash);
    const debt = history.map((h) => h.balanceSheet.debt);

    chart = new Chart(ctx, {
      data: {
        labels,
        datasets: [
          { type: 'bar', label: 'Revenue', data: revenue, backgroundColor: 'rgba(0, 240, 255, 0.35)', borderColor: '#00f0ff', borderWidth: 1, borderRadius: 3, yAxisID: 'y', order: 3 },
          { type: 'bar', label: 'EBITDA', data: ebitda, backgroundColor: 'rgba(167, 139, 250, 0.45)', borderColor: '#a78bfa', borderWidth: 1, borderRadius: 3, yAxisID: 'y', order: 2 },
          { type: 'line', label: 'Cash', data: cash, borderColor: '#0ca30c', backgroundColor: '#0ca30c', borderWidth: 2, pointRadius: 3, tension: 0.25, yAxisID: 'y', order: 1 },
          { type: 'line', label: 'Debt', data: debt, borderColor: '#e34948', backgroundColor: '#e34948', borderWidth: 2, borderDash: [5, 4], pointRadius: 3, tension: 0.25, yAxisID: 'y', order: 1 },
        ],
      },
      options: {
        animation: { duration: 400 },
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#9fb0c3', font: { size: 11 }, usePointStyle: true } },
          tooltip: { ...TOOLTIP_THEME, callbacks: { label: (item) => `${item.dataset.label}: ${fmtL(item.raw)}` } },
        },
        scales: {
          x: { ticks: AXIS_TICK, grid: { display: false } },
          y: { ticks: { ...AXIS_TICK, callback: (v) => fmtL(v) }, grid: AXIS_GRID, title: { display: true, text: '₹ Lakh', color: '#6b7a8f', font: { size: 10 } } },
        },
      },
    });
  }

  return { renderTrajectory };
})();
