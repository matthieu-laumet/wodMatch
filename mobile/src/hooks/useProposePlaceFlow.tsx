import { useState } from 'react';
import { Alert } from 'react-native';
import { useProposePlace } from '@/hooks/queries';

type Target = { matchId: number; name: string; otherMatches: number };

export function useProposePlaceFlow() {
  const [target, setTarget] = useState<Target | null>(null);
  const [visible, setVisible] = useState(false);
  const propose = useProposePlace();

  const openPropose = (t: Target) => {
    setTarget(t);
    setVisible(true);
  };
  const close = () => setVisible(false); // target reste là pendant l'animation de sortie

  const confirm = () => {
    if (!target || propose.isPending) return;
    propose.mutate(target.matchId, {
      onSuccess: close,
      onError: (error) =>
        Alert.alert('Proposition impossible', error.message, [{ text: 'OK', onPress: close }]),
    });
  };

  return {
    openPropose,
    modalProps: {
      visible,
      name: target?.name ?? '',
      otherMatches: target?.otherMatches ?? 0,
      loading: propose.isPending,
      onConfirm: confirm,
      onClose: close,
    },
  };
}