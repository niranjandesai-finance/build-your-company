/* ---------------------------------------------------------------------
 * industries.js — starting parameters for each industry. All monetary
 * values are in ₹ lakh. "Customers" is a deliberately unified
 * abstraction across industries (subscriber accounts for SaaS, active
 * users for Fintech, B2B contracts for Manufacturing, covers/diners for
 * Restaurant, buyers for Retail) so the same engine math applies
 * everywhere — only the parameters and the on-screen language differ.
 *
 * Every number below is a deliberate, calibrated choice, not a
 * placeholder. Two things were checked directly (see enginetest/) before
 * any of these numbers were treated as final:
 *   1. Gross margin, capex intensity, and working-capital needs are
 *      ordered the way real-world versions of these businesses actually
 *      are (SaaS: high margin/low capex/negative WC. Manufacturing: low
 *      margin/high capex/high WC. Restaurant: thin margin/high fixed
 *      rent/high WC. Fintech: mid margin/high churn/high price
 *      sensitivity. Retail: mid margin/inventory-heavy WC).
 *   2. Every industry's *starting* position (before any player decision)
 *      lands close to a believable small-company EBITDA margin — roughly
 *      breakeven to slightly profitable, none of them an unwinnable
 *      instant loss-maker and none of them free money. `startingNetPPE`
 *      represents equipment the company already owns walking in (a
 *      running kitchen, an existing factory line) so capacity math is
 *      sane on day one without inflating per-employee productivity to
 *      implausible levels.
 * ------------------------------------------------------------------- */

const Industries = {
  saas: {
    id: 'saas',
    name: 'SaaS',
    fullName: 'B2B Software (SaaS)',
    tagline: 'High margins, low capex, but customers can churn fast.',
    traits: ['High gross margin', 'Low capex', 'Cash-generative WC', 'Sticky customers'],
    customerLabel: 'subscriber accounts',
    unitLabel: 'account',

    startingCustomers: 40,
    startingPrice: 1.2,          // ₹L / customer / year
    startingEmployees: 3,
    startingNetPPE: 5,           // laptops, minimal office setup

    grossMargin: 0.82,           // COGS = 18% of revenue (hosting, support)
    cac: 0.5,                    // ₹L to acquire one new customer
    baseChurnRate: 0.12,         // annual logo churn
    priceElasticity: 1.3,        // demand sensitivity to price changes
    baseDemandGrowth: 0.10,      // organic market growth, no marketing

    employeeProductivity: 18,    // ₹L revenue capacity per employee
    avgSalary: 9,                // ₹L / employee / year
    capexCapacityFactor: 0.15,   // capacity ₹ generated per ₹ of net PP&E (low — capex is a minor capacity driver)
    depreciationLifeYears: 3,
    workingCapitalPct: -0.03,    // negative — deferred revenue funds growth

    interestRateBase: 0.12,
    fixedOverheadBase: 8,        // ₹L/year (tools, office)
    expansionCost: 18,           // ₹L to enter a new market

    evEbitdaMultiple: 9,
    dcfWacc: 0.13,
    dcfTerminalGrowth: 0.05,
  },

  fintech: {
    id: 'fintech',
    name: 'Fintech',
    fullName: 'Consumer Fintech App',
    tagline: 'Fast growth potential, thinner margins, and price-sensitive users.',
    traits: ['Mid gross margin', 'High churn', 'Modest working capital', 'Fast-growing market'],
    customerLabel: 'active users',
    unitLabel: 'user',

    startingCustomers: 3000,
    startingPrice: 0.025,        // ₹L / user / year (~₹2,500)
    startingEmployees: 5,
    startingNetPPE: 10,          // servers, devices, office setup

    grossMargin: 0.68,           // payment processing, fraud, compliance costs
    cac: 0.015,                  // ~₹1,500 per user
    baseChurnRate: 0.25,
    priceElasticity: 1.6,
    baseDemandGrowth: 0.15,

    employeeProductivity: 17,
    avgSalary: 7.5,
    capexCapacityFactor: 0.25,
    depreciationLifeYears: 4,
    workingCapitalPct: 0.01,

    interestRateBase: 0.13,
    fixedOverheadBase: 10,       // compliance/legal
    expansionCost: 20,           // new state / license

    evEbitdaMultiple: 11,
    dcfWacc: 0.15,
    dcfTerminalGrowth: 0.05,
  },

  manufacturing: {
    id: 'manufacturing',
    name: 'Manufacturing',
    fullName: 'Industrial Manufacturing',
    tagline: 'Capital-intensive and lower-margin, but contracts are sticky.',
    traits: ['Thin gross margin', 'Capex-heavy', 'High working capital', 'Sticky contracts'],
    customerLabel: 'B2B client contracts',
    unitLabel: 'client',

    startingCustomers: 8,
    startingPrice: 9,              // ₹L / client contract / year
    startingEmployees: 4,
    startingNetPPE: 32,            // existing factory machinery — well under the ₹50L starting capital, leaving real cash to work with

    grossMargin: 0.38,             // heavy raw material + labor cost — the thinnest of the five
    cac: 2.5,                      // long B2B sales cycle
    baseChurnRate: 0.08,           // sticky contracts
    priceElasticity: 0.7,
    baseDemandGrowth: 0.05,

    employeeProductivity: 13,      // lowest of the five — labor-intensive, low revenue per head
    avgSalary: 3.5,
    capexCapacityFactor: 0.9,      // capex buys far more capacity per rupee here than anywhere else — the defining trait
    depreciationLifeYears: 10,     // heavy machinery genuinely lasts this long — a realistic life, not an artificially short one that overstates the annual reinvestment burden
    workingCapitalPct: 0.12,       // inventory + receivables heavy

    interestRateBase: 0.10,        // asset-backed, lower lender risk
    fixedOverheadBase: 7,
    expansionCost: 35,            // new plant/production line

    evEbitdaMultiple: 6,
    dcfWacc: 0.11,
    dcfTerminalGrowth: 0.03,
  },

  restaurant: {
    id: 'restaurant',
    name: 'Restaurant',
    fullName: 'Restaurant',
    tagline: 'Thin margins and heavy fixed rent — volume and cost control matter.',
    traits: ['High gross margin', 'Heavy fixed rent', 'Capex-heavy', 'High churn'],
    customerLabel: 'covers served per year',
    unitLabel: 'cover',

    startingCustomers: 15000,
    startingPrice: 0.005,         // ₹L / cover (~₹500 avg ticket)
    startingEmployees: 7,
    startingNetPPE: 25,           // kitchen equipment, fit-out already in place

    grossMargin: 0.65,            // ~35% food cost, standard target
    cac: 0.002,                   // ~₹200 to bring in one new diner
    baseChurnRate: 0.30,          // highest of the five — diners are less loyal than a subscriber — but not so extreme that no realistic marketing budget can keep pace
    priceElasticity: 1.4,
    baseDemandGrowth: 0.04,

    employeeProductivity: 9,
    avgSalary: 3.5,
    capexCapacityFactor: 0.8,     // kitchen/seating capacity gates covers
    depreciationLifeYears: 6,     // kitchen equipment, fit-out
    workingCapitalPct: 0.08,

    interestRateBase: 0.13,       // small-business risk premium
    fixedOverheadBase: 13,        // rent — still clearly the heaviest fixed cost of the five, the defining trait of this industry
    expansionCost: 30,            // new outlet

    evEbitdaMultiple: 5,
    dcfWacc: 0.14,
    dcfTerminalGrowth: 0.03,
  },

  retail: {
    id: 'retail',
    name: 'Retail',
    fullName: 'Retail Store',
    tagline: 'Inventory-heavy working capital, moderate margins, footfall-driven.',
    traits: ['Mid gross margin', 'Inventory-heavy WC', 'Some capex', 'High churn'],
    customerLabel: 'buyers per year',
    unitLabel: 'buyer',

    startingCustomers: 25000,
    startingPrice: 0.003,         // ₹L / buyer (~₹300 avg basket)
    startingEmployees: 4,
    startingNetPPE: 20,           // store fixtures, POS, fit-out

    grossMargin: 0.43,
    cac: 0.0015,                  // ~₹150
    baseChurnRate: 0.28,           // elevated — footfall-driven, but not extreme
    priceElasticity: 1.5,
    baseDemandGrowth: 0.06,

    employeeProductivity: 18,
    avgSalary: 3,
    capexCapacityFactor: 0.6,     // store space / fixtures
    depreciationLifeYears: 5,
    workingCapitalPct: 0.10,      // inventory heavy

    interestRateBase: 0.12,
    fixedOverheadBase: 10,        // rent, utilities
    expansionCost: 25,            // new store

    evEbitdaMultiple: 6.5,
    dcfWacc: 0.12,
    dcfTerminalGrowth: 0.035,
  },
};

const INDUSTRY_LIST = Object.values(Industries);
const TAX_RATE = 0.25; // flat corporate tax, uniform across industries — keeps the model comparable
