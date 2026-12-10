import type { Person } from '@/components/Hubcomponents';
import type { ApiPerson } from '@/types/competition';

const WODMATCH = process.env.EXPO_PUBLIC_WODMATCH_URL;
const API_KEY = process.env.EXPO_PUBLIC_MOBILE_API_KEY;

export const toPerson = (p: ApiPerson, token: string | null): Person & { id: string } => ({
  id: p.id,
  name: p.name,
  photoUrl: p.avatarVersion && token
    ? `${WODMATCH}/api/images/avatar/${p.id}?v=${encodeURIComponent(p.avatarVersion)}`
    : null,
  photoHeaders: token
    ? {
        'x-client': 'mobile',
        ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
        Authorization: `Bearer ${token}`,
      }
    : undefined,
});


export const userToPerson = (
  u: { id?: number | string; first_name?: string; avatar?: string | null },
  token: string | null,
) =>
  toPerson(
    { id: String(u.id ?? ''), name: u.first_name ?? '', avatarVersion: u.avatar ?? undefined } as ApiPerson,
    token,
  );