import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCancelProposal, useLikesHub } from '@/hooks/queries';
import { RingAvatar, SquareAvatar, hub } from '@/components/Hubcomponents';
import { Countdown } from '@/components/MatchComponents';
import { Colors, fonts, gray } from '@/constants/theme';
import { daysUntil, formatDate } from '@/utils/helper';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { userToPerson } from '@/utils/avatar';
import { useProposePlaceFlow } from '@/hooks/useProposePlaceFlow';
import { ProposePlaceModal } from '@/components/ProposePlaceModal';

const AMBER = '#F59E0B';
const AMBER_TEXT = '#92400E';
const GAP = 8;
const COLS = 5;
const PROPOSAL_TTL_HOURS = Number(process.env.EXPO_PUBLIC_PROPOSAL_TTL_HOURS ?? 48);
const MS_PER_HOUR = 60 * 60 * 1000;

const Badge = ({ n }: { n: number }) => (
  <View style={styles.badge}>
    <Text style={styles.badgeText}>{n}</Text>
  </View>
);

export default function HubDetail() {
  const router = useRouter();
  const { user, getAccessToken } = useAuth();
  const me = user ? userToPerson(user, getAccessToken()) : null;
  const { id_competition } = useLocalSearchParams<{ id_competition: string }>();
  const { data, isLoading } = useLikesHub();
  const [slotsW, setSlotsW] = useState(0);
  const slotW = slotsW > 0 ? (slotsW - GAP * (COLS - 1)) / COLS : 0;
  const { openPropose, modalProps } = useProposePlaceFlow();

  // ---------- données ----------
  const id = Number(id_competition);
  const recruit = data?.recruit.find((r) => r.competition.id === id);
  const join = data?.join.find((j) => j.competition.id === id);
  const c = recruit?.competition ?? join?.competition;

  const step = (m: { step: unknown }) => m.step as string;
  const slots = recruit?.team.slots ?? [];
  const freeSlots = recruit?.team.freeSlots ?? 0;
  const candidates = recruit?.likers ?? [];

  const rMatches = recruit?.matches ?? [];
  const rActive = rMatches.filter((m) => ['matched', 'on_hold'].includes(step(m)));
  const rProposed = rMatches.filter((m) => step(m) === 'proposed');
  const proposedBySlot = new Map(rProposed.map((m) => [m.idSlot, m]));
  const targetIdx = slots.findIndex((s) => s.filledBy === null && !proposedBySlot.has(s.id));
  const members = slots.filter((s) => s.member);
  const isComplete = !!recruit && slots.every((s) => s.filledBy !== null);

  const jMatches = join?.matches ?? [];
  const jProposed = jMatches.filter((m) => step(m) === 'proposed');
  const jOthers = jMatches.filter((m) => step(m) !== 'proposed');
  // Autres matchs du même athlète sur cette compétition (toutes teams confondues)
  const otherMatchesOf = (m: { id: number | string; id_user?: number | string }) =>
    (data?.recruit ?? [])
      .filter((r) => r.competition.id === id)
      .flatMap((r) => r.matches)
      .filter((x) => x.id_user === m.id_user && x.id !== m.id).length;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/likeMatch'));
  const todo = (what: string, ...args: unknown[]) => console.log('TODO', what, ...args); // à remplacer par les mutations
  const openProfile = (userId: number | string) =>
    router.push({
      pathname: '/athlete/[id_user]',
      params: { id_user: String(userId), id_competition, id_team: String(recruit?.team.id ?? '') },
    });

  const openChat = (idConv: number | null) => {
    if (idConv) router.push(`/chat/${idConv}`);
  };

  const openValidate = () => todo('valider', id); // à brancher sur l'écran « Rep validée / No rep »
  const firstName = (name: string) => name.split(' ')[0];

  // Heures restantes avant expiration (48 h après proposed_at). null si la date n'est pas dans la donnée.
  const hoursLeft = (m: { proposedAt?: string | null }) => {
    if (!m.proposedAt) return null;
    return Math.max(0, Math.ceil(PROPOSAL_TTL_HOURS - (Date.now() - new Date(m.proposedAt).getTime()) / MS_PER_HOUR));
  };

  const cancelProposal = useCancelProposal();
  const cancellingId = cancelProposal.isPending ? cancelProposal.variables : null;

  const confirmCancel = (m: { id: number; name: string }) =>
    Alert.alert(
      'Retirer la proposition ?',
      `${firstName(m.name)} ne pourra plus accepter la place, et elle sera de nouveau libre.`,
      [
        { text: 'Garder la proposition', style: 'cancel' },
        {
          text: 'Retirer l\'athlète',
          style: 'destructive',
          onPress: () =>
            cancelProposal.mutate(m.id, {
              onError: (e) => Alert.alert('Erreur', e.message || 'Impossible de retirer la proposition pour le moment.'),
            }),
        },
      ],
    );

  if (isLoading) return <ActivityIndicator style={{ marginTop: 32 }} />;
  if (!c) return <Text style={styles.empty}>Compétition introuvable.</Text>;

  // ---------- écran ----------
  return (
    <>
      <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* ===== EN-TÊTE NOIR ===== */}
        <View style={styles.dark}>
          <Pressable style={styles.close} onPress={goBack} hitSlop={12} accessibilityLabel="Fermer">
            <Ionicons name="close" size={24} color={Colors.white} />
          </Pressable>
          <View style={styles.darkRow}>
            <Text style={styles.darkTitle}>{c.name}</Text>
            <Countdown days={daysUntil(c.startDate)} style={{ paddingTop: 24 }} />
          </View>
          <View style={styles.row}>
            <Text style={styles.division}>{recruit ? recruit.team.division : 'Tu cherches une team'}</Text>
            <Text style={styles.darkKicker}>
              {recruit ? recruit.team.name : `${join?.division} · ${formatDate(c.startDate)}`}
            </Text>
          </View>

          {(recruit && !isComplete) && (
            <View style={styles.slots} onLayout={(e) => setSlotsW(e.nativeEvent.layout.width)}>
              {slotsW > 0 &&
                slots.map((s, i) => {
                  const filled = s.filledBy !== null;
                  const pending = !filled ? proposedBySlot.get(s.id) : undefined;
                  const target = i === targetIdx;
                  return (
                    <View
                      key={i}
                      style={[
                        styles.slot,
                        { width: slotW },
                        filled ? styles.slotFilled
                          : pending ? styles.slotPending
                          : target ? styles.slotTarget
                          : styles.slotFree,
                      ]}
                    >
                      {filled ? (
                        <>
                          <SquareAvatar person={s.isOwner && me ? me : s.member ?? { name: '?' }} />
                          {s.isOwner && <View style={styles.ownerDot} />}
                        </>
                      ) : pending ? (
                        <>
                          <View style={styles.pendingAvatar}>
                            <SquareAvatar person={pending} />
                          </View>
                          <Text style={styles.pendingText}>En attente {s.gender}</Text>
                        </>
                      ) : (
                        <>
                          <Text style={[styles.slotText, { color: target ? '#FF4B57' : '#AAA' }]}>
                            {target ? 'Place visée' : 'Libre'}
                          </Text>
                          {target && s.gender ? (
                            <Text style={[styles.slotText, { color: '#FF4B57' }]}>1 {s.gender}</Text>
                          ) : null}
                        </>
                      )}
                    </View>
                  );
                })
              }
            </View>
          )}
        </View>

        <View style={styles.body}>
          {/* ===== JE RECRUTE : à traiter (bandeau) ===== */}
          {!isComplete && candidates.length > 0 && (
            <View style={styles.block}>
              <View style={styles.headRow}>
                <Text style={styles.title}>Likes reçus</Text>
                <Badge n={candidates.length} />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
                <Pressable
                  style={styles.stItem}
                  onPress={openValidate}
                  accessibilityLabel={`Traiter les ${candidates.length} likes`}
                >
                  <View style={styles.likesTile}>
                    <Text style={styles.likesCount}>{candidates.length}</Text>
                  </View>
                  <Text style={styles.stName}>Likes</Text>
                </Pressable>
                {candidates.map((p) => (
                  <Pressable key={p.id} style={styles.stItem} onPress={() => openProfile(p.id)}>
                    <View>
                      <RingAvatar person={p} kind="like" size={64} isRound={true}/>
                      <View style={styles.redDot} />
                    </View>
                    <Text style={styles.stName} numberOfLines={1}>{firstName(p.name)}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}

          {/* ===== JE RECRUTE : proposition envoyée ===== */}
          {rProposed.length > 0 && (
            <View style={styles.block}>
              <Text style={styles.title}>Proposition envoyée</Text>
              {rProposed.map((m) => {
                const h = hoursLeft(m);
                const cancelling = cancellingId === m.id;
                return (
                  <Pressable key={m.id} onPress={() => openChat(m.id_conversation)}>
                    <View style={[styles.proposalCard, cancelling && { opacity: 0.6 }]}>
                      <RingAvatar person={m} kind="match" size={56} />
                      <View style={styles.flex}>
                        <Text style={styles.nameSmall}>{m.name}</Text>
                        <Text style={styles.waiting}>
                          {cancelling
                            ? 'Retrait en cours…'
                            : h === null
                              ? `Invitation en attente expire sous ${PROPOSAL_TTL_HOURS} h`
                              : `Invitation en attente expire dans ${h} h`}
                        </Text>
                      </View>
                      <Pressable
                        style={styles.btnSmall}
                        disabled={cancelProposal.isPending}
                        onPress={() => confirmCancel(m)}
                      >
                        {cancelling
                          ? <ActivityIndicator size="small" color={Colors.ink} />
                          : <Text style={styles.btnSmallText}>Annuler</Text>}
                      </Pressable>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* ===== JE RECRUTE : messages (un tap sur la ligne = chat) ===== */}
          {rActive.length > 0 && (
            <View style={styles.block}>
              <View style={{ ...styles.headRow, marginTop: candidates.length ? 12 : 0 }}>
                <Text style={styles.title}>Messages Actifs</Text>
                <Badge n={rActive.length} />
              </View>
              <View style={styles.msgList}>
                {rActive.map((m, i) => {
                  const onHold = step(m) === 'on_hold';
                  const blocked = onHold || freeSlots <= 0;
                  const preview = onHold ? 'Cet athlète a une proposition en cours' : m.lastMessage ?? 'Match en cours';

                  return (
                    <Pressable key={m.id} style={[styles.msgRow, i === 0 && { borderTopWidth: 0 }]} onPress={() => openChat(m.id_conversation)}>
                      <RingAvatar person={m} kind="match" size={56} />
                      <View style={styles.flex}>
                        <Text style={styles.nameSmall}>{m.name}</Text>
                        <Text style={styles.preview} numberOfLines={1}>{preview}</Text>
                      </View>
                      {!blocked && 
                        <Pressable
                          style={styles.btnInt}
                          onPress={() =>
                            openPropose({ matchId: m.id, name: firstName(m.name), otherMatches: otherMatchesOf(m) })
                          }
                        >
                          <Text style={styles.btnIntText}>Intégrer</Text>
                        </Pressable>
                      }
                    </Pressable>
                  );
                })}
              </View>
              {!isComplete && freeSlots === 0 && (
                <Text style={styles.note}>
                  Des propositions sont déjà en attente pour toutes les places disponibles de cette équipe.
                </Text>
              )}
              {freeSlots > 0 && (
                <Text style={styles.note}>
                  Il te reste encore {freeSlots} proposition{freeSlots > 1 ? 's' : ''} à faire pour compléter ta team.
                </Text>
              )}
            </View>
          )}

          {isComplete && (
            <View style={styles.block}>
              <Text style={styles.title}>Ma team de choc</Text>
              {members.map((s) => (
                <Pressable
                  key={String(s.filledBy)}
                  style={[styles.card, styles.row]}
                  disabled={s.isOwner}
                  onPress={() => openProfile(s.member!.id)}
                >
                  <RingAvatar person={s.isOwner && me ? me : s.member!} kind="match" size={52} />
                  <View style={styles.flex}>
                    <Text style={styles.nameSmall}>{s.member!.name}</Text>
                    <Text style={styles.sub}>{s.isOwner ? 'Toi · capitaine' : 'Athlète incroyable'}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}

          {/* ===== JE CHERCHE : propositions, matchs, likes ===== */}
          {jProposed.length > 0 && (
            <View style={styles.block}>
              <View style={styles.head}>
                <Text style={styles.title}>Propositions</Text>
                <Text style={styles.hint}>à toi de répondre</Text>
              </View>
              {jProposed.map((m) => (
                <View key={m.id} style={styles.card}>
                  <View style={styles.row}>
                    <RingAvatar person={{ name: m.name }} kind="match" size={52} />
                    <View style={styles.flex}>
                      <Text style={styles.nameSmall}>{m.name}</Text>
                      <Text style={styles.sub}>Te propose une place · expire sous 48 h</Text>
                    </View>
                  </View>
                  <View style={styles.row}>
                    <Pressable style={[styles.btn, styles.btnOutline, styles.flex]} onPress={() => todo('refuser', m.id)}>
                      <Text style={[styles.btnText, { color: Colors.ink }]}>Refuser</Text>
                    </Pressable>
                    <Pressable style={[styles.btn, styles.btnGreen, styles.flex]} onPress={() => todo('accepter', m.id)}>
                      <Text style={styles.btnText}>Accepter</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          )}

          {jOthers.length > 0 && (
            <View style={styles.block}>
              <View style={styles.head}>
                <Text style={styles.title}>Matchs</Text>
              </View>
              {jOthers.map((m) => (
                <View key={m.id} style={styles.card}>
                  <View style={styles.row}>
                    <RingAvatar person={{ name: m.name }} kind="match" size={52} />
                    <View style={styles.flex}>
                      <Text style={styles.nameSmall}>{m.name}</Text>
                      <Text style={styles.sub}>
                        {step(m) === 'on_hold' ? 'En pause · une autre proposition est en cours' : 'Match en cours'}
                      </Text>
                    </View>
                  </View>
                  <Pressable style={[styles.btn, styles.btnOutline]} onPress={() => openChat(m.id_conversation)}>
                    <Text style={[styles.btnText, { color: Colors.ink }]}>Chat</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          {(join?.likers.length ?? 0) > 0 && (
            <View style={styles.block}>
              <View style={styles.head}>
                <Text style={styles.title}>Teams qui t’ont liké</Text>
                <Text style={styles.hint}>à traiter dans le swipe</Text>
              </View>
              {join!.likers.map((t) => (
                <View key={t.id} style={[styles.card, styles.row]}>
                  <RingAvatar person={{ name: t.name }} kind="like" size={52} />
                  <View style={styles.flex}>
                    <Text style={styles.nameSmall}>{t.name}</Text>
                    <Text style={styles.sub}>T’a liké</Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          {candidates.length + rMatches.length + (join?.likers.length ?? 0) + jMatches.length === 0 && (
            <Text style={styles.empty}>Rien à traiter pour l’instant.</Text>
          )}
        </View>
      </ScrollView>
      <ProposePlaceModal {...modalProps} />
    </>
  );
}

const styles = StyleSheet.create({
  completeBanner: { backgroundColor: hub.match, borderRadius: 16, padding: 16, alignItems: 'center' },
  completeText: { fontSize: 16, fontWeight: '800', color: Colors.white },

  slotPending: { borderColor: AMBER, borderStyle: 'dashed' },
  pendingAvatar: { ...StyleSheet.absoluteFill, opacity: 0.4 },
  pendingText: {
    position: 'absolute', bottom: 4, fontSize: 10, fontWeight: '800',
    color: Colors.white, textAlign: 'center',
  },

  screen: { flex: 1, backgroundColor: '#F4F4F2' },
  msgList: { borderTopWidth: 1.5, borderTopColor: gray.g05 },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  empty: { fontSize: 14, color: Colors.muted, padding: 16 },

  // en-tête noir
  dark: { backgroundColor: hub.night, padding: 16, gap: 10 },
  close: {
    position: 'absolute', top: 12, right: 12, zIndex: 10,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center', justifyContent: 'center',
  },
  darkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  darkTitle: {
    flex: 1, fontFamily: fonts.display, fontSize: 24, fontWeight: '800',
    fontStyle: 'italic', textTransform: 'uppercase', color: Colors.white,
  },
  darkKicker: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', color: '#777' },
  division: {
    backgroundColor: gray.g03, paddingVertical: 6, paddingHorizontal: 12,
    borderRadius: 8, fontSize: 11, fontWeight: '500',
  },

  // places de la team
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, marginTop: 4 },
  slot: {
    aspectRatio: 1, borderRadius: 12, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  slotFilled: { backgroundColor: '#222', borderColor: hub.match },
  slotTarget: { borderColor: '#FF4B57', borderStyle: 'dashed' },
  slotFree: { borderColor: '#666', borderStyle: 'dashed' },
  slotText: { fontSize: 12, fontWeight: '800', color: Colors.white, textAlign: 'center' },
  ownerDot: {
    position: 'absolute', top: 4, right: 4, width: 10, height: 10,
    borderRadius: 5, backgroundColor: hub.match, borderWidth: 2, borderColor: '#222',
  },

  // corps
  body: { padding: 16, gap: 18 },
  block: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8,  },
  title: {
    fontFamily: fonts.display, fontSize: 18, fontWeight: '800',
    fontStyle: 'italic', textTransform: 'uppercase', color: Colors.ink,
  },
  hint: { fontSize: 13, color: Colors.muted },
  badge: {
    minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9,
    backgroundColor: Colors.red, alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '800', color: Colors.white },

  // bandeau « à traiter »
  strip: { gap: 14, paddingVertical: 2 },
  stItem: { width: 64, alignItems: 'center', gap: 4 },
  likesTile: {
    width: 64, height: 64, borderRadius: 32, borderWidth: 3, borderColor: Colors.red,
    alignItems: 'center', justifyContent: 'center',
  },
  likesCount: { fontSize: 28, fontWeight: '800', color: Colors.red },
  stName: { fontSize: 12, fontWeight: '600', color: Colors.ink },
  redDot: {
    position: 'absolute', top: 2, right: 0, width: 14, height: 14, borderRadius: 7,
    backgroundColor: Colors.red, borderWidth: 3, borderColor: '#F4F4F2',
  },

  // proposition envoyée
  proposalCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12,
    backgroundColor: Colors.white, borderWidth: 1.5, borderColor: AMBER, borderRadius: 20,
  },
  waiting: { fontSize: 13, fontWeight: '700', color: AMBER_TEXT, marginTop: 4 },
  btnSmall: {
    height: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5,
    borderColor: '#C9C9CF', backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center',
  },
  btnSmallText: { fontSize: 14, fontWeight: '700', color: Colors.ink },

  // messages
  msgRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 10, borderTopWidth: 1, borderColor: gray.g03,
  },
  preview: { fontSize: 14, color: Colors.muted, marginTop: 2 },
  btnInt: {
    height: 44, paddingHorizontal: 16, borderRadius: 12,
    backgroundColor: Colors.ink, alignItems: 'center', justifyContent: 'center',
  },
  btnIntOff: { backgroundColor: '#EDEDF0' },
  btnIntText: { fontSize: 14, fontWeight: '700', color: Colors.white },
  note: { fontSize: 12, color: Colors.muted, marginTop: 8 },

  // cartes (côté « je cherche » et « intégrés »)
  card: {
    backgroundColor: Colors.white, borderWidth: 1, borderColor: gray.g05,
    borderRadius: 16, padding: 16, gap: 12,
  },
  nameSmall: { fontSize: 16, fontWeight: '700', color: Colors.ink },
  sub: { fontSize: 13, fontWeight: '700', color: Colors.muted, marginTop: 4 },

  // boutons
  btn: {
    borderRadius: 16, paddingVertical: 15, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: 'transparent',
  },
  btnGreen: { backgroundColor: hub.match },
  btnOutline: { backgroundColor: Colors.white, borderColor: Colors.ink },
  btnText: { fontSize: 16, fontWeight: '800', color: Colors.white },
});