import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
};

// À monter UNE fois, dans le layout (app)
export function useChatSocket() {
  const qc = useQueryClient();
  const { getAccessToken } = useAuth();

  useEffect(() => {
    let retry: ReturnType<typeof setTimeout>;
    const s = io(SOCKET_URL, { auth: cb => cb({ token: getAccessToken() }) });
    socket = s;

    const refresh = (id?: number) => {
      qc.invalidateQueries({ queryKey: ['conversations'] });
      qc.invalidateQueries({ queryKey: id ? ['messages', id] : ['messages'] });
    };
    s.on('connect', () => {
      if (openId) s.emit('conversation:open', openId);
      refresh(); // messages manqués
    });
    s.on('message:new', m => refresh(m.id_conversation));
    // Un refus du serveur (jeton expiré) ne relance pas la connexion tout seul
    s.on('connect_error', () => {
      if (!s.active) retry = setTimeout(() => s.connect(), 5000);
    });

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
  return useQuery<Conversation[]>({ queryKey: ['conversations'], queryFn: () => api('/conversations') });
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