import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import type { Competition, EventMode, Favorite, JoinItem, Liker, RecruitItem, SearchMode, Tag, TeamProfile } from '../types/competition';
import { useWodzoneApi, useWodmatchApi } from '@/lib/api';
import { toPerson } from '@/utils/avatar';
import type { ApiPerson, AthleteExtras, RecruitMatch } from '../types/competition';

export const useTags = () => {
  const api = useWodzoneApi();
  return useQuery<Tag[]>({ queryKey: ['tags'], queryFn: () => api('/tags/get-all-tags'), staleTime: 10 * 60_000 });
};

export const useEventModes = () => {
  const api = useWodzoneApi();
  return useQuery<EventMode[]>({
    queryKey: ['eventModes'],
    queryFn: () => api('/competitions/event-modes'),
    staleTime: 10 * 60_000,
  });
};

export const useWZCompetitions = () => {
  const api = useWodmatchApi();
  return useQuery<Competition[]>({
    queryKey: ['competitions'],
    queryFn: () => api('/competitions/get-wz-competitions'),
  });
};

export const useFavorites = () => {
  const api = useWodzoneApi();
  return useQuery<Favorite[]>({
    queryKey: ['favorites'],
    queryFn: () => api('/favorites/get-user-compet-favorites'),
  });
};

// Optimistic update + rollback dans le cache
export const useToggleFavorite = () => {
  const api = useWodzoneApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id_competition: number) =>
      api('/favorites/toggle-user-compet-favoris', {
        method: 'POST',
        body: JSON.stringify({ id_competition }),
      }),
    onMutate: async id => {
      await qc.cancelQueries({ queryKey: ['favorites'] });
      const prev = qc.getQueryData<Favorite[]>(['favorites']);
      qc.setQueryData<Favorite[]>(['favorites'], old => {
        const list = old ?? [];
        return list.some(f => f.id_competition === id)
          ? list.filter(f => f.id_competition !== id)
          : [...list, { id_competition: id }];
      });
      return { prev };
    },
    onError: (_e, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(['favorites'], ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['favorites'] }),
  });
};

export const useShowProfile = () => {
  const api = useWodmatchApi();
  const { updateUser } = useAuth();
  return useMutation({
    mutationFn: () =>
      api('/users/handle-hide-user-profil', { method: 'PUT', body: JSON.stringify({ is_hidden: false }) }),
    onSuccess: () => updateUser({ is_hidden: false }),
  });
};

// Même queryKey que useWZCompetitions : le cache est partagé, pas de nouvelle requête
export const useCompetition = (id: number) => {
  const api = useWodmatchApi();
  return useQuery<Competition[], Error, Competition | undefined>({
    queryKey: ['competitions'],
    queryFn: () => api('/competitions/get-wz-competitions'),
    select: data => data.find(c => c.id_competition === id),
  });
};

export const useSearchModes = () => {
  const api = useWodmatchApi();
  return useQuery<SearchMode[]>({
    queryKey: ['searchModes'],
    queryFn: () => api('/searchModes/gets-all-searchModes'),
    staleTime: 10 * 60_000,
  });
};

// Le mode actif vit dans user.id_search_mode (AuthContext) : update optimiste + rollback
export const useHandleUserSearchMode = () => {
  const api = useWodmatchApi();
  const { user, updateUser } = useAuth();
  return useMutation({
    mutationFn: (id_search_mode: number) =>
      api('/searchModes/handle-user-search-mode', {
        method: 'POST',
        body: JSON.stringify({ id_search_mode }),
      }),
    onMutate: id => {
      const prev = user?.id_search_mode;
      updateUser({ id_search_mode: id });
      return { prev };
    },
    onError: (_e, _id, ctx) => updateUser({ id_search_mode: ctx?.prev }),
  });
};

export const useTeamsFeed = (id_competition: number) => {
  const api = useWodmatchApi();
  return useQuery<TeamProfile[]>({
    queryKey: ['feed', id_competition],
    queryFn: () => api(`/feed/get-teams-feed/${id_competition}`),
    enabled: !!id_competition,
  });
};

