import { useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View,
  Keyboard, TouchableWithoutFeedback, Modal, useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { RingAvatar, hub } from '@/components/Hubcomponents';
import { useConversation, useConversations, useDeleteMessage, useUpdateMessage, type Message } from '@/hooks/useChat';
import { useLikesHub } from '@/hooks/queries';
import { useAuth } from '@/context/AuthContext';
import { Colors, gray } from '@/constants/theme';
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap';
import { ProposePlaceModal } from '@/components/ProposePlaceModal';
import { useProposePlaceFlow } from '@/hooks/useProposePlaceFlow';

const STATUS: Record<string, string> = {
  matched: 'Match en cours',
  on_hold: 'Proposition en cours',
  proposed: 'Proposition envoyée',
  confirmed: 'Dans la team',
  removed: 'Plus dans la team',
};

// [message côté capitaine, message côté athlète]
const LOCK_REASONS: Record<string, [string, string]> = {
  declined: ['L’athlète a refusé la place.', 'Tu as refusé la place.'],
  expired: ['La proposition a expiré sans réponse.', 'Tu n’as pas répondu à temps à la proposition.'],
  withdrawn: ['L’athlète s’est retiré de la team.', 'Tu t’es retiré de la team.'],
  closed: ['L’athlète a rejoint une autre team.', 'Tu as rejoint une autre team.'],
};

// Bandeau d'information : la conversation reste ouverte
// [message côté capitaine, message côté athlète]
const INFO_REASONS: Record<string, [string, string]> = {
  removed: ['Tu as retiré l’athlète de la team.', 'Tu ne fais plus partie de la team.'],
};

// ---------- Helpers ----------
const SENDER_COLORS = ['#E5533D', '#2E8B57', '#3B6FD4', '#B8860B', '#8E44AD', '#D2691E', '#16A0A0', '#C2407C'];
const senderColor = (id: number) => SENDER_COLORS[Math.abs(id) % SENDER_COLORS.length];

const formatTime = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

const sameDay = (a: string, b: string) =>
  startOfDay(new Date(a)).getTime() === startOfDay(new Date(b)).getTime();

const dayLabel = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const diff = Math.round((startOfDay(new Date()).getTime() - startOfDay(d).getTime()) / 86400000);

  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return 'Hier';
  if (diff < 7) {
    const day = d.toLocaleDateString('fr-FR', { weekday: 'long' });
    return day.charAt(0).toUpperCase() + day.slice(1);
  }
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
};

// Contenu d'une bulle (utilisé dans la liste et dans la copie affichée au-dessus du menu)
function BubbleBody({ item, mine, showName }: { item: Message; mine: boolean; showName: boolean }) {
  return (
    <>
      {showName && (
        <Text style={[styles.sender, { color: senderColor(item.id_sender) }]}>
          {item.sender_first_name}
        </Text>
      )}
      <View style={styles.row}>
        <Text style={[styles.message, styles.messageText, mine && { color: Colors.white }]}>
          {item.content}
        </Text>
        <Text style={[styles.time, mine && styles.timeMine]}>
          {formatTime(item.created_at)}
        </Text>
      </View>
    </>
  );
}

const MENU_ITEM_H = 50;
const MENU_GAP = 8;

type MenuState = {
  message: Message;
  mine: boolean;
  showName: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
};

