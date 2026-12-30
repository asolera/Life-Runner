import React, { useState } from 'react';
import {
  Crown,
  Loader2,
  LogOut,
  Medal,
  RefreshCw,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { BiomeId } from '../game/types';
import type { GameVersion, LeaderboardEntry } from '../services/leaderboard';

const BIOME_LABELS: Record<BiomeId, string> = {
  school: 'Escola',
  forest: 'Floresta',
  home: 'Casa',
};

export function GoogleLogo({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l3.99-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0 7.31 0 3.25 2.69 1.28 6.62l3.99 3.1C6.22 6.88 8.87 4.77 12 4.77z"
      />
    </svg>
  );
}

function PlayerAvatar({
  photoURL,
  displayName,
  sizeClass = 'h-9 w-9',
}: {
  photoURL: string;
  displayName: string;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const initial = (displayName.trim()[0] || 'J').toUpperCase();

  if (photoURL && !failed) {
    return (
      <img
        src={photoURL}
        alt={displayName}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} shrink-0 rounded-full object-cover ring-1 ring-white/15`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-amber-500/20 font-display text-sm font-bold text-amber-200 ring-1 ring-amber-400/35`}
    >
      {initial}
    </div>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <div
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-400/20 text-amber-300"
        aria-label="1º lugar"
      >
        <Crown className="h-4 w-4" aria-hidden="true" />
      </div>
    );
  }
  if (rank === 2) {
    return (
      <div
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-stone-300/18 text-stone-200"
        aria-label="2º lugar"
      >
        <Medal className="h-4 w-4" aria-hidden="true" />
      </div>
    );
  }
  if (rank === 3) {
    return (
      <div
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-400/18 text-orange-300"
        aria-label="3º lugar"
      >
        <Medal className="h-4 w-4" aria-hidden="true" />
      </div>
    );
  }
  return (
    <div className="flex h-7 w-7 shrink-0 items-center justify-center font-display text-xs font-bold text-stone-400 tabular-nums">
      #{rank}
    </div>
  );
}

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  selectedVersion: GameVersion;
  activeGameVersion: GameVersion;
  onSelectVersion: (version: GameVersion) => void;
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  entries: LeaderboardEntry[];
  myEntry: LeaderboardEntry | null;
  localHighScore: number;
  loading: boolean;
  savingLocal: boolean;
  loadError: string | null;
  onRefresh: () => void;
  onUploadLocalScore: () => void;
}

