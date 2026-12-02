export const sunatProfileKeys = {
  all: ["sunat-profiles"] as const,

  lists: () => [...sunatProfileKeys.all, "list"] as const,

  list: (filters?: Record<string, unknown>) => [...sunatProfileKeys.lists(), filters] as const,

  details: () => [...sunatProfileKeys.all, "detail"] as const,

  detail: (id: string) => [...sunatProfileKeys.details(), id] as const,

  /**
   * Last SOL check result for a profile, kept only in this browser session
   * (ms-sunat doesn't store it). Missing = "no verificada".
   */
  solVerification: (id: string) => [...sunatProfileKeys.all, "sol-verification", id] as const,
};