// ---------- Écran ----------
export default function Conversation() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const { user } = useAuth();
  const myId = Number(user?.id); // adapte au champ id de ton user
  const id = Number(useLocalSearchParams<{ id_conversation: string }>().id_conversation);
  const [text, setText] = useState('');
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const bubbleRefs = useRef<Record<number, ComponentRef<typeof Pressable> | null>>({});

  const { ref, overlap } = useKeyboardOverlap();
  const kbOpen = overlap > 0;

  const { messages, sendText, send, isLoading, isError, fetchNextPage, hasNextPage, isFetchingNextPage } = useConversation(id);
  const update = useUpdateMessage(id);
  const del = useDeleteMessage(id);
  const conv = useConversations().data?.find(c => c.id_conversation === id);
  const { data: likes } = useLikesHub();
  const { openPropose, modalProps } = useProposePlaceFlow();

  // Menu d'appui long + mode édition
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [editing, setEditing] = useState<{ id_message: number; content: string } | null>(null);

  // Côté capitaine : le match est dans « recruit ». Côté athlète : dans « join ».
  const recruit = likes?.recruit.find(r => r.matches.some(m => m.id_conversation === id));
  const rMatch = recruit?.matches.find(m => m.id_conversation === id);
  const jMatch = likes?.join.flatMap(j => j.matches).find(m => m.id_conversation === id);
  const match = rMatch ?? jMatch;

  const name = match?.name
    ?? (conv?.id_athlete === myId ? conv?.team_name : conv?.athlete_first_name)
    ?? 'Discussion';
  const step = match?.step as string | undefined;
  const lockReason = step ? LOCK_REASONS[step]?.[rMatch ? 0 : 1] : undefined;
  const infoReason = step ? INFO_REASONS[step]?.[rMatch ? 0 : 1] : undefined;
  // Places déjà réservées par une proposition en attente
  const reservedSlots = new Set(
    (recruit?.matches ?? []).filter(m => (m.step as string) === 'proposed').map(m => m.idSlot),
  );

  // Une place libre, non réservée, mixte ou du genre de l'athlète
  const hasSlot = !!recruit?.team.slots.some(
    s => s.filledBy === null
      && !reservedSlots.has(s.id)
      && (!s.gender || s.gender === rMatch?.gender),
  );

  const showButton = step === 'on_hold'
    || (step === 'matched' && (!rMatch || hasSlot))
    || (step === 'removed' && hasSlot);

  const athleteId = rMatch?.id_user;
  const canOpenProfile = !!rMatch && !!athleteId;

  // Autres matchs de cet athlète sur la même compétition
  const otherMatches = athleteId
    ? (likes?.recruit ?? [])
        .filter(r => r.competition.id === recruit?.competition.id)
        .flatMap(r => r.matches)
        .filter(m => m.id_user === athleteId && m.id_conversation !== id)
        .length
    : 0;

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

  // Appui long : vibration + mesure de la bulle pour ancrer le menu juste dessous
  const openMenu = (item: Message, mine: boolean, showName: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    bubbleRefs.current[item.id_message]?.measureInWindow((x, y, width, height) => {
      setMenu({ message: item, mine, showName, x, y, width, height });
    });
  };

  const closeMenu = () => setMenu(null);

  const copyMessage = async () => {
    if (menu) {
      Haptics.selectionAsync();
      await Clipboard.setStringAsync(menu.message.content);
    }
    closeMenu();
  };

  const startEdit = () => {
    if (!menu || menu.message.id_sender !== myId) return;
    Haptics.selectionAsync();
    setEditing({ id_message: menu.message.id_message, content: menu.message.content });
    setText(menu.message.content);
    closeMenu();
    setTimeout(() => inputRef.current?.focus(), 200); // laisse la Modal se fermer
  };

  const cancelEdit = () => {
    setEditing(null);
    setText('');
  };

  // Suppression : confirmation, puis mutation (le message disparaît tout de suite à l'écran)
  const askDelete = () => {
    if (!menu || menu.message.id_sender !== myId) return;
    const { id_message } = menu.message;
    closeMenu();
    // Sur iOS, une Alert ne s'affiche pas tant que la Modal est en train de se fermer
    setTimeout(() => {
      Alert.alert('Supprimer ce message ?', 'Il sera supprimé pour tout le monde.', [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            if (editing?.id_message === id_message) cancelEdit(); // on supprimait le message en cours d'édition
            del.mutate(id_message);
          },
        },
      ]);
    }, 300);
  };

  const submit = () => {
    const content = text.trim();
    if (!content) return;

    if (editing) {
      if (content !== editing.content) update.mutate({ id_message: editing.id_message, content });
      cancelEdit();
      return;
    }

    if (send.isPending) return;
    sendText(content);
    setText('');
  };

  // Position du menu : sous la bulle, ou au-dessus s'il n'y a pas la place
  const canEditMenu = menu?.message.id_sender === myId && !lockReason;
  const menuH = (canEditMenu ? 3 : 1) * MENU_ITEM_H + 8;  // copier / modifier / supprimer
  const menuPos = menu && (() => {
    const below = menu.y + menu.height + MENU_GAP;
    const fitsBelow = below + menuH <= winH - insets.bottom - 8;
    const top = fitsBelow ? below : Math.max(insets.top + 8, menu.y - menuH - MENU_GAP);
    return menu.mine
      ? { top, right: Math.max(8, winW - (menu.x + menu.width)) }
      : { top, left: Math.max(8, menu.x) };
  })();

  const pending = recruit?.matches.find(m => (m.step as string) === 'proposed');
  const blockedReason =
    step === 'on_hold' ? 'Cet athlète a déjà une proposition en cours. Tu peux continuer à discuter.'
    : pending ? `Tu attends la réponse de ${pending.name.split(' ')[0]} avant de pouvoir faire une autre proposition.`
    : null;

  return (
    <View ref={ref} collapsable={false} style={[styles.screen, { paddingBottom: overlap }]}>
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
          <RingAvatar person={rMatch ?? { name }} kind="match" size={52} inactive={!!lockReason} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>{name}</Text>
            {step && <Text style={styles.status}>{STATUS[step] ?? ''}</Text>}
          </View>
        </Pressable>
        {rMatch && showButton && !blockedReason && (
          <Pressable style={styles.btn} onPress={() => openPropose({ matchId: rMatch.id, name, otherMatches })}>
            <Text style={styles.btnText}>{step === 'removed' ? 'Ré-intégrer' : 'Intégrer'}</Text>
          </Pressable>
        )}
      </View>
      {rMatch && blockedReason && ['matched', 'on_hold', 'removed'].includes(step ?? '') && (
        <View style={styles.banner}>
          <Ionicons name="time-outline" size={18} color="#92400E" />
          <Text style={styles.bannerText}>{blockedReason}</Text>
        </View>
      )}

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
          contentContainerStyle={{ padding: 16, gap: 2 }}
          onEndReached={() => { if (hasNextPage && !isFetchingNextPage) fetchNextPage(); }}
          renderItem={({ item, index }) => {
            const mine = item.id_sender === myId;
            const above = messages[index + 1]; // inverted : l'élément "au-dessus" est le suivant dans le tableau
            const newDay = !above || !sameDay(above.created_at, item.created_at);
            const firstOfGroup = !above || above.id_sender !== item.id_sender || newDay;
            const showName = !mine && firstOfGroup && item.id_sender !== conv?.id_athlete;

            return (
              <View>
                {newDay && (
                  <View style={styles.dayWrap}>
                    <Text style={styles.dayText}>{dayLabel(item.created_at)}</Text>
                  </View>
                )}
                <Pressable
                  ref={r => { bubbleRefs.current[item.id_message] = r; }}
                  collapsable={false}
                  onLongPress={() => openMenu(item, mine, showName)}
                  delayLongPress={250}
                  style={[
                    styles.bubble,
                    mine ? styles.mine : styles.theirs,
                    firstOfGroup && !newDay && !!above && { marginTop: 8 },
                  ]}
                >
                  <BubbleBody item={item} mine={mine} showName={showName} />
                </Pressable>
                {!!item.edited_at && (
                  <Text style={[styles.edited, mine ? styles.editedMine : styles.editedTheirs]}>
                    modifié
                  </Text>
                )}
              </View>
            );
          }}
        />
      )}

      {send.isError && !lockReason && (
        <Pressable onPress={() => send.mutate(send.variables!)}>
          <Text style={styles.error}>Message non envoyé. Toucher pour réessayer.</Text>
        </Pressable>
      )}

      {update.isError && <Text style={styles.error}>Modification impossible. Réessaie.</Text>}
      {del.isError && <Text style={styles.error}>Suppression impossible. Réessaie.</Text>}

      {editing && !lockReason && (
        <View style={styles.editBar}>
          <Ionicons name="pencil" size={16} color={Colors.muted} />
          <View style={{ flex: 1 }}>
            <Text style={styles.editTitle}>Modifier le message</Text>
            <Text style={styles.editPreview} numberOfLines={1}>{editing.content}</Text>
          </View>
          <Pressable onPress={cancelEdit} accessibilityLabel="Annuler la modification" hitSlop={8}>
            <Ionicons name="close" size={20} color={Colors.ink} />
          </Pressable>
        </View>
      )}
      {!!infoReason && (
        <View style={[styles.locked, { paddingBottom: 12 }]}>
          <Ionicons name="information-circle-outline" size={18} color={Colors.muted} />
          <Text style={styles.lockedText}>{infoReason}</Text>
        </View>
      )}
      {lockReason ? (
        <View style={[styles.locked, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Ionicons name="lock-closed-outline" size={18} color={Colors.muted} />
          <Text style={styles.lockedText}>{lockReason} Cette conversation est fermée.</Text>
        </View>
      ) : (
        <View style={[styles.composer, { paddingBottom: kbOpen ? 8 : Math.max(insets.bottom, 12) }]}>
          <TextInput
            ref={inputRef}
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder="Ton message"
            multiline
            maxLength={2000}
          />
          <Pressable
            style={styles.send}
            onPress={submit}
            accessibilityLabel={editing ? 'Valider' : 'Envoyer'}
          >
            <Ionicons name={editing ? 'checkmark' : 'arrow-up'} size={22} color={Colors.white} />
          </Pressable>
        </View>
      )}

      <Modal
        transparent
        visible={!!menu}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closeMenu}
      >
        <Pressable style={styles.backdrop} onPress={closeMenu}>
          {menu && menuPos && (
            <>
              {/* Copie du message, à la même position, pour qu'il reste visible au-dessus du fond */}
              <View
                pointerEvents="none"
                style={[
                  styles.bubble,
                  menu.mine ? styles.mine : styles.theirs,
                  { position: 'absolute', left: menu.x, top: menu.y, width: menu.width },
                ]}
              >
                <BubbleBody item={menu.message} mine={menu.mine} showName={menu.showName} />
              </View>

              <View style={[styles.menu, menuPos]}>
                <Pressable style={styles.menuItem} onPress={copyMessage}>
                  <Ionicons name="copy-outline" size={20} color={Colors.ink} />
                  <Text style={styles.menuText}>Copier</Text>
                </Pressable>
                {canEditMenu && !lockReason && (
                  <>
                    <Pressable style={styles.menuItem} onPress={startEdit}>
                      <Ionicons name="pencil-outline" size={20} color={Colors.ink} />
                      <Text style={styles.menuText}>Modifier</Text>
                    </Pressable>
                    <Pressable style={styles.menuItem} onPress={askDelete}>
                      <Ionicons name="trash-outline" size={20} color={Colors.red} />
                      <Text style={[styles.menuText, { color: Colors.red }]}>Supprimer</Text>
                    </Pressable>
                  </>
                )}
              </View>
            </>
          )}
        </Pressable>
      </Modal>

      <ProposePlaceModal {...modalProps} />
    </View>
  );
}

