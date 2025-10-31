'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import { TRACKS, type Track } from '../lib/tracks';
import {
  getOfflineTrack,
  isTrackOffline,
  loadOfflineTracks,
  removeOfflineTrack,
  saveOfflineTrack,
  type OfflineTrackPayload
} from '../lib/offlineStorage';

const GRID_BG = `radial-gradient(circle at center, rgba(94,252,255,0.18) 0, rgba(94,252,255,0) 70%),
  repeating-linear-gradient(0deg, transparent 0 32px, rgba(255,110,199,0.08) 32px 33px),
  repeating-linear-gradient(90deg, transparent 0 32px, rgba(185,103,255,0.08) 32px 33px)`;

type OfflineMap = Record<string, OfflineTrackPayload & { objectUrl: string }>;

type PlayerStatus = {
  currentTrackId: string | null;
  isPlaying: boolean;
  isBuffering: boolean;
  lastError?: string;
};

export default function HomePage() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [player, setPlayer] = useState<PlayerStatus>({ currentTrackId: TRACKS[0]?.id ?? null, isPlaying: false, isBuffering: false });
  const [offlineTracks, setOfflineTracks] = useState<OfflineMap>({});
  const [downloading, setDownloading] = useState<string | null>(null);
  const [online, setOnline] = useState<boolean>(typeof window === 'undefined' ? true : navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let revoked: string[] = [];
    loadOfflineTracks().then((entries) => {
      const map: OfflineMap = {};
      entries.forEach((entry) => {
        const objectUrl = URL.createObjectURL(entry.blob);
        revoked.push(objectUrl);
        map[entry.id] = { ...entry, objectUrl };
      });
      setOfflineTracks(map);
    });
    return () => {
      revoked.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const currentTrack = useMemo<Track | undefined>(() => TRACKS.find((track) => track.id === player.currentTrackId), [player.currentTrackId]);

  const currentSource = useMemo(() => {
    if (!currentTrack) return null;
    if (offlineTracks[currentTrack.id]) {
      return {
        src: offlineTracks[currentTrack.id].objectUrl,
        offline: true
      };
    }
    return {
      src: currentTrack.src,
      offline: false
    };
  }, [currentTrack, offlineTracks]);

  useEffect(() => {
    if (!audioRef.current || !currentSource?.src) return;
    const audio = audioRef.current;
    const handleCanPlay = () => setPlayer((prev) => ({ ...prev, isBuffering: false }));
    const handlePlay = () => setPlayer((prev) => ({ ...prev, isPlaying: true, lastError: undefined }));
    const handlePause = () => setPlayer((prev) => ({ ...prev, isPlaying: false }));
    const handleError = () => setPlayer((prev) => ({ ...prev, lastError: 'Playback failed. Try reloading or downloading for offline.', isPlaying: false, isBuffering: false }));
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('error', handleError);
    return () => {
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('error', handleError);
    };
  }, [currentSource?.src]);

  useEffect(() => {
    if (!audioRef.current || !currentSource?.src) return;
    const audio = audioRef.current;
    const previousTime = audio.currentTime;
    const previousPaused = audio.paused;
    audio.src = currentSource.src;
    audio.load();
    if (!previousPaused || player.isPlaying) {
      const playPromise = audio.play();
      if (playPromise) {
        setPlayer((prev) => ({ ...prev, isBuffering: true }));
        playPromise.catch(() => setPlayer((prev) => ({ ...prev, isPlaying: false, isBuffering: false })));
      }
    } else {
      audio.currentTime = previousTime;
    }
  }, [currentSource?.src, player.isPlaying]);

  const setTrack = useCallback((trackId: string) => {
    setPlayer((prev) => ({ ...prev, currentTrackId: trackId, isBuffering: true }));
  }, []);

  const togglePlayback = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      setPlayer((prev) => ({ ...prev, isBuffering: true }));
      audio.play().catch(() => setPlayer((prev) => ({ ...prev, isPlaying: false, isBuffering: false })));
    } else {
      audio.pause();
    }
  }, []);

  const handleDownload = useCallback(async (track: Track) => {
    try {
      setDownloading(track.id);
      const alreadyOffline = await isTrackOffline(track.id);
      if (alreadyOffline) {
        setDownloading(null);
        return;
      }
      const response = await fetch(track.src);
      if (!response.ok) throw new Error('Failed to fetch audio');
      const arrayBuffer = await response.arrayBuffer();
      await saveOfflineTrack(
        {
          id: track.id,
          title: track.title,
          artist: track.artist,
          cover: track.cover,
          color: track.color,
          mimeType: track.mimeType,
          savedAt: Date.now()
        },
        arrayBuffer
      );
      const payload = await getOfflineTrack(track.id);
      if (payload) {
        const objectUrl = URL.createObjectURL(payload.blob);
        setOfflineTracks((prev) => ({
          ...prev,
          [track.id]: {
            ...payload,
            objectUrl
          }
        }));
      }
    } catch (error) {
      console.error(error);
    } finally {
      setDownloading(null);
    }
  }, []);

  const handleRemoveOffline = useCallback(async (trackId: string) => {
    await removeOfflineTrack(trackId);
    setOfflineTracks((prev) => {
      const next = { ...prev };
      const existing = next[trackId];
      if (existing) {
        URL.revokeObjectURL(existing.objectUrl);
      }
      delete next[trackId];
      return next;
    });
  }, []);

  const nextTrack = useCallback(() => {
    if (!currentTrack) return;
    const index = TRACKS.findIndex((t) => t.id === currentTrack.id);
    const next = TRACKS[(index + 1) % TRACKS.length];
    setTrack(next.id);
  }, [currentTrack, setTrack]);

  const prevTrack = useCallback(() => {
    if (!currentTrack) return;
    const index = TRACKS.findIndex((t) => t.id === currentTrack.id);
    const next = TRACKS[(index - 1 + TRACKS.length) % TRACKS.length];
    setTrack(next.id);
  }, [currentTrack, setTrack]);

  return (
    <main>
      <div className="hero-card">
        <div className="hero-overlay">
          <div>
            <span className="badge">Retro Streaming Studio</span>
            <h1>Neon Vault</h1>
            <p>
              Glide through curated synthwave, chiptune, and vaporwave transmissions. Download tracks for offline midnight
              drives and keep the neon pulse alive even without network.
            </p>
            <div className="status-strip">
              <span className={classNames('status-dot', online ? 'online' : 'offline')} />
              <span>{online ? 'Online' : 'Offline mode'}</span>
              {currentSource?.offline && <span className="status-pill">Offline Playback</span>}
            </div>
          </div>
          <div className="player-shell" style={{ backgroundImage: GRID_BG }}>
            <div className="player-info">
              <span className="player-label">Now Playing</span>
              <h2>{currentTrack?.title ?? 'Select a track'}</h2>
              <p>{currentTrack?.artist}</p>
            </div>
            <div className="player-controls">
              <button onClick={prevTrack} aria-label="Previous"
                className="control-button">⏮</button>
              <button onClick={togglePlayback} aria-label="Play/Pause"
                className={classNames('control-button', 'primary')}>
                {player.isPlaying ? '⏸' : player.isBuffering ? '... ' : '▶️'}
              </button>
              <button onClick={nextTrack} aria-label="Next"
                className="control-button">⏭</button>
            </div>
            <audio ref={audioRef} preload="auto" />
            {player.lastError && <p className="player-error">{player.lastError}</p>}
          </div>
        </div>
      </div>

      <section className="section">
        <header className="section-header">
          <h3>Streaming Library</h3>
          <p>Tap into our neon crates. Download to vault tracks for offline listening.</p>
        </header>
        <div className="grid">
          {TRACKS.map((track) => {
            const active = track.id === currentTrack?.id;
            const offline = Boolean(offlineTracks[track.id]);
            return (
              <article key={track.id} className={classNames('track-card', { active })} style={{ '--accent-color': track.color } as React.CSSProperties}>
                <div className="cover" style={{ backgroundImage: `url(${track.cover})` }} />
                <div className="track-meta">
                  <div>
                    <h4>{track.title}</h4>
                    <span className="artist">{track.artist}</span>
                  </div>
                  <p className="description">{track.description}</p>
                  <div className="chip-strip">
                    <span className="chip">BPM {track.bpm}</span>
                    <span className="chip">{track.mood}</span>
                    {offline && <span className="chip neon">Offline</span>}
                  </div>
                </div>
                <div className="actions">
                  <button className="neon-button" onClick={() => setTrack(track.id)}>
                    {active ? 'Listening' : 'Play'}
                  </button>
                  <button
                    className="neon-button ghost"
                    onClick={() => (offline ? handleRemoveOffline(track.id) : handleDownload(track))}
                    disabled={downloading === track.id}
                  >
                    {downloading === track.id ? 'Caching…' : offline ? 'Remove Offline' : 'Save Offline'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="section">
        <header className="section-header">
          <h3>Offline Vault</h3>
          <p>Stored locally on your device. Access anytime, anywhere.</p>
        </header>
        {Object.keys(offlineTracks).length === 0 ? (
          <div className="empty-state">
            <span role="img" aria-label="cassette">📼</span>
            <p>No offline tracks cached yet. Download a track to add it to your vault.</p>
          </div>
        ) : (
          <div className="vault-grid">
            {Object.values(offlineTracks)
              .sort((a, b) => b.savedAt - a.savedAt)
              .map((entry) => (
                <div key={entry.id} className="vault-card" style={{ '--accent-color': entry.color } as React.CSSProperties}>
                  <div className="vault-art" style={{ backgroundImage: `url(${entry.cover})` }} />
                  <div>
                    <h4>{entry.title}</h4>
                    <span className="artist">{entry.artist}</span>
                    <p>Cached • {new Date(entry.savedAt).toLocaleString()}</p>
                  </div>
                  <button className="chip neon" onClick={() => setTrack(entry.id)}>
                    Play Offline
                  </button>
                </div>
              ))}
          </div>
        )}
      </section>

      <section className="section retro-footer">
        <h3>Why Neon Vault?</h3>
        <div className="footer-grid">
          <div>
            <h4>Analog Warmth</h4>
            <p>Hand-curated synth textures captured in high-fidelity WAV for lush cassette vibes.</p>
          </div>
          <div>
            <h4>Offline First</h4>
            <p>PWA support, persistent caching, and IndexedDB keep your grooves running during dead zones.</p>
          </div>
          <div>
            <h4>Open Source</h4>
            <p>Hack the deck, add new playlists, or wire it up to your own retro-futuristic back-end.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
