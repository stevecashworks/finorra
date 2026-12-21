export type SavingFrequency = "manual" | "weekly" | "biweekly" | "monthly";

export type BudgetItem = {
  id: string;
  name: string;
  category: string;
  monthlyLimit: number;
  createdAt: string;
};

export type SavingsGoal = {
  id: string;
  name: string;
  reason: string;
  targetAmount: number;
  plannedInitialContribution: number;
  frequency: SavingFrequency;
  plannedContributionAmount: number;
  savedAmount: number;
  createdAt: string;
};

export type Account = {
  id: string;
  name: string;
  type: "checking" | "savings";
  accountNumber: string;
  balance: number;
  isMain: boolean;
  status?: string;
};

export type CustomerTransaction = {
  id: string;
  title: string;
  detail: string;
  category: string;
  amountMinor: number;
  direction: "debit" | "credit";
  reference: string;
  accountLastFour: string;
  createdAt: string;
};

export type DashboardProfile = {
  email: string;
  image?: string | null;
  firstName: string;
  lastName: string;
  accountNumber: string;
  applicationStatus: string | null;
  balance: number;
  transactionPinSet: boolean;
  budgetItems: BudgetItem[];
  savingsGoals: SavingsGoal[];
};
