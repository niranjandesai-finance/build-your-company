/* ---------------------------------------------------------------------
 * main.js — game flow: setup -> (decision -> result) x N years -> final
 * results. All financial computation lives in engine.js/events.js/
 * valuation.js; this file is UI wiring and rendering only. Game state
 * lives in the plain `game` object below — nothing is persisted
 * anywhere, a reload starts fresh (this is a game, not a tool with a
 * privacy promise to keep, but there's still no backend and nothing
 * ever leaves the browser).
 * ------------------------------------------------------------------- */

(() => {
  const $ = (id) => document.getElementById(id);
  const STARTING_CASH = 50;

  let selectedIndustryId = null;
  let game = null; // { industry, years, state, history: [], pendingEvent, pendingDecisions }

  const EVENT_TONE = {
    none: 'neutral', competitor_entry: 'negative', subsidy: 'positive', input_cost_spike: 'negative',
    major_customer: 'positive', downturn: 'negative', viral_moment: 'positive', talent_war: 'negative',
  };

  // ---------- Formatting ----------

  function fmtL(v, decimals = 1) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    const sign = v < 0 ? '-' : '';
    return sign + '₹' + Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + 'L';
  }
  /** Price is stored in ₹ lakh/unit; tiny per-unit prices (restaurant/retail) read far more naturally in plain rupees. */
  function fmtPrice(v, industry) {
    if (v < 0.02) return '₹' + Math.round(v * 100000).toLocaleString('en-IN');
    return fmtL(v, 2);
  }
  function fmtNum(v) { return Math.round(v).toLocaleString('en-IN'); }
  function fmtPct(v, d = 1) { return (v * 100).toFixed(d) + '%'; }

  // ---------- Screens ----------

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    $(id).classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- Setup screen ----------

  function renderIndustryGrid() {
    const grid = $('industry-grid');
    grid.innerHTML = INDUSTRY_LIST.map((ind) => `
      <div class="industry-card" data-industry="${ind.id}" tabindex="0" role="button" aria-pressed="false">
        <h3>${ind.name}</h3>
        <p class="tagline">${ind.tagline}</p>
        <div class="trait-row">${ind.traits.map((t) => `<span class="industry-trait">${t}</span>`).join('')}</div>
      </div>
    `).join('');
    grid.querySelectorAll('.industry-card').forEach((card) => {
      card.addEventListener('click', () => selectIndustry(card.dataset.industry));
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectIndustry(card.dataset.industry); } });
    });
  }

  function selectIndustry(id) {
    selectedIndustryId = id;
    document.querySelectorAll('.industry-card').forEach((c) => {
      const sel = c.dataset.industry === id;
      c.classList.toggle('selected', sel);
      c.setAttribute('aria-pressed', String(sel));
    });
    const btn = $('start-game-btn');
    btn.disabled = false;
    btn.textContent = `Start building — ${Industries[id].name} →`;
  }

  function initSetupScreen() {
    renderIndustryGrid();
    $('years-input').addEventListener('input', () => { $('years-value').textContent = $('years-input').value; });
    $('start-game-btn').addEventListener('click', startGame);
  }

  function startGame() {
    if (!selectedIndustryId) return;
    const industry = Industries[selectedIndustryId];
    const years = parseInt($('years-input').value, 10);
    game = {
      industry,
      years,
      state: Engine.initCompany(industry, STARTING_CASH),
      history: [],
      rng: EventsModule.makeRng(Date.now() & 0xffffffff),
      yearsSinceLastCompetitor: 99,
      yearsSinceLastDownturn: 99,
    };
    showScreen('screen-decision');
    renderDecisionScreen();
  }

  // ---------- Decision screen ----------

  function renderYearPips(containerId) {
    const el = $(containerId);
    const currentYear = game.history.length + 1;
    el.innerHTML = Array.from({ length: game.years }, (_, i) => {
      const y = i + 1;
      const cls = y < currentYear ? 'done' : y === currentYear ? 'active' : '';
      return `<div class="year-pip ${cls}">${y}</div>`;
    }).join('');
  }

  function renderDashboard() {
    const s = game.state;
    const grid = $('dashboard-grid');
    const capacityCeiling = s.employees * game.industry.employeeProductivity + game.industry.capexCapacityFactor * Math.max(0, s.grossPPE - s.accumulatedDepreciation);
    grid.innerHTML = `
      <div class="dashboard-tile"><div class="dt-label">Cash</div><div class="dt-value ${s.cash < 10 ? 'warn' : ''}">${fmtL(s.cash)}</div></div>
      <div class="dashboard-tile"><div class="dt-label">Debt</div><div class="dt-value ${s.debt > 0 ? 'warn' : ''}">${fmtL(s.debt)}</div></div>
      <div class="dashboard-tile"><div class="dt-label">Equity</div><div class="dt-value ${s.equity >= STARTING_CASH ? 'up' : 'down'}">${fmtL(s.equity)}</div></div>
      <div class="dashboard-tile"><div class="dt-label">${game.industry.customerLabel}</div><div class="dt-value">${fmtNum(s.customers)}</div></div>
      <div class="dashboard-tile"><div class="dt-label">Employees</div><div class="dt-value">${fmtNum(s.employees)}</div></div>
      <div class="dashboard-tile"><div class="dt-label">Capacity (₹ rev/yr)</div><div class="dt-value">${fmtL(capacityCeiling)}</div></div>
    `;
  }

  function renderDecisionScreen() {
    renderYearPips('year-pip-row');
    $('industry-pill').textContent = game.industry.name;
    const currentYear = game.history.length + 1;
    $('decision-year-num').textContent = currentYear;
    $('submit-year-num').textContent = currentYear;
    $('decision-progress-fill').style.width = `${((currentYear - 1) / game.years) * 100}%`;
    renderDashboard();

    const s = game.state;
    const industry = game.industry;

    // Price slider — scaled around the *current* price, not the starting one, so it stays meaningful as the game progresses.
    const priceInput = $('price-input');
    priceInput.min = (s.price * 0.4).toFixed(6);
    priceInput.max = (s.price * 2.2).toFixed(6);
    priceInput.step = (s.price * 0.01).toFixed(6);
    priceInput.value = s.price.toFixed(6);
    $('price-hint').textContent = `(current: ${fmtPrice(s.price, industry)})`;

    // Hiring — can't lay off more people than you have.
    $('hires-input').min = String(-s.employees);
    $('hires-input').value = '0';

    // Marketing / capex — scaled loosely to current revenue so the range feels right at any company size.
    const revenueScale = Math.max(s.trailingRevenue, 40);
    $('marketing-input').max = Math.max(30, Math.round(revenueScale * 0.6));
    $('marketing-input').value = '0';
    $('capex-input').max = Math.max(20, Math.round(revenueScale * 0.5));
    $('capex-input').value = '0';

    $('newdebt-input').max = Math.max(40, Math.round(revenueScale * 1.2));
    $('newdebt-input').value = '0';
    $('repay-input').max = Math.max(1, Math.round(s.debt));
    $('repay-input').value = '0';
    $('repay-input').disabled = s.debt <= 0;

    const expansionCost = industry.expansionCost * Math.pow(1.15, s.locations - 1);
    $('expand-cost').textContent = fmtL(expansionCost);
    $('expand-input').checked = false;

    updateAllDecisionLabels();
    updateCashCheck();
  }

  function updateAllDecisionLabels() {
    const industry = game.industry;
    $('price-val').textContent = fmtPrice(parseFloat($('price-input').value), industry);
    $('hires-val').textContent = (parseInt($('hires-input').value, 10) >= 0 ? '+' : '') + $('hires-input').value;
    $('marketing-val').textContent = fmtL(parseFloat($('marketing-input').value));
    $('capex-val').textContent = fmtL(parseFloat($('capex-input').value));
    $('newdebt-val').textContent = fmtL(parseFloat($('newdebt-input').value));
    $('repay-val').textContent = fmtL(parseFloat($('repay-input').value));
  }

  function updateCashCheck() {
    const s = game.state;
    const marketing = parseFloat($('marketing-input').value) || 0;
    const capex = parseFloat($('capex-input').value) || 0;
    const newDebt = parseFloat($('newdebt-input').value) || 0;
    const repay = parseFloat($('repay-input').value) || 0;
    const expand = $('expand-input').checked;
    const expansionCost = expand ? game.industry.expansionCost * Math.pow(1.15, s.locations - 1) : 0;
    const roughOutflow = marketing + capex + repay + expansionCost;
    const roughInflow = newDebt;
    const roughNet = s.cash + roughInflow - roughOutflow; // ignores operating P&L on purpose — this is just a spend-vs-cash-on-hand sanity check, not a forecast
    const el = $('cash-check');
    el.className = 'cash-check';
    if (roughNet < 0) {
      el.classList.add('danger');
      el.textContent = `⚠ These decisions alone commit ${fmtL(roughOutflow - roughInflow)} against ${fmtL(s.cash)} cash on hand — before this year's actual revenue/costs even land. Risky.`;
    } else if (roughNet < s.cash * 0.15) {
      el.classList.add('warn');
      el.textContent = `Committing ${fmtL(roughOutflow - roughInflow)} of ${fmtL(s.cash)} cash on hand — leaves a thin buffer.`;
    } else {
      el.textContent = `Committing ${fmtL(roughOutflow - roughInflow)} of ${fmtL(s.cash)} cash on hand.`;
    }
  }

  function wireDecisionInputs() {
    ['price-input', 'hires-input', 'marketing-input', 'capex-input', 'newdebt-input', 'repay-input'].forEach((id) => {
      $(id).addEventListener('input', () => { updateAllDecisionLabels(); updateCashCheck(); });
    });
    $('expand-input').addEventListener('change', updateCashCheck);
    $('submit-year-btn').addEventListener('click', submitYear);
  }

  function readDecisions() {
    return {
      price: parseFloat($('price-input').value),
      hires: parseInt($('hires-input').value, 10),
      marketingSpend: parseFloat($('marketing-input').value) || 0,
      newDebt: parseFloat($('newdebt-input').value) || 0,
      debtRepayment: parseFloat($('repay-input').value) || 0,
      capex: parseFloat($('capex-input').value) || 0,
      expand: $('expand-input').checked,
    };
  }

  function submitYear() {
    const btn = $('submit-year-btn');
    if (btn.disabled) return;
    btn.disabled = true;

    const decisions = readDecisions();
    const priorRevenue = game.state.trailingRevenue;
    const growthLastYear = game.history.length
      ? (game.history[game.history.length - 1].income.revenue / (game.history.length > 1 ? game.history[game.history.length - 2].income.revenue : priorRevenue) - 1)
      : 0;

    const ctx = {
      industry: game.industry,
      decisions,
      priorRevenue,
      growthLastYear,
      state: game.state,
      yearsSinceLastCompetitor: game.state.yearsSinceLastCompetitor,
      yearsSinceLastDownturn: game.state.yearsSinceLastDownturn,
    };
    const eventDef = EventsModule.drawEvent(ctx, game.rng);
    const eventPatch = EventsModule.resolveEvent(eventDef, ctx);

    const result = Engine.simulateYear(game.state, game.industry, decisions, eventPatch);
    const yearRecord = { year: game.history.length + 1, decisions, event: eventPatch, ...result };
    game.history.push(yearRecord);
    game.state = result.state;

    btn.disabled = false;
    renderResultScreen(yearRecord);
    showScreen('screen-result');
  }

  // ---------- Result screen ----------

  function statRow(label, value, cls) {
    return `<tr class="${cls || ''}"><td>${label}</td><td class="${value < 0 ? 'neg' : ''}">${fmtL(value)}</td></tr>`;
  }

  function renderIncomeStatement(income) {
    let rows = '';
    rows += statRow('Revenue', income.revenue);
    rows += statRow('COGS', -income.cogs);
    rows += statRow('Gross Profit', income.grossProfit, 'subtotal');
    rows += statRow('Salaries', -income.salaryCost);
    rows += statRow('Marketing', -income.marketingSpend);
    rows += statRow('Fixed overhead', -income.fixedOverhead);
    if (income.severance > 0) rows += statRow('Severance', -income.severance);
    rows += statRow('EBITDA', income.ebitda, 'subtotal');
    rows += statRow('Depreciation', -income.depreciation);
    rows += statRow('EBIT', income.ebit, 'subtotal');
    rows += statRow(`Interest (${fmtPct(income.interestRate)})`, -income.interest);
    if (income.otherIncome > 0) rows += statRow('Other income (subsidy)', income.otherIncome);
    rows += statRow('Pre-tax income (EBT)', income.ebt, 'subtotal');
    rows += statRow(`Tax (${fmtPct(income.taxRate)})`, -income.tax);
    rows += statRow('Net Income', income.netIncome, 'total');
    $('income-statement-table').innerHTML = rows;
  }

  function renderCashFlow(cashFlow) {
    let rows = '';
    rows += statRow('Net Income', cashFlow.netIncome);
    rows += statRow('+ Depreciation (non-cash)', cashFlow.depreciation);
    rows += statRow('- Working capital change', -cashFlow.workingCapitalChange);
    rows += statRow('Operating Cash Flow', cashFlow.operatingCashFlow, 'subtotal');
    rows += statRow('Capex', -cashFlow.capex);
    if (cashFlow.expansionCost > 0) rows += statRow('Expansion cost', -cashFlow.expansionCost);
    rows += statRow('Investing Cash Flow', cashFlow.investingCashFlow, 'subtotal');
    rows += statRow('+ New debt raised', cashFlow.newDebt);
    rows += statRow('- Debt repaid', -cashFlow.debtRepayment);
    rows += statRow('Financing Cash Flow', cashFlow.financingCashFlow, 'subtotal');
    if (cashFlow.emergencyBorrow > 0) rows += statRow('Emergency financing drawn', cashFlow.emergencyBorrow);
    rows += statRow('Net Cash Flow', cashFlow.netCashFlow, 'total');
    $('cashflow-table').innerHTML = rows;
  }

  function renderBalanceSheet(bs, industry) {
    $('balance-grid').innerHTML = `
      <div class="balance-item"><div class="bi-label">Cash</div><div class="bi-value" style="color:${bs.cash < 0 ? 'var(--down)' : 'var(--text-primary)'}">${fmtL(bs.cash)}</div></div>
      <div class="balance-item"><div class="bi-label">Debt</div><div class="bi-value">${fmtL(bs.debt)}</div></div>
      <div class="balance-item"><div class="bi-label">Equity</div><div class="bi-value" style="color:${bs.equity < 0 ? 'var(--down)' : 'var(--text-primary)'}">${fmtL(bs.equity)}</div></div>
      <div class="balance-item"><div class="bi-label">Net PP&amp;E</div><div class="bi-value">${fmtL(bs.netPPE)}</div></div>
      <div class="balance-item"><div class="bi-label">${industry.customerLabel}</div><div class="bi-value">${fmtNum(bs.customers)}</div></div>
      <div class="balance-item"><div class="bi-label">Employees</div><div class="bi-value">${fmtNum(bs.employees)}</div></div>
    `;
  }

  function renderResultScreen(yearRecord) {
    renderYearPips('year-pip-row-2');
    $('industry-pill-2').textContent = game.industry.name;
    $('result-year-title').textContent = `Year ${yearRecord.year} results`;

    const ev = yearRecord.event;
    const eventCard = $('event-card');
    if (ev && ev.id !== 'none') {
      eventCard.style.display = 'block';
      eventCard.className = 'card event-card ' + (EVENT_TONE[ev.id] === 'positive' ? 'positive' : EVENT_TONE[ev.id] === 'negative' ? 'negative' : '');
      $('event-label').textContent = `Event — ${ev.label}`;
      $('event-description').textContent = ev.description;
    } else {
      eventCard.style.display = 'none';
    }

    renderIncomeStatement(yearRecord.income);
    renderCashFlow(yearRecord.cashFlow);
    renderBalanceSheet(yearRecord.balanceSheet, game.industry);

    $('notes-list').innerHTML = (yearRecord.notes || []).map((n) => `<div class="notes-item">${n}</div>`).join('');

    const isLastYear = game.history.length >= game.years;
    const isBankrupt = yearRecord.state.bankrupt;
    $('continue-btn').textContent = isBankrupt ? 'See what happened →' : isLastYear ? 'See final results →' : `Continue to Year ${yearRecord.year + 1} →`;
  }

  // ---------- Final results screen ----------

  function renderValuationColumn(title, formulaLines, finalValue, caveat) {
    return `
      <div class="valuation-col">
        <h4>${title}</h4>
        <div class="formula-line">${formulaLines.join('<br>')}</div>
        <div class="final-value">${finalValue}</div>
        ${caveat ? `<div class="caveat">${caveat}</div>` : ''}
      </div>
    `;
  }

  function renderFinalResults() {
    const last = game.history[game.history.length - 1];
    const bankrupt = last.state.bankrupt;

    $('final-kicker').textContent = bankrupt ? 'Simulation ended early — insolvency' : `Simulation complete — ${game.history.length} years`;
    $('final-title').textContent = `${game.industry.name}: ${bankrupt ? 'Insolvent' : 'Final Report'}`;

    ChartsModule.renderTrajectory('trajectory-chart', game.history);

    // Computed unconditionally — ValuationModule handles a bankrupt/
    // negative-EBITDA run gracefully (shows the caveat rather than a
    // nonsensical number), and NarrativeModule reads last.state.bankrupt
    // itself to pick the right framing, so both branches share the same
    // valuation object and there's exactly one place that renders the
    // narrative below.
    const val = ValuationModule.computeValuation(game.history, game.industry);

    if (bankrupt) {
      $('valuation-columns').innerHTML = `
        <div class="valuation-col" style="grid-column:1/-1;">
          <h4>No going-concern valuation</h4>
          <p class="formula-line">The company ran out of cash with no further financing available in year ${last.year}. Final debt was ${fmtL(last.balanceSheet.debt)} against ${fmtL(Math.max(0, last.balanceSheet.cash))} cash and ${fmtL(last.balanceSheet.netPPE)} net equipment/infrastructure value — equity holders would be left with whatever remains after creditors, likely little or nothing.</p>
        </div>
      `;
    } else {
      const m = val.multiples;
      const evLines = [
        `Base ${game.industry.name} multiple: <strong>${m.baseMultiple}x</strong> EV/EBITDA`,
        `Growth adjustment: ${m.growthBonus >= 0 ? '+' : ''}${fmtPct(m.growthBonus)} (from ${fmtPct(val.revenueCagr)} revenue CAGR)`,
        `Leverage risk adjustment: -${fmtPct(m.riskPenalty)} (from ${val.avgLeverage.toFixed(1)}x avg Debt/EBITDA)`,
        `Adjusted multiple: <strong>${m.adjustedMultiple.toFixed(2)}x</strong>`,
        `EV = ${fmtL(val.finalEbitda)} EBITDA × ${m.adjustedMultiple.toFixed(2)}x = <strong>${fmtL(m.ev)}</strong>`,
        `Equity Value = EV − Debt + Cash = ${fmtL(m.ev)} − ${fmtL(val.finalDebt)} + ${fmtL(val.finalCash)}`,
      ];
      const dcfLines = val.dcf.valid ? [
        `Final-year Free Cash Flow: <strong>${fmtL(val.dcf.finalFCF)}</strong>`,
        `WACC: ${fmtPct(val.dcf.wacc)} | Terminal growth: ${fmtPct(val.dcf.terminalGrowth)}`,
        `EV = FCF × (1+g) / (WACC−g)`,
        `EV = ${fmtL(val.dcf.finalFCF)} × ${(1 + val.dcf.terminalGrowth).toFixed(2)} / (${fmtPct(val.dcf.wacc)} − ${fmtPct(val.dcf.terminalGrowth)}) = <strong>${fmtL(val.dcf.ev)}</strong>`,
        `Equity Value = EV − Debt + Cash = ${fmtL(val.dcf.ev)} − ${fmtL(val.finalDebt)} + ${fmtL(val.finalCash)}`,
      ] : [
        `Final-year Free Cash Flow: ${fmtL(val.dcf.finalFCF)}`,
        `This method needs positive, growing free cash flow to produce a meaningful perpetuity value — this run doesn't qualify.`,
      ];

      $('valuation-columns').innerHTML =
        renderValuationColumn('Method 1 — EV/EBITDA Multiple', evLines, fmtL(m.equityValue), 'A relative-valuation approach: value the company the way the market values comparable ' + game.industry.name.toLowerCase() + ' businesses, adjusted for the growth and risk this specific run produced.') +
        renderValuationColumn('Method 2 — DCF (Perpetuity)', dcfLines, val.dcf.valid ? fmtL(val.dcf.equityValue) : 'Not meaningful', val.dcf.valid ? 'An intrinsic-value cross-check: what the final year\'s cash flow is worth if it grew at the terminal rate forever, discounted back at the industry\'s cost of capital.' : 'Free cash flow needs to be positive for a perpetuity DCF to converge to a sensible answer.');
    }

    $('final-narrative').innerHTML = NarrativeModule.generate(game.history, val, game.industry).map((s) => `<p>${s}</p>`).join('');

    $('full-history-table').innerHTML = `
      <thead><tr><th>Year</th><th>Revenue</th><th>EBITDA</th><th>Net Income</th><th>Cash</th><th>Debt</th></tr></thead>
      <tbody>${game.history.map((h) => `
        <tr>
          <td>${h.year}</td>
          <td>${fmtL(h.income.revenue)}</td>
          <td class="${h.income.ebitda < 0 ? 'neg' : ''}">${fmtL(h.income.ebitda)}</td>
          <td class="${h.income.netIncome < 0 ? 'neg' : ''}">${fmtL(h.income.netIncome)}</td>
          <td>${fmtL(h.balanceSheet.cash)}</td>
          <td>${fmtL(h.balanceSheet.debt)}</td>
        </tr>
      `).join('')}</tbody>
    `;
  }

  // ---------- Wiring ----------

  document.addEventListener('DOMContentLoaded', () => {
    initSetupScreen();
    wireDecisionInputs();

    $('continue-btn').addEventListener('click', () => {
      const last = game.history[game.history.length - 1];
      if (last.state.bankrupt || game.history.length >= game.years) {
        showScreen('screen-final');
        renderFinalResults();
      } else {
        renderDecisionScreen();
        showScreen('screen-decision');
      }
    });

    $('play-again-btn').addEventListener('click', () => {
      game = null;
      selectedIndustryId = null;
      document.querySelectorAll('.industry-card').forEach((c) => c.classList.remove('selected'));
      $('start-game-btn').disabled = true;
      $('start-game-btn').textContent = 'Pick an industry to begin';
      showScreen('screen-setup');
    });
  });
})();
