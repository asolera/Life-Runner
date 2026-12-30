import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  CheckCircle2,
  CloudLightning,
  CloudRain,
  HelpCircle,
  Home,
  Loader2,
  Moon,
  Music,
  Play,
  RotateCcw,
  School,
  Sparkles,
  Sunset,
  Trees,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import lifeIllustrationUrl from './assets/images/life_bunny_illustration_1797963831480.jpg';
import { GoogleLogo, LeaderboardModal } from './components/LeaderboardModal';
import { useFirebaseAuth } from './context/FirebaseContext';
import { GameEngine } from './game/GameEngine';
import type { BiomeId, FloatingFeedback, HudSnapshot } from './game/types';
import { GameEngineV2, type V2LoadProgress } from './game-v2/GameEngineV2';
import {
  fetchLeaderboardTop,
  fetchMyLeaderboardEntry,
  syncLeaderboardScore,
  type GameVersion,
  type LeaderboardEntry,
} from './services/leaderboard';

type CloudSaveStatus = 'idle' | 'saving' | 'saved_new' | 'kept_higher' | 'error';

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  score: 0,
  highScore: 0,
  isNewRecord: false,
  biome: 'school',
  biomeLabel: 'Escola',
  veggiesCollected: 0,
  easterEggsDone: 0,
  isBoosted: false,
  weather: 'clear',
  timeOfDay: 'day',
};

const SWIPE_THRESHOLD_PX = 28;

