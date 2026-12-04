export const publicUserSelect = {
  id: true,
  username: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
  verified: true,
} as const;

export const ownUserSelect = {
  ...publicUserSelect,
  active: true,
  registeredAt: true,
  lastExport: true,
  shareFollowers: true,
  shareSubscriptions: true,
  shareStats: true,
  hideActivity: true,
  admin: true,
  aiEnabled: true,
} as const;

export const adminUserSelect = {
  ...publicUserSelect,
  active: true,
  registeredAt: true,
  admin: true,
  aiEnabled: true,
} as const;
