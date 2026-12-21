export type BeneficiaryKind = "transfer" | "bill" | "data";

type SavedBeneficiaryBase = {
  id: string;
  name: string;
  kind: BeneficiaryKind;
  createdAt: string;
};

export type SavedBeneficiary =
  | (SavedBeneficiaryBase & { kind: "transfer"; accountNumber: string })
  | (SavedBeneficiaryBase & {
      kind: "bill";
      service: "Electricity" | "Water" | "Gas" | "Internet";
      billReference: string;
    })
  | (SavedBeneficiaryBase & { kind: "data"; phoneNumber: string });

type WithStoredDate<T> = T extends { createdAt: string }
  ? Omit<T, "createdAt"> & { createdAt: Date }
  : never;

export type SavedBeneficiaryDocument = WithStoredDate<SavedBeneficiary>;
