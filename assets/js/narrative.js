/* ---------------------------------------------------------------------
 * narrative.js — rule-based (not AI-generated) summary of what drove the
 * outcome. Every sentence is a template filled from numbers already
 * computed by the engine and valuation module — average marketing spend
 * as a share of revenue, peak leverage, capacity-constrained years,
 * price change, expansion count — never invented commentary. A clause
 * is simply omitted if the underlying condition doesn't clearly apply.
 * ------------------------------------------------------------------- */

const NarrativeModule = (() => {
  const pct = (v, d = 1) => (v * 100).toFixed(d) + '%';
  const money = (v) => '₹' + (Math.round(v * 100) / 100).toFixed(1) + 'L';

  function generate(history, valuation, industry) {
    const sentences = [];
    const yearsPlayed = history.length;
    const last = history[yearsPlayed - 1];
    const bankrupt = last.state.bankrupt;

    // Overall trajectory
    if (bankrupt) {
      sentences.push(`The company went insolvent in year ${yearsPlayed} — cash ran out with no further financing available. ${valuation.revenueCagr >= 0 ? 'Revenue was still growing' : 'Revenue was shrinking'} at the end, but costs outran what the business could fund.`);
    } else if (valuation.revenueCagr > 0.05) {
      sentences.push(`Revenue grew from ${money(valuation.startRevenue)} to ${money(valuation.endRevenue)} over ${yearsPlayed} years — a ${pct(valuation.revenueCagr)} compound annual growth rate, a genuinely strong trajectory for a ${industry.name.toLowerCase()} business.`);
    } else if (valuation.revenueCagr > -0.02) {
      sentences.push(`Revenue held roughly steady, from ${money(valuation.startRevenue)} to ${money(valuation.endRevenue)} over ${yearsPlayed} years (${pct(valuation.revenueCagr)} CAGR) — a stable but not fast-growing run.`);
    } else {
      sentences.push(`Revenue shrank from ${money(valuation.startRevenue)} to ${money(valuation.endRevenue)} over ${yearsPlayed} years (${pct(valuation.revenueCagr)} CAGR) — the business contracted rather than grew.`);
    }

    // Marketing
    const avgMarketingPctRevenue = mean(history.map((h) => h.income.marketingSpend / Math.max(h.income.revenue, 1)));
    if (avgMarketingPctRevenue > 0.12) {
      sentences.push(`Marketing spend averaged ${pct(avgMarketingPctRevenue)} of revenue — an aggressive, growth-first allocation.`);
    } else if (avgMarketingPctRevenue > 0.03) {
      sentences.push(`Marketing spend averaged a moderate ${pct(avgMarketingPctRevenue)} of revenue.`);
    } else {
      sentences.push(`Marketing spend averaged just ${pct(avgMarketingPctRevenue)} of revenue — a lean, almost hands-off approach to customer acquisition.`);
    }

    // Debt / leverage
    if (valuation.peakLeverage > 4) {
      sentences.push(`Debt levels got genuinely risky at points — leverage peaked at ${valuation.peakLeverage.toFixed(1)}x EBITDA, well above what lenders consider healthy, which is exactly what pushed the borrowing cost up in the years it happened.`);
    } else if (valuation.peakLeverage > 1.5) {
      sentences.push(`Debt was used but stayed in a moderate range — leverage peaked at ${valuation.peakLeverage.toFixed(1)}x EBITDA.`);
    } else if (valuation.finalDebt > 0 || history.some((h) => h.cashFlow.newDebt > 0)) {
      sentences.push(`Debt was used conservatively — leverage never really left a comfortable range (peak ${valuation.peakLeverage.toFixed(1)}x EBITDA).`);
    } else {
      sentences.push(`No debt was taken at all — growth (or the lack of it) was funded entirely out of the business's own cash.`);
    }

    // Capacity constraints (signals under-investment in hiring/capex)
    const constrainedYears = history.filter((h) => h.income.capacityConstrained).length;
    if (constrainedYears >= Math.ceil(yearsPlayed / 2)) {
      sentences.push(`Capacity was the binding constraint in ${constrainedYears} of ${yearsPlayed} years — marketing was generating more demand than the headcount and equipment on hand could actually serve, which capped revenue below what it could have been. More hiring or capex earlier would likely have captured more of that demand.`);
    } else if (constrainedYears > 0) {
      sentences.push(`Capacity constraints showed up in ${constrainedYears} of ${yearsPlayed} years, briefly capping revenue below underlying demand.`);
    }

    // Capex total
    const totalCapex = history.reduce((s, h) => s + h.cashFlow.capex, 0);
    const totalExpansionCost = history.reduce((s, h) => s + h.cashFlow.expansionCost, 0);
    const expansions = history.filter((h) => h.decisions && h.decisions.expand).length;
    if (expansions > 0) {
      sentences.push(`The company expanded into ${expansions} new location${expansions > 1 ? 's' : ''}/market${expansions > 1 ? 's' : ''} during the simulation, at a combined cost of ${money(totalExpansionCost)} — a real bet on higher-risk, higher-reward growth.`);
    }
    if (totalCapex > 0) {
      sentences.push(`Total equipment/infrastructure capex over the simulation was ${money(totalCapex)}.`);
    }

    // Pricing
    const priceChange = last.balanceSheet.price / industry.startingPrice - 1;
    if (Math.abs(priceChange) > 0.05) {
      sentences.push(`Pricing ended ${priceChange > 0 ? 'up' : 'down'} ${pct(Math.abs(priceChange))} from where it started, which ${priceChange > 0 ? 'traded some volume for margin' : 'traded some margin for volume'} given this industry's price sensitivity.`);
    }

    // Valuation tie-in
    if (!bankrupt) {
      const adj = valuation.multiples.multiplierAdjustment;
      let multipleNote;
      if (adj > 1.05) multipleNote = `above the industry-typical ${valuation.multiples.baseMultiple}x, reflecting the growth achieved`;
      else if (adj < 0.95) multipleNote = `below the industry-typical ${valuation.multiples.baseMultiple}x, reflecting the leverage risk carried along the way`;
      else multipleNote = `right around the industry-typical ${valuation.multiples.baseMultiple}x`;
      sentences.push(`The final EV/EBITDA multiple landed at ${valuation.multiples.adjustedMultiple.toFixed(1)}x — ${multipleNote} — implying an equity value of roughly ${money(valuation.multiples.equityValue)}.`);
    } else {
      sentences.push(`With the company insolvent, there's no meaningful going-concern valuation — equity holders would be left with whatever (if anything) remains after debts are settled.`);
    }

    return sentences;
  }

  function mean(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }

  return { generate };
})();
