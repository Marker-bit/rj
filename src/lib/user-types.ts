export type PublicUser = {
  id: string;
  username: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string;
  verified: boolean;
};
