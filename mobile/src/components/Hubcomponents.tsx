import { Image, StyleSheet, Text, View } from 'react-native';
import { Colors, fonts, gray } from '@/constants/theme';
import { useState } from 'react';

/** Couleurs sémantiques du hub : rouge = like à traiter, vert = match. */
export const hub = { like: '#E4000F', match: '#16A34A', likeBg: '#FFF1F2', matchBg: '#ECFDF3', night: '#111111' };

export type Person = { name: string; photoUrl?: string | null; photoHeaders?: Record<string, string> };
type Kind = 'like' | 'match';

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/** Avatar rond : anneau + badge (♥ rouge = like, ✓ vert = match). `surface` = couleur du fond derrière, pour détourer le badge. */
export function RingAvatar({ person, kind, size = 52, surface = Colors.white }: { person: Person; kind: Kind; size?: number; surface?: string }) {
  const [failed, setFailed] = useState(false);
  const color = kind === 'like' ? hub.like : hub.match;
  const badge = Math.round(size / 3) + 4;
  return (
    <View style={{ width: size, height: size }} accessibilityLabel={`${person.name}, ${kind === 'like' ? 'like à traiter' : 'match'}`}>
      <View style={[styles.ring, { width: size, height: size, borderRadius: size / 2, borderColor: color }]}>
        {person.photoUrl && !failed ? (
          <Image
            source={{ uri: person.photoUrl, headers: person.photoHeaders }}
            style={styles.photo}
            onError={() => setFailed(true)}
          />
        ) : (
          <Text style={[styles.initial, { fontSize: size / 3 }]}>{(person.name ?? '?').charAt(0).toUpperCase()}</Text>
        )}
      </View>
      <View style={[styles.badge, { width: badge, height: badge, borderRadius: badge / 2, backgroundColor: color, borderColor: surface }]}>
        <Text style={[styles.glyph, { fontSize: Math.round(badge * 0.55) }]}>{kind === 'like' ? '♥' : '✓'}</Text>
      </View>
    </View>
  );
}

export function SquareAvatar({ person, radius = 12 }: { person: Person; radius?: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ width: '100%', height: '100%', borderRadius: radius, overflow: 'hidden', backgroundColor: '#33393D', alignItems: 'center', justifyContent: 'center' }}>
      {person.photoUrl && !failed ? (
        <Image
          source={{ uri: person.photoUrl, headers: person.photoHeaders }}
          style={{ width: '100%', height: '100%' }}
          onError={() => setFailed(true)}
        />
      ) : (
        <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 20 }}>
          {(person.name ?? '?').charAt(0).toUpperCase()}
        </Text>
      )}
    </View>
  );
}

export function AvatarRow({ people, kind, size = 52, max = 3, surface }: { people: Person[]; kind: Kind; size?: number; max?: number; surface?: string }) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <View style={styles.avatarRow}>
      {shown.map((p, i) => <RingAvatar key={`${p.name}-${i}`} person={p} kind={kind} size={size} surface={surface} />)}
      {rest > 0 && (
        <View style={[styles.more, { width: size, height: size, borderRadius: size / 2 }]}>
          <Text style={styles.moreText}>+{rest}</Text>
        </View>
      )}
    </View>
  );
}

function StatTile({ value, label, color, bg }: { value: number; label: string; color: string; bg: string }) {
  const empty = value === 0;
  return (
    <View
      style={[styles.tile, { backgroundColor: empty ? '#F4F4F4' : bg, borderColor: empty ? gray.g05 : color }]}
      accessible
      accessibilityLabel={`${value} ${label}`}
    >
      <Text style={[styles.tileNum, { color: empty ? gray.g08 : color }]}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

/** Bandeau noir : total des likes (rouge) et des matchs (vert). */
export function SummaryBanner({ likes, matches }: { likes: number; matches: number }) {
  return (
    <View style={styles.stats}>
      <StatTile value={likes} label={likes > 1 ? 'likes à traiter' : 'like à traiter'} color={hub.like} bg={hub.likeBg} />
      <StatTile value={matches} label={matches > 1 ? 'matchs en cours' : 'match en cours'} color={hub.match} bg={hub.matchBg} />
    </View>
  );
}

/** Bloc teinté : rose pour les likes, vert pour les matchs. */
export function StatusBlock({ kind, people, title, subtitle }: { kind: Kind; people: Person[]; title: string; subtitle?: string }) {
  const bg = kind === 'like' ? hub.likeBg : hub.matchBg;
  return (
    <View style={[styles.block, { backgroundColor: bg }]}>
      <AvatarRow people={people} kind={kind} size={kind === 'like' ? 56 : 48} surface={bg} />
      {/* <Text style={styles.blockTitle}>{title}</Text>
      {subtitle ? <Text style={styles.blockSub}>{subtitle}</Text> : null} */}
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 12 },
  tile: { flex: 1, borderRadius: 16, borderWidth: 1.5, paddingHorizontal: 16, paddingVertical: 12 },
  tileNum: { fontFamily: fonts.display, fontSize: 44, fontWeight: '800', lineHeight: 50 },
  tileLabel: { color: Colors.ink, fontWeight: '700', fontSize: 12, marginTop: 2 },
  ring: { borderWidth: 3, backgroundColor: '#33393D', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photo: { width: '100%', height: '100%' },
  initial: { color: Colors.white, fontWeight: '700' },
  badge: { position: 'absolute', right: -4, bottom: -4, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  glyph: { color: Colors.white, fontWeight: '800' },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  more: { borderWidth: 2, borderStyle: 'dashed', borderColor: '#999', alignItems: 'center', justifyContent: 'center' },
  moreText: { fontWeight: '700', color: '#555' },
  banner: { flexDirection: 'row', backgroundColor: hub.night, borderRadius: 16, padding: 12, paddingLeft: 32, paddingTop: 0 },
  bannerCol: { flex: 1 },
  bannerSep: { borderRightWidth: 1, borderRightColor: '#333' },
  bannerNum: { fontFamily: fonts.display, fontSize: 48, fontWeight: '800', lineHeight: 68 },
  bannerLabel: { color: Colors.white, fontWeight: '700', fontSize: 12, },
  block: { borderRadius: 14, padding: 12, gap: 10 },
  blockTitle: { fontSize: 13, fontWeight: '700', color: Colors.ink },
  blockSub: { fontSize: 12, color: '#555', marginTop: -6 },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 15, fontWeight: '800', color: Colors.ink },
  statLabel: { fontSize: 11, color: Colors.muted, textTransform: 'uppercase', fontWeight: '600' },
});