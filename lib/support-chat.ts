export type SupportSettings = {
  supportEnabled: boolean;
  emailNotificationsEnabled: boolean;
};

export type SupportSettingsRecord = {
  _id: string;
  supportEnabled?: boolean;
  emailNotificationsEnabled?: boolean;
  [key: string]: unknown;
};

export type SupportMessage = {
  id: string;
  sender: "customer" | "admin";
  senderEmail: string;
  message: string;
  createdAt: Date;
};

export type SupportConversation = {
  _id: string;
  ownerEmail: string;
  ownerName: string;
  status: "open";
  messages: SupportMessage[];
  unreadAdminCount: number;
  unreadCustomerCount: number;
  createdAt: Date;
  updatedAt: Date;
};

export const defaultSupportSettings: SupportSettings = {
  supportEnabled: true,
  emailNotificationsEnabled: true,
};

export function normalizeSupportSettings(
  value: Record<string, unknown> | null | undefined,
): SupportSettings {
  return {
    supportEnabled: value?.supportEnabled !== false,
    emailNotificationsEnabled: value?.emailNotificationsEnabled !== false,
  };
}

export function getSupportConversationId(email: string) {
  return `support:${email.trim().toLowerCase()}`;
}
