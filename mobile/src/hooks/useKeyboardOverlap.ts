import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, View } from 'react-native';

export function useKeyboardOverlap() {
  const ref = useRef<React.ElementRef<typeof View>>(null);
  const [overlap, setOverlap] = useState(0);

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(
      ios ? 'keyboardWillChangeFrame' : 'keyboardDidShow',
      (e) => {
        const kbTop = e.endCoordinates.screenY;
        ref.current?.measureInWindow((_x, y, _w, h) => {
          setOverlap(Math.max(0, y + h - kbTop));
        });
      }
    );
    const hide = Keyboard.addListener(
      ios ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setOverlap(0)
    );
    return () => { show.remove(); hide.remove(); };
  }, []);

  return { ref, overlap };
}