function BiomeIcon({ biome }: { biome: BiomeId }) {
  if (biome === 'forest') {
    return <Trees className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />;
  }
  if (biome === 'home') {
    return <Home className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />;
  }
  return <School className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | GameEngineV2 | null>(null);

  const { user, authReady, authBusy, authError, signInWithGoogle, signOutUser, clearAuthError } =
    useFirebaseAuth();

  const [gameVersion, setGameVersion] = useState<GameVersion>('v2');
  const [rankingVersion, setRankingVersion] = useState<GameVersion>('v2');
  const [v2Loading, setV2Loading] = useState<V2LoadProgress | null>({
    percent: 4,
    label: 'Preparando Life Runner V2...',
  });
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [illustrationFailed, setIllustrationFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [feedbacks, setFeedbacks] = useState<FloatingFeedback[]>([]);
  const [webglError, setWebglError] = useState(false);

  const [leaderboardByVersion, setLeaderboardByVersion] = useState<
    Record<GameVersion, LeaderboardEntry[]>
  >({ v1: [], v2: [] });
  const [myCloudByVersion, setMyCloudByVersion] = useState<
    Record<GameVersion, LeaderboardEntry | null>
  >({ v1: null, v2: null });
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [cloudSaveStatus, setCloudSaveStatus] = useState<CloudSaveStatus>('idle');
  const [savingLocalScore, setSavingLocalScore] = useState(false);

  const modalOpenRef = useRef(false);
  modalOpenRef.current = helpOpen || leaderboardOpen;
  const sfxMutedRef = useRef(false);
  sfxMutedRef.current = sfxMuted;
  const v2LoadingRef = useRef(false);
  v2LoadingRef.current = v2Loading !== null;
  const lastSubmittedRunKeyRef = useRef<string | null>(null);
  const runCounterRef = useRef(0);

  const activeCloudEntry = myCloudByVersion[gameVersion];

  // Pointer gesture tracking ref (zero re-renders on touch drag)
  const gestureRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    swiped: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    swiped: false,
  });

  const handleFeedback = useCallback((item: FloatingFeedback) => {
    setFeedbacks((prev) => [...prev.slice(-10), item]);
    const duration = item.kind === 'heart' ? 1200 : 900;
    window.setTimeout(() => {
      setFeedbacks((prev) => prev.filter((f) => f.id !== item.id));
    }, duration);
  }, []);

  // Initialize Three.js GameEngine (V1 synchronous or V2 async with loading bar)
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    let cancelled = false;
    let doneTimer = 0;
    let activeEngine: GameEngine | GameEngineV2 | null = null;

    setWebglError(false);
    setFeedbacks([]);
    setHud(INITIAL_HUD);
    lastSubmittedRunKeyRef.current = null;
    setCloudSaveStatus('idle');

    const callbacks = {
      onHudUpdate: (snapshot: HudSnapshot) => {
        if (!cancelled) setHud(snapshot);
      },
      onFeedback: handleFeedback,
    };

    if (gameVersion === 'v1') {
      setV2Loading(null);
      try {
        activeEngine = new GameEngine(mountEl, callbacks);
        activeEngine.setMuted(sfxMutedRef.current);
        engineRef.current = activeEngine;
        setMusicEnabled(activeEngine.isMusicEnabled());
      } catch (err) {
        console.error('Erro ao iniciar WebGL:', err);
        setWebglError(true);
      }
    } else {
      setV2Loading({ percent: 4, label: 'Preparando Life Runner V2...' });
      GameEngineV2.createAsync(
        mountEl,
        callbacks,
        (progress) => {
          if (!cancelled) setV2Loading(progress);
        },
        () => cancelled,
      )
        .then((engine) => {
          if (cancelled || !engine) {
            engine?.dispose();
            return;
          }
          activeEngine = engine;
          engine.setMuted(sfxMutedRef.current);
          engineRef.current = engine;
          setMusicEnabled(engine.isMusicEnabled());
          doneTimer = window.setTimeout(() => {
            if (!cancelled) setV2Loading(null);
          }, 180);
        })
        .catch((err) => {
          if (cancelled) return;
          console.error('Erro ao iniciar WebGL V2:', err);
          setV2Loading(null);
          setWebglError(true);
        });
    }

    return () => {
      cancelled = true;
      if (doneTimer) window.clearTimeout(doneTimer);
      if (activeEngine) {
        activeEngine.dispose();
        activeEngine = null;
      }
      engineRef.current = null;
    };
  }, [gameVersion, handleFeedback]);

  // Reset avatar fallback when user changes
  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.photoURL]);

  // Load ranking list and user's entry for a specific version (V1 or V2)
  const loadLeaderboardData = useCallback(
    async (targetVersion: GameVersion) => {
      if (!user) return;
      setLeaderboardLoading(true);
      setLeaderboardError(null);
      try {
        const [top, mine] = await Promise.all([
          fetchLeaderboardTop(targetVersion),
          fetchMyLeaderboardEntry(user.uid, targetVersion),
        ]);
        setLeaderboardByVersion((prev) => ({ ...prev, [targetVersion]: top }));
        setMyCloudByVersion((prev) => ({ ...prev, [targetVersion]: mine }));
        if (targetVersion === gameVersion && mine && mine.bestScore > 0) {
          engineRef.current?.syncHighScore(mine.bestScore);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('Quota exceeded')) {
          setLeaderboardError(
            'Limite diário do banco de dados atingido. A cota reinicia amanhã (meia-noite no horário do Pacífico).',
          );
        } else {
          setLeaderboardError('Não foi possível carregar o ranking agora. Tente novamente.');
        }
      } finally {
        setLeaderboardLoading(false);
      }
    },
    [user, gameVersion],
  );

  // Load user's personal cloud records for both V1 and V2 on auth ready
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setLeaderboardByVersion({ v1: [], v2: [] });
      setMyCloudByVersion({ v1: null, v2: null });
      setLeaderboardError(null);
      setCloudSaveStatus('idle');
      return;
    }

    let cancelled = false;
    Promise.all([
      fetchMyLeaderboardEntry(user.uid, 'v2'),
      fetchMyLeaderboardEntry(user.uid, 'v1'),
    ])
      .then(([mineV2, mineV1]) => {
        if (cancelled) return;
        setMyCloudByVersion({ v2: mineV2, v1: mineV1 });
      })
      .catch(() => {
        // Non-blocking on initial background sync; modal surfaces retry UI
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Keep active engine highScore synced with that version's cloud record
  useEffect(() => {
    if (!v2Loading && activeCloudEntry && activeCloudEntry.bestScore > 0) {
      engineRef.current?.syncHighScore(activeCloudEntry.bestScore);
    }
  }, [v2Loading, gameVersion, activeCloudEntry]);

  // Fetch leaderboard for selected tab whenever modal opens or tab changes
  useEffect(() => {
    if (leaderboardOpen && authReady && user) {
      void loadLeaderboardData(rankingVersion);
    }
  }, [leaderboardOpen, rankingVersion, authReady, user, loadLeaderboardData]);

  // Automatically save score to Firestore (active version's ranking) once per finished run
  const submitCurrentRunScore = useCallback(
    async (
      targetUser: NonNullable<typeof user>,
      targetVersion: GameVersion,
      snapshot: HudSnapshot,
      runKey: string,
    ) => {
      if (snapshot.score <= 0) return;
      lastSubmittedRunKeyRef.current = runKey;
      setCloudSaveStatus('saving');
      try {
        const result = await syncLeaderboardScore({
          user: targetUser,
          version: targetVersion,
          score: snapshot.score,
          veggiesCollected: snapshot.veggiesCollected,
          biome: snapshot.biome,
        });
        if (result.bestScore > 0 && targetVersion === gameVersion) {
          engineRef.current?.syncHighScore(result.bestScore);
        }
        setCloudSaveStatus(result.isNewCloudRecord ? 'saved_new' : 'kept_higher');
        const mine = await fetchMyLeaderboardEntry(targetUser.uid, targetVersion);
        setMyCloudByVersion((prev) => ({ ...prev, [targetVersion]: mine }));
        if (result.isNewCloudRecord) {
          const top = await fetchLeaderboardTop(targetVersion);
          setLeaderboardByVersion((prev) => ({ ...prev, [targetVersion]: top }));
        }
      } catch (err) {
        lastSubmittedRunKeyRef.current = null;
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('Quota exceeded')) {
          setLeaderboardError(
            'Limite diário do Firestore atingido. A cota reinicia amanhã (meia-noite no horário do Pacífico).',
          );
        }
        setCloudSaveStatus('error');
      }
    },
    [gameVersion],
  );

  useEffect(() => {
    if (hud.phase !== 'gameover') {
      setCloudSaveStatus('idle');
      return;
    }
    if (!authReady || !user || hud.score <= 0) return;
    const runKey = `${user.uid}:${gameVersion}:${runCounterRef.current}:${hud.score}`;
    if (lastSubmittedRunKeyRef.current === runKey) return;
    void submitCurrentRunScore(user, gameVersion, hud, runKey);
  }, [hud, authReady, user, gameVersion, submitCurrentRunScore]);

  // Pause 3D run automatically while Help or Ranking modal is open
  useEffect(() => {
    engineRef.current?.setPaused(helpOpen || leaderboardOpen);
  }, [helpOpen, leaderboardOpen]);

  // Clear focus on Game Over so releasing Space/Enter never clicks a button accidentally
  useEffect(() => {
    if (hud.phase === 'gameover' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [hud.phase]);

  const handleStartOrRestart = useCallback(() => {
    runCounterRef.current += 1;
    lastSubmittedRunKeyRef.current = null;
    setCloudSaveStatus('idle');
    setHelpOpen(false);
    setLeaderboardOpen(false);
    setFeedbacks([]);
    engineRef.current?.startGame();
  }, []);

  const handleReturnToMenu = useCallback(() => {
    setHelpOpen(false);
    setLeaderboardOpen(false);
    setFeedbacks([]);
    engineRef.current?.returnToMenu();
  }, []);

  const handleToggleVersion = useCallback(() => {
    setHelpOpen(false);
    setLeaderboardOpen(false);
    setFeedbacks([]);
    setGameVersion((prev) => (prev === 'v1' ? 'v2' : 'v1'));
  }, []);

  const handleToggleSfx = useCallback(() => {
    setSfxMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleToggleMusic = useCallback(() => {
    setMusicEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setMusicEnabled(next);
      return next;
    });
  }, []);

  const handleOpenHelp = useCallback(() => {
    setLeaderboardOpen(false);
    setHelpOpen(true);
  }, []);

  const handleCloseHelp = useCallback(() => {
    setHelpOpen(false);
  }, []);

  const handleOpenLeaderboard = useCallback(() => {
    clearAuthError();
    setHelpOpen(false);
    setRankingVersion(gameVersion);
    setLeaderboardOpen(true);
  }, [clearAuthError, gameVersion]);

  const handleCloseLeaderboard = useCallback(() => {
    setLeaderboardOpen(false);
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    const signedInUser = await signInWithGoogle();
    if (signedInUser && hud.phase === 'gameover' && hud.score > 0) {
      const runKey = `${signedInUser.uid}:${gameVersion}:${runCounterRef.current}:${hud.score}`;
      if (lastSubmittedRunKeyRef.current !== runKey) {
        void submitCurrentRunScore(signedInUser, gameVersion, hud, runKey);
      }
    }
  }, [signInWithGoogle, hud, gameVersion, submitCurrentRunScore]);

  const handleUploadLocalScore = useCallback(async () => {
    if (!user || hud.highScore <= 0 || rankingVersion !== gameVersion) return;
    setSavingLocalScore(true);
    setLeaderboardError(null);
    try {
      await syncLeaderboardScore({
        user,
        version: gameVersion,
        score: hud.highScore,
        veggiesCollected: hud.veggiesCollected,
        biome: hud.biome,
      });
      await loadLeaderboardData(gameVersion);
    } catch {
      setLeaderboardError('Não foi possível enviar seu recorde local agora. Tente novamente.');
    } finally {
      setSavingLocalScore(false);
    }
  }, [
    user,
    hud.highScore,
    hud.veggiesCollected,
    hud.biome,
    rankingVersion,
    gameVersion,
    loadLeaderboardData,
  ]);

  // Desktop keyboard controls (Arrows / WASD + Space + Escape for modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      if (e.code === 'Escape' && modalOpenRef.current) {
        e.preventDefault();
        setHelpOpen(false);
        setLeaderboardOpen(false);
        return;
      }

      if (modalOpenRef.current || v2LoadingRef.current) return;

      const phase = engine.getPhase();
      if (phase === 'gameover') {
        // Disable keyboard triggers on the results modal so Space/Enter during a jump never skips the score screen
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
        }
        return;
      }

      if (e.code === 'KeyM') {
        handleToggleMusic();
        return;
      }

      if (phase === 'menu') {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          handleStartOrRestart();
        }
        return;
      }

      if (e.repeat) return;

      switch (e.code) {
        case 'ArrowLeft':
        case 'KeyA':
          e.preventDefault();
          engine.moveLeft();
          break;
        case 'ArrowRight':
        case 'KeyD':
          e.preventDefault();
          engine.moveRight();
          break;
        case 'ArrowUp':
        case 'KeyW':
          e.preventDefault();
          engine.jump();
          break;
        case 'ArrowDown':
        case 'KeyS':
          e.preventDefault();
          engine.slideOrFastFall();
          break;
        case 'Space':
          e.preventDefault();
          engine.tapOrSpaceAction();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStartOrRestart, handleToggleMusic]);

  // Unified mobile & desktop pointer swipe / tap handlers
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (modalOpenRef.current) return;
    if ((e.target as HTMLElement).closest('button')) return;
    if (engineRef.current?.getPhase() !== 'playing') return;

    gestureRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      swiped: false,
    };
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (modalOpenRef.current) return;
    const g = gestureRef.current;
    if (!g.active || g.swiped || g.pointerId !== e.pointerId) return;
    const engine = engineRef.current;
    if (!engine || engine.getPhase() !== 'playing') return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (Math.max(absX, absY) >= SWIPE_THRESHOLD_PX) {
      g.swiped = true;
      if (absX > absY) {
        if (dx < 0) engine.moveLeft();
        else engine.moveRight();
      } else {
        if (dy < 0) engine.jump();
        else engine.slideOrFastFall();
      }
    }
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;
    const wasSwiped = g.swiped;
    g.active = false;
    g.pointerId = -1;

    if (modalOpenRef.current) return;

    if (!wasSwiped && engineRef.current?.getPhase() === 'playing') {
      engineRef.current.tapOrSpaceAction();
    }
  }, []);

  const handlePointerCancel = useCallback(() => {
    gestureRef.current.active = false;
    gestureRef.current.pointerId = -1;
  }, []);

  return (
    <main
      className="relative w-full h-[100dvh] overflow-hidden select-none touch-none bg-[#1f2428] text-white"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      {/* Dedicated isolated WebGL canvas container (never touched by React re-renders) */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* V2 Non-Blocking Asset Loading Overlay */}
      {v2Loading && !webglError && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#161311] px-6 text-center"
        >
          <div className="w-full max-w-sm space-y-5">
            <div className="mx-auto h-28 w-28 rounded-full p-1.5 bg-[#FFF9ED] shadow-[0_12px_32px_rgba(0,0,0,0.5)] ring-4 ring-amber-400/80">
              {!illustrationFailed ? (
                <img
                  src={lifeIllustrationUrl}
                  alt="Ilustração da coelha Life"
                  referrerPolicy="no-referrer"
                  onError={() => setIllustrationFailed(true)}
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center rounded-full bg-amber-100 font-display text-2xl font-extrabold text-amber-900">
                  Life
                </div>
              )}
            </div>

            <div>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-white">
                Life Runner <span className="text-amber-300">V2</span>
              </h1>
              <p className="mt-1 text-xs font-medium text-stone-400">
                Carregando texturas, iluminação HDRI e modelos 3D
              </p>
            </div>

            <div className="space-y-2">
              <div className="h-3 w-full overflow-hidden rounded-full bg-white/10 border border-white/10 p-0.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300 transition-[width] duration-200 ease-out"
                  style={{ width: `${Math.max(4, Math.min(100, v2Loading.percent))}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="truncate text-stone-300">{v2Loading.label}</span>
                <span className="font-display font-bold text-amber-300 tabular-nums shrink-0">
                  {v2Loading.percent}%
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Graceful fallback if WebGL is unavailable */}
      {webglError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#1b1816] p-6 text-center">
          <div className="max-w-sm space-y-3">
            <h1 className="font-display text-2xl font-bold text-white">Life Runner</h1>
            <p className="text-sm text-stone-300">
              Não foi possível iniciar o WebGL neste navegador. Tente atualizar a página ou usar um navegador compatível com 3D.
            </p>
          </div>
        </div>
      )}

      {/* Floating Hearts (Easter Egg) & Veggie Score Popups */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {feedbacks.map((item) =>
          item.kind === 'heart' ? (
            <div
              key={item.id}
              className="animate-float-heart absolute will-change-transform"
              style={{ left: `${item.xPercent}%`, top: `${item.yPercent}%` }}
            >
              <svg
                width="42"
                height="42"
                viewBox="0 0 24 24"
                fill="#FF6B9D"
                stroke="#FFF5F8"
                strokeWidth="1.4"
                className="drop-shadow-[0_4px_12px_rgba(255,107,157,0.7)]"
                aria-hidden="true"
              >
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            </div>
          ) : (
            <div
              key={item.id}
              className="animate-float-score font-display absolute text-xl font-extrabold tracking-tight tabular-nums will-change-transform"
              style={{
                left: `${item.xPercent}%`,
                top: `${item.yPercent}%`,
                color: item.color ?? '#86EFAC',
                textShadow: '0 2px 8px rgba(0,0,0,0.65)',
              }}
            >
              {item.text}
            </div>
          ),
        )}
      </div>

      {/* Minimalist Top HUD (visible during gameplay, compact <= 10% viewport height) */}
      {hud.phase === 'playing' && (
        <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 px-3.5 pt-[max(0.85rem,env(safe-area-inset-top))] pb-2">
          {/* Score & Record (+ clean Turbo state highlight when boosted) */}
          <div
            className={`rounded-xl px-3.5 py-2 border transition-colors duration-200 ${
              hud.isBoosted
                ? 'bg-[#0f293b]/90 border-sky-400/70'
                : 'bg-[#1b1816]/82 border-white/10'
            }`}
          >
            <div className="flex items-center gap-2">
              <div className="font-display text-2xl sm:text-3xl font-extrabold leading-none tracking-tight tabular-nums text-white">
                {hud.score.toLocaleString('pt-BR')}
              </div>
              {hud.isBoosted && (
                <span className="inline-flex items-center gap-0.5 font-display text-xs font-bold text-sky-300 whitespace-nowrap">
                  <Zap className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  Turbo
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-stone-300 tabular-nums">
              <span>Recorde</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-300 font-semibold">
                {hud.highScore.toLocaleString('pt-BR')}
              </span>
            </div>
          </div>

          {/* Discreet Biome Indicator & Action Icons (Help, Music, SFX) */}
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1.5 rounded-xl bg-[#1b1816]/82 px-2.5 sm:px-3 py-2 border border-white/10">
              <BiomeIcon biome={hud.biome} />
              <span className="text-xs sm:text-sm font-semibold text-stone-100 whitespace-nowrap">
                {hud.biomeLabel}
              </span>
              {hud.timeOfDay === 'sunset' && (
                <Sunset className="w-4 h-4 text-orange-300 shrink-0" aria-label="Pôr do sol" />
              )}
              {hud.timeOfDay === 'night' && (
                <Moon className="w-4 h-4 text-indigo-300 shrink-0" aria-label="Noite" />
              )}
              {hud.weather === 'light_rain' && (
                <CloudRain className="w-4 h-4 text-sky-300 shrink-0" aria-label="Chuva fraca" />
              )}
              {hud.weather === 'storm' && (
                <CloudLightning className="w-4 h-4 text-amber-300 shrink-0" aria-label="Tempestade com raios" />
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleMusic}
              aria-label={musicEnabled ? 'Desligar música de fundo' : 'Ligar música de fundo'}
              title={musicEnabled ? 'Música: ligada' : 'Música: desligada'}
              className={`pointer-events-auto relative flex h-11 w-11 items-center justify-center rounded-xl border transition-transform duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                musicEnabled
                  ? 'bg-[#1b1816]/82 border-white/10 text-amber-300 hover:bg-[#2a2521]'
                  : 'bg-[#1b1816]/82 border-white/10 text-stone-400 hover:bg-[#2a2521]'
              }`}
            >
              <Music className="w-5 h-5" />
              {!musicEnabled && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute h-0.5 w-6 rotate-45 rounded-full bg-stone-400"
                />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleSfx}
              aria-label={sfxMuted ? 'Ativar efeitos sonoros' : 'Silenciar efeitos sonoros'}
              title={sfxMuted ? 'Efeitos: desligados' : 'Efeitos: ligados'}
              className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#1b1816]/82 border border-white/10 text-stone-100 transition-transform duration-150 hover:bg-[#2a2521] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              {sfxMuted ? <VolumeX className="w-5 h-5 text-stone-400" /> : <Volume2 className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={handleOpenHelp}
              aria-label="Ajuda e comandos"
              title="Ajuda"
              className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#1b1816]/82 border border-white/10 text-stone-100 transition-transform duration-150 hover:bg-[#2a2521] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              <HelpCircle className="w-5 h-5" />
            </button>
          </div>
        </header>
      )}

      {/* START SCREEN (with Life's custom illustration, account bar, Ranking & Help) */}
      {hud.phase === 'menu' && !v2Loading && (
        <section className="absolute inset-0 z-20 flex flex-col justify-between px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pointer-events-none">
          {/* Top Utility Bar (Google Account on left; Music, SFX, Help on right) */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center">
              {authReady &&
                (user ? (
                  <button
                    type="button"
                    onClick={handleOpenLeaderboard}
                    aria-label="Abrir perfil e ranking global"
                    className="pointer-events-auto flex h-11 max-w-[168px] items-center gap-2 rounded-xl bg-[#1b1816]/82 border border-white/12 pl-2 pr-3 text-xs font-semibold text-stone-100 transition-transform duration-150 hover:bg-[#2a2521] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                  >
                    {user.photoURL && !avatarFailed ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Jogador'}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarFailed(true)}
                        className="h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-amber-400/50"
                      />
                    ) : (
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500/20 font-display text-xs font-bold text-amber-200">
                        {(user.displayName?.trim()[0] || 'J').toUpperCase()}
                      </span>
                    )}
                    <span className="truncate">
                      {(user.displayName || 'Jogador').split(' ')[0]}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={handleGoogleSignIn}
                    aria-label="Entrar com Google"
                    className="pointer-events-auto flex h-11 items-center gap-2 rounded-xl bg-[#1b1816]/82 border border-white/12 px-3.5 text-xs font-semibold text-stone-100 transition-transform duration-150 hover:bg-[#2a2521] active:scale-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap"
                  >
                    {authBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin text-amber-300" aria-hidden="true" />
                    ) : (
                      <GoogleLogo className="h-4 w-4 shrink-0" />
                    )}
                    <span>Entrar</span>
                  </button>
                ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMusic}
                aria-label={musicEnabled ? 'Desligar música de fundo' : 'Ligar música de fundo'}
                title={musicEnabled ? 'Música: ligada' : 'Música: desligada'}
                className={`pointer-events-auto relative flex h-11 w-11 items-center justify-center rounded-xl bg-[#1b1816]/82 border border-white/12 transition-transform duration-150 hover:bg-[#2a2521] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                  musicEnabled ? 'text-amber-300' : 'text-stone-400'
                }`}
              >
                <Music className="w-5 h-5" />
                {!musicEnabled && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute h-0.5 w-6 rotate-45 rounded-full bg-stone-400"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={handleToggleSfx}
                aria-label={sfxMuted ? 'Ativar efeitos sonoros' : 'Silenciar efeitos sonoros'}
                title={sfxMuted ? 'Efeitos: desligados' : 'Efeitos: ligados'}
                className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#1b1816]/82 border border-white/12 text-stone-100 transition-transform duration-150 hover:bg-[#2a2521] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
              >
                {sfxMuted ? <VolumeX className="w-5 h-5 text-stone-400" /> : <Volume2 className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={handleOpenHelp}
                aria-label="Abrir ajuda de comandos"
                title="Ajuda"
                className="pointer-events-auto flex h-11 items-center gap-1.5 rounded-xl bg-[#1b1816]/82 border border-white/12 px-3.5 text-sm font-semibold text-stone-100 transition-transform duration-150 hover:bg-[#2a2521] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap"
              >
                <HelpCircle className="w-4 h-4 text-amber-300 shrink-0" />
                <span>Ajuda</span>
              </button>
            </div>
          </div>

          {/* Center Title + Illustrated Medallion of Life */}
          <div className="flex flex-col items-center text-center animate-panel-enter my-auto py-2">
            <div className="relative mb-3.5 h-36 w-36 sm:h-44 sm:w-44 rounded-full p-1.5 bg-[#FFF9ED] shadow-[0_14px_38px_rgba(22,15,10,0.45)] ring-4 ring-amber-400/80">
              {!illustrationFailed ? (
                <img
                  src={lifeIllustrationUrl}
                  alt="Ilustração da coelha Life com alface e cenoura"
                  referrerPolicy="no-referrer"
                  onError={() => setIllustrationFailed(true)}
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center rounded-full bg-amber-100 font-display text-3xl font-extrabold text-amber-900">
                  Life
                </div>
              )}
            </div>

            <h1
              className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white text-balance"
              style={{ textShadow: '0 4px 20px rgba(20, 14, 10, 0.58)' }}
            >
              Life Runner
            </h1>
            {gameVersion === 'v1' && (
              <div
                className="mt-1 text-xs font-bold uppercase tracking-widest text-amber-300"
                style={{ textShadow: '0 2px 8px rgba(20, 14, 10, 0.7)' }}
              >
                Versão Original
              </div>
            )}
            <p
              className="mt-1.5 max-w-xs text-sm sm:text-base font-medium text-white/95"
              style={{ textShadow: '0 2px 10px rgba(20, 14, 10, 0.58)' }}
            >
              Ajude a Life na volta da escola pela floresta até casa
            </p>
          </div>

          {/* Bottom Play Dock */}
          <div className="mx-auto w-full max-w-sm animate-panel-enter">
            <div className="pointer-events-auto rounded-2xl bg-[#1b1816]/90 border border-white/12 p-5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3.5 mb-4">
                <div className="flex items-center gap-2 text-sm text-stone-300">
                  <Trophy className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  <span>
                    {gameVersion === 'v1' ? 'Recorde (Original)' : 'Maior Pontuação'}
                  </span>
                </div>
                <span className="font-display text-xl font-bold text-amber-300 tabular-nums">
                  {Math.max(hud.highScore, activeCloudEntry?.bestScore ?? 0).toLocaleString('pt-BR')}
                </span>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleStartOrRestart}
                  className="flex w-full min-h-[52px] items-center justify-center gap-2.5 rounded-xl bg-amber-500 px-6 py-3.5 font-display text-lg font-bold text-[#1b140d] shadow-lg transition-all duration-150 hover:bg-amber-400 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap"
                >
                  <Play className="w-5 h-5 fill-current" aria-hidden="true" />
                  <span>Jogar</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleOpenLeaderboard}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-white/8 border border-white/15 px-3 py-2.5 font-display text-xs sm:text-sm font-bold text-stone-100 transition-all duration-150 hover:bg-white/14 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap"
                  >
                    <Trophy className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                    <span>Ranking</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleVersion}
                    className={`flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 font-display text-xs sm:text-sm font-bold transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap ${
                      gameVersion === 'v1'
                        ? 'bg-white/12 border-amber-300/45 text-amber-200 hover:bg-white/18'
                        : 'bg-white/8 border-white/15 text-stone-200 hover:bg-white/14'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                    <span>{gameVersion === 'v2' ? 'Original' : 'Voltar V2'}</span>
                  </button>
                </div>
              </div>

              {authError && !leaderboardOpen && (
                <p className="mt-3 rounded-xl border border-rose-400/30 bg-rose-500/12 px-3 py-2 text-center text-xs text-rose-200">
                  {authError}
                </p>
              )}

              <p className="mt-3 text-center text-xs leading-relaxed text-stone-300">
                Deslize para mover, pular ou abaixar · Toque na tela para pular
              </p>
            </div>
          </div>
        </section>
      )}

      {/* GAME OVER SCREEN */}
      {hud.phase === 'gameover' && (
        <section className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 px-5">
          <div className="animate-panel-enter w-full max-w-sm rounded-2xl bg-[#1b1816]/94 border border-white/14 p-6 shadow-2xl">
            <div className="text-center">
              {(hud.isNewRecord || cloudSaveStatus === 'saved_new') && (
                <div className="mb-1.5 inline-flex items-center gap-1.5 font-display text-sm font-bold text-amber-300">
                  <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Novo Recorde!</span>
                </div>
              )}
              <h2 className="font-display text-3xl font-extrabold tracking-tight text-white">
                Fim de Corrida
              </h2>
              <p className="mt-1 text-xs font-medium text-stone-300">
                {gameVersion === 'v1' ? 'Versão Original · ' : ''}
                Bioma: {hud.biomeLabel} · {hud.veggiesCollected}{' '}
                {hud.veggiesCollected === 1 ? 'verdura' : 'verduras'}
              </p>
            </div>

            {/* Clean two-column score readout separated by a hairline */}
            <div className="my-4 grid grid-cols-2 divide-x divide-white/12 border-y border-white/12 py-4 text-center">
              <div className="px-2">
                <div className="text-xs font-medium text-stone-400">Pontuação</div>
                <div className="mt-1 font-display text-3xl font-extrabold text-white tabular-nums">
                  {hud.score.toLocaleString('pt-BR')}
                </div>
              </div>
              <div className="px-2">
                <div className="text-xs font-medium text-stone-400">
                  {gameVersion === 'v1' ? 'Recorde (Original)' : 'Recorde'}
                </div>
                <div className="mt-1 font-display text-3xl font-extrabold text-amber-300 tabular-nums">
                  {Math.max(hud.highScore, activeCloudEntry?.bestScore ?? 0).toLocaleString('pt-BR')}
                </div>
              </div>
            </div>

            {/* Cloud Ranking Sync Status / Google Sign-In CTA */}
            {authReady && (
              <div className="mb-4">
                {user ? (
                  <div className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-stone-200">
                    {cloudSaveStatus === 'saving' && (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300 shrink-0" />
                        <span>Salvando pontuação no ranking...</span>
                      </>
                    )}
                    {cloudSaveStatus === 'saved_new' && (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span className="font-semibold text-emerald-300">
                          {gameVersion === 'v1'
                            ? 'Novo recorde salvo no Ranking Original!'
                            : 'Novo recorde salvo no Ranking Global!'}
                        </span>
                      </>
                    )}
                    {cloudSaveStatus === 'kept_higher' && (
                      <>
                        <Trophy className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                        <span>
                          Seu melhor ({gameVersion === 'v1' ? 'Original' : 'V2'}):{' '}
                          <strong className="text-amber-300 tabular-nums">
                            {(activeCloudEntry?.bestScore ?? hud.highScore).toLocaleString('pt-BR')}{' '}
                            pts
                          </strong>
                        </span>
                      </>
                    )}
                    {cloudSaveStatus === 'error' && (
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-rose-200">Falha ao salvar no ranking.</span>
                        <button
                          type="button"
                          onClick={() => {
                            const runKey = `${user.uid}:${gameVersion}:${runCounterRef.current}:${hud.score}`;
                            void submitCurrentRunScore(user, gameVersion, hud, runKey);
                          }}
                          className="shrink-0 font-semibold text-amber-300 underline underline-offset-2"
                        >
                          Tentar de novo
                        </button>
                      </div>
                    )}
                    {cloudSaveStatus === 'idle' && (
                      <span className="text-stone-300">
                        Conectado como{' '}
                        <strong className="text-white">
                          {(user.displayName || 'Jogador').split(' ')[0]}
                        </strong>
                      </span>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={handleGoogleSignIn}
                    className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl bg-white px-4 py-2 font-display text-xs font-bold text-stone-900 shadow transition-colors hover:bg-stone-100 active:scale-[0.98] disabled:opacity-60"
                  >
                    {authBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin text-stone-700" aria-hidden="true" />
                    ) : (
                      <GoogleLogo className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      {authBusy ? 'Conectando...' : 'Entrar com Google para salvar no Ranking'}
                    </span>
                  </button>
                )}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleStartOrRestart}
                className="flex w-full min-h-[52px] items-center justify-center gap-2.5 rounded-xl bg-amber-500 px-6 py-3.5 font-display text-lg font-bold text-[#1b140d] shadow-lg transition-all duration-150 hover:bg-amber-400 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap"
              >
                <RotateCcw className="w-5 h-5" aria-hidden="true" />
                <span>Jogar Novamente</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleOpenLeaderboard}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-white/8 border border-white/12 px-3 py-2.5 font-display text-sm font-bold text-white transition-colors hover:bg-white/14 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap"
                >
                  <Trophy className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                  <span>Ranking</span>
                </button>

                <button
                  type="button"
                  onClick={handleReturnToMenu}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-white/8 border border-white/12 px-3 py-2.5 font-display text-sm font-bold text-white transition-colors hover:bg-white/14 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap"
                >
                  <Home className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                  <span>Início</span>
                </button>
              </div>

              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleOpenHelp}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/6 border border-white/10 px-4 py-2 text-xs font-semibold text-stone-200 transition-colors hover:bg-white/12 whitespace-nowrap"
                >
                  <HelpCircle className="w-4 h-4 text-amber-300" />
                  <span>Como Jogar</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleMusic}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/6 border border-white/10 px-4 py-2 text-xs font-semibold text-stone-200 transition-colors hover:bg-white/12 whitespace-nowrap"
                >
                  <Music className={`w-4 h-4 ${musicEnabled ? 'text-amber-300' : 'text-stone-400'}`} />
                  <span>{musicEnabled ? 'Música: On' : 'Música: Off'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* HELP MODAL POPUP (all allowed movements — strictly without the Easter Egg) */}
      {helpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-dialog-title"
          className="absolute inset-0 z-40 flex items-center justify-center bg-black/65 px-5"
          onClick={handleCloseHelp}
        >
          <div
            className="animate-panel-enter w-full max-w-sm rounded-2xl bg-[#1b1816] border border-white/14 p-5 sm:p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
              <div>
                <h2 id="help-dialog-title" className="font-display text-xl font-bold text-white">
                  Como Jogar
                </h2>
                <p className="text-xs text-stone-400 mt-0.5">
                  Movimentos permitidos no celular e no computador
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseHelp}
                aria-label="Fechar ajuda"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/8 text-stone-200 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5 text-sm">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/18 text-sky-300">
                  <ArrowLeftRight className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-white">Trocar de faixa</div>
                  <p className="text-xs text-stone-300 leading-relaxed mt-0.5">
                    Deslize para a esquerda ou direita na tela (ou use as teclas ← / → / A / D).
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/18 text-emerald-300">
                  <ArrowUp className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-white">Pular</div>
                  <p className="text-xs text-stone-300 leading-relaxed mt-0.5">
                    Deslize para cima ou dê um toque rápido na tela no chão (ou use ↑ / W / Espaço) para saltar troncos, buracos e pegar comidas flutuando no ar.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/18 text-amber-300">
                  <ArrowDown className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-white">Abaixar ou Cair Rápido</div>
                  <p className="text-xs text-stone-300 leading-relaxed mt-0.5">
                    Deslize para baixo (ou use ↓ / S) para passar por baixo de galhos e barreiras altas. Se fizer no ar, a Life desce mais rápido para o chão.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 border-t border-white/10 pt-3.5 text-xs text-stone-300 leading-relaxed">
              <span className="font-semibold text-amber-300">Comidas:</span> Alface (+5), Cenoura (+10) e Brócolis Dourado ou Morango (+25) voando no alto com feixe dourado.
            </div>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={handleCloseHelp}
                className="flex w-full min-h-[46px] items-center justify-center rounded-xl bg-amber-500 px-5 py-2.5 font-display text-base font-bold text-[#1b140d] transition-colors hover:bg-amber-400 active:scale-[0.98] whitespace-nowrap"
              >
                {hud.phase === 'playing' ? 'Continuar Corrida' : 'Entendi'}
              </button>

              {hud.phase === 'playing' && (
                <button
                  type="button"
                  onClick={handleReturnToMenu}
                  className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-white/8 border border-white/12 px-5 py-2.5 font-display text-sm font-bold text-white transition-colors hover:bg-white/14 active:scale-[0.98] whitespace-nowrap"
                >
                  <Home className="w-4 h-4 text-amber-300" aria-hidden="true" />
                  <span>Voltar à Tela Inicial</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {/* GLOBAL LEADERBOARD MODAL */}
      <LeaderboardModal
        open={leaderboardOpen}
        onClose={handleCloseLeaderboard}
        selectedVersion={rankingVersion}
        activeGameVersion={gameVersion}
        onSelectVersion={setRankingVersion}
        user={user}
        authReady={authReady}
        authBusy={authBusy}
        authError={authError}
        onSignIn={handleGoogleSignIn}
        onSignOut={signOutUser}
        entries={leaderboardByVersion[rankingVersion]}
        myEntry={myCloudByVersion[rankingVersion]}
        localHighScore={hud.highScore}
        loading={leaderboardLoading}
        savingLocal={savingLocalScore}
        loadError={leaderboardError}
        onRefresh={() => void loadLeaderboardData(rankingVersion)}
        onUploadLocalScore={() => void handleUploadLocalScore()}
      />
    </main>
  );
}