const styles = StyleSheet.create({
  locked: { 
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 0,
    borderTopWidth: 1, borderTopColor: gray.g04, backgroundColor: '#F4F4F2' 
  },
  lockedText: { flex: 1, fontSize: 13, fontWeight: '600', color: Colors.muted },

  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#FEF3C7' },
  bannerText: { flex: 1, fontSize: 13, fontWeight: '600', color: '#92400E' },

  edited: { fontSize: 11, color: Colors.muted, marginTop: 2, marginHorizontal: 4 },
  editedMine: { alignSelf: 'flex-end' },
  editedTheirs: { alignSelf: 'flex-start' },

  screen: { flex: 1, backgroundColor: Colors.white },
  identity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  fill: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16,
    borderBottomWidth: 1, borderBottomColor: gray.g04,
  },
  back: {
    width: 40, height: 40, borderRadius: 24, borderWidth: 1.5, borderColor: gray.g07, alignItems: 'center',
    justifyContent: 'center', marginRight: 6,
  },
  name: { fontSize: 20, fontWeight: '800', color: Colors.ink },
  status: { fontSize: 13, fontWeight: '700', color: hub.match },
  btn: { height: 48, paddingHorizontal: 18, borderRadius: 12, backgroundColor: Colors.ink, justifyContent: 'center' },
  btnOff: { backgroundColor: '#EDEDF0' },
  btnText: { fontSize: 15, fontWeight: '700', color: Colors.white },
  empty: { textAlign: 'left', marginTop: 32, paddingLeft: 20, color: Colors.muted },

  // Messages
  dayWrap: {
    alignSelf: 'center', backgroundColor: '#EDEDF0', paddingHorizontal: 12, paddingVertical: 4,
    borderRadius: 10, marginVertical: 12,
  },
  dayText: { fontSize: 12, fontWeight: '700', color: Colors.muted },
  bubble: { maxWidth: '80%', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: gray.g025 },
  mine: { alignSelf: 'flex-end', backgroundColor: Colors.ink },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#F4F4F2' },
  sender: { fontSize: 12, fontWeight: '700', marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  messageText: { flexShrink: 1 }, // le texte passe à la ligne au lieu de pousser l'heure hors de la bulle
  message: { fontSize: 16, lineHeight: 22, color: Colors.ink },
  time: { fontSize: 11, color: Colors.muted, marginBottom: 2 },
  timeMine: { color: 'rgba(255,255,255,0.7)' },
  error: { color: Colors.red, textAlign: 'center', padding: 8 },

  // Menu d'appui long (ancré sous la bulle)
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.2)' },
  menu: {
    position: 'absolute', backgroundColor: Colors.white, borderRadius: 14, paddingVertical: 4,
    minWidth: 200, overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  menuItem: { height: MENU_ITEM_H, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18 },
  menuText: { fontSize: 16, fontWeight: '600', color: Colors.ink },

  // Édition
  editBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8,
    borderTopWidth: 1, borderTopColor: gray.g04, backgroundColor: '#F4F4F2',
  },
  editTitle: { fontSize: 12, fontWeight: '700', color: Colors.ink },
  editPreview: { fontSize: 13, color: Colors.muted },

  // Composer
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  input: {
    flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 12, backgroundColor: '#F4F4F2',
    paddingHorizontal: 16, paddingVertical: 11, fontSize: 16, borderWidth: 1, borderColor: gray.g025,
  },
  send: { width: 44, height: 44, borderRadius: 12, backgroundColor: Colors.ink, alignItems: 'center', justifyContent: 'center' },
});