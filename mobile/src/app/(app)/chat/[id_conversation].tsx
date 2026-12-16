import { useState } from 'react';
import { 
  ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View, Platform,
  Keyboard, TouchableWithoutFeedback
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RingAvatar, hub } from '@/components/Hubcomponents';
import { useConversation, useConversations } from '@/hooks/useChat';
import { useLikesHub } from '@/hooks/queries';
import { useAuth } from '@/context/AuthContext';
import { Colors, gray } from '@/constants/theme';
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap';

const STATUS: Record<string, string> = {
  matched: 'Match en cours',
  on_hold: 'Proposition en cours',
  proposed: 'Proposition envoyée',
  confirmed: 'Dans la team',
};

export default function Conversation() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const myId = Number(user?.id); // adapte au champ id de ton user
  const id = Number(useLocalSearchParams<{ id_conversation: string }>().id_conversation);
  const [text, setText] = useState('');

  const { ref, overlap } = useKeyboardOverlap();
  const kbOpen = overlap > 0;

  const { messages, sendText, send, isLoading, isError, fetchNextPage, hasNextPage, isFetchingNextPage } = useConversation(id);
  const conv = useConversations().data?.find(c => c.id_conversation === id);
  const { data: likes } = useLikesHub();

  // Côté capitaine : le match est dans « recruit ». Côté athlète : dans « join ».
  const recruit = likes?.recruit.find(r => r.matches.some(m => m.id_conversation === id));
  const rMatch = recruit?.matches.find(m => m.id_conversation === id);
  const jMatch = likes?.join.flatMap(j => j.matches).find(m => m.id_conversation === id);
  const match = rMatch ?? jMatch;

  const name = match?.name
    ?? (conv?.id_athlete === myId ? conv?.team_name : conv?.athlete_first_name)
    ?? 'Discussion';
  const step = match?.step as string | undefined;
  const showButton = step === 'matched' || step === 'on_hold';
  const blocked = step === 'on_hold' || !!recruit?.matches.some(m => (m.step as string) === 'proposed');

    const athleteId = rMatch?.id_user;
    const canOpenProfile = !!rMatch && !!athleteId;

    const openProfile = () => {
      if (!canOpenProfile) return;
      router.push({
        pathname: '/athlete/[id_user]',
        params: {
          id_user: String(athleteId),
          id_team: String(recruit?.team.id ?? ''),
        },
      });
    };

  const submit = () => {
    const content = text.trim();
    if (!content || send.isPending) return;
    sendText(content);
    setText('');
  };

  return (
    <View ref={ref} collapsable={false} style={[styles.screen, { paddingBottom: overlap }]} >
      <View style={styles.header}>
        <Pressable
          style={styles.back}
          accessibilityLabel="Retour"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/chat'))}
        >
          <Ionicons name="chevron-back" size={24} color={Colors.ink} />
        </Pressable>
        <Pressable
          style={styles.identity}
          onPress={openProfile}
          accessibilityRole="button"
          accessibilityLabel={`Voir le profil de ${name}`}
        >
          <RingAvatar person={rMatch ?? { name }} kind="match" size={52} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>{name}</Text>
            {step && <Text style={styles.status}>{STATUS[step] ?? ''}</Text>}
          </View>
        </Pressable>
        {rMatch && showButton && (
          <Pressable
            style={[styles.btn, blocked && styles.btnOff]}
            disabled={blocked}
            onPress={() => console.log('TODO proposer', rMatch.id)} // modale plus tard
          >
            <Text style={[styles.btnText, blocked && { color: '#8A8A90' }]}>Intégrer</Text>
          </Pressable>
        )}
      </View>

      {isLoading ? (
        <ActivityIndicator style={styles.fill} />
      ) : messages.length === 0 ? (
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={styles.fill}>
            <Text style={styles.empty}>
              {isError ? 'Impossible de charger la discussion.' : 'Écris le premier message. Lance le WOD discussion'}
            </Text>
          </View>
        </TouchableWithoutFeedback>
      ) : (
        <FlatList
          inverted
          style={styles.fill}
          data={messages}
          keyExtractor={m => String(m.id_message)}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, gap: 8 }}
          onEndReached={() => { if (hasNextPage && !isFetchingNextPage) fetchNextPage(); }}
          renderItem={({ item }) => {
            const mine = item.id_sender === myId;
            const showName = !mine && item.id_sender !== conv?.id_athlete;
            return (
              <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                {showName && <Text style={styles.sender}>{item.sender_first_name}</Text>}
                <Text style={[styles.message, mine && { color: Colors.white }]}>{item.content}</Text>
              </View>
            );
          }}
        />
      )}

      {send.isError && (
        <Pressable onPress={() => send.mutate(send.variables!)}>
          <Text style={styles.error}>Message non envoyé. Toucher pour réessayer.</Text>
        </Pressable>
      )}

      <View style={[styles.composer, { paddingBottom: kbOpen ? 8 : Math.max(insets.bottom, 12) }]}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="Ton message"
          multiline
          maxLength={2000}
        />
        <Pressable style={styles.send} onPress={submit} accessibilityLabel="Envoyer">
          <Ionicons name="arrow-up" size={22} color={Colors.white} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.white },
  identity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  fill: { flex: 1 },
  header: { 
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, 
    borderBottomWidth: 1, borderBottomColor: gray.g04, 
  },
  back: { 
    width: 40, height: 40, borderRadius: 24, borderWidth: 1.5, borderColor: gray.g07, alignItems: 'center', 
    justifyContent: 'center', marginRight: 6
  },
  name: { fontSize: 20, fontWeight: '800', color: Colors.ink },
  status: { fontSize: 13, fontWeight: '700', color: hub.match },
  btn: { height: 48, paddingHorizontal: 18, borderRadius: 12, backgroundColor: Colors.ink, justifyContent: 'center' },
  btnOff: { backgroundColor: '#EDEDF0' },
  btnText: { fontSize: 15, fontWeight: '700', color: Colors.white },
  empty: { textAlign: 'left', marginTop: 32, paddingLeft: 20,  color: Colors.muted },
  bubble: { maxWidth: '80%', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 20 },
  mine: { alignSelf: 'flex-end', backgroundColor: Colors.ink },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#F4F4F2' },
  sender: { fontSize: 12, fontWeight: '700', color: Colors.muted, marginBottom: 2 },
  message: { fontSize: 16, lineHeight: 22, color: Colors.ink },
  error: { color: Colors.red, textAlign: 'center', padding: 8 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 22, backgroundColor: '#F4F4F2', paddingHorizontal: 16, paddingVertical: 11, fontSize: 16 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.ink, alignItems: 'center', justifyContent: 'center' },
});