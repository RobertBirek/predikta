export function activeDrawsUser(id: string) {
  return {
    auth: { getUser: async () => ({ data: { user: { id } }, error: null }) },
    from(table: string) {
      if (table !== "profiles") throw new Error(`Unexpected table: ${table}`);
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: { account_status: "active", deleted_at: null }, error: null }),
      };
      return query;
    },
  };
}
