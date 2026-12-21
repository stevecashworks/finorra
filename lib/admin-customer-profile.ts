import { isPossiblePhoneNumber } from "libphonenumber-js";
import { z } from "zod";

function isValidAdultDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const [year, month, day] = match.slice(1).map(Number);
  const birthDate = new Date(Date.UTC(year, month - 1, day));
  if (
    birthDate.getUTCFullYear() !== year ||
    birthDate.getUTCMonth() !== month - 1 ||
    birthDate.getUTCDate() !== day
  ) {
    return false;
  }

  const today = new Date();
  let age = today.getUTCFullYear() - year;
  if (
    today.getUTCMonth() + 1 < month ||
    (today.getUTCMonth() + 1 === month && today.getUTCDate() < day)
  ) {
    age -= 1;
  }
  return age >= 18;
}

export const customerProfileFieldsSchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(40).refine(
    (value) => !value || isPossiblePhoneNumber(value),
    "Enter a valid phone number.",
  ),
  dob: z.string().trim().refine(
    (value) => value === "" || isValidAdultDate(value),
    "Enter a valid date of birth for a customer aged 18 or older.",
  ),
  citizenship: z.string().trim().max(100),
  address: z.string().trim().max(200),
  address2: z.string().trim().max(200),
  country: z.string().trim().regex(/^$|^[A-Z]{2}$/),
  city: z.string().trim().max(100),
  state: z.string().trim().max(100),
  zip: z.string().trim().max(20),
  employment: z.string().trim().max(100),
  income: z.string().trim().max(100),
  idType: z.string().trim().max(100),
  idNumber: z.string().trim().max(200),
  ssnLast4: z.string().trim().regex(/^$|^\d{4}$/),
}).strict();

export const customerProfileUpdateSchema = z.object({
  fields: customerProfileFieldsSchema.partial().refine(
    (fields) => Object.keys(fields).length > 0,
    "Provide at least one customer field to update.",
  ),
  reason: z.string().trim().min(8).max(500),
}).strict();

export type CustomerProfileFields = z.infer<typeof customerProfileFieldsSchema>;
export type CustomerProfileField = keyof CustomerProfileFields;

export const identityProfileFields = new Set<CustomerProfileField>([
  "idType",
  "idNumber",
  "ssnLast4",
]);
