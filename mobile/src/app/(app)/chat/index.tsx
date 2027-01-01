import {
  ActivityIndicator, FlatList, ImageBackground, Pressable, SectionList, StyleSheet, Text, View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { RingAvatar, hub, type Person } from '@/components/Hubcomponents';
import { useConversations, type Conversation } from '@/hooks/useChat';
import { useAuth } from '@/context/AuthContext';
import { Colors, gray } from '@/constants/theme';
import { useLikesHub } from '@/hooks/queries';
import { useProposePlaceFlow } from '@/hooks/useProposePlaceFlow';

const EMPTY_IMAGE = 'https://res.cloudinary.com/dkz9knsgj/image/upload/v1797427319/message_mqrfcz.png';

type ChatSection = { id: number; title: string; data: Conversation[] };

// ---------- Helpers ----------
const shortTime = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
};

// ---------- Petits composants ----------
function SectionTitle({ title, count, color = Colors.ink }: { title: string; count?: number; color?: string }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={[styles.sectionTitle, { color }]}>{title}</Text>
      {!!count && <Text style={[styles.sectionCount, { color }]}>{count}</Text>}
    </View>
  );
}

function StripItem({ person, kind, onPress, inactive }: { person: Person; kind: 'like' | 'match'; onPress: () => void; inactive?: boolean }) {
  return (
    <Pressable style={styles.stripItem} onPress={onPress} accessibilityLabel={person.name}>
      <RingAvatar person={person} kind={kind} size={64} inactive={inactive} />
      <Text style={styles.stripName} numberOfLines={1}>{person.name}</Text>
    </Pressable>
  );
}

const INACTIVE_STEPS: string[] = ['declined', 'expired', 'withdrawn', 'closed'];

// ---------- Écran ----------
export default function ChatList() {
  const router = useRouter();
  const { user } = useAuth();
  const myId = Number(user?.id);
  const { data = [], isLoading } = useConversations();
  const { data: likes } = useLikesHub();
  const { openPropose, modalProps } = useProposePlaceFlow();

  const compNames = new Map<number, string>();
  data.forEach(c => { if (c.competition_name) compNames.set(c.id_competition, c.competition_name); });
  likes?.recruit.forEach(r => compNames.set(r.competition.id, r.competition.name));
  const compName = (id: number) => compNames.get(id) ?? 'Compétition';

  // Photos : conversation -> personne (photoUrl + photoHeaders déjà construits par toPerson)
  const personByConv = new Map<number, Person>();
  likes?.recruit.forEach(r =>
    r.matches.forEach(m => {
      if (m.id_conversation != null) personByConv.set(m.id_conversation, m);
    }),
  );

  const inactiveConvs = new Set<number>();
    [ ...(likes?.recruit ?? []).flatMap(r => r.matches),
      ...(likes?.join ?? []).flatMap(j => j.matches),
    ].forEach(m => {
      if (m.id_conversation != null && INACTIVE_STEPS.includes(m.step)) inactiveConvs.add(m.id_conversation);
    });

  // Likes en attente (côté capitaine) : un item par athlète et par team
  const likesShown = (likes?.recruit ?? []).flatMap(r =>
    r.likers.map(p => ({ person: p as Person, id_user: Number(p.id), id_team: r.team.id })),
  );

  const convName = (c: Conversation) => c.id_athlete === myId ? c.team_name : c.athlete_first_name ?? 'Athlète';
  const convPerson = (c: Conversation): Person => ({ ...personByConv.get(c.id_conversation), name: convName(c) });
  const openConv = (c: Conversation) => router.push(`/chat/${c.id_conversation}`);

  const newMatches = data.filter(c => !c.last_message); // match sans aucun message
  const chats = data.filter(c => !!c.last_message);

  // Conversations regroupées par compétition. L'API trie déjà par dernier message :
  // les sections suivent donc l'ordre de leur conversation la plus récente.
  const sections: ChatSection[] = [];
  const sectionIndex = new Map<number, number>();
  chats.forEach(c => {
    if (!sectionIndex.has(c.id_competition)) {
      sectionIndex.set(c.id_competition, sections.length);
      sections.push({ id: c.id_competition, title: compName(c.id_competition), data: [] });
    }
    sections[sectionIndex.get(c.id_competition)!].data.push(c);
  });

  const nothingAtAll = data.length === 0 && likesShown.length === 0;

  if (isLoading) return <ActivityIndicator style={{ marginTop: 32 }} />;

  const header = nothingAtAll ? undefined : (
    <View>
      {likesShown.length > 0 && (
        <>
          <SectionTitle title="Likes en attente" count={likesShown.length} color={hub.like} />
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={likesShown}
            keyExtractor={l => `${l.id_team}-${l.id_user}`}
            contentContainerStyle={styles.strip}
            renderItem={({ item: l }) => (
              <StripItem
                person={l.person}
                kind="like"
                onPress={() =>
                  router.push({
                    pathname: '/athlete/[id_user]',
                    params: { id_user: String(l.id_user), id_team: String(l.id_team) },
                  })
                }
              />
            )}
          />
        </>
      )}

      {newMatches.length > 0 && (
        <>
          <SectionTitle title="Nouveaux matchs" count={newMatches.length} color={hub.match} />
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={newMatches}
            keyExtractor={c => String(c.id_conversation)}
            contentContainerStyle={styles.strip}
            renderItem={({ item: c }) => (
              <View style={inactiveConvs.has(c.id_conversation) && styles.inactive}>
                <StripItem person={convPerson(c)} kind="match" onPress={() => openConv(c)} inactive={inactiveConvs.has(c.id_conversation)} />
              </View>
            )}
          />
        </>
      )}
      {chats.length > 0 && <SectionTitle title="Messages" />}
    </View>
  );

  const list = (
    <SectionList<Conversation, ChatSection>
      sections={sections}
      keyExtractor={c => String(c.id_conversation)}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ flexGrow: 1, paddingBottom: 16 }}
      ListHeaderComponent={header}
      renderSectionHeader={({ section }) => (
        <View style={styles.compHead}>
          <Ionicons name="trophy-outline" size={16} color={Colors.ink} />
          <Text style={styles.compTitle} numberOfLines={1}>{section.title}</Text>
        </View>
      )}
      ListEmptyComponent={
        nothingAtAll ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Tes discussions apparaîtront ici </Text>
            <Text style={{ ...styles.emptyText, marginTop: 6 }}>après un match.</Text>
          </View>
        ) : (
          <Text style={styles.hint}>
            {newMatches.length > 0
              ? 'Envoie le premier message à tes nouveaux matchs.'
              : 'Aucune discussion pour le moment.'}
          </Text>
        )
      }
      renderItem={({ item }) => {
        const unread = item.unread > 0;
        return (
          <Pressable
            style={[styles.row, inactiveConvs.has(item.id_conversation) && styles.inactive]}
            onPress={() => openConv(item)}
          >
            <RingAvatar person={convPerson(item)} kind="match" size={56} inactive={inactiveConvs.has(item.id_conversation)} />
            <View style={{ flex: 1 }}>
              <View style={styles.rowTop}>
                <Text style={[styles.name, { flex: 1 }]} numberOfLines={1}>{convName(item)}</Text>
                <Text style={[styles.time, unread && styles.timeUnread]}>{shortTime(item.last_message_at)}</Text>
              </View>
              <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
                {item.last_message}
              </Text>
            </View>
            {unread && (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadText}>{item.unread > 99 ? '99+' : item.unread}</Text>
              </View>
            )}
          </Pressable>
        );
      }}
    />
  );

  // Image plein écran uniquement quand il n'y a ni conversation ni like
  if (nothingAtAll) {
    return (
      <ImageBackground source={{ uri: EMPTY_IMAGE }} style={styles.background} resizeMode="cover">
        {list}
      </ImageBackground>
    );
  }

  return list;
}

const styles = StyleSheet.create({
  inactive: { opacity: 0.5 },
  background: { flex: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 48 },
  emptyText: {
    fontSize: 16, fontWeight: '700', color: '#fff', textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6,
  },
  hint: { textAlign: 'center', color: Colors.muted, marginTop: 24, paddingHorizontal: 16 },

  // Likes et nouveaux matchs
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  sectionCount: { fontSize: 14, fontWeight: '800' },
  strip: { gap: 14, paddingHorizontal: 16, paddingBottom: 8, paddingTop: 4 },
  stripItem: { width: 68, alignItems: 'center', gap: 6 },
  stripName: { fontSize: 12, fontWeight: '600', color: Colors.ink, maxWidth: 68 },

  // En-tête de compétition
  compHead: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10,
    marginTop: 8, backgroundColor: '#F4F4F2',
  },
  compTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: Colors.ink },

  // Conversations
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16,
    borderBottomWidth: 1, borderColor: gray.g03,
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 16, fontWeight: '700', color: Colors.ink },
  time: { fontSize: 12, color: Colors.muted },
  timeUnread: { color: Colors.red, fontWeight: '700' },
  preview: { fontSize: 14, color: Colors.muted, marginTop: 2 },
  previewUnread: { color: Colors.ink, fontWeight: '700' },
  unreadBadge: {
    minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: Colors.red,
    alignItems: 'center', justifyContent: 'center',
  },
  unreadText: { fontSize: 12, fontWeight: '800', color: Colors.white },
});