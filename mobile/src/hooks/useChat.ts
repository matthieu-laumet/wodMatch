import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { io, Socket } from 'socket.io-client';
import * as Crypto from 'expo-crypto';
import { useAuth } from '../context/AuthContext';
import { useWodmatchApi } from '@/lib/api';

const SOCKET_URL = process.env.EXPO_PUBLIC_WODMATCH_URL!.replace(/\/api\/?$/, '');

let socket: Socket | null = null;
let openId: number | null = null;

export type Message = {
  id_message: number;
  id_sender: number;
  client_id: string;
  content: string;
  created_at: string;
  edited_at?: string | null;
  sender_first_name: string | null;
};

export type Conversation = {
  id_conversation: number;
  id_team: number;
  id_athlete: number;
  id_competition: number;
  team_name: string;
  athlete_first_name: string | null;
  last_message: string | null;
  last_sender_first_name: string | null;
  last_message_at: string | null;
  unread: number;
  competition_name: string | null;
};

// À monter UNE fois, dans le layout (app)
export function useChatSocket() {
  const qc = useQueryClient();
  const api = useWodmatchApi();
  const { getAccessToken } = useAuth();
  const tokenRef = useRef(getAccessToken);
  const apiRef = useRef(api);
  tokenRef.current = getAccessToken;
  apiRef.current = api;

  useEffect(() => {
    let retry: ReturnType<typeof setTimeout>;
    const s = io(SOCKET_URL, { auth: cb => cb({ token: tokenRef.current() }) });
    socket = s;

    const refresh = (id?: number) => {
      qc.invalidateQueries({ queryKey: ['conversations'] });
      qc.invalidateQueries({ queryKey: id ? ['messages', id] : ['messages'] });
    };
    const refreshHub = () => qc.invalidateQueries({ queryKey: ['likesHub'] });
    s.on('connect', () => {
      if (openId) s.emit('conversation:open', openId);
      refresh();
      refreshHub();
    });
    s.on('connect_error', e => {
      console.log('[socket] erreur', e.message);
      if (s.active) return; // socket.io réessaie tout seul
      clearTimeout(retry);
      retry = setTimeout(async () => {
        if (e.message === 'unauthorized') {
          // un appel authentifié pour déclencher le renouvellement du token
          await apiRef.current('/conversations/get-conversations').catch(() => {});
        }
        s.connect();
      }, 5000);
    });
    s.on('message:new', m => refresh(m.id_conversation));
    s.on('message:updated', m => refresh(m.id_conversation));
    s.on('message:deleted', m => refresh(m.id_conversation));
    s.on('match:expired', data => {
      console.log('[socket] match:expired', data);
      refreshHub();
    });
    s.on('match:declined', refreshHub);
    s.on('match:proposed', refreshHub);
    s.on('match:removed', refreshHub);

    const sub = AppState.addEventListener('change', state => {
      clearTimeout(retry);
      if (state === 'active') s.connect();
      else if (state === 'background') s.disconnect(); // pour recevoir les push
    });

    return () => {
      clearTimeout(retry);
      sub.remove();
      s.disconnect();
      socket = null;
    };
  }, []);
}

export function useConversations() {
  const api = useWodmatchApi();
  return useQuery<Conversation[]>({
    queryKey: ['conversations'],
    queryFn: () => api('/conversations/get-conversations'),
  });
}

export function useConversation(id: number) {
  const api = useWodmatchApi();
  const qc = useQueryClient();

  const history = useInfiniteQuery({
    queryKey: ['messages', id],
    queryFn: ({ pageParam }): Promise<Message[]> =>
      api(`/conversations/${id}/messages${pageParam ? `?before=${pageParam}` : ''}`),
    initialPageParam: null as number | null,
    getNextPageParam: last => (last.length === 30 ? last[last.length - 1].id_message : undefined),
  });

  // Du plus récent au plus ancien : FlatList avec `inverted`
  const messages = history.data?.pages.flat() ?? [];
  const lastId = messages[0]?.id_message;

  useEffect(() => {
    openId = id;
    socket?.emit('conversation:open', id);
    return () => {
      openId = null;
      socket?.emit('conversation:close');
    };
  }, [id]);

  useEffect(() => {
    if (!lastId) return;
    api(`/conversations/${id}/read`, { method: 'PUT', body: JSON.stringify({ last_read_id: lastId }) })
      .then(() => qc.invalidateQueries({ queryKey: ['conversations'] }))
      .catch(() => {});
  }, [id, lastId]);

  const send = useMutation({
    // Pour réessayer : send.mutate(send.variables) garde le même client_id
    mutationFn: (v: { client_id: string; content: string }) =>
      api(`/conversations/${id}/messages`, { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['messages', id] }),
  });
  const sendText = (content: string) => send.mutate({ client_id: Crypto.randomUUID(), content });

  return { ...history, messages, send, sendText };
}


export function useUpdateMessage(id_conversation: number) {
  const api = useWodmatchApi();
  const qc = useQueryClient();
  const key = ['messages', id_conversation];

  return useMutation({
    mutationFn: (v: { id_message: number; content: string }) =>
      api(`/conversations/${id_conversation}/content-message`, {
        method: 'PUT',
        body: JSON.stringify(v),
      }),
    onMutate: async ({ id_message, content }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<InfiniteData<Message[]>>(key);
      qc.setQueryData<InfiniteData<Message[]>>(key, old =>
        old && {
          ...old,
          pages: old.pages.map(page =>
            page.map(m =>
              m.id_message === id_message
                ? { ...m, content, edited_at: new Date().toISOString() }
                : m,
            ),
          ),
        },
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ['conversations'] }); // last_message peut être celui modifié
    },
  });
}


export function useDeleteMessage(id_conversation: number) {
  const api = useWodmatchApi();
  const qc = useQueryClient();
  const key = ['messages', id_conversation];

  return useMutation({
    mutationFn: (id_message: number) =>
      api(`/conversations/${id_conversation}/messages/${id_message}`, { method: 'DELETE' }),
    onMutate: async id_message => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<InfiniteData<Message[]>>(key);
      qc.setQueryData<InfiniteData<Message[]>>(key, old =>
        old && {
          ...old,
          pages: old.pages.map(page => page.filter(m => m.id_message !== id_message)),
        },
      );
      return { prev };
    },
    onError: (_e, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ['conversations'] }); // le dernier message peut avoir changé
    },
  });
}