import { Image, StyleSheet, Text, View } from 'react-native';
import { Colors, fonts, gray } from '@/constants/theme';
import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { plural } from '@/utils/helper';

const KIND_ICON = { like: 'heart', match: 'chatbubble' } as const;
const ROTATIONS = ['-2deg', '2deg', '-3deg', '6deg'];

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
export function RingAvatar({ person, kind, size = 52, surface = Colors.white, showBadge = true, isRound = false, inactive = false }:
  { person: Person; kind: Kind; size?: number; surface?: string; showBadge?: boolean; isRound?: boolean; inactive?: boolean  }) {
  const [failed, setFailed] = useState(false);
  const color = inactive ? gray.g07 : kind === 'like' ? hub.like : hub.match;
  const badge = Math.round(size / 3) + 4;
  return (
    <View style={{ width: size, height: size }} accessibilityLabel={`${person.name}, ${kind === 'like' ? 'like à traiter' : 'match'}`}>
      <View style={[styles.ring, { width: size, height: size, borderRadius: isRound ? size / 2 : 12, borderColor: color }]}>
        {person.photoUrl && !failed ? (
          <Image source={{ uri: person.photoUrl, headers: person.photoHeaders }} style={styles.photo} onError={() => setFailed(true)} />
        ) : (
          <Text style={[styles.initial, { fontSize: size / 3 }]}>{(person.name ?? '?').charAt(0).toUpperCase()}</Text>
        )}
      </View>
      {showBadge && (
        <View style={[styles.badge, { width: badge, height: badge, borderRadius: badge / 2, backgroundColor: color, borderColor: surface }]}>
          <Ionicons name={KIND_ICON[kind]} size={Math.round(badge * 0.6)} color="#fff" />
        </View>
      )}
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

export function AvatarRow({ people, kind, size = 52, max = 3, surface, stack = false }:
  { people: Person[]; kind: Kind; size?: number; max?: number; surface?: string; stack?: boolean }) {
  // avec +N, on réserve une place : max - 1 avatars visibles
  const overflow = people.length > max;
  const shown = people.slice(0, overflow ? max - 1 : max);
  const rest = people.length - shown.length;

  return (
    <View style={[styles.avatarRow, stack && { gap: 8 }]}>
      {shown.map((p, i) => (
        <View
          key={`${p.name}-${i}`}
          style={stack && {
            marginLeft: i === 0 ? 0 : -size * 0.3,
            transform: [{ rotate: ROTATIONS[i % ROTATIONS.length] }],
            zIndex: i, // le dernier passe au-dessus
          }}
        >
          <RingAvatar person={p} kind={kind} size={size} surface={surface}
            showBadge={!stack || i === shown.length - 1 && !overflow} />
        </View>
      ))}
      {rest > 0 && (
        <View style={[styles.more, { width: size, height: size, borderRadius: 12 },
          stack && { marginLeft: -size * 0.3, backgroundColor: '#fff', zIndex: 10 }]}>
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

export function StatusBlock({ kind, people, max = 3 }: { kind: Kind; people: Person[]; max?: number }) {
  const bg = kind === 'like' ? hub.likeBg : hub.matchBg;
  const color = kind === 'like' ? hub.like : hub.match;
  const label = kind === 'like' ? plural(people.length, 'like', 'likes') : plural(people.length, 'match', 'matchs');
  return (
    <View style={[styles.block, { backgroundColor: bg, flex: 1 }]}>
      <View style={styles.blockHead}>
        <Ionicons name={KIND_ICON[kind]} size={14} color={color} />
        <Text style={[styles.blockLabel, { color }]}>{label}</Text>
      </View>
      <AvatarRow people={people} kind={kind} size={48} max={max} surface={bg} stack />
    </View>
  );
}

const styles = StyleSheet.create({
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  blockLabel: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  block : { borderRadius: 14, padding: 12, gap: 8, overflow: 'visible' },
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
  blockTitle: { fontSize: 13, fontWeight: '700', color: Colors.ink },
  blockSub: { fontSize: 12, color: '#555', marginTop: -6 },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 15, fontWeight: '800', color: Colors.ink },
  statLabel: { fontSize: 11, color: Colors.muted, textTransform: 'uppercase', fontWeight: '600' },
});