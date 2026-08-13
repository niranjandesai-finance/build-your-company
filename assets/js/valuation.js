/* ---------------------------------------------------------------------
 * valuation.js — final company valuation, computed two ways, both shown
 * with the actual numbers substituted in (never a bare output number):
 *
 *  1. EV/EBITDA multiple — the industry's typical multiple, adjusted up
 *     or down for the growth actually achieved and the leverage risk
 *     actually carried over the simulation (so the multiple reflects
 *     the decisions made, not just a static industry constant).
 *  2. A simplified perpetuity DCF on the final year's free cash flow,
 *     as a cross-check, using an industry-appropriate WACC and terminal
 *     growth rate.
 *
 * Both convert Enterprise Value to Equity Value the same standard way:
 * Equity Value = EV - Debt + Cash. Neither method is presented as more
 * "correct" than the other — they're shown side by side precisely so
 * the gap between them is visible and explained, the way a real
 * valuation exercise would triangulate rather than trust one number.
 * ------------------------------------------------------------------- */

const ValuationModule = (() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /** Compound annual growth rate between two revenue points over `years`. */
  function cagr(startValue, endValue, years) {
    if (startValue <= 0 || years <= 0) return 0;
    if (endValue <= 0) return -1;
    return Math.pow(endValue / startValue, 1 / years) - 1;
  }

  /**
   * `history`: the full array of simulateYear results (year 1..N), each
   * with .income, .balanceSheet, .cashFlow. `industry`: the chosen
   * industry definition. Returns everything needed to render the
   * results screen's valuation section, with formulas pre-substituted.
   */
  function computeValuation(history, industry) {
    const yearsPlayed = history.length;
    const first = history[0];
    const last = history[yearsPlayed - 1];

    const revenueCagr = cagr(first.income.revenue, last.income.revenue, yearsPlayed);
    const leverageRatios = history.map((h) => h.balanceSheet.debt / Math.max(h.income.ebitda, 1));
    const avgLeverage = leverageRatios.reduce((a, b) => a + b, 0) / leverageRatios.length;
    const peakLeverage = Math.max(...leverageRatios);

    // --- Method 1: EV/EBITDA, multiple adjusted for growth achieved and leverage risk carried ---
    const growthBonus = clamp(revenueCagr * 1.2, -0.25, 0.35); // strong CAGR nudges the multiple up, shrinkage nudges it down
    const riskPenalty = clamp((avgLeverage - 1.5) * 0.06, 0, 0.30); // sustained leverage above ~1.5x EBITDA nudges the multiple down
    const multiplierAdjustment = clamp(1 + growthBonus - riskPenalty, 0.5, 1.6);
    const adjustedMultiple = industry.evEbitdaMultiple * multiplierAdjustment;

    const finalEbitda = last.income.ebitda;
    const evFromMultiple = finalEbitda * adjustedMultiple;
    const equityFromMultiple = evFromMultiple - last.balanceSheet.debt + last.balanceSheet.cash;

    // --- Method 2: simplified perpetuity DCF on the final year's free cash flow ---
    const finalFCF = last.cashFlow.operatingCashFlow - last.cashFlow.capex;
    const wacc = industry.dcfWacc;
    const g = industry.dcfTerminalGrowth;
    const dcfValid = finalFCF > 0 && wacc > g;
    const evFromDCF = dcfValid ? (finalFCF * (1 + g)) / (wacc - g) : null;
    const equityFromDCF = dcfValid ? evFromDCF - last.balanceSheet.debt + last.balanceSheet.cash : null;

    return {
      yearsPlayed,
      startRevenue: first.income.revenue,
      endRevenue: last.income.revenue,
      revenueCagr,
      avgLeverage,
      peakLeverage,
      finalEbitda,
      finalDebt: last.balanceSheet.debt,
      finalCash: last.balanceSheet.cash,
      finalEquityBook: last.balanceSheet.equity,
      multiples: {
        baseMultiple: industry.evEbitdaMultiple,
        growthBonus,
        riskPenalty,
        multiplierAdjustment,
        adjustedMultiple,
        ev: evFromMultiple,
        equityValue: equityFromMultiple,
      },
      dcf: {
        finalFCF,
        wacc,
        terminalGrowth: g,
        valid: dcfValid,
        ev: evFromDCF,
        equityValue: equityFromDCF,
      },
    };
  }

  return { computeValuation, cagr };
})();
