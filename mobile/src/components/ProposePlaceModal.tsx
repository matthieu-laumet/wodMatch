import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, Easing, Modal, PanResponder, Pressable,
  StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Colors, gray } from '@/constants/theme';

type Props = {
  visible: boolean;
  name: string;               // prénom de l'athlète
  otherMatches?: number;      // nb d'autres matchs de l'athlète sur cette compétition
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

const DISMISS_DISTANCE = 100; // px à tirer vers le bas pour fermer
const DISMISS_VELOCITY = 0.8; // ou un geste rapide

export function ProposePlaceModal({
  visible, name, otherMatches = 0, loading = false, onConfirm, onClose,
}: Props) {
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();

  // `mounted` garde la Modal affichée le temps de l'animation de sortie
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current; // 0 = fermé, 1 = ouvert
  const dragY = useRef(new Animated.Value(0)).current;     // déplacement du doigt

  // Pas de fermeture pendant l'envoi
  const handleClose = () => { if (!loading) onClose(); };

  // Le PanResponder est créé une seule fois : on lui donne toujours la dernière version
  const closeRef = useRef(handleClose);
  closeRef.current = handleClose;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      dragY.setValue(0);
      Animated.timing(progress, {
        toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(progress, {
        toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setMounted(false);
          dragY.setValue(0);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !loadingRef.current,
      onMoveShouldSetPanResponder: (_, g) => !loadingRef.current && g.dy > 4,
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) dragY.setValue(g.dy); // on ne laisse pas tirer vers le haut
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > DISMISS_DISTANCE || g.vy > DISMISS_VELOCITY) {
          closeRef.current(); // l'effet ci-dessus joue l'animation de sortie
        } else {
          Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;

  const translateY = Animated.add(
    progress.interpolate({ inputRange: [0, 1], outputRange: [winH, 0] }),
    dragY,
  );

  // Le fond s'éclaircit aussi quand on tire la feuille vers le bas
  const backdropOpacity = Animated.multiply(
    progress,
    dragY.interpolate({ inputRange: [0, 300], outputRange: [1, 0.3], extrapolate: 'clamp' }),
  );

  const plural = otherMatches > 1 ? 's' : '';
  const infoMessage =
    `${name} a aussi ${otherMatches} autre${plural} match${plural} sur cette compétition. ` +
    `Tu peux quand même lui proposer.`;

  return (
    <Modal
      transparent
      visible={mounted}
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      {/* Fond : fondu */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdropOpacity }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} accessibilityLabel="Fermer" />
      </Animated.View>

      {/* Feuille : glisse depuis le bas */}
      <Animated.View
        style={[
          styles.sheet,
          { paddingBottom: Math.max(insets.bottom, 16) + 8, transform: [{ translateY }] },
        ]}
      >
        {/* Zone de swipe : la poignée avec une zone tactile plus large */}
        <View style={styles.handleZone} {...panResponder.panHandlers}>
          <View style={styles.handle} />
        </View>

        <Text style={styles.title}>Proposer la place à {name} ?</Text>
        <Text style={styles.subtitle}>
          Il sera notifié et aura 48 h pour répondre. Tant qu’il n’a pas accepté, la place reste à toi.
        </Text>

        {otherMatches > 0 && (
          <View style={styles.info}>
            <Ionicons name="information-circle-outline" size={22} color="#F5A524" />
            <Text style={styles.infoText}>{infoMessage}</Text>
          </View>
        )}

        <Pressable
          style={[styles.primary, loading && { opacity: 0.7 }]}
          onPress={onConfirm}
          disabled={loading}
          accessibilityRole="button"
        >
          {loading
            ? <ActivityIndicator color={Colors.white} />
            : <Text style={styles.primaryText}>Proposer la place</Text>}
        </Pressable>

        <Pressable style={styles.secondary} onPress={handleClose} disabled={loading}>
          <Text style={styles.secondaryText}>Pas maintenant</Text>
        </Pressable>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    backgroundColor: '#fff',
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: 20,
  },
  handleZone: {
    alignSelf: 'stretch', alignItems: 'center',
    paddingTop: 12, paddingBottom: 20,
  },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#48484A' },
  title: {
    fontSize: 26, lineHeight: 30, fontWeight: '900', fontStyle: 'italic',
    textTransform: 'uppercase', color: gray.g10,
    // fontFamily: 'TaFontCondensee',  // ← ta police titre
  },
  subtitle: { fontSize: 15, lineHeight: 21, color: gray.g07, marginTop: 12, fontWeight: '600' },
  info: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#2C2C2E', borderRadius: 12, padding: 16, marginTop: 20,
  },
  infoText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '600', color: gray.g09 },
  primary: {
    height: 52, borderRadius: 12, backgroundColor: Colors.red, color: '#fff',
    alignItems: 'center', justifyContent: 'center', marginTop: 24,
  },
  primaryText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  secondary: { height: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  secondaryText: { fontSize: 15, fontWeight: '600', color: gray.g07 },
});