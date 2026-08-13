/* ---------------------------------------------------------------------
 * events.js — weighted random events. Each event's weight function
 * takes the current state/industry/decisions and returns a non-negative
 * weight; higher weight = more likely this year. Weights are meant to
 * make sense given decisions made — e.g. Competitor Entry gets more
 * likely the more aggressively the company has been growing, Input
 * Cost Spike is far more likely for physical-goods industries, Major
 * Customer Contract is more likely with strong marketing/expansion.
 *
 * At most one event fires per year (including the possibility of
 * "nothing notable happens," which always has a baseline weight so
 * quiet years are common, not rare). Each event's `apply` function
 * returns a small patch of adjustments consumed by engine.js — it
 * never mutates state directly, keeping the event system pure and
 * independently testable.
 * ------------------------------------------------------------------- */

const EventsModule = (() => {
  function makeRng(seed) {
    let a = seed >>> 0;
    return function rng() {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const PHYSICAL_GOODS_INDUSTRIES = new Set(['manufacturing', 'restaurant', 'retail']);

  const EVENT_DEFS = [
    {
      id: 'none',
      label: 'Quiet Year',
      description: 'No major surprises this year — steady as she goes.',
      weight: () => 55, // baseline — most years are uneventful
      apply: () => ({}),
    },
    {
      id: 'competitor_entry',
      label: 'Competitor Enters the Market',
      description: 'A well-funded rival launches in your space, undercutting on price and pulling at your customers.',
      weight: (ctx) => {
        let w = 10;
        if (ctx.industry.id === 'saas' || ctx.industry.id === 'fintech' || ctx.industry.id === 'retail') w += 6;
        if (ctx.growthLastYear > 0.20) w += 8; // strong growth attracts competition
        if (ctx.yearsSinceLastCompetitor < 2) w *= 0.3; // less likely two years running
        return w;
      },
      apply: (ctx) => ({
        churnMultiplier: 1.35,
        acquisitionMultiplier: 0.75,
        note: 'Extra churn and pricier acquisition this year as customers have a new option to compare you against.',
      }),
    },
    {
      id: 'subsidy',
      label: 'Government Subsidy / Tax Break',
      description: 'A government scheme in your sector comes through — a direct cash credit and a lighter tax bill this year.',
      weight: (ctx) => {
        let w = 8;
        if (ctx.industry.id === 'manufacturing') w += 10; // capex-linked schemes (PLI-style)
        if (ctx.decisions.capex > ctx.industry.startingPrice * 3) w += 4;
        return w;
      },
      apply: (ctx) => ({
        cashInjection: round2(ctx.state.employees * 0.8 + ctx.industry.expansionCost * 0.3),
        taxRateOverride: TAX_RATE * 0.5,
        note: 'A one-time cash credit landed and this year\'s tax rate was cut in half.',
      }),
    },
    {
      id: 'input_cost_spike',
      label: 'Raw Material / Input Cost Spike',
      description: 'A supply crunch pushes your key input costs up sharply, squeezing margins.',
      weight: (ctx) => {
        let w = 6;
        if (PHYSICAL_GOODS_INDUSTRIES.has(ctx.industry.id)) w += 14;
        return w;
      },
      apply: () => ({
        cogsRateAdd: 0.07,
        note: 'Gross margin took a hit this year as input costs rose faster than prices.',
      }),
    },
    {
      id: 'major_customer',
      label: 'Major Customer Signs a Contract',
      description: 'A large customer signs on, bringing a meaningful, immediate revenue boost.',
      weight: (ctx) => {
        let w = 7;
        if (ctx.industry.id === 'manufacturing' || ctx.industry.id === 'fintech') w += 6;
        if (ctx.decisions.marketingSpend > ctx.priorRevenue * 0.08) w += 5;
        if (ctx.decisions.expand) w += 5;
        return w;
      },
      apply: (ctx) => {
        const bonusCustomers = Math.max(1, Math.round(ctx.state.customers * 0.08));
        return {
          bonusCustomers,
          revenueBonus: round2(bonusCustomers * ctx.state.price * 0.5),
          note: `A big new account added roughly ${bonusCustomers.toLocaleString('en-IN')} ${ctx.industry.customerLabel} plus an immediate signing bonus to revenue.`,
        };
      },
    },
    {
      id: 'downturn',
      label: 'Economic Downturn',
      description: 'A broad slowdown hits demand across the board, regardless of industry.',
      weight: (ctx) => {
        let w = 9;
        if (ctx.yearsSinceLastDownturn < 2) w *= 0.25;
        return w;
      },
      apply: () => ({
        acquisitionMultiplier: 0.6,
        churnMultiplier: 1.2,
        note: 'A broad economic slowdown made new customers harder to win and existing ones more likely to cut back.',
      }),
    },
    {
      id: 'viral_moment',
      label: 'Viral Marketing Moment',
      description: 'A campaign catches fire — marketing spend goes further than expected this year.',
      weight: (ctx) => {
        let w = 5;
        if (ctx.decisions.marketingSpend > ctx.priorRevenue * 0.10) w += 8;
        return w;
      },
      apply: () => ({
        acquisitionMultiplier: 1.6,
        note: 'A campaign went unexpectedly viral — marketing converted far more efficiently than usual this year.',
      }),
    },
    {
      id: 'talent_war',
      label: 'Talent War',
      description: 'A hiring spree in your sector pushes salaries up across the board this year.',
      weight: (ctx) => {
        let w = 5;
        if (ctx.decisions.hires > 0) w += 6;
        return w;
      },
      apply: () => ({
        salaryMultiplier: 1.15,
        note: 'Competing employers drove salaries up sector-wide, raising this year\'s people costs.',
      }),
    },
  ];

  function round2(n) { return Math.round(n * 100) / 100; }

  /** Weighted draw of exactly one event for the year, using a seeded RNG so a full run is reproducible from its seed. */
  function drawEvent(ctx, rng) {
    const weighted = EVENT_DEFS.map((e) => ({ def: e, weight: Math.max(0, e.weight(ctx)) }));
    const total = weighted.reduce((s, w) => s + w.weight, 0);
    if (total <= 0) return EVENT_DEFS[0];
    let r = rng() * total;
    for (const w of weighted) {
      r -= w.weight;
      if (r <= 0) return w.def;
    }
    return weighted[weighted.length - 1].def;
  }

  function resolveEvent(def, ctx) {
    const patch = def.apply(ctx) || {};
    return { id: def.id, label: def.label, description: def.description, ...patch };
  }

  return { EVENT_DEFS, drawEvent, resolveEvent, makeRng };
})();