export function LeaderboardModal({
  open,
  onClose,
  selectedVersion,
  activeGameVersion,
  onSelectVersion,
  user,
  authReady,
  authBusy,
  authError,
  onSignIn,
  onSignOut,
  entries,
  myEntry,
  localHighScore,
  loading,
  savingLocal,
  loadError,
  onRefresh,
  onUploadLocalScore,
}: LeaderboardModalProps) {
  if (!open) return null;

  const isViewingActiveVersion = selectedVersion === activeGameVersion;
  const canUploadLocal =
    Boolean(user) &&
    isViewingActiveVersion &&
    localHighScore > 0 &&
    localHighScore > (myEntry?.bestScore ?? 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-dialog-title"
      className="absolute inset-0 z-40 flex items-center justify-center bg-black/68 px-4 py-5"
      onClick={onClose}
    >
      <div
        className="animate-panel-enter flex max-h-[86dvh] w-full max-w-md flex-col rounded-2xl border border-white/14 bg-[#1b1816] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-white/10 px-5 pt-4 pb-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/18 text-amber-300">
                <Trophy className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="leaderboard-dialog-title"
                  className="font-display text-xl font-bold leading-tight text-white"
                >
                  Ranking Global
                </h2>
                <p className="text-xs text-stone-400">
                  {selectedVersion === 'v1'
                    ? 'Ranking próprio da Versão Original'
                    : 'Ranking oficial do Life Runner V2'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar ranking"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/8 text-stone-200 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Dedicated Tabs for V2 vs Versão Original */}
          <div
            role="tablist"
            aria-label="Versão do ranking"
            className="mt-3.5 grid grid-cols-2 gap-1.5 rounded-xl bg-white/6 p-1 border border-white/8"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedVersion === 'v2'}
              onClick={() => onSelectVersion('v2')}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 font-display text-xs font-bold transition-colors ${
                selectedVersion === 'v2'
                  ? 'bg-amber-500 text-[#1b140d] shadow'
                  : 'text-stone-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              Life Runner V2
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedVersion === 'v1'}
              onClick={() => onSelectVersion('v1')}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 font-display text-xs font-bold transition-colors ${
                selectedVersion === 'v1'
                  ? 'bg-amber-500 text-[#1b140d] shadow'
                  : 'text-stone-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              Versão Original
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {!authReady ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-stone-300">
              <Loader2 className="h-6 w-6 animate-spin text-amber-300" aria-hidden="true" />
              <p className="mt-2.5 text-sm">Verificando conta...</p>
            </div>
          ) : !user ? (
            <div className="py-5 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/14 text-amber-300 ring-1 ring-amber-400/25">
                <Trophy className="h-7 w-7" aria-hidden="true" />
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-white">
                Entre para competir no Ranking
              </h3>
              <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-stone-300">
                Use sua conta Google para visualizar os rankings da V2 e da Versão Original e salvar seus recordes na nuvem.
              </p>

              {authError && (
                <p className="mt-3 rounded-xl border border-rose-400/30 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
                  {authError}
                </p>
              )}

              <button
                type="button"
                disabled={authBusy}
                onClick={onSignIn}
                className="mt-5 flex w-full min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-white px-5 py-3 font-display text-sm font-bold text-stone-900 shadow-lg transition-all duration-150 hover:bg-stone-100 active:scale-[0.98] disabled:opacity-60"
              >
                {authBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin text-stone-700" aria-hidden="true" />
                ) : (
                  <GoogleLogo className="h-4 w-4 shrink-0" />
                )}
                <span>{authBusy ? 'Conectando...' : 'Entrar com Google'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Signed-in Player Bar */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <PlayerAvatar
                    photoURL={user.photoURL ?? ''}
                    displayName={user.displayName ?? 'Jogador'}
                    sizeClass="h-9 w-9"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white">
                      {user.displayName || 'Jogador'}
                    </div>
                    <div className="text-xs text-stone-400 tabular-nums">
                      Recorde ({selectedVersion === 'v1' ? 'Original' : 'V2'}):{' '}
                      <span className="font-semibold text-amber-300">
                        {(myEntry?.bestScore ?? 0).toLocaleString('pt-BR')} pts
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onRefresh}
                    aria-label="Atualizar ranking"
                    title="Atualizar"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/6 text-stone-200 transition-colors hover:bg-white/12 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${loading ? 'animate-spin text-amber-300' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={onSignOut}
                    aria-label="Sair da conta Google"
                    title="Sair"
                    className="flex h-9 items-center gap-1 rounded-lg border border-white/10 bg-white/6 px-2.5 text-xs font-semibold text-stone-300 transition-colors hover:bg-white/12 hover:text-white disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sair</span>
                  </button>
                </div>
              </div>

              {/* Optional 1-click upload for pre-login local high score (matching version only) */}
              {canUploadLocal && (
                <button
                  type="button"
                  disabled={savingLocal}
                  onClick={onUploadLocalScore}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3.5 py-2.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/20 disabled:opacity-60"
                >
                  {savingLocal ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {savingLocal
                      ? 'Enviando recorde...'
                      : `Enviar seu recorde local (${localHighScore.toLocaleString('pt-BR')} pts) ao ranking`}
                  </span>
                </button>
              )}

              {loadError && (
                <div className="rounded-xl border border-rose-400/30 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-200">
                  {loadError}
                </div>
              )}

              {/* Leaderboard List */}
              {loading && entries.length === 0 ? (
                <div className="space-y-2 py-2">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="h-14 animate-pulse rounded-xl border border-white/8 bg-white/5"
                    />
                  ))}
                </div>
              ) : entries.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-white/4 px-4 py-8 text-center">
                  <p className="font-display text-base font-bold text-white">
                    Ranking ainda vazio
                  </p>
                  <p className="mt-1 text-xs text-stone-400">
                    {selectedVersion === 'v1'
                      ? 'Jogue na Versão Original para registrar a primeira pontuação deste ranking!'
                      : 'Faça sua primeira corrida na V2 para inaugurar este ranking!'}
                  </p>
                </div>
              ) : (
                <ol className="divide-y divide-white/8 rounded-xl border border-white/10 bg-white/[0.03]">
                  {entries.map((entry, idx) => {
                    const rank = idx + 1;
                    const isMe = entry.userId === user.uid;
                    return (
                      <li
                        key={entry.userId}
                        className={`flex items-center justify-between gap-3 px-3 py-2.5 ${
                          isMe ? 'bg-amber-500/12' : ''
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <RankBadge rank={rank} />
                          <PlayerAvatar
                            photoURL={entry.photoURL}
                            displayName={entry.displayName}
                            sizeClass="h-8 w-8"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`truncate text-sm font-semibold ${
                                  isMe ? 'text-amber-200' : 'text-white'
                                }`}
                              >
                                {entry.displayName}
                              </span>
                              {isMe && (
                                <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                                  Você
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-stone-400">
                              {BIOME_LABELS[entry.biome]} · {entry.veggiesCollected}{' '}
                              {entry.veggiesCollected === 1 ? 'verdura' : 'verduras'}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <div className="font-display text-base font-extrabold text-amber-300 tabular-nums">
                            {entry.bestScore.toLocaleString('pt-BR')}
                          </div>
                          <div className="text-[10px] font-medium text-stone-400">pts</div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-white/10 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="flex w-full min-h-[44px] items-center justify-center rounded-xl bg-amber-500 px-5 py-2.5 font-display text-sm font-bold text-[#1b140d] transition-colors hover:bg-amber-400 active:scale-[0.98]"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
