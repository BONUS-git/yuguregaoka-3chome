// web の画面の根（YGO-169、G-109）。URL の # で登録の画面と地図の画面を開き分ける最小の切り替え [assumed]。
// `#/map` なら地図の画面、それ以外（`#/register`・空を含む）は登録の画面。ルーターの依存は足さない。
// import しただけでは DOM にもネットワークにも触れない（描くのは main.tsx、# を聞くのは描いたあとの useEffect の中）。
import { useEffect, useState } from 'react';
import { ResidentMapScreen } from './map/ResidentMapScreen.js';
import { RegistrationScreen } from './registration/RegistrationScreen.js';

export type ClientScreen = 'register' | 'map';

/** URL の # から開く画面を選ぶ。 */
export function screenOfHash(hash: string): ClientScreen {
  return hash === '#/map' ? 'map' : 'register';
}

export function ClientRoot() {
  const [screen, setScreen] = useState<ClientScreen>(() => screenOfHash(window.location.hash));
  useEffect(() => {
    const onHash = () => setScreen(screenOfHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return screen === 'map' ? <ResidentMapScreen /> : <RegistrationScreen />;
}
