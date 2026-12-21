export const billServices = ["Electricity", "Water", "Gas", "Internet"] as const;

export const dataPlanIds = ["1gb", "5gb", "10gb"] as const;

export const customerDataPlans = {
  "1gb": { label: "1 GB", detail: "Valid for 7 days", amountMinor: 800 },
  "5gb": { label: "5 GB", detail: "Valid for 30 days", amountMinor: 1800 },
  "10gb": { label: "10 GB", detail: "Valid for 30 days", amountMinor: 2800 },
} as const;
