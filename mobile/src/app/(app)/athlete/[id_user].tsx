import { useState } from 'react';
import {
  ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAthleteProfile, useLikesHub, useRemoveMember, useRespondToLike } from '@/hooks/queries';
import { Colors, gray } from '@/constants/theme';
import { userPhotoUrl } from '@/lib/images';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { CompetRank } from '@/types/competition';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ConfirmRemoveModal from '@/components/ConfirmRemoveModal';

// Cloudinary : colorie l'image en blanc (les zones transparentes restent transparentes) et la convertit en PNG
const whiteIcon = (url: string) =>
  url.replace('/upload/', '/upload/e_colorize:100,co_white/f_png/');

const PAD = 24; // marge gauche/droite commune à tout l'écran
const MEDALS: Record<number, string> = { 1: '#D4AF37', 2: '#A8A9AD', 3: '#B87333' };
const RANKS_PREVIEW = 5;
const ACCENT = '#C8102E'; // rouge pour les tops 10
const formatRank = (r: number) => (r === 1 ? '1er' : `${r}e`);
const formatEnd = (d: string | null) =>
  d ? new Date(d).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }) : '';

export default function AthleteProfile() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const myId = (user as any)?.id_user ?? (user as any)?.id;
  const insets = useSafeAreaInsets();
  const { id_user, id_competition, id_team } = useLocalSearchParams<{
    id_user: string; id_competition?: string; id_team?: string;
  }>();
  const respond = useRespondToLike();
  const removeMember = useRemoveMember();
  const itsMe = id_user.toString() === myId.toString();
  const { data: hubData } = useLikesHub();
  const recruit = hubData?.recruit.find(r => r.team.id === Number(id_team));
  const isComplete = !!recruit && recruit.team.slots.every(s => s.filledBy !== null);
  const isPendingLiker = !!recruit?.likers.some(l => l.id === String(id_user));
  const showActions = !itsMe && !!id_competition && isPendingLiker && !isComplete;
  const isTeammate = !!recruit?.team.slots.some(
    s => String(s.filledBy) === String(id_user) && !s.isOwner,
  );
  const notStarted = !!recruit && new Date(recruit.competition.begin.replace(' ', 'T')) > new Date();
  const canRemove = !itsMe && isTeammate && notStarted;
  const { data: p, isLoading } = useAthleteProfile(Number(id_user));
  const [photoIndex, setPhotoIndex] = useState(0);
  const [pastHero, setPastHero] = useState(false); // true quand la photo est sortie de l'écran
  const [busy, setBusy] = useState<'like' | 'pass' | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);

  const HERO_H = width * 1.25;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const past = e.nativeEvent.contentOffset.y > HERO_H - 90;
    setPastHero(prev => (prev === past ? prev : past)); // re-render seulement au franchissement du seuil
  };

  const answer = (direction: 'like' | 'pass') => {
    if (busy) return; // garde contre le double tap, même avant le re-render
    setBusy(direction);
    respond.mutate(
      { id_team: Number(id_team), id_user_to: Number(id_user), direction },
      {
        onSuccess: goBack, // on garde busy jusqu'au démontage de l'écran
        onError: e => {
          console.log('respond error', e);
          setBusy(null); // erreur : on débloque pour permettre de réessayer
        },
      },
    );
  };

  const removeFromTeam = () =>
    removeMember.mutate(
      { id_team: Number(id_team), id_user: Number(id_user) },
      {
        onSuccess: () => {
          setRemoveOpen(false);
          router.dismissTo('/likeMatch');
        },
        onError: e => { setRemoveOpen(false); Alert.alert('Erreur', e.message); },
      },
    );

  // Photos de l'athlète (route protégée) ; repli sur son avatar
  const avatar = p as { photoUrl?: string; photoHeaders?: Record<string, string> } | undefined;
  const photoSources = (p?.photos ?? []).map(name => ({
    uri: userPhotoUrl(p!.id, name),
    headers: avatar?.photoHeaders,
  }));

  // competRanks n'est peut-être pas dans le type de useAthleteProfile : on le déclare ici
  const competRanks: CompetRank[] = [...((p as { competRanks?: CompetRank[] } | undefined)?.competRanks ?? [])]
    .sort((a, b) => {
      const ta = a.compet_end ? new Date(a.compet_end).getTime() : 0;
      const tb = b.compet_end ? new Date(b.compet_end).getTime() : 0;
      return tb - ta || b.id_competition - a.id_competition; // plus récentes d'abord, id en départage
    });
  const visibleRanks = competRanks.slice(0, RANKS_PREVIEW);

  const heroSource =
    photoSources[photoIndex] ??
    (avatar?.photoUrl ? { uri: avatar.photoUrl, headers: avatar.photoHeaders } : null);

  const nextPhoto = () => setPhotoIndex(i => Math.min(i + 1, photoSources.length - 1));
  const prevPhoto = () => setPhotoIndex(i => Math.max(i - 1, 0));
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/likeMatch'));

  if (isLoading) return <ActivityIndicator style={{ marginTop: 32 }} />;

  if (!p) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Profil introuvable.</Text>
        <Pressable style={styles.blackBtn} onPress={goBack}>
          <Text style={styles.blackBtnText}>Retour</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={{ paddingBottom: showActions ? 120 : insets.bottom }}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        {/* ===== PHOTOS ===== */}
        <View style={[styles.hero, { height: HERO_H }]}>
          {heroSource ? (
            <Image source={heroSource} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <View style={styles.noPhoto}>
              <Ionicons name="person" size={96} color="#999" />
            </View>
          )}

          <LinearGradient
            colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.7)']}
            locations={[0, 0.25, 0.6, 1]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />

          {/* Zones de tap : gauche = précédente, droite = suivante */}
          {photoSources.length > 1 && (
            <View style={styles.tapZones}>
              <Pressable style={styles.tapLeft} onPress={prevPhoto} />
              <Pressable style={styles.tapRight} onPress={nextPhoto} />
            </View>
          )}

          <View style={styles.heroText} pointerEvents="none">
            <Text style={[styles.heroName, styles.shadow]}>
              {p.name}{p.age ? `, ${p.age} ans` : ''}
            </Text>
            {!!p.club_name && <Text style={[styles.heroSub, styles.shadow]}>{p.club_name}</Text>}
            {!!p.levels?.length && (
              <BlurView intensity={50} tint="light" style={styles.levels}>
                {p.levels.map(l => (
                  <View key={l.label} style={styles.level}>
                    {!!l.icon && (
                      <Image
                        source={{ uri: whiteIcon(l.icon) }}
                        style={{ width: 24, height: 24 }}
                        contentFit="contain"
                      />
                    )}
                    <Text style={[styles.levelText, styles.shadow]}>{l.label}</Text>
                  </View>
                ))}
              </BlurView>
            )}
          </View>
        </View>

        {/* ===== INFOS ===== */}
        <View style={styles.content}>
          {!!p.bio && (
            <View style={styles.bioCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="chatbubble-ellipses-outline" size={22} color={Colors.ink} />
                <Text style={styles.bioTitle}>{itsMe ? 'Ma' : 'Sa'} bio d'athlète :</Text>
              </View>
              <Text style={styles.bio}>{p.bio}</Text>
            </View>
          )}

          {/* {!!(p.level || p.experience || p.competitions != null) && (
            <View style={styles.stats}>
              {!!p.level && <Stat label="Niveau" value={p.level} />}
              {!!p.experience && <Stat label="Expérience" value={p.experience} />}
              {p.competitions != null && <Stat label="Compétitions" value={String(p.competitions)} />}
            </View>
          )} */}

          {!!p.skills?.length && (
            <View style={styles.bioCard}>
              <View style={styles.sectionHeader}>
                <MaterialCommunityIcons name="arm-flex" size={22} color={Colors.ink} />
                <Text style={styles.bioTitle}>{itsMe ? 'Mes' : 'Ses'} points forts :</Text>
              </View>
              <View style={styles.pills}>
                {p.skills.map(skill => (
                  <View key={skill} style={styles.pill}>
                    <Text style={styles.pillText}>{skill}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {!!p.fun_reps?.length && (
            <View style={styles.bioCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="happy-outline" size={22} color={Colors.ink} />
                <Text style={styles.bioTitle}>{itsMe ? 'Mes' : 'Ses'} Fun Reps :</Text>
              </View>
              <View style={{ gap: 12 }}>
                {p.fun_reps.map(f => (
                  <View key={f.label} style={styles.funRep}>
                    <Text style={styles.funLabel}>{f.label}</Text>
                    <Text style={styles.bio}>{f.description}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {visibleRanks.length > 0 && (
            <View style={[styles.bioCard, { borderBottomWidth: 0 }]}>
              <View style={styles.sectionHeader}>
                <Ionicons name="trophy-outline" size={22} color={Colors.ink} />
                <Text style={styles.bioTitle}>{itsMe ? 'Mes' : 'Ses'} derniers résultats :</Text>
              </View>

              <View style={styles.timeline}>
                <View style={styles.timelineLine} />
                {visibleRanks.map(c => {
                  const color = MEDALS[c.rank] ?? (c.rank <= 10 ? ACCENT : Colors.ink);
                  return (
                    <View key={c.id_compet_rank}>
                      <View style={[styles.tlDot, { backgroundColor: color }]} />
                      {!!c.compet_end && <Text style={styles.tlDate}>{formatEnd(c.compet_end)}</Text>}

                      <View style={styles.tlCard}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rankName} numberOfLines={1}>{c.compet_name.trim()}</Text>
                          <Text style={styles.rankSub} numberOfLines={1}>
                            {c.division_name.trim()}
                            {c.nb_competitor_by_team === 1
                              ? ' · INDIV'
                              : !!c.team?.trim() && ` · ${c.team.trim()}`}
                          </Text>
                        </View>
                        <View style={[styles.tlBadge, { backgroundColor: color }]}>
                          <Text style={styles.tlBadgeText}>{formatRank(c.rank)}</Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          )}
          {canRemove && (
            <Pressable style={styles.removeRow} onPress={() => setRemoveOpen(true)} accessibilityRole="button">
              <Ionicons name="person-remove-outline" size={20} color={ACCENT} />
              <Text style={styles.removeText}>Retirer de la team</Text>
              <Ionicons name="chevron-forward" size={20} color={ACCENT} />
            </Pressable>
          )}
        </View>

      </ScrollView>

      {/* ===== ÉLÉMENTS FIXES : en dehors du ScrollView, donc ils ne défilent pas ===== */}
      <Pressable
        style={[styles.back, pastHero && styles.backPast]}
        onPress={goBack}
        hitSlop={12}
        accessibilityLabel="Retour"
      >
        <Ionicons name="chevron-back" size={24} color={pastHero ? '#222' : '#fff'} />
      </Pressable>

      {showActions && (
        <BlurView
          intensity={40}
          tint="light"
          style={[styles.actionBar, { paddingBottom: Math.max(insets.bottom, 8) }]}
        >
          <View style={styles.actionRow}>
            <Pressable
              style={styles.actionItem}
              disabled={!!busy}
              onPress={() => answer('pass')}
              accessibilityRole="button"
              accessibilityLabel="No rep"
            >
              <View style={[styles.circle, styles.noRepCircle]}>
                <Ionicons name="close" size={36} color={Colors.ink} />
              </View>
              <Text style={styles.actionText}>No rep</Text>
            </Pressable>

            <Pressable
              style={styles.actionItem}
              disabled={!!busy}
              onPress={() => answer('like')}
              accessibilityRole="button"
              accessibilityLabel="Rep validée"
            >
              <View style={[styles.circle, styles.matchCircle]}>
                <Ionicons name="checkmark" size={36} color="#fff" />
              </View>
              <Text style={styles.actionText}>Rep validée</Text>
            </Pressable>
          </View>

          <Text style={styles.actionHint}>Rep validée = c’est un match, le chat s’ouvre.</Text>
        </BlurView>
      )}

      {photoSources.length > 1 && !pastHero && (
        <View style={styles.dots} pointerEvents="none">
          {photoSources.map((_, i) => (
            <View key={i} style={[styles.dot, i === photoIndex && styles.dotActive]} />
          ))}
        </View>
      )}
      {busy && (
        <View style={styles.overlay}>
          <View style={styles.overlayBox}>
            <ActivityIndicator size="large" color="#fff" />
            <Text style={styles.overlayText}>
              {busy === 'like' ? 'Validation de la rep…' : 'Envoi…'}
            </Text>
          </View>
        </View>
      )}
      <ConfirmRemoveModal
        visible={removeOpen}
        name={p.name}
        loading={removeMember.isPending}
        onCancel={() => setRemoveOpen(false)}
        onConfirm={removeFromTeam}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  removeRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    marginHorizontal: -PAD, paddingHorizontal: PAD, paddingVertical: 18,
    borderTopWidth: 1, borderTopColor: gray.g05,
  },
  removeText: { flex: 1, fontSize: 13, fontWeight: '700', color: ACCENT },

  actionBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    paddingHorizontal: PAD, paddingTop: 10, gap: 6,
    backgroundColor: 'rgba(255,255,255,0.35)', // translucide, sinon le flou ne se voit pas
    borderTopWidth: 1, borderTopColor: gray.g04,
    overflow: 'hidden',
  },
  actionRow: { flexDirection: 'row', justifyContent: 'center', gap: 28, paddingTop: 12 },
  actionItem: { width: 90, alignItems: 'center', gap: 4 },
  circle: {
    width: 60, height: 60, borderRadius: 30,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  noRepCircle: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#DDD' },
  matchCircle: { backgroundColor: '#17A34A' },
  actionText: { fontSize: 15, fontWeight: '800', color: Colors.ink, marginBottom: 6, marginTop: 6 },
  actionHint: { fontSize: 12, fontWeight: '600', color: gray.g07, textAlign: 'center' },

  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center', justifyContent: 'center',
    zIndex: 100, elevation: 100, // elevation pour Android
  },
  overlayBox: {
    backgroundColor: 'rgba(17,17,17,0.85)',
    borderRadius: 16, paddingVertical: 20, paddingHorizontal: 28,
    alignItems: 'center', gap: 12,
  },
  overlayText: { color: '#fff', fontSize: 14, fontWeight: '600' },

  actionBtn: {
    flex: 1, flexDirection: 'row', gap: 8,
    alignItems: 'center', justifyContent: 'center',
    borderRadius: 16, paddingVertical: 15,
    borderWidth: 2, borderColor: 'transparent',
  },
  noRepBtn: { backgroundColor: '#fff', borderColor: Colors.ink },
  matchBtn: { backgroundColor: '#87BA7E', borderColor: Colors.greenText }, // même vert que le bouton like du swipe (ou hub.match)

  funRep: { 
    backgroundColor: '#FFF',
    borderWidth: 1, borderColor: gray.g07,
    borderRadius: 8, paddingVertical: 12, paddingHorizontal: 16
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  root: { flex: 1, backgroundColor: '#F4F4F2' },
  screen: { flex: 1, backgroundColor: '#F4F4F2' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 },
  hero: { backgroundColor: '#222' },
  noPhoto: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DDD' },
  tapZones: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  tapLeft: { flex: 1 },
  tapRight: { flex: 2 },
  bioCard: {
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: gray.g05,
    paddingBottom: 32,
    paddingTop: 12,
    marginHorizontal: -PAD,   // sort du padding de `content` → bordure bord à bord
    paddingHorizontal: PAD,   // le texte reste aligné avec le reste
  },
  bioTitle: { fontSize: 18, fontWeight: '700', color: Colors.ink },
  // fixes : positions relatives à l'écran, alignées sur PAD
  back: {
    position: 'absolute', top: 20, left: PAD, width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(103, 103, 103, 0.64)', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: gray.g07,
  },
  backPast: { backgroundColor: '#fff' }, // sur le fond clair, une fois la photo dépassée
  dots: { position: 'absolute', top: 68, left: PAD, flexDirection: 'row', gap: 6 },
  dot: {
    width: 10, height: 10, borderRadius: 99,
    backgroundColor: 'rgba(222,221,221,0.5)',
    borderWidth: 1, borderColor: '#000',
  },
  dotActive: { backgroundColor: '#fff' },
  heroText: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: PAD, paddingBottom: 20 },
  heroName: { fontSize: 24, fontWeight: '800', color: '#fff' },
  heroSub: { fontSize: 14, fontWeight: '500', color: '#fff', marginTop: 2 },
  shadow: { textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 4 },
  levels: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12,
    borderWidth: 1, borderColor: '#fff', borderRadius: 12,
    padding: 6, paddingLeft: 12, paddingRight: 16, alignSelf: 'flex-start',
    overflow: 'hidden', // obligatoire, sinon le flou dépasse des coins arrondis
  },
  level: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  levelText: { fontSize: 16, fontWeight: '600', color: '#fff' },
  content: { padding: PAD, paddingBottom: 0, gap: 16 },
  muted: { fontSize: 14, color: Colors.muted },
  bio: { fontSize: 16, lineHeight: 22, color: '#444' },
  funLabel: { fontSize: 16, fontWeight: '700', color: Colors.ink },
  stats: { flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 16, paddingVertical: 10 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
  pill: { backgroundColor: Colors.white, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: gray.g06, },
  pillText: { fontSize: 14, fontWeight: '700', color: Colors.ink },
  blackBtn: { backgroundColor: '#222', paddingVertical: 12, paddingHorizontal: 32, borderRadius: 6 },
  blackBtnText: { color: '#fff', fontWeight: '600' },
  timeline: { marginTop: 10, paddingLeft: 22, gap: 12 },
  rankName: { fontSize: 15, fontWeight: '700', color: Colors.ink },
  rankSub: { fontSize: 13, color: '#444', marginTop: 2 },
  timelineLine: {
    position: 'absolute', left: 5, top: 8, bottom: 8,
    width: 2, backgroundColor: gray.g05,
  },
  tlDot: {
    position: 'absolute', left: -22, top: 3,
    width: 12, height: 12, borderRadius: 6,
    borderWidth: 2, borderColor: '#F4F4F2', // même couleur que le fond de l'écran
  },
  tlDate: {
    fontSize: 12, color: Colors.muted, textTransform: 'uppercase',
    letterSpacing: 0.7, marginBottom: 4,
  },
  tlCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#FFF', borderRadius: 12,
    paddingVertical: 12, paddingHorizontal: 14,
    borderWidth: 1, borderColor: gray.g07,
  },
  tlBadge: {
    minWidth: 48, paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 999, alignItems: 'center',
  },
  tlBadgeText: { fontSize: 16, fontWeight: '800', color: '#fff' },
});