export function useSwipe(id_competition: number) {
  const api = useWodmatchApi();
  const qc = useQueryClient();
  const key = ['feed', id_competition]; // même clé que useTeamsFeed

  return useMutation({
    mutationFn: (v: { id_team_to: number; direction: 'like' | 'pass' }) =>
      api(`/swipes/post-swipe/${id_competition}`, {
        method: 'POST',
        body: JSON.stringify(v),
      }) as Promise<{ match: boolean }>,
    onMutate: async ({ id_team_to }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<TeamProfile[]>(key);
      qc.setQueryData<TeamProfile[]>(key, old => old?.filter(t => t.id_team !== id_team_to));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSuccess: ({ match }) => {
      if (match) qc.invalidateQueries({ queryKey: ['conversations'] });
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['likesHub'] });
      if ((qc.getQueryData<TeamProfile[]>(key)?.length ?? 0) <= 3) {
        qc.invalidateQueries({ queryKey: key });
      }
    },
  });
}

export const useRegisterPushToken = () => {
  const api = useWodmatchApi();
  return useMutation({
    mutationFn: (v: { token: string; platform: string }) =>
      api('/users/push-token', { method: 'POST', body: JSON.stringify(v) }),
  });
};

type LikesHubApi = {
  recruit: (Omit<RecruitItem, 'likers' | 'matches'> & {
    likers: Liker[];
    matches: RecruitMatch[];
  })[];
  join: JoinItem[];
};

export function useLikesHub() {
  const api = useWodmatchApi();
  const { getAccessToken } = useAuth();
  const token = getAccessToken();

  return useQuery<LikesHubApi, Error, { recruit: RecruitItem[]; join: JoinItem[] }>({
    queryKey: ['likesHub'],
    queryFn: () => api('/likes/get-likes-hub'), // adapte le préfixe sous lequel le router likes est monté
    select: (data): { recruit: RecruitItem[]; join: JoinItem[] } => ({
      join: data.join,
      recruit: data.recruit.map((r) => ({
        ...r,
        team: {
          ...r.team,
          slots: r.team.slots.map((s) => ({
            ...s,
            member: s.member ? { ...s.member, ...toPerson(s.member, token) } : null,
          })),
        },
        likers: r.likers.map((p) => ({ ...p, ...toPerson(p, token) })),
        matches: r.matches.map((m) => ({
          ...toPerson(m, token),
          id: m.matchId,
          step: m.step,
          id_conversation: m.id_conversation,
          id_user: Number(m.id), // "2" -> 2
          idSlot: m.idSlot,
          proposedAt: m.proposedAt,
          otherMatches: m.otherMatches,
          lastMessage: m.lastMessage,
          gender: m.gender,
        })),
      })),
    }),
  });
}

export type AthleteProfile = Omit<ReturnType<typeof toPerson>, keyof AthleteExtras> & AthleteExtras;

export const useAthleteProfile = (id_user: number) => {
  const api = useWodmatchApi();
  const { getAccessToken } = useAuth();
  const token = getAccessToken();

  return useQuery<ApiPerson & AthleteExtras, Error, AthleteProfile>({
    queryKey: ['athlete', id_user],
    queryFn: () => api(`/users/get-athlete-profile/${id_user}`),
    select: (p) => ({ ...p, ...toPerson(p, token) }) as unknown as AthleteProfile,
    enabled: !!id_user,
  });
};

export function useRespondToLike() {
  const api = useWodmatchApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id_team: number; id_user_to: number; direction: 'like' | 'pass' }) =>
      api('/swipes/respond-to-like', { method: 'POST', body: JSON.stringify(v) }) as Promise<{ match: boolean }>,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['likesHub'] }),
        qc.invalidateQueries({ queryKey: ['conversations'] }),
      ]);
    },
  });
}

export function useProposePlace() {
  const api = useWodmatchApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id_match: number) =>
      api('/likes/propose-place', { method: 'POST', body: JSON.stringify({ id_match }) }),
    onSettled: async () => { await qc.invalidateQueries({ queryKey: ['likesHub'] }); },
  });
}

export function useDeclineProposal() {
  const api = useWodmatchApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id_match: number) =>
      api('/likes/decline-proposal', { method: 'POST', body: JSON.stringify({ id_match }) }),
    onSettled: async () => { await qc.invalidateQueries({ queryKey: ['likesHub'] }); },
  });
}


export function useCancelProposal() {
  const api = useWodmatchApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id_match: number) =>
      api('/likes/cancel-proposal', { method: 'POST', body: JSON.stringify({ id_match }) }),
    onSettled: async () => { await qc.invalidateQueries({ queryKey: ['likesHub'] }); },
  });
}

export function useRemoveMember() {
  const api = useWodmatchApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id_team: number; id_user: number }) =>
      api('/likes/remove-member', { method: 'POST', body: JSON.stringify(v) }),
    onSettled: async () => { await qc.invalidateQueries({ queryKey: ['likesHub'] }); },
  });
}