import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Countdown, Cta, Gauge } from './MatchComponents';
import type { JoinItem, RecruitItem } from '@/types/competition';
import { daysUntil, formatDate, missingLabel, plural } from '@/utils/helper';
import { Colors, fonts, gray } from '@/constants/theme';
import { AvatarRow, StatusBlock, hub } from './Hubcomponents';

export type Handlers = { onTreat: (competitionId: number) => void; onSwipe: (competitionId: number) => void };

export function EmptyState({ title, action, onPress }: { title: string; action: string; onPress: () => void }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Cta primary={false} label={action} onPress={onPress} />
    </View>
  );
}

type Person = { name: string; photoUrl?: string | null };

type Shell = {
  competitionId: number;
  name: string;
  kicker: string;
  days: number;
  likers: Person[];
  matches: (Person & { step?: string })[];
  h: Handlers;
  children?: React.ReactNode;
  compact?: boolean;
  emptyCta: string;
  done?: string; // libellé quand il n'y a plus rien à faire
};

/** Card H5 : toute la card est cliquable → détail de la compétition. */
function CompetitionCard({
  competitionId, name, kicker, days, likers, matches, h, children, compact = false, emptyCta, done,
}: Shell) {
  const team = matches.filter((m) => m.step === 'confirmed');   // déjà intégrés
  const active = matches.filter((m) => m.step !== 'confirmed'); // matchs en cours
  const hasWork = likers.length > 0 || active.length > 0;
  const open = () => (done || hasWork || team.length > 0 ? h.onTreat(competitionId) : h.onSwipe(competitionId));

  /** Rouge = likes à traiter, vert = matchs en cours ou terminé, rien = card neutre. */
  const green = { color: hub.match, bg: hub.matchBg, fg: Colors.greenText };
  const tag = done
    ? { label: done, ...green }
    : likers.length > 0
      ? { label: 'À traiter', color: hub.like, bg: 'rgba(228,0,15,0.1)', fg: '#B3000C' }
      : active.length > 0
        ? { label: 'Match en cours', ...green }
        : null;
  const accent = !compact || done ? tag : null;

  const summary = [
    likers.length > 0 ? plural(likers.length, 'like', 'likes') : null,
    active.length > 0 ? plural(active.length, 'match', 'matchs') : null,
  ].filter(Boolean).join(' · ');

  const renderBody = () => {
    // 1. Team complète
    if (done) {
      return (
        <View style={styles.compactFooter}>
          <View style={styles.compactAvatars}>
            {team.length > 0 && <AvatarRow people={team} kind="match" size={36} max={5} surface={Colors.white} />}
          </View>
          <Text style={[styles.open, { color: hub.match }]}>Voir la team ›</Text>
        </View>
      );
    }

    // 2. Rien en attente
    if (!hasWork) {
      return (
        <View style={styles.emptyRow}>
          <Text style={styles.emptyText}>Aucun like ou match en cours</Text>
          <Text style={styles.emptyLink}>{team.length > 0 ? 'Voir ma team' : emptyCta} ›</Text>
        </View>
      );
    }

    // 3. Card compacte
    if (compact) {
      return (
        <View style={styles.compactFooter}>
          <View style={styles.compactAvatars}>
            {likers.length > 0 && <AvatarRow people={likers} kind="like" size={36} max={2} surface={Colors.white} />}
            {active.length > 0 && <AvatarRow people={active} kind="match" size={36} max={2} surface={Colors.white} />}
          </View>
          <Text style={[styles.open, likers.length === 0 && { color: hub.match }]}>{summary} ›</Text>
        </View>
      );
    }

    // 4. Grande card
    return (
      <View style={styles.statusRow}>
        {likers.length > 0 && <StatusBlock kind="like" people={likers} max={active.length > 0 ? 3 : 6} />}
        {active.length > 0 && <StatusBlock kind="match" people={active} max={likers.length > 0 ? 3 : 6} />}
      </View>
    );
  };

  return (
    <Pressable
      onPress={open} accessibilityRole="button" accessibilityLabel={name}
      style={({ pressed }) => [
        styles.card,
        compact ? styles.cardCompact : styles.cardTodo,
        accent && { borderColor: accent.color, paddingLeft: 20 },
        pressed && styles.pressed,
      ]}
    >
      {accent && <View pointerEvents="none" style={[styles.bar, { backgroundColor: accent.color }]} />}

      <View style={styles.countdown} pointerEvents="none">
        <Countdown days={days} small={compact} />
      </View>

      {accent && (
        <View style={[styles.badge, { backgroundColor: accent.bg }]}>
          <Text style={[styles.badgeText, { color: accent.fg }]}>{accent.label}</Text>
        </View>
      )}

      <View style={styles.flex}>
        <Text style={styles.kicker}>{kicker}</Text>
        <Text style={[styles.title, compact && styles.titleCompact]}>{name}</Text>
      </View>

      {children}
      {renderBody()}
    </Pressable>
  );
}

