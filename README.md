# Build Your Own Company

A business simulation game — start with ₹50 lakh, pick an industry, and run a company for 5–10 years through pricing, hiring, marketing, debt, capex, and expansion decisions. Every decision flows through a real income statement, cash flow statement, and balance sheet. No frameworks, no backend, no APIs — pure client-side HTML/CSS/JS + Chart.js.

**[Play it live →](https://nnd1106.github.io/build-your-company/)**

## How it works

1. **Pick an industry.** SaaS, Fintech, Manufacturing, Restaurant, or Retail — each with genuinely different starting economics (margin structure, capex intensity, churn, working capital needs).
2. **Pick a simulation length.** 5–10 years.
3. **Each year, make six decisions:** price, hiring (net change in headcount), marketing spend, capex, new debt / debt repayment, and whether to expand into a new location/market.
4. **See the full year-end financials** — income statement, cash flow statement, balance sheet — plus a random event that responds to how you've been playing.
5. **At the end, get a valuation** — EV/EBITDA multiple and a DCF perpetuity cross-check, both with the math shown.

## The financial engine

Every year, decisions flow through the same waterfall real companies use:

```
Revenue → COGS → Gross Profit → Opex (salaries, marketing, overhead)
        → EBITDA → Depreciation → EBIT → Interest → EBT → Tax → Net Income
        → + Depreciation − ΔWorking Capital = Operating Cash Flow
        → − Capex = Investing Cash Flow
        → + New Debt − Repayments = Financing Cash Flow
        → Net Cash Flow → updated Cash balance
```

A full balance sheet (cash, net PP&E, debt, equity, working capital) carries forward every year, and the accounting identity `Assets = Liabilities + Equity` is enforced exactly — verified programmatically across dozens of simulated playthroughs, including edge cases like reckless debt, aggressive price hikes, and bankruptcy.

Key mechanics:

- **Demand & pricing** — price changes shift demand via an industry-specific elasticity curve; customers churn every year at a base rate, offset by new acquisition.
- **Marketing has diminishing returns** — new customer acquisition follows an exponential saturation curve (`softCap × (1 − e^(−spend/(cac×softCap)))`), so doubling spend never doubles growth.
- **Capacity is a real constraint** — revenue capacity is a function of headcount × productivity plus a capex-driven capacity factor. If demand outruns what your team and equipment can serve, growth is capped — the game tells you when this happens and why.
- **Debt carries real risk** — the interest rate you pay rises with leverage (debt/EBITDA), and a cash shortfall triggers emergency penalty-rate borrowing before outright insolvency.
- **Depreciation is vintage-based** — every capex purchase ages on its own schedule (declining `yearsRemaining`) rather than a single blended rate, so old equipment actually finishes depreciating.
- **Taxes carry forward losses** — a running NOL (net operating loss) balance offsets future taxable income, same as real corporate tax treatment.

## Random events

Each year draws one event from a weighted pool — the weights respond to context (industry, recent growth, how long since a similar event last happened), not pure randomness:

- Competitor enters the market (raises churn, pressures pricing)
- Government subsidy (cash injection, temporary tax relief)
- Raw material / input cost spike (squeezes gross margin)
- Major customer signs a contract (revenue bonus)
- Economic downturn (demand and pricing pressure)
- Viral moment / talent war (industry-flavored upside and cost events)

Every event shows its financial impact explicitly — nothing is a hidden multiplier.

## Valuation methodology

**Method 1 — EV/EBITDA multiple.** Starts from an industry-typical base multiple (e.g. 9x for SaaS, 6x for Manufacturing), adjusted up for revenue CAGR and down for average leverage (debt/EBITDA) over the run. `Equity Value = (Adjusted Multiple × Final EBITDA) − Debt + Cash`.

**Method 2 — DCF (Gordon growth perpetuity).** Takes the final year's free cash flow, grows it at the industry's terminal growth rate, and discounts at the industry's WACC: `EV = FCF × (1+g) / (WACC − g)`. Gated on positive FCF and WACC > g — if the run doesn't produce a sensible perpetuity (common for early-stage or loss-making runs), the screen says so explicitly instead of showing a nonsensical number.

Both methods show every input and every intermediate number, not just a final figure.

## Industries

| Industry | Character |
|---|---|
| **SaaS** | High gross margin (~82%), low capex, negative working capital (deferred revenue), but customers churn fast if under-served or over-priced. |
| **Fintech** | Mid margin (~68%), high churn, price-sensitive users, fast-growing addressable market. |
| **Manufacturing** | Thin gross margin (~38%), capex-heavy (capex buys the most capacity per rupee of any industry here), high working capital, but sticky long-term contracts. |
| **Restaurant** | High gross margin on food (~65%) but heavy fixed rent and the highest customer churn — volume and cost control matter more than pricing power. |
| **Retail** | Mid margin (~43%), inventory-heavy working capital, footfall-driven, high churn. |

## Testing

The engine was tested independently of the UI — pure-logic unit tests (Node.js) covering the balance sheet identity, depreciation aging, capacity constraints, leverage-driven interest rates, NOL carryforward, and valuation math, run across multiple industries and strategies (disciplined operator, reckless debt, passive/no-marketing play, aggressive pricing). The full UI was then tested end-to-end in a real browser (Playwright) across multiple industries and multi-year playthroughs, checking every year's rendered income statement, cash flow, and balance sheet for consistency, plus mobile layout at 390px width.

## Tech

Vanilla HTML/CSS/JS. [Chart.js](https://www.chartjs.org/) for the results trajectory chart. No build step, no backend, no API calls, nothing saved anywhere — the whole simulation runs and resets in your browser tab.

---

Part of a [portfolio of finance/business tools](https://nnd1106.github.io/) — built to explore what happens when you take a genuinely correct financial model and wrap a game around it instead of a dashboard.
