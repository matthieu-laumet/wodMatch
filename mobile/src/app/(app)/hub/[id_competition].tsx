import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLikesHub } from '@/hooks/queries';
import { RingAvatar, SquareAvatar, hub } from '@/components/Hubcomponents';
import { Countdown } from '@/components/MatchComponents';
import { Colors, fonts, gray } from '@/constants/theme';
import { daysUntil, formatDate } from '@/utils/helper';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { userToPerson } from '@/utils/avatar';

const GAP = 8;
const COLS = 5;

export default function HubDetail() {
  const router = useRouter();
  const { user, getAccessToken } = useAuth();
  const me = user ? userToPerson(user, getAccessToken()) : null;
  const { id_competition } = useLocalSearchParams<{ id_competition: string }>();
  const { data, isLoading } = useLikesHub();
  const [slotsW, setSlotsW] = useState(0);
  const slotW = slotsW > 0 ? (slotsW - GAP * (COLS - 1)) / COLS : 0;

  // ---------- données ----------
  const id = Number(id_competition);
  const recruit = data?.recruit.find((r) => r.competition.id === id);
  const join = data?.join.find((j) => j.competition.id === id);
  const c = recruit?.competition ?? join?.competition;

  const step = (m: { step: unknown }) => m.step as string;
  const slots = recruit?.team.slots ?? [];
  const targetIdx = slots.findIndex((s) => s.filledBy === null);
  const candidates = recruit?.likers ?? [];

  const rMatches = recruit?.matches ?? [];
  const rActive = rMatches.filter((m) => ['matched', 'on_hold'].includes(step(m)));
  const rProposed = rMatches.filter((m) => step(m) === 'proposed');
  const rConfirmed = rMatches.filter((m) => step(m) === 'confirmed');

  const jMatches = join?.matches ?? [];
  const jProposed = jMatches.filter((m) => step(m) === 'proposed');
  const jOthers = jMatches.filter((m) => step(m) !== 'proposed');

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/likeMatch'));
  const todo = (what: string, ...args: unknown[]) => console.log('TODO', what, ...args); // à remplacer par les mutations
  const openProfile = (userId: number | string) =>
    router.push({
      pathname: '/athlete/[id_user]',
      params: { id_user: String(userId), id_competition, id_team: String(recruit?.team.id ?? '') },
    });

  if (isLoading) return <ActivityIndicator style={{ marginTop: 32 }} />;
  if (!c) return <Text style={styles.empty}>Compétition introuvable.</Text>;

  // ---------- écran ----------
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      {/* ===== EN-TÊTE NOIR ===== */}
      <View style={styles.dark}>
        <Pressable style={styles.close} onPress={goBack} hitSlop={12}>
          <Ionicons name="close" size={24} color={Colors.white} />
        </Pressable>
        <View style={styles.darkRow}>
          <Text style={styles.darkTitle}>{c.name}</Text>
          <Countdown days={daysUntil(c.startDate)} style={{ paddingTop: 24 }} />
        </View>
        <View style={styles.row}>
          <Text style={styles.division}>{recruit ? recruit.team.division : 'Tu cherches une team'}</Text>
          <Text style={styles.darkKicker}>
            {recruit ? `${recruit.team.name}` : `${join?.division} · ${formatDate(c.startDate)}`}
          </Text>
        </View>

        {recruit && (
          <View style={styles.slots} onLayout={(e) => setSlotsW(e.nativeEvent.layout.width)}>
            {slotsW > 0 &&
              slots.map((s, i) => {
                const filled = s.filledBy !== null;
                const target = i === targetIdx;
                return (
                  <View
                    key={i}
                    style={[
                      styles.slot,
                      { width: slotW },
                      filled ? styles.slotFilled : target ? styles.slotTarget : styles.slotFree,
                    ]}
                  >
                    {filled ? (
                      <>
                        <SquareAvatar person={s.isOwner && me ? me : { name: 'M' }} />
                        {s.isOwner && <View style={styles.ownerDot} />}
                      </>
                    ) : (
                      <>
                        <Text style={[styles.slotText, target ? { color: '#FF4B57' } : { color: '#AAA' }]}>
                          {target ? 'Place visée' : 'Libre'}
                        </Text>
                        {target && s.gender ? (
                          <Text style={[styles.slotText, { color: '#FF4B57' }]}>1 {s.gender}</Text>
                        ) : null}
                      </>
                    )}
                  </View>
                );
              })}
          </View>
        )}
      </View>

      <View style={styles.body}>
        {/* ===== JE RECRUTE : candidats (même carte pour tous, clic = profil) ===== */}
        {candidates.length > 0 && (
          <View style={styles.block}>
            <View style={styles.head}>
              <Text style={styles.title}>
                {candidates.length} candidat{candidates.length > 1 ? 's' : ''}
                {targetIdx >= 0 ? ` · place ${targetIdx + 1}` : ''}
              </Text>
            </View>

            {candidates.map((p) => {
              const level = p.levels?.[0];
              const compets = p.competitions
                ? `${p.competitions} compétition${p.competitions > 1 ? 's' : ''}`
                : null;
              const details = [level, compets].filter(Boolean).join(' · ');

              return (
                <Pressable key={p.id} style={[styles.card, styles.cardRow]} onPress={() => openProfile(p.id)}>
                  <View style={styles.row}>
                    <RingAvatar person={p} kind="like" size={52} />
                    <View style={styles.flex}>
                      <Text style={styles.nameSmall} numberOfLines={1}>
                        {p.name}{p.age ? `, ${p.age} ans` : ''}
                      </Text>
                      {!!p.club && <Text style={styles.sub} numberOfLines={1}>{p.club}</Text>}
                      {!!details && <Text style={styles.subLight} numberOfLines={1}>{details}</Text>}
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={Colors.red} />
                  </View>
                </Pressable>
              );
})}
          </View>
        )}

        {/* ===== JE RECRUTE : matchs, propositions, intégrés ===== */}
        {rActive.length > 0 && (
          <View style={styles.block}>
            <View style={styles.head}>
              <Text style={styles.title}>Matchs</Text>
              <Text style={styles.hint}>chat ouvert</Text>
            </View>
            {rActive.map((m) => {
              const blocked = step(m) === 'on_hold' || rProposed.length > 0;
              return (
                <View key={m.id} style={styles.card}>
                  <View style={styles.row}>
                    <RingAvatar person={m} kind="match" size={52} />
                    <View style={styles.flex}>
                      <Text style={styles.nameSmall}>{m.name}</Text>
                      <Text style={styles.sub}>
                        {step(m) === 'on_hold' ? 'Cet athlète a une proposition en cours' : 'Match en cours'}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.row}>
                    <Pressable style={[styles.btn, styles.btnOutline, styles.flex]} onPress={() => todo('chat', m.id)}>
                      <Text style={[styles.btnText, { color: Colors.ink }]}>Chat</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.btn, styles.btnPrimary, styles.flex, blocked && styles.disabled]}
                      disabled={blocked}
                      onPress={() => todo('proposer', m.id)}
                    >
                      <Text style={styles.btnText}>Intégrer</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {rProposed.length > 0 && (
          <View style={styles.block}>
            <View style={styles.head}>
              <Text style={styles.title}>Proposition envoyée</Text>
              <Text style={styles.hint}>en attente</Text>
            </View>
            {rProposed.map((m) => (
              <View key={m.id} style={styles.card}>
                <View style={styles.row}>
                  <RingAvatar person={m} kind="match" size={52} />
                  <View style={styles.flex}>
                    <Text style={styles.nameSmall}>{m.name}</Text>
                    <Text style={styles.sub}>En attente de sa réponse · expire sous 48 h</Text>
                  </View>
                </View>
                <Pressable style={[styles.btn, styles.btnOutline]} onPress={() => todo('annuler', m.id)}>
                  <Text style={[styles.btnText, { color: Colors.ink }]}>Annuler la proposition</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}

        {rConfirmed.length > 0 && (
          <View style={styles.block}>
            <View style={styles.head}>
              <Text style={styles.title}>Intégrés</Text>
            </View>
            {rConfirmed.map((m) => (
              <View key={m.id} style={[styles.card, styles.row]}>
                <RingAvatar person={m} kind="match" size={52} />
                <View style={styles.flex}>
                  <Text style={styles.nameSmall}>{m.name}</Text>
                  <Text style={styles.sub}>Dans la team</Text>
                </View>
              </View>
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
                <Pressable style={[styles.btn, styles.btnOutline]} onPress={() => todo('chat', m.id)}>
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
  );
}

const styles = StyleSheet.create({
  cardRow: { minHeight: 92, justifyContent: 'center' },
  subLight: { fontSize: 12, color: Colors.muted, marginTop: 2 },

  screen: { flex: 1, backgroundColor: '#F4F4F2' },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  empty: { fontSize: 14, color: Colors.muted, padding: 16 },
  disabled: { opacity: 0.35 },

  // en-tête noir
  dark: { backgroundColor: hub.night, padding: 16, paddingTop: 16, gap: 10 },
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
    backgroundColor: gray.g03, padding: 6, paddingLeft: 12, paddingRight: 12,
    borderRadius: 8, fontSize: 11, fontWeight: '500',
  },

  // places de la team
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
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
  title: {
    fontFamily: fonts.display, fontSize: 18, fontWeight: '800',
    fontStyle: 'italic', textTransform: 'uppercase', color: Colors.ink,
  },
  hint: { fontSize: 13, color: Colors.muted },

  // cartes
  card: {
    backgroundColor: Colors.white, borderWidth: 1, borderColor: gray.g05,
    borderRadius: 16, padding: 16, gap: 12,
  },
  nameSmall: { fontSize: 16, fontWeight: '700', color: Colors.ink },
  sub: { fontSize: 13, fontWeight: '700', color: Colors.muted, marginTop: 4 },
  subAlert: { color: Colors.red, fontWeight: '700' },

  // boutons
  btn: {
    borderRadius: 16, paddingVertical: 15, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: 'transparent',
  },
  btnPrimary: { backgroundColor: Colors.ink },
  btnGreen: { backgroundColor: hub.match },
  btnOutline: { backgroundColor: Colors.white, borderColor: Colors.ink },
  btnText: { fontSize: 16, fontWeight: '800', color: Colors.white },
});