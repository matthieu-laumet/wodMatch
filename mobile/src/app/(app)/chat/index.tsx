import { ActivityIndicator, FlatList, ImageBackground, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { RingAvatar } from '@/components/Hubcomponents';
import { useConversations } from '@/hooks/useChat';
import { useAuth } from '@/context/AuthContext';
import { Colors, gray } from '@/constants/theme';

const EMPTY_IMAGE = 'https://res.cloudinary.com/dkz9knsgj/image/upload/v1797427319/message_mqrfcz.png';

export default function ChatList() {
  const router = useRouter();
  const { user } = useAuth();
  const myId = Number(user?.id);
  const { data = [], isLoading } = useConversations();

  console.log('data', data)

  if (isLoading) return <ActivityIndicator style={{ marginTop: 32 }} />;

  const list = (
    <FlatList
      data={data}
      keyExtractor={c => String(c.id_conversation)}
      contentContainerStyle={{ flexGrow: 1, padding: 16 }}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Tes discussions apparaîtront ici </Text>
          <Text style={{ ...styles.emptyText, marginTop: 6 }}>après un match.</Text>
        </View>
      }
      renderItem={({ item }) => {
        const name = item.id_athlete === myId ? item.team_name : item.athlete_first_name ?? 'Athlète';
        return (
          <Pressable
            style={styles.row}
            onPress={() => router.push(`/chat/${item.id_conversation}`)}
          >
            <RingAvatar person={{ name }} kind="match" size={56} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.preview} numberOfLines={1}>
                {item.last_message ?? 'Match en cours'}
              </Text>
            </View>
            {item.unread > 0 && <Text style={styles.unread}>{item.unread}</Text>}
          </Pressable>
        );
      }}
    />
  );

  // Image plein écran uniquement quand il n'y a pas de conversation
  if (data.length === 0) {
    return (
      <ImageBackground
        source={{ uri: EMPTY_IMAGE }}
        style={styles.background}
        resizeMode="cover"
      >
        {list}
      </ImageBackground>
    );
  }

  return list;
}

const styles = StyleSheet.create({
  background: { flex: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 48 },
  emptyText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 6,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: gray.g03 },
  name: { fontSize: 16, fontWeight: '700', color: Colors.ink },
  preview: { fontSize: 14, color: Colors.muted, marginTop: 2 },
  unread: { fontSize: 13, fontWeight: '800', color: Colors.red },
});