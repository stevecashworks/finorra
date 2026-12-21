export function getPasswordCriteria(password: string) {
  return [
    { label: "At least 8 characters", met: password.length >= 8 },
    {
      label: "Uppercase and lowercase letters",
      met: /[a-z]/.test(password) && /[A-Z]/.test(password),
    },
    { label: "At least one number", met: /[0-9]/.test(password) },
    { label: "At least one symbol", met: /[^A-Za-z0-9]/.test(password) },
  ];
}

export function meetsPasswordCriteria(password: string) {
  return getPasswordCriteria(password).every((criterion) => criterion.met);
}