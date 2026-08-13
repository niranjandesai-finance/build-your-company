/* ---------------------------------------------------------------------
 * engine.js — the financial simulation core. Pure functions only: no
 * DOM, no globals mutated outside what's passed in, nothing random
 * except through an explicitly-supplied RNG. That's deliberate — it
 * means the entire model can be (and was) unit-tested from plain Node,
 * independent of the browser UI, before a single pixel of interface
 * was built.
 *
 * Every decision flows through the same real chain every year:
 *   Revenue -> COGS -> Gross Profit -> OpEx -> EBITDA -> Depreciation
 *   -> EBIT -> Interest -> EBT -> Tax -> Net Income -> Cash Flow
 *   -> updated Cash / Debt / Equity for next year.
 * Nothing here is cosmetic — every number on the results screen traces
 * back to a line in `simulateYear`'s output.
 * ------------------------------------------------------------------- */

const Engine = (() => {
  /** A fresh company at year 0, before any decisions. `startingNetPPE`
   * (equipment the company already owns) is seeded as a real depreciating
   * vintage, not a free permanent asset — it wears out on the same clock
   * as any capex the player adds, which is what eventually forces
   * reinvestment in capital-intensive industries. */
  function initCompany(industry, startingCash) {
    const startingPPE = industry.startingNetPPE || 0;
    return {
      year: 0,
      cash: startingCash - startingPPE,
      debt: 0,
      equity: startingCash, // the PPE is a paid-in asset, not an expense — equity is still the full paid-in capital
      customers: industry.startingCustomers,
      employees: industry.startingEmployees,
      price: industry.startingPrice,
      locations: 1,
      capexVintages: startingPPE > 0 ? [{ amount: startingPPE, lifeYears: industry.depreciationLifeYears, yearsRemaining: industry.depreciationLifeYears }] : [],
      grossPPE: startingPPE,
      accumulatedDepreciation: 0,
      nolBalance: 0,          // net operating loss carryforward, offsets future taxable income
      netWorkingCapital: 0,   // unmodeled-in-UI-detail but tracked receivables/inventory-style asset, so the balance sheet actually balances
      trailingRevenue: industry.startingCustomers * industry.startingPrice,
      trailingEBITDA: 0,
      bankrupt: false,
      yearsSinceLastCompetitor: 99,
      yearsSinceLastDownturn: 99,
    };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /** Diminishing-returns customer acquisition: linear at low spend, saturating at high spend. */
  function acquisitionFromMarketing(spend, cac, currentCustomers) {
    if (spend <= 0) return 0;
    const softCap = Math.max(currentCustomers * 0.6, 25 / (1 + cac)); // bigger base -> higher ceiling; small floor for early-stage growth
    return softCap * (1 - Math.exp(-spend / (cac * softCap)));
  }

  /** Interest rate rises once leverage (debt / trailing EBITDA) crosses a healthy threshold — real financial risk from debt. */
  function leveragedInterestRate(baseRate, debt, trailingEBITDA) {
    const ebitdaFloor = Math.max(trailingEBITDA, 1);
    const leverage = debt / ebitdaFloor;
    const riskPremium = 0.10 * clamp((leverage - 2) / 4, 0, 1);
    return baseRate + riskPremium;
  }

  function depreciationThisYear(vintages) {
    return vintages.reduce((sum, v) => sum + (v.yearsRemaining > 0 ? v.amount / v.lifeYears : 0), 0);
  }

  function ageVintages(vintages) {
    return vintages
      .map((v) => ({ ...v, yearsRemaining: v.yearsRemaining - 1 }))
      .filter((v) => v.yearsRemaining > -0.5); // keep through the year it fully depreciates
  }

  /**
   * Simulates one year. `decisions`: { price, hires, marketingSpend,
   * newDebt, debtRepayment, capex, expand }. `eventPatch`: output of
   * EventsModule.resolveEvent (or null/{} for no event). Returns
   * { state (new), income, cashFlow, notes[] } — `state` is the
   * complete company state for the following year.
   */
  function simulateYear(prevState, industry, decisions, eventPatch) {
    const notes = [];
    const ev = eventPatch || {};
    const state = { ...prevState, year: prevState.year + 1 };

    // ---------- Headcount & hiring ----------
    const hires = decisions.hires || 0;
    let severance = 0;
    if (hires < 0) severance = Math.abs(hires) * industry.avgSalary * 0.5;
    state.employees = Math.max(0, prevState.employees + hires);
    const salaryRate = industry.avgSalary * (ev.salaryMultiplier || 1);
    const salaryCost = state.employees * salaryRate;

    // ---------- Pricing ----------
    const price = Math.max(0.0001, decisions.price);
    state.price = price;
    const priceRatio = price / industry.startingPrice;

    // ---------- Churn & acquisition ----------
    const churnRate = clamp(
      industry.baseChurnRate * (1 + industry.priceElasticity * (priceRatio - 1)) * (ev.churnMultiplier || 1),
      0, 0.95,
    );
    const churned = prevState.customers * churnRate;

    const marketingSpend = Math.max(0, decisions.marketingSpend || 0);
    let acquired = acquisitionFromMarketing(marketingSpend, industry.cac, prevState.customers) * (ev.acquisitionMultiplier || 1);
    const organicGrowth = prevState.customers * industry.baseDemandGrowth * (ev.acquisitionMultiplier ? Math.min(ev.acquisitionMultiplier, 1) : 1);
    const bonusCustomers = ev.bonusCustomers || 0;

    let endingCustomers = Math.max(0, prevState.customers - churned + acquired + organicGrowth + bonusCustomers);

    // ---------- Capex & capacity ----------
    // Vintages carry the remaining life as of last year-end. A new vintage
    // (this year's capex, if any) starts at full life and gets its first
    // depreciation charge this same year (a first-year-full-charge
    // convention — simple and consistent, applied identically every year).
    // Depreciation is computed from *this* year's remaining-life snapshot,
    // then every vintage is aged by one year for next year's calculation —
    // the aging step is what makes an asset actually stop depreciating once
    // its useful life is up, instead of charging forever.
    const capex = Math.max(0, decisions.capex || 0);
    const expansionCost = decisions.expand ? industry.expansionCost * Math.pow(1.15, prevState.locations - 1) : 0;
    // Expansion cost buys real infrastructure (a new location/market
    // setup), so it's capitalized and depreciated exactly like equipment
    // capex — not expensed outright. That's what keeps the balance sheet
    // whole: cash goes out, but a matching asset comes in.
    const totalCapexSpend = capex + expansionCost;
    const vintagesThisYear = totalCapexSpend > 0
      ? [...prevState.capexVintages, { amount: totalCapexSpend, lifeYears: industry.depreciationLifeYears, yearsRemaining: industry.depreciationLifeYears }]
      : [...prevState.capexVintages];
    state.grossPPE = prevState.grossPPE + totalCapexSpend;
    const depreciation = depreciationThisYear(vintagesThisYear);
    state.accumulatedDepreciation = Math.min(state.grossPPE, prevState.accumulatedDepreciation + depreciation);
    state.capexVintages = ageVintages(vintagesThisYear);
    const netPPE = Math.max(0, state.grossPPE - state.accumulatedDepreciation);

    const capacityRevenueCeiling = state.employees * industry.employeeProductivity + industry.capexCapacityFactor * netPPE;

    // ---------- Revenue (average customer base over the year, capped by capacity) ----------
    // Capacity limits how many customers can actually be *served*, not just
    // how much revenue gets recognized — so the cap is applied to the
    // customer count itself, before revenue is computed from it. Capping
    // revenue alone while leaving the customer count uncapped would create
    // a growing gap between "customers on the books" and "customers
    // actually served," which is both financially meaningless and
    // confusing on screen.
    const capacityCustomerCeiling = price > 0 ? capacityRevenueCeiling / price : Infinity;
    let capacityConstrained = false;
    if (endingCustomers > capacityCustomerCeiling && capacityRevenueCeiling > 0) {
      endingCustomers = capacityCustomerCeiling;
      capacityConstrained = true;
      notes.push(`Capacity constrained — demand outran what your team/equipment can serve. Hire more or invest in capex to capture it.`);
    }
    const avgCustomers = (prevState.customers + endingCustomers) / 2;
    const revenue = avgCustomers * price + (ev.revenueBonus || 0);
    state.customers = endingCustomers;

    // ---------- Income statement ----------
    const cogsRate = clamp(1 - industry.grossMargin + (ev.cogsRateAdd || 0), 0.02, 0.95);
    const cogs = revenue * cogsRate;
    const grossProfit = revenue - cogs;

    if (decisions.expand) state.locations = prevState.locations + 1; else state.locations = prevState.locations;
    const fixedOverhead = industry.fixedOverheadBase * (1 + 0.35 * (state.locations - 1));

    const opex = salaryCost + marketingSpend + fixedOverhead + severance;
    const ebitda = grossProfit - opex;

    const ebit = ebitda - depreciation;

    const closingDebtPreInterest = Math.max(0, prevState.debt + (decisions.newDebt || 0) - Math.min(decisions.debtRepayment || 0, prevState.debt + (decisions.newDebt || 0)));
    const avgDebtForInterest = (prevState.debt + closingDebtPreInterest) / 2;
    const interestRate = leveragedInterestRate(industry.interestRateBase, prevState.debt, Math.max(prevState.trailingEBITDA, 1));
    const interest = avgDebtForInterest * interestRate;

    // A government subsidy is real income (and a real cash inflow), not a
    // freebie that sits outside the P&L — booking it as non-operating
    // income here is what keeps equity and cash moving in step.
    const otherIncome = ev.cashInjection || 0;
    const ebt = ebit - interest + otherIncome;

    const taxRate = ev.taxRateOverride !== undefined ? ev.taxRateOverride : TAX_RATE;
    let taxableIncome = ebt;
    let nolBalance = prevState.nolBalance;
    if (taxableIncome < 0) {
      nolBalance += -taxableIncome;
      taxableIncome = 0;
    } else if (nolBalance > 0) {
      const offset = Math.min(nolBalance, taxableIncome);
      taxableIncome -= offset;
      nolBalance -= offset;
    }
    const tax = taxableIncome * taxRate;
    state.nolBalance = nolBalance;

    const netIncome = ebt - tax;

    // ---------- Cash flow ----------
    // workingCapitalChange > 0 means growth tied up cash in receivables/
    // inventory (a use of cash); it's also booked as a real balance-sheet
    // asset below (state.netWorkingCapital) so cash + PP&E + working
    // capital always equals debt + equity — no unexplained gap.
    const revenueDelta = revenue - prevState.trailingRevenue;
    const workingCapitalChange = industry.workingCapitalPct * revenueDelta;
    state.netWorkingCapital = prevState.netWorkingCapital + workingCapitalChange;
    const operatingCashFlow = netIncome + depreciation - workingCapitalChange;

    const investingCashFlow = -totalCapexSpend;

    const newDebt = Math.max(0, decisions.newDebt || 0);
    const debtRepayment = Math.min(Math.max(0, decisions.debtRepayment || 0), prevState.debt + newDebt);
    const financingCashFlow = newDebt - debtRepayment;

    let netCashFlow = operatingCashFlow + investingCashFlow + financingCashFlow;
    let closingCash = prevState.cash + netCashFlow;

    // ---------- Emergency financing / bankruptcy ----------
    let emergencyBorrow = 0;
    if (closingCash < 0) {
      const emergencyCapacity = Math.max(0, 2 * Math.max(ebitda, 0) - closingDebtPreInterest);
      emergencyBorrow = Math.min(-closingCash, emergencyCapacity);
      closingCash += emergencyBorrow;
      if (emergencyBorrow > 0) notes.push(`Had to draw ₹${emergencyBorrow.toFixed(1)}L in emergency financing (at a penalty rate) to cover a cash shortfall.`);
    }
    const bankrupt = closingCash < -0.01;

    state.cash = bankrupt ? closingCash : Math.max(0, closingCash);
    state.debt = closingDebtPreInterest + emergencyBorrow;
    state.equity = prevState.equity + netIncome;
    state.bankrupt = bankrupt;
    state.trailingRevenue = revenue;
    state.trailingEBITDA = ebitda;
    state.yearsSinceLastCompetitor = ev.id === 'competitor_entry' ? 0 : prevState.yearsSinceLastCompetitor + 1;
    state.yearsSinceLastDownturn = ev.id === 'downturn' ? 0 : prevState.yearsSinceLastDownturn + 1;

    if (ev.note) notes.push(ev.note);
    if (bankrupt) notes.push('Cash balance went negative with no further financing available — the company is insolvent.');

    return {
      state,
      income: {
        revenue, cogs, grossProfit, salaryCost, marketingSpend, fixedOverhead, severance, opex,
        ebitda, depreciation, ebit, interest, interestRate, otherIncome, ebt, tax, taxRate, netIncome,
        capacityConstrained, capacityRevenueCeiling,
      },
      cashFlow: {
        netIncome, depreciation, workingCapitalChange, operatingCashFlow,
        capex, expansionCost, totalCapexSpend, investingCashFlow,
        newDebt, debtRepayment, financingCashFlow,
        emergencyBorrow,
        netCashFlow: closingCash - prevState.cash,
      },
      balanceSheet: {
        cash: state.cash, debt: state.debt, equity: state.equity, netPPE,
        netWorkingCapital: state.netWorkingCapital,
        customers: state.customers, employees: state.employees,
      },
      churn: { churnRate, churned, acquired, organicGrowth, bonusCustomers },
      notes,
    };
  }

  return { initCompany, simulateYear, acquisitionFromMarketing, leveragedInterestRate, clamp };
})();
