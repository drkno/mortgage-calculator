# LoanCalc

Simple Australian mortgage + offset simulator (ANZ-style)

Features
- Daily interest (actual/365)
- Offset account with monthly contributions and one-time lump sums
- Monthly minimum repayments drawn from offset when available
- Charts: Loan vs Offset, Monthly Interest, Cumulative Interest, Offset Effectiveness, Monthly Interest Saved

## Quick start

Install dependencies and run the dev server:

```bash
yarn install
yarn dev
```

Lint the project:

```bash
yarn lint
```

Files of interest
- `src/MortageCalculator.tsx` — main simulator and UI

## Disclaimer

All of this project was created using vibe coding. Use the results for informational purposes only; double-check calculations before making financial decisions.
