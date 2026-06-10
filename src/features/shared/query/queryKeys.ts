export const queryKeys = {
  users: {
    all: ['users'] as const,
    list: (filters?: Record<string, string | number | boolean>) => ['users', 'list', filters ?? {}] as const,
  },
  groups: {
    all: ['groups'] as const,
    list: ['groups', 'list'] as const,
  },
  roles: {
    all: ['roles'] as const,
    list: ['roles', 'list'] as const,
  },
  webhooks: {
    all: ['webhooks'] as const,
    list: ['webhooks', 'list'] as const,
    logs: (webhookId: string) => ['webhooks', 'logs', webhookId] as const,
  },
  settings: {
    all: ['settings'] as const,
    auth: ['settings', 'auth'] as const,
    registration: ['settings', 'registration'] as const,
    branding: ['settings', 'branding'] as const,
    company: ['settings', 'company'] as const,
    smtp: ['settings', 'smtp'] as const,
    maintenance: ['settings', 'maintenance'] as const,
    legal: ['settings', 'legal'] as const,
  },
  legalDocuments: {
    all: ['legalDocuments'] as const,
    published: ['legalDocuments', 'published'] as const,
    admin: ['legalDocuments', 'admin'] as const,
    acceptance: (userId: string) => ['legalDocuments', 'acceptance', userId] as const,
  },
  notifications: {
    all: ['notifications'] as const,
    list: (userId: string) => ['notifications', 'list', userId] as const,
  },
  audit: {
    all: ['audit'] as const,
    list: ['audit', 'list'] as const,
  },
  landing: {
    sections: (page: string) => ['landing', 'sections', page] as const,
  },
  blog: {
    categories: ['blog', 'categories'] as const,
    posts: ['blog', 'posts'] as const,
    post: (slug: string) => ['blog', 'posts', slug] as const,
  },
};