export function RecruitCard({ item, h, compact }: { item: RecruitItem; h: Handlers; compact?: boolean }) {
  const { competition: c, team, likers, matches } = item;
  const total = team.slots.length;
  const filled = team.slots.filter((s) => s.filledBy !== null).length;
  const complete = total > 0 && filled === total;
  const pending = Math.min(likers.length, total - filled); // plus de likes que de places libres : on plafonne

  return (
    <CompetitionCard
      competitionId={c.id} name={c.name} days={daysUntil(c.startDate)} h={h}
      kicker={`${team.name} · ${team.division}`} compact={compact}
      likers={likers} matches={matches}
      emptyCta="Parcourir des profils"
      done={complete ? 'Team complète' : undefined}
    >
      <View style={styles.row}>
        <Gauge slots={team.slots} pending={pending} />
        <Text style={styles.small}>
          <Text style={styles.bold}>{filled} / {total}</Text> · {complete ? 'au complet' : missingLabel(team.slots, team.division)}
        </Text>
      </View>
    </CompetitionCard>
  );
}

export function JoinCard({ item, h, compact }: { item: JoinItem; h: Handlers; compact?: boolean }) {
  const { competition: c, likers, matches, division } = item;
  const joined = matches.some((m) => m.step === 'confirmed');

  return (
    <CompetitionCard
      competitionId={c.id} name={c.name} days={daysUntil(c.startDate)} h={h}
      kicker={`Tu cherches une team · ${division} · ${formatDate(c.startDate)}`} compact={compact}
      likers={likers} matches={matches}
      emptyCta="Parcourir des teams"
      done={joined ? 'Tu es dans la team' : undefined}
    />
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: gray.g06, borderRadius: 20, padding: 14, gap: 12, backgroundColor: Colors.white },
  cardTodo: { overflow: 'hidden' }, // coupe la barre gauche aux coins arrondis
  cardCompact: { padding: 12, gap: 10, borderRadius: 16, overflow: 'hidden' },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 6 },
  badge: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  pressed: { opacity: 0.85 },
  countdown: { position: 'absolute', top: 0, right: 14 },
  flex: { paddingRight: 80 }, // réserve la place du J-xx
  kicker: { fontSize: 12, fontWeight: '600', color: Colors.muted },
  title: { fontFamily: fonts.display, fontSize: 24, fontWeight: '800', textTransform: 'uppercase', color: Colors.ink, marginTop: 4 },
  titleCompact: { fontSize: 22 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  small: { flex: 1, fontSize: 12, fontWeight: '600', color: '#333' },
  bold: { fontWeight: '700', color: Colors.ink },
  statusRow: { flexDirection: 'row', gap: 10 },
  compactFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  compactAvatars: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  open: { fontSize: 14, fontWeight: '700', color: Colors.red },
  emptyRow: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: gray.g05,
  },
  emptyText: { fontSize: 13, color: Colors.muted },
  emptyLink: { fontSize: 13, fontWeight: '700', color: Colors.ink },
  empty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#BBB', borderRadius: 16, padding: 16, gap: 10 },
  emptyTitle: { fontSize: 14, fontWeight: '600', color: '#333' },
});