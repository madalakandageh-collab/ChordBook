import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChordbookAudioEngine } from './audio/AudioEngine';
import {
  loadSynthBackingSettings,
  saveSynthBackingSettings,
  ToneSynthBackingEngine,
} from './audio/synthEngine';
import { BarEditorModal, type BarEditorMode } from './components/BarEditorModal';
import { ChordSheetScreen } from './components/ChordSheetScreen';
import { ExportAudioModal } from './components/ExportAudioModal';
import { LiveModeScreen } from './components/LiveModeScreen';
import { LocalWifiScreen } from './components/LocalWifiScreen';
import { MetronomeModal } from './components/MetronomeModal';
import { NavDrawer } from './components/NavDrawer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PersistentPlayBar } from './components/PersistentPlayBar';
import { PracticePlayerScreen, PracticeSelectScreen } from './components/PracticeScreens';
import { ProUpgradeModal } from './components/ProUpgradeModal';
import {
  DEFAULT_SECTION_ARP,
  DEFAULT_SECTION_DRUMS,
  DEFAULT_SECTION_MULTI_PAD,
  DEFAULT_SECTION_SYNTH,
} from './audio/synthEngine';
import {
  SectionLayerModal,
  type SectionLayerType,
  type SectionPreviewOptions,
} from './components/SectionMultiPadModal';
import {
  SheetsHomeScreen,
  type ImportedJsonPayload,
  type ImportMergeSummary,
} from './components/SheetsHomeScreen';
import { SimpleMemberView } from './components/SimpleMemberView';
import { TopBar } from './components/TopBar';
import { INITIAL_SETLISTS, INITIAL_SONGS } from './data/initialSongs';
import { useMediaSession } from './hooks/useMediaSession';
import { useRoomSync } from './hooks/useRoomSync';
import { useWakeLock } from './hooks/useWakeLock';
import {
  FREE_SONG_LIMIT,
  initializeBillingStore,
  loadIsProFromStorage,
  saveIsProToStorage,
} from './utils/capacitorBridge';
import type {
  Bar,
  FxTypeId,
  LastBarCuePassRule,
  LyricSection,
  MetronomeSettings,
  RoomSyncState,
  ScreenName,
  SectionArpConfig,
  SectionDrumsConfig,
  SectionFxConfig,
  SectionMultiPadConfig,
  SectionSynthConfig,
  Setlist,
  Song,
  SynthBackingSettings,
  TimeSignature,
} from './types';
import {
  buildSongTimeline,
  createEmptyBar,
  getGlobalDisplayBarNumber,
  normalizeSong,
  normalizeSongsList,
  sanitizeSetlistForLightweightJson,
  sanitizeSongForLightweightJson,
  transposeSongToKey,
} from './utils/chords';
import {
  exportCustomVoiceCuesAsBase64,
  importCustomVoiceCuesFromBase64,
} from './utils/voiceCues';
import {
  LEADER_THEME_KEY,
  applyDocumentTheme,
  loadThemePreference,
  saveThemePreference,
  type ThemeMode,
} from './utils/theme';

const STORAGE_KEYS = {
  songs: 'chordbook_songs_v1',
  setlists: 'chordbook_setlists_v1',
  settings: 'chordbook_metronome_v1',
  roomId: 'chordbook_room_id_v1',
  activeSongId: 'chordbook_active_song_id_v1',
};

const LIBRARY_SEED_VERSION_KEY = 'chordbook_library_seed_version';
const CURRENT_LIBRARY_SEED_VERSION = 'happy_birthday_4_4_v3';

function syncInitialLibraryStorage(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const seededVersion = localStorage.getItem(LIBRARY_SEED_VERSION_KEY);
    if (seededVersion !== CURRENT_LIBRARY_SEED_VERSION) {
      localStorage.removeItem(STORAGE_KEYS.songs);
      localStorage.removeItem(STORAGE_KEYS.setlists);
      localStorage.removeItem(STORAGE_KEYS.activeSongId);
      localStorage.setItem(STORAGE_KEYS.songs, JSON.stringify(INITIAL_SONGS));
      localStorage.setItem(STORAGE_KEYS.setlists, JSON.stringify(INITIAL_SETLISTS));
      localStorage.setItem(
        STORAGE_KEYS.activeSongId,
        JSON.stringify(INITIAL_SONGS[0]?.id ?? '')
      );
      localStorage.setItem(LIBRARY_SEED_VERSION_KEY, CURRENT_LIBRARY_SEED_VERSION);
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

const DEFAULT_SETTINGS: MetronomeSettings = {
  clickVolume: 70,
  clickBalance: 'Center',
  voiceVolume: 100,
  voiceBalance: 'Center',
  chordVolume: 70,
  chordAudioEnabled: true,
  countInBar: false,
  subdivision: 'Quarter',
};

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const urlMode = urlParams.get('mode');
  const urlRoom = urlParams.get('room');
  const isDedicatedMemberUrl = urlMode === 'member';

  const didResetLibrary = useMemo(() => {
    if (isDedicatedMemberUrl) return false;
    return syncInitialLibraryStorage();
  }, [isDedicatedMemberUrl]);

  const [songs, setSongs] = useState<Song[]>(() =>
    didResetLibrary
      ? normalizeSongsList(INITIAL_SONGS, INITIAL_SONGS)
      : normalizeSongsList(
          loadFromStorage<unknown>(STORAGE_KEYS.songs, INITIAL_SONGS),
          INITIAL_SONGS
        )
  );
  const songsRef = useRef<Song[]>(songs);
  songsRef.current = songs;

  const [setlists, setSetlists] = useState<Setlist[]>(() => {
    if (didResetLibrary) return INITIAL_SETLISTS;
    const loaded = loadFromStorage<unknown>(STORAGE_KEYS.setlists, INITIAL_SETLISTS);
    return Array.isArray(loaded) ? (loaded as Setlist[]) : INITIAL_SETLISTS;
  });
  const [settings, setSettings] = useState<MetronomeSettings>(() =>
    loadFromStorage<MetronomeSettings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS)
  );
  const [synthSettings, setSynthSettings] = useState<SynthBackingSettings>(() =>
    loadSynthBackingSettings()
  );
  const [roomId, setRoomId] = useState<string>(() =>
    (urlRoom || loadFromStorage<string>(STORAGE_KEYS.roomId, '4829')).toUpperCase()
  );
  const [activeSongId, setActiveSongId] = useState<string>(() =>
    didResetLibrary
      ? (INITIAL_SONGS[0]?.id ?? '')
      : loadFromStorage<string>(STORAGE_KEYS.activeSongId, INITIAL_SONGS[0]?.id ?? '')
  );
  const [isPro, setIsPro] = useState<boolean>(() => loadIsProFromStorage());
  const [showProModal, setShowProModal] = useState(false);
  const [proModalReason, setProModalReason] = useState<string | null>(null);

  const openProUpgradeModal = useCallback((reason?: string) => {
    setProModalReason(reason || null);
    setShowProModal(true);
  }, []);

  useEffect(() => {
    saveIsProToStorage(true);
    void initializeBillingStore(() => {
      setIsPro(true);
      saveIsProToStorage(true);
    });
  }, []);

  const [screen, setScreen] = useState<ScreenName>(
    isDedicatedMemberUrl ? 'member' : 'sheets'
  );
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [leaderTheme, setLeaderTheme] = useState<ThemeMode>(() =>
    loadThemePreference(LEADER_THEME_KEY)
  );

  // Playback & Practice state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isCountIn, setIsCountIn] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [currentBeat, setCurrentBeat] = useState(1);
  const [speed, setSpeed] = useState<50 | 75 | 100>(100);
  const [loopSectionId, setLoopSectionId] = useState<string | null>(null);
  const [sectionTransposes, setSectionTransposes] = useState<Record<string, number>>({});
  const [playStartedAtServerTime, setPlayStartedAtServerTime] = useState<number | null>(null);
  const [playStartBarIndex, setPlayStartBarIndex] = useState(0);

  // Modals
  const [editingBarTarget, setEditingBarTarget] = useState<{
    sectionId: string;
    barId: string;
  } | null>(null);
  const [barEditorMode, setBarEditorMode] = useState<BarEditorMode>(() => {
    try {
      const saved = localStorage.getItem('chordbook_bar_editor_mode_v1');
      return saved === 'cues' ? 'cues' : 'chords';
    } catch {
      return 'chords';
    }
  });
  const handleChangeBarEditorMode = useCallback((next: BarEditorMode) => {
    setBarEditorMode(next);
    try {
      localStorage.setItem('chordbook_bar_editor_mode_v1', next);
    } catch {
      // Ignore storage quota errors
    }
  }, []);
  const [showMetronomeModal, setShowMetronomeModal] = useState(false);
  const [showExportAudioModal, setShowExportAudioModal] = useState(false);
  const [cueLibraryVersion, setCueLibraryVersion] = useState(0);
  const [sectionLayerModal, setSectionLayerModal] = useState<{
    sectionId: string;
    layer: SectionLayerType;
  } | null>(null);

  // Member synced state (used when role === 'member' or Preview Member App)
  const [remoteMemberState, setRemoteMemberState] = useState<RoomSyncState | null>(null);

  const activeSong: Song | null = useMemo(
    () => songs.find((s) => s.id === activeSongId) || songs[0] || null,
    [songs, activeSongId]
  );

  const timeline = useMemo(
    () => (activeSong ? buildSongTimeline(activeSong, sectionTransposes, loopSectionId) : []),
    [activeSong, sectionTransposes, loopSectionId]
  );

  const currentStep = timeline[Math.max(0, Math.min(activeStepIndex, Math.max(0, timeline.length - 1)))];

  // Configure Member PWA Manifest ("Chordbook Stage") if booted in ?mode=member
  useEffect(() => {
    if (!isDedicatedMemberUrl) return;
    document.title = 'Chordbook Stage';
    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.setAttribute('content', 'Chordbook Stage');
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', '#121212');
    const manifestLink = document.querySelector('link[rel="manifest"]');
    if (manifestLink) {
      manifestLink.setAttribute(
        'href',
        `/manifest-member.webmanifest?room=${encodeURIComponent(roomId)}`
      );
    }
  }, [isDedicatedMemberUrl, roomId]);

  // Persist to localStorage (Offline-first)
  useEffect(() => {
    if (isDedicatedMemberUrl) return;
    try {
      localStorage.setItem(STORAGE_KEYS.songs, JSON.stringify(songs));
    } catch {
      // Storage quota full
    }
  }, [songs, isDedicatedMemberUrl]);

  useEffect(() => {
    if (isDedicatedMemberUrl) return;
    try {
      localStorage.setItem(STORAGE_KEYS.setlists, JSON.stringify(setlists));
    } catch {
      // Ignore
    }
  }, [setlists, isDedicatedMemberUrl]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore
    }
  }, [settings]);

  useEffect(() => {
    saveSynthBackingSettings(synthSettings);
  }, [synthSettings]);

  useEffect(() => {
    if (isDedicatedMemberUrl) return;
    try {
      localStorage.setItem(STORAGE_KEYS.roomId, JSON.stringify(roomId));
      localStorage.setItem(STORAGE_KEYS.activeSongId, JSON.stringify(activeSongId));
    } catch {
      // Ignore
    }
  }, [roomId, activeSongId, isDedicatedMemberUrl]);

  // Real-time Sync Engine
  const isMemberRole = isDedicatedMemberUrl || screen === 'member';

  // Persist & apply Band Leader theme whenever Leader UI is active
  useEffect(() => {
    if (isMemberRole) return;
    saveThemePreference(LEADER_THEME_KEY, leaderTheme);
    applyDocumentTheme(leaderTheme);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', '#6E7BF2');
    }
  }, [leaderTheme, isMemberRole]);
  const {
    status: syncStatus,
    presence,
    rttMs,
    clockOffsetMs,
    sendState,
  } = useRoomSync({
    roomId,
    role: isMemberRole ? 'member' : 'leader',
    onRemoteState: useCallback((state: RoomSyncState) => {
      setRemoteMemberState(
        state.song ? { ...state, song: normalizeSong(state.song) } : state
      );
    }, []),
  });

  // Broadcast Leader state whenever song/playback/transpose changes
  useEffect(() => {
    if (isMemberRole || !activeSong) return;
    const leaderSyncState: RoomSyncState = {
      roomId,
      song: activeSong,
      transpose: activeSong.transpose || 0,
      sectionTransposes,
      isPlaying,
      activeBarIndex: activeStepIndex,
      activeSectionId: currentStep?.sectionId || activeSong.sections?.[0]?.id || null,
      speed,
      tempoOverride: null,
      playStartedAtServerTime,
      playStartBarIndex,
      loopSectionId,
      updatedAt: Date.now(),
    };
    sendState(leaderSyncState);
  }, [
    isMemberRole,
    roomId,
    activeSong,
    sectionTransposes,
    isPlaying,
    activeStepIndex,
    currentStep?.sectionId,
    speed,
    playStartedAtServerTime,
    playStartBarIndex,
    loopSectionId,
    sendState,
  ]);

  // Web Audio & Tone Synth Engines
  const audioEngineRef = useRef<ChordbookAudioEngine | null>(null);
  const synthEngineRef = useRef<ToneSynthBackingEngine | null>(null);

  if (!synthEngineRef.current) {
    synthEngineRef.current = new ToneSynthBackingEngine(synthSettings);
  }

  if (!audioEngineRef.current) {
    audioEngineRef.current = new ChordbookAudioEngine(settings, {
      onBarChange: (stepIndex, _displayBarNumber, _sectionId, beat, countIn) => {
        setActiveStepIndex(stepIndex);
        setCurrentBeat(beat);
        setIsCountIn(countIn);
      },
      onBeat: (beat, _totalBeats, countIn) => {
        setCurrentBeat(beat);
        setIsCountIn(countIn);
      },
      onStop: () => {
        synthEngineRef.current?.onPlaybackStop();
        setIsPlaying(false);
        setIsCountIn(false);
        setActiveStepIndex(0);
        setCurrentBeat(1);
        setPlayStartBarIndex(0);
        setPlayStartedAtServerTime(null);
      },
      onPlaybackStart: (rawCtx, seedChord) => {
        return synthEngineRef.current?.onPlaybackStart(rawCtx, seedChord);
      },
      onChordSchedule: (ev) => {
        void synthEngineRef.current?.scheduleChord(ev);
      },
      onBeatSchedule: (ev) => {
        void synthEngineRef.current?.scheduleBeatFx(ev);
      },
    });
  }

  useEffect(() => {
    audioEngineRef.current?.updateSettings(settings);
  }, [settings]);

  useEffect(() => {
    synthEngineRef.current?.updateSettings(synthSettings);
  }, [synthSettings]);

  useEffect(() => {
    audioEngineRef.current?.updateLiveParams({
      speedPercent: speed,
      globalTranspose: activeSong?.transpose || 0,
      timeline,
      loopEnabled: screen === 'practice-player' || loopSectionId !== null,
      suppressBasicChord: synthSettings.masterEnabled,
    });
  }, [speed, activeSong?.transpose, timeline, screen, loopSectionId, synthSettings.masterEnabled]);

  useEffect(() => {
    return () => {
      synthEngineRef.current?.destroy();
      audioEngineRef.current?.destroy();
    };
  }, []);

  const startPlaybackFromIndex = useCallback(
    (startIndex: number, skipCountIn = false) => {
      if (!timeline.length || !activeSong) return;
      const safeStart = Math.max(0, Math.min(startIndex, timeline.length - 1));
      setActiveStepIndex(safeStart);
      setCurrentBeat(1);
      setPlayStartBarIndex(safeStart);
      setPlayStartedAtServerTime(Date.now() + clockOffsetMs);
      setIsPlaying(true);
      void audioEngineRef.current?.start({
        timeline,
        startIndex: safeStart,
        speedPercent: speed,
        globalTranspose: activeSong.transpose || 0,
        tempoOverride: null,
        loopEnabled: screen === 'practice-player' || loopSectionId !== null,
        skipCountIn,
      });
    },
    [timeline, clockOffsetMs, speed, activeSong, screen, loopSectionId]
  );

  const stopPlayback = useCallback(() => {
    synthEngineRef.current?.onPlaybackStop();
    audioEngineRef.current?.stop(false);
    setIsPlaying(false);
    setIsCountIn(false);
    setActiveStepIndex(0);
    setCurrentBeat(1);
    setPlayStartBarIndex(0);
    setPlayStartedAtServerTime(null);
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      stopPlayback();
    } else {
      startPlaybackFromIndex(0);
    }
  }, [isPlaying, stopPlayback, startPlaybackFromIndex]);

  const handleStepSongTrack = useCallback(
    (direction: 1 | -1) => {
      const list = songsRef.current;
      if (!list.length) return;
      const currentIdx = activeSong ? list.findIndex((s) => s.id === activeSong.id) : 0;
      const safeCurrent = currentIdx >= 0 ? currentIdx : 0;
      const nextIdx = (safeCurrent + direction + list.length) % list.length;
      const target = list[nextIdx];
      if (!target) return;
      stopPlayback();
      setActiveSongId(target.id);
      setActiveStepIndex(0);
      setLoopSectionId(null);
      setSectionTransposes({});
      setHasUnsavedChanges(false);
    },
    [activeSong, stopPlayback]
  );

  // Keep Screen Wake Lock active while playing (manual hardware screen lock still keeps audio playing)
  useWakeLock(isPlaying && !isMemberRole);

  // Lock-screen & media notification controls via Media Session API
  useMediaSession({
    isPlaying: isPlaying && !isMemberRole,
    song: !isMemberRole ? activeSong : null,
    onPlay: useCallback(() => {
      if (!isPlaying) startPlaybackFromIndex(0);
    }, [isPlaying, startPlaybackFromIndex]),
    onPause: stopPlayback,
    onStop: stopPlayback,
    onNextTrack: useCallback(() => handleStepSongTrack(1), [handleStepSongTrack]),
    onPreviousTrack: useCallback(() => handleStepSongTrack(-1), [handleStepSongTrack]),
  });

  // Song Update Helper
  const updateActiveSong = useCallback(
    (updater: (song: Song) => Song) => {
      if (!activeSong) return;
      const targetId = activeSong.id;
      setSongs((prev) =>
        prev.map((s) => (s.id === targetId ? { ...updater(s), updatedAt: Date.now() } : s))
      );
      setHasUnsavedChanges(true);
    },
    [activeSong]
  );

  const handleSelectSong = useCallback(
    (songId: string, targetScreen: ScreenName = 'song-detail') => {
      stopPlayback();
      setActiveSongId(songId);
      setActiveStepIndex(0);
      setLoopSectionId(null);
      setSectionTransposes({});
      setHasUnsavedChanges(false);
      setScreen(targetScreen);
    },
    [stopPlayback]
  );

  const handleSaveSong = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.songs, JSON.stringify(songs));
    } catch {
      // Ignore
    }
    setHasUnsavedChanges(false);
  }, [songs]);

  const downloadJsonFile = (payload: unknown, filename: string): boolean => {
    try {
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      window.setTimeout(() => {
        if (a.parentNode) {
          a.parentNode.removeChild(a);
        }
      }, 250);
      // Keep blob URL alive long enough for iOS Safari / mobile download managers to finish reading
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return true;
    } catch {
      return false;
    }
  };

  const handleExportLightweightJson = useCallback((): boolean => {
    return downloadJsonFile(
      {
        songs: songs.map(sanitizeSongForLightweightJson),
        setlists: setlists.map(sanitizeSetlistForLightweightJson),
      },
      `chordbook-sheets-${new Date().toISOString().slice(0, 10)}.json`
    );
  }, [songs, setlists]);

  const handleExportFullBackupJson = useCallback(async (): Promise<boolean> => {
    const customVoiceCues = await exportCustomVoiceCuesAsBase64();
    return downloadJsonFile(
      {
        songs: songs.map(sanitizeSongForLightweightJson),
        setlists: setlists.map(sanitizeSetlistForLightweightJson),
        customVoiceCues,
      },
      `chordbook-full-backup-${new Date().toISOString().slice(0, 10)}.json`
    );
  }, [songs, setlists]);

  const handleExportSetlistJson = useCallback(
    (setlistId: string): boolean => {
      const target = setlists.find((sl) => sl.id === setlistId);
      if (!target) return false;
      const seenIds = new Set<string>();
      const setlistSongs: Song[] = [];
      for (const id of target.songIds ?? []) {
        if (seenIds.has(id)) continue;
        const found = songs.find((s) => s.id === id);
        if (found) {
          seenIds.add(id);
          setlistSongs.push(sanitizeSongForLightweightJson(found));
        }
      }
      const slug =
        (target.name || 'setlist')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'setlist';
      return downloadJsonFile(
        { setlist: sanitizeSetlistForLightweightJson(target), songs: setlistSongs },
        `${slug}-setlist.json`
      );
    },
    [setlists, songs]
  );

  const handleImportJson = useCallback(
    async (data: ImportedJsonPayload): Promise<ImportMergeSummary> => {
      const summary: ImportMergeSummary = {
        songsAdded: 0,
        songsUpdated: 0,
        setlistsAdded: 0,
        setlistsUpdated: 0,
        cuesImported: 0,
      };

      const songIdMap = new Map<string, string>();
      const songTitleMap = new Map<string, string>();

      const currentSongs = songsRef.current;
      for (const existing of currentSongs) {
        songTitleMap.set(existing.title.trim().toLowerCase(), existing.id);
      }

      if (data.songs && Array.isArray(data.songs)) {
        const mergedSongs = [...currentSongs];
        for (const raw of data.songs) {
          if (!raw || typeof raw !== 'object' || typeof raw.title !== 'string') continue;
          const cleanTitle = raw.title.trim();
          if (!cleanTitle) continue;

          const normalizedTitle = cleanTitle.toLowerCase();
          const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
          const isTemplatePlaceholderId = !rawId || rawId === 'song-custom-template';

          const matchIdx = mergedSongs.findIndex((x) => {
            if (!isTemplatePlaceholderId && x.id === rawId) return true;
            return x.title.trim().toLowerCase() === normalizedTitle;
          });

          const resolvedId =
            matchIdx >= 0
              ? mergedSongs[matchIdx].id
              : !isTemplatePlaceholderId && !mergedSongs.some((x) => x.id === rawId)
              ? rawId
              : `song-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

          const normalizedSong = normalizeSong({
            ...raw,
            id: resolvedId,
            title: cleanTitle,
            sections: Array.isArray(raw.sections)
              ? raw.sections
              : matchIdx >= 0
              ? mergedSongs[matchIdx].sections
              : [],
            lyrics: Array.isArray(raw.lyrics)
              ? raw.lyrics
              : matchIdx >= 0
              ? mergedSongs[matchIdx].lyrics
              : [],
            updatedAt: Date.now(),
          });

          if (rawId) {
            songIdMap.set(rawId, normalizedSong.id);
          }
          songTitleMap.set(normalizedTitle, normalizedSong.id);

          if (matchIdx >= 0) {
            mergedSongs[matchIdx] = normalizedSong;
            summary.songsUpdated += 1;
          } else {
            mergedSongs.push(normalizedSong);
            summary.songsAdded += 1;
          }
        }
        if (summary.songsAdded > 0 || summary.songsUpdated > 0) {
          songsRef.current = mergedSongs;
          setSongs(mergedSongs);
        }
      }

      const incomingSetlists: Setlist[] = [];
      if (data.setlists && Array.isArray(data.setlists)) {
        incomingSetlists.push(...data.setlists);
      }
      if (data.setlist && typeof data.setlist === 'object') {
        incomingSetlists.push(data.setlist);
      }

      if (incomingSetlists.length > 0) {
        const nextSetlists: Setlist[] = [...setlists];
        for (const sl of incomingSetlists) {
          if (!sl || typeof sl !== 'object' || typeof sl.name !== 'string') continue;
          const cleanName = sl.name.trim();
          if (!cleanName) continue;

          const incomingSlId =
            typeof sl.id === 'string' && sl.id.trim()
              ? sl.id.trim()
              : `setlist-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          const normalizedName = cleanName.toLowerCase();

          const rawIds = Array.isArray(sl.songIds) ? sl.songIds : [];
          const remappedSongIds = Array.from(
            new Set(
              rawIds
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .map((id) => songIdMap.get(id) || songTitleMap.get(id.trim().toLowerCase()) || id)
            )
          );

          const matchIdx = nextSetlists.findIndex(
            (x) => x.id === incomingSlId || x.name.trim().toLowerCase() === normalizedName
          );

          if (matchIdx >= 0) {
            const existing = nextSetlists[matchIdx];
            const combinedIds = Array.from(new Set([...existing.songIds, ...remappedSongIds]));
            nextSetlists[matchIdx] = { ...existing, songIds: combinedIds };
            summary.setlistsUpdated += 1;
          } else {
            nextSetlists.push({
              id: incomingSlId,
              name: cleanName,
              songIds: remappedSongIds,
              createdAt: typeof sl.createdAt === 'number' ? sl.createdAt : Date.now(),
            });
            summary.setlistsAdded += 1;
          }
        }
        if (summary.setlistsAdded > 0 || summary.setlistsUpdated > 0) {
          setSetlists(nextSetlists);
        }
      }

      if (data.customVoiceCues && Array.isArray(data.customVoiceCues)) {
        const validCues = data.customVoiceCues.filter((c) => Boolean(c && c.id && c.audioBase64));
        if (validCues.length > 0) {
          await importCustomVoiceCuesFromBase64(validCues);
          for (const cue of validCues) {
            if (cue?.id) audioEngineRef.current?.invalidateCustomCueCache(cue.id);
          }
          summary.cuesImported = validCues.length;
          setCueLibraryVersion((v) => v + 1);
        }
      }

      return summary;
    },
    [setlists]
  );

  // Dedicated Member Mode or Preview Member App
  if (isDedicatedMemberUrl || screen === 'member') {
    const previewSyncedState: RoomSyncState =
      remoteMemberState || {
        roomId,
        song: activeSong,
        transpose: activeSong?.transpose || 0,
        sectionTransposes,
        isPlaying,
        activeBarIndex: activeStepIndex,
        activeSectionId: currentStep?.sectionId || null,
        speed,
        tempoOverride: null,
        playStartedAtServerTime,
        playStartBarIndex,
        loopSectionId,
        updatedAt: Date.now(),
      };

    return (
      <SimpleMemberView
        roomId={roomId}
        syncStatus={isDedicatedMemberUrl ? syncStatus : 'connected'}
        syncedState={isDedicatedMemberUrl ? remoteMemberState : previewSyncedState}
        fallbackSong={activeSong}
        clockOffsetMs={clockOffsetMs}
        isPreview={!isDedicatedMemberUrl}
        onExitPreview={() => setScreen('local-wifi')}
      />
    );
  }

  // Locate editing bar for BarEditorModal
  const editingSection =
    activeSong && editingBarTarget
      ? (activeSong.sections ?? []).find((s) => s.id === editingBarTarget.sectionId)
      : null;
  const editingBar = editingSection
    ? (editingSection.bars ?? []).find((b) => b.id === editingBarTarget?.barId)
    : null;
  const editingBarNumber =
    activeSong && editingBarTarget && editingBar
      ? getGlobalDisplayBarNumber(activeSong, editingBarTarget.sectionId, editingBarTarget.barId)
      : 1;

  const showTopBlueBar = screen !== 'practice-player';

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors">
      {showTopBlueBar && (
        <TopBar
          onOpenMenu={() => setIsDrawerOpen(true)}
          isLocked={isLocked}
          onToggleLock={() => setIsLocked((v) => !v)}
          theme={leaderTheme}
          onToggleTheme={() =>
            setLeaderTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
          }
        />
      )}

      <OfflineIndicator />

      <NavDrawer
        isOpen={isDrawerOpen}
        activeScreen={screen}
        memberCount={presence.memberCount}
        isPro={isPro}
        onClose={() => setIsDrawerOpen(false)}
        onNavigate={(nextScreen) => {
          if (!isPro && (nextScreen === 'live-mode' || nextScreen === 'local-wifi')) {
            openProUpgradeModal(
              nextScreen === 'live-mode'
                ? 'Live Mode is a Chordbook Pro feature.'
                : 'Local Wi-Fi band sync is a Chordbook Pro feature.'
            );
            return;
          }
          setScreen(nextScreen);
        }}
        onRequirePro={openProUpgradeModal}
        onOpenProModal={() => openProUpgradeModal()}
      />

      <main
        style={{ WebkitOverflowScrolling: 'touch' }}
        className={`flex-1 min-h-0 overflow-y-auto overscroll-y-contain ${
          !showTopBlueBar ? 'pt-[env(safe-area-inset-top,0px)]' : ''
        }`}
      >
      {screen === 'sheets' && (
        <SheetsHomeScreen
          songs={songs}
          setlists={setlists}
          isLocked={isLocked}
          isPro={isPro}
          hasPlayBar={Boolean(activeSong)}
          onSelectSong={(id) => handleSelectSong(id, 'song-detail')}
          onCreateSong={(song) => {
            if (!isPro && songsRef.current.length >= FREE_SONG_LIMIT) {
              openProUpgradeModal(
                `You have reached the ${FREE_SONG_LIMIT}-song limit on the Free plan. Upgrade to Pro to add unlimited songs.`
              );
              return;
            }
            setSongs((prev) => [song, ...prev]);
            setActiveSongId(song.id);
            setScreen('song-detail');
          }}
          onCreateSetlist={(name) => {
            setSetlists((prev) => [
              ...prev,
              {
                id: `setlist-${Date.now().toString(36)}`,
                name,
                songIds: [],
                createdAt: Date.now(),
              },
            ]);
          }}
          onDeleteSetlist={(setlistId) => {
            setSetlists((prev) => prev.filter((sl) => sl.id !== setlistId));
          }}
          onAddSongToSetlist={(setlistId, songId) => {
            setSetlists((prev) =>
              prev.map((sl) =>
                sl.id === setlistId && !sl.songIds.includes(songId)
                  ? { ...sl, songIds: [...sl.songIds, songId] }
                  : sl
              )
            );
          }}
          onRemoveSongFromSetlist={(setlistId, songId) => {
            setSetlists((prev) =>
              prev.map((sl) =>
                sl.id === setlistId
                  ? { ...sl, songIds: sl.songIds.filter((id) => id !== songId) }
                  : sl
              )
            );
          }}
          onPlaySongFromSetlist={(songId) => {
            handleSelectSong(songId, 'song-detail');
          }}
          onImportJson={handleImportJson}
          onExportLightweightJson={handleExportLightweightJson}
          onExportFullBackupJson={handleExportFullBackupJson}
          onExportSetlistJson={handleExportSetlistJson}
          onRequirePro={openProUpgradeModal}
        />
      )}

      {screen === 'song-detail' && activeSong && (
        <ChordSheetScreen
          song={activeSong}
          isLocked={isLocked}
          hasUnsavedChanges={hasUnsavedChanges}
          isPlaying={isPlaying}
          activeBarId={currentStep?.barId || null}
          activeSectionId={currentStep?.sectionId || null}
          activeDisplayBarNumber={currentStep?.displayBarNumber || null}
          barEditorMode={barEditorMode}
          onBack={() => setScreen('sheets')}
          onSaveSong={handleSaveSong}
          onOpenExportAudio={() => setShowExportAudioModal(true)}
          onChangeKey={(targetKey: string, labelOnly = false) => {
            if (isLocked) return;
            if (labelOnly) {
              updateActiveSong((s) => ({ ...s, key: targetKey.trim() || 'C' }));
              return;
            }
            updateActiveSong((s) => transposeSongToKey(s, targetKey));
          }}
          onBpmChange={(nextBpm: number) => {
            if (isLocked) return;
            const clamped = Math.max(30, Math.min(300, Math.round(nextBpm)));
            updateActiveSong((s) => ({ ...s, bpm: clamped }));
          }}
          onTransposeChange={(delta) =>
            updateActiveSong((s) => ({
              ...s,
              transpose: Math.max(-11, Math.min(11, (s.transpose || 0) + delta)),
            }))
          }
          onTimeSignatureChange={(ts: TimeSignature) => {
            if (isLocked) return;
            updateActiveSong((s) => ({ ...s, timeSignature: ts }));
          }}
          onOpenBarEditor={(sectionId, barId) => {
            if (isLocked) return;
            setEditingBarTarget({ sectionId, barId });
          }}
          onAddBarToSection={(sectionId) => {
            if (isLocked) return;
            updateActiveSong((s) => ({
              ...s,
              sections: (s.sections ?? []).map((sec) =>
                sec.id === sectionId
                  ? { ...sec, bars: [...(sec.bars ?? []), createEmptyBar('-')] }
                  : sec
              ),
            }));
          }}
          onPlaySection={(sectionId) => {
            const idx = timeline.findIndex((step) => step.sectionId === sectionId);
            startPlaybackFromIndex(idx >= 0 ? idx : 0, true);
          }}
          onAddSection={(name) => {
            if (isLocked) return;
            updateActiveSong((s) => ({
              ...s,
              sections: [
                ...(s.sections ?? []),
                {
                  id: `sec-${Date.now().toString(36)}`,
                  name,
                  bars: [
                    createEmptyBar('-'),
                    createEmptyBar('-'),
                    createEmptyBar('-'),
                    createEmptyBar('-'),
                  ],
                },
              ],
            }));
          }}
          onRenameSection={(sectionId, newName) => {
            if (isLocked) return;
            updateActiveSong((s) => ({
              ...s,
              sections: (s.sections ?? []).map((sec) =>
                sec.id === sectionId ? { ...sec, name: newName } : sec
              ),
            }));
          }}
          onDeleteSection={(sectionId) => {
            if (isLocked) return;
            updateActiveSong((s) => ({
              ...s,
              sections: (s.sections ?? []).filter((sec) => sec.id !== sectionId),
            }));
          }}
          onUpdateSectionRepeat={(sectionId, patch) => {
            if (isLocked) return;
            updateActiveSong((s) => ({
              ...s,
              sections: (s.sections ?? []).map((sec) =>
                sec.id === sectionId ? { ...sec, ...patch } : sec
              ),
            }));
          }}
          onUpdateSectionTempoMeter={(sectionId, patch) => {
            if (isLocked) return;
            updateActiveSong((s) => ({
              ...s,
              sections: (s.sections ?? []).map((sec) => {
                if (sec.id !== sectionId) return sec;
                return {
                  ...sec,
                  bpm: patch.bpm,
                  meter: patch.meter,
                  bars: (sec.bars ?? []).map((b) => ({
                    ...b,
                    tempo: undefined,
                    meter: undefined,
                  })),
                };
              }),
            }));
          }}
          onMoveSection={(index, direction) => {
            if (isLocked) return;
            updateActiveSong((s) => {
              const list = s.sections ?? [];
              const targetIdx = index + direction;
              if (targetIdx < 0 || targetIdx >= list.length) return s;
              const next = [...list];
              const [moved] = next.splice(index, 1);
              next.splice(targetIdx, 0, moved);
              return { ...s, sections: next };
            });
          }}
          onDuplicateSection={(sectionId) => {
            if (isLocked) return;
            updateActiveSong((s) => {
              const list = s.sections ?? [];
              const idx = list.findIndex((sec) => sec.id === sectionId);
              if (idx < 0) return s;
              const src = list[idx];
              const uid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
              const clone = {
                ...src,
                id: `sec-${uid}`,
                bars: (src.bars ?? []).map((b, bIdx) => ({
                  ...b,
                  id: `bar-${uid}-${bIdx}`,
                  beatChords: Array.isArray(b.beatChords) ? [...b.beatChords] : undefined,
                })),
              };
              return { ...s, sections: [...list, clone] };
            });
          }}
          onCopyReferenceSection={(sectionId) => {
            if (isLocked) return;
            updateActiveSong((s) => {
              const list = s.sections ?? [];
              const idx = list.findIndex((sec) => sec.id === sectionId);
              if (idx < 0) return s;
              const src = list[idx];
              const uid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
              const refBlock = {
                id: `sec-ref-${uid}`,
                name: src.name,
                bars: [],
                isReference: true,
                referenceTargetId: src.referenceTargetId || src.id,
              };
              return { ...s, sections: [...list, refBlock] };
            });
          }}
          onExportSongProject={() => {
            const slug =
              (activeSong.title || 'chordbook-project')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '') || 'chordbook-project';
            downloadJsonFile(
              { songs: [sanitizeSongForLightweightJson(activeSong)], setlists: [] },
              `${slug}-project.json`
            );
          }}
          onUpdateSongMeta={(title, artist, key) => {
            if (isLocked) return;
            updateActiveSong((s) => ({ ...s, title, artist, key }));
          }}
          onUpdateLyrics={(lyrics: LyricSection[]) => {
            if (isLocked) return;
            updateActiveSong((s) => ({ ...s, lyrics }));
          }}
          onDeleteSong={() => {
            if (isLocked) return;
            stopPlayback();
            setSongs((prev) => {
              const next = prev.filter((s) => s.id !== activeSong.id);
              if (next.length > 0) setActiveSongId(next[0].id);
              return next;
            });
            setScreen('sheets');
          }}
          metronomeSettings={settings}
          synthSettings={synthSettings}
          onUpdateSynthSettings={setSynthSettings}
          onSeekToBarId={(sectionId, barId) => {
            const idx = timeline.findIndex(
              (step) => step.sectionId === sectionId && step.barId === barId
            );
            startPlaybackFromIndex(idx >= 0 ? idx : 0, true);
          }}
          onOpenSectionLayer={(sectionId, layer) =>
            setSectionLayerModal({ sectionId, layer })
          }
          isPro={isPro}
          onRequirePro={openProUpgradeModal}
        />
      )}

      {screen === 'practice-select' && (
        <PracticeSelectScreen
          songs={songs}
          onBack={() => setScreen('sheets')}
          onSelectSong={(id) => handleSelectSong(id, 'practice-player')}
        />
      )}

      {screen === 'practice-player' && activeSong && (
        <PracticePlayerScreen
          song={activeSong}
          timeline={timeline}
          activeStepIndex={activeStepIndex}
          currentBeat={currentBeat}
          isPlaying={isPlaying}
          isLocked={isLocked}
          speed={speed}
          loopSectionId={loopSectionId}
          sectionTransposes={sectionTransposes}
          onBack={() => {
            setLoopSectionId(null);
            setSpeed(100);
            setScreen('practice-select');
          }}
          onToggleLock={() => setIsLocked((v) => !v)}
          onTransposeAll={(delta) =>
            updateActiveSong((s) => ({
              ...s,
              transpose: Math.max(-11, Math.min(11, (s.transpose || 0) + delta)),
            }))
          }
          onSpeedChange={(nextSpeed) => setSpeed(nextSpeed)}
          onLoopSectionChange={(secId) => {
            setLoopSectionId(secId);
            setActiveStepIndex(0);
            if (isPlaying) {
              const nextTimeline = buildSongTimeline(activeSong, sectionTransposes, secId);
              void audioEngineRef.current?.start({
                timeline: nextTimeline,
                startIndex: 0,
                speedPercent: speed,
                globalTranspose: activeSong.transpose || 0,
                tempoOverride: null,
                loopEnabled: true,
                skipCountIn: true,
              });
            }
          }}
          onSectionTransposeChange={(secId, delta) => {
            setSectionTransposes((prev) => ({
              ...prev,
              [secId]: Math.max(-11, Math.min(11, (prev[secId] ?? 0) + delta)),
            }));
          }}
          onSeekToBarIndex={(idx) => {
            if (isPlaying) {
              startPlaybackFromIndex(idx, true);
            } else {
              setActiveStepIndex(idx);
            }
          }}
          onOpenSectionLayer={(sectionId, layer) =>
            setSectionLayerModal({ sectionId, layer })
          }
        />
      )}

      {screen === 'live-mode' && isPro && activeSong && (
        <LiveModeScreen
          songs={songs}
          activeSong={activeSong}
          timeline={timeline}
          activeStepIndex={activeStepIndex}
          currentBeat={currentBeat}
          isPlaying={isPlaying}
          isLocked={isLocked}
          presence={presence}
          syncStatus={syncStatus}
          onBack={() => setScreen('sheets')}
          onSelectSong={(id) => {
            stopPlayback();
            setActiveSongId(id);
            setActiveStepIndex(0);
            setLoopSectionId(null);
            setSectionTransposes({});
          }}
          onTranspose={(delta) =>
            updateActiveSong((s) => ({
              ...s,
              transpose: Math.max(-11, Math.min(11, (s.transpose || 0) + delta)),
            }))
          }
          onSeekToSection={(secId) => {
            const idx = timeline.findIndex((step) => step.sectionId === secId);
            if (idx >= 0) {
              if (isPlaying) startPlaybackFromIndex(idx, true);
              else setActiveStepIndex(idx);
            }
          }}
          onSeekToBarIndex={(idx) => {
            if (isPlaying) startPlaybackFromIndex(idx, true);
            else setActiveStepIndex(idx);
          }}
          onOpenLocalWifi={() => {
            if (!isPro) {
              openProUpgradeModal('Local Wi-Fi band sync is a Chordbook Pro feature.');
              return;
            }
            setScreen('local-wifi');
          }}
          onOpenSectionLayer={(sectionId, layer) =>
            setSectionLayerModal({ sectionId, layer })
          }
        />
      )}

      {screen === 'local-wifi' && isPro && (
        <LocalWifiScreen
          roomId={roomId}
          presence={presence}
          syncStatus={syncStatus}
          rttMs={rttMs}
          onChangeRoomId={(next) => setRoomId(next || '4829')}
          onPreviewMemberApp={() => setScreen('member')}
          onBack={() => setScreen('sheets')}
        />
      )}
      </main>

      {/* Persistent Always-Visible Play/Stop Bar across all Leader screens */}
      {activeSong && (
        <PersistentPlayBar
          bpm={Math.round((currentStep?.effectiveBpm || activeSong.bpm) * (speed / 100))}
          timeSignature={currentStep?.effectiveMeter || activeSong.timeSignature}
          isPlaying={isPlaying}
          isCountIn={isCountIn}
          countInEnabled={settings.countInBar}
          currentBarNumber={currentStep?.displayBarNumber || 1}
          totalBars={timeline.length || 1}
          currentBeat={currentBeat}
          chordAudioEnabled={settings.chordAudioEnabled}
          onTogglePlay={handleTogglePlay}
          onToggleChordAudio={() =>
            setSettings((prev) => ({
              ...prev,
              chordAudioEnabled: !prev.chordAudioEnabled,
            }))
          }
          onOpenMixer={() => setShowMetronomeModal(true)}
        />
      )}

      {/* Pro Status Modal */}
      {showProModal && (
        <ProUpgradeModal
          isPro={isPro}
          reasonText={proModalReason}
          onUnlocked={() => {
            setIsPro(true);
            saveIsProToStorage(true);
            setShowProModal(false);
          }}
          onClose={() => setShowProModal(false)}
        />
      )}

      {/* Bar Editor Modal */}
      {activeSong && editingBar && editingSection && editingBarTarget && (
        <BarEditorModal
          bar={editingBar}
          barNumber={editingBarNumber}
          sectionName={editingSection.name}
          songBpm={editingSection.bpm ?? activeSong.bpm}
          songTimeSignature={editingSection.meter ?? activeSong.timeSignature}
          mode={barEditorMode}
          onChangeMode={handleChangeBarEditorMode}
          libraryVersion={cueLibraryVersion}
          sectionRepeat={Boolean(editingSection.repeat)}
          sectionRepeatCount={editingSection.repeatCount ?? 2}
          sectionLastBarCuePassRule={editingSection.lastBarCuePassRule ?? 'all'}
          sectionVoiceCuePassRule={editingSection.voiceCuePassRule ?? 'all'}
          isLastBarInSection={
            editingSection.bars?.[editingSection.bars.length - 1]?.id === editingBar.id
          }
          onUpdateSectionRepeat={(patch: {
            lastBarCuePassRule?: LastBarCuePassRule;
            voiceCuePassRule?: LastBarCuePassRule;
          }) => {
            updateActiveSong((s) => ({
              ...s,
              sections: (s.sections ?? []).map((sec) =>
                sec.id === editingBarTarget.sectionId ? { ...sec, ...patch } : sec
              ),
            }));
          }}
          onUpdateBar={(updatedBar: Bar) => {
            updateActiveSong((s) => ({
              ...s,
              sections: (s.sections ?? []).map((sec) =>
                sec.id === editingBarTarget.sectionId
                  ? {
                      ...sec,
                      bars: (sec.bars ?? []).map((b) =>
                        b.id === editingBarTarget.barId ? updatedBar : b
                      ),
                    }
                  : sec
              ),
            }));
          }}
          onRemoveBar={() => {
            updateActiveSong((s) => ({
              ...s,
              sections: (s.sections ?? []).map((sec) =>
                sec.id === editingBarTarget.sectionId
                  ? {
                      ...sec,
                      bars: (sec.bars ?? []).filter((b) => b.id !== editingBarTarget.barId),
                    }
                  : sec
              ),
            }));
            setEditingBarTarget(null);
          }}
          onPreviewBundledCue={(url) => {
            void audioEngineRef.current?.testVoice(url);
          }}
          onPreviewCustomCue={(cue) => {
            void audioEngineRef.current?.playCustomCue(cue);
          }}
          onCustomCuePassRuleChanged={(cue, playOnPass) => {
            audioEngineRef.current?.setCustomCuePassRuleCache(cue.id, playOnPass);
            setCueLibraryVersion((v) => v + 1);
            updateActiveSong((s) => ({
              ...s,
              sections: (s.sections ?? []).map((sec) => ({
                ...sec,
                bars: (sec.bars ?? []).map((b) =>
                  b.customCueId === cue.id ? { ...b, customCuePassRule: playOnPass } : b
                ),
              })),
            }));
          }}
          onCacheInvalidate={(cueId) => {
            audioEngineRef.current?.invalidateCustomCueCache(cueId);
            setCueLibraryVersion((v) => v + 1);
          }}
          onClose={() => setEditingBarTarget(null)}
        />
      )}

      {/* Metronome & Audio Mixer Modal */}
      {showMetronomeModal && activeSong && (
        <MetronomeModal
          settings={settings}
          songTempo={activeSong.bpm || 92}
          isLocked={isLocked}
          libraryVersion={cueLibraryVersion}
          onUpdateSettings={(next) => setSettings(next)}
          onUpdateSongTempo={(bpm) =>
            updateActiveSong((s) => ({ ...s, bpm }))
          }
          onTestVoice={(cueUrl) => {
            void audioEngineRef.current?.testVoice(cueUrl);
          }}
          onPreviewCustomCue={(cue) => {
            void audioEngineRef.current?.playCustomCue(cue);
          }}
          onCustomCuePassRuleChanged={(cue, playOnPass) => {
            audioEngineRef.current?.setCustomCuePassRuleCache(cue.id, playOnPass);
            setCueLibraryVersion((v) => v + 1);
            updateActiveSong((s) => ({
              ...s,
              sections: (s.sections ?? []).map((sec) => ({
                ...sec,
                bars: (sec.bars ?? []).map((b) =>
                  b.customCueId === cue.id ? { ...b, customCuePassRule: playOnPass } : b
                ),
              })),
            }));
          }}
          onCacheInvalidate={(cueId) => {
            audioEngineRef.current?.invalidateCustomCueCache(cueId);
            setCueLibraryVersion((v) => v + 1);
          }}
          onClose={() => setShowMetronomeModal(false)}
        />
      )}

      {/* Offline Audio Track Exporter (WAV / MP3 for Cubase & Sharing) */}
      {showExportAudioModal && activeSong && (
        <ExportAudioModal
          song={activeSong}
          settings={settings}
          synthSettings={synthSettings}
          onClose={() => setShowExportAudioModal(false)}
        />
      )}

      {/* Per-Section Multi-Pad / Synth / Arpeggios / Drums / FX Popup */}
      {sectionLayerModal &&
        activeSong &&
        (() => {
          const targetSec = (activeSong.sections ?? []).find(
            (s) => s.id === sectionLayerModal.sectionId && !s.isReference
          );
          if (!targetSec) return null;
          const firstRealChord =
            (targetSec.bars ?? []).find((b) => b?.chord && b.chord.trim() !== '-')?.chord ||
            activeSong.key ||
            'C';
          return (
            <SectionLayerModal
              key={`${targetSec.id}-${sectionLayerModal.layer}`}
              section={targetSec}
              initialLayer={sectionLayerModal.layer}
              songBpm={activeSong.bpm || 92}
              songTimeSignature={activeSong.timeSignature || '4/4'}
              isLocked={isLocked}
              onUpdatePad={(nextPad: SectionMultiPadConfig) => {
                updateActiveSong((s) => ({
                  ...s,
                  sections: s.sections.map((sec) =>
                    sec.id === targetSec.id ? { ...sec, multiPad: nextPad } : sec
                  ),
                }));
              }}
              onUpdateSynth={(nextSynth: SectionSynthConfig) => {
                updateActiveSong((s) => ({
                  ...s,
                  sections: s.sections.map((sec) =>
                    sec.id === targetSec.id ? { ...sec, synth: nextSynth } : sec
                  ),
                }));
              }}
              onUpdateArp={(nextArp: SectionArpConfig) => {
                updateActiveSong((s) => ({
                  ...s,
                  sections: s.sections.map((sec) =>
                    sec.id === targetSec.id ? { ...sec, arp: nextArp } : sec
                  ),
                }));
              }}
              onUpdateDrums={(nextDrums: SectionDrumsConfig) => {
                updateActiveSong((s) => ({
                  ...s,
                  sections: s.sections.map((sec) =>
                    sec.id === targetSec.id ? { ...sec, drums: nextDrums } : sec
                  ),
                }));
              }}
              onUpdateFx={(nextFx: SectionFxConfig) => {
                updateActiveSong((s) => ({
                  ...s,
                  sections: s.sections.map((sec) =>
                    sec.id === targetSec.id ? { ...sec, fx: nextFx } : sec
                  ),
                }));
              }}
              onPreviewFx={(opts: {
                effectType: FxTypeId;
                durationBars: number;
                volumeDb: number;
              }) => {
                void synthEngineRef.current?.previewFx({
                  effectType: opts.effectType,
                  durationBars: opts.durationBars,
                  volumeDb: opts.volumeDb,
                  bpm: activeSong.bpm,
                  meter: activeSong.timeSignature,
                });
              }}
              onPreview={(layer: SectionLayerType, opts?: SectionPreviewOptions) => {
                if (layer === 'fx' && opts?.effectType) {
                  void synthEngineRef.current?.previewFx({
                    effectType: opts.effectType,
                    durationBars: opts.durationBars ?? 1,
                    volumeDb: opts.volumeDb ?? 0,
                    bpm: activeSong.bpm,
                    meter: activeSong.timeSignature,
                  });
                } else if (layer === 'pad') {
                  const cfg = targetSec.multiPad || DEFAULT_SECTION_MULTI_PAD;
                  void synthEngineRef.current?.previewSectionLayer({
                    layer: 'pad',
                    tone: opts?.tone || cfg.tone,
                    pattern: opts?.pattern || cfg.pattern,
                    volumeDb: opts?.volumeDb ?? cfg.volumeDb ?? 0,
                    chordStr: firstRealChord,
                    bpm: activeSong.bpm,
                  });
                } else if (layer === 'synth') {
                  const cfg = targetSec.synth || DEFAULT_SECTION_SYNTH;
                  void synthEngineRef.current?.previewSectionLayer({
                    layer: 'synth',
                    tone: opts?.tone || cfg.tone,
                    pattern: opts?.pattern || cfg.pattern,
                    volumeDb: opts?.volumeDb ?? cfg.volumeDb ?? 0,
                    chordStr: firstRealChord,
                    bpm: activeSong.bpm,
                  });
                } else if (layer === 'arp') {
                  const cfg = targetSec.arp || DEFAULT_SECTION_ARP;
                  void synthEngineRef.current?.previewSectionLayer({
                    layer: 'arp',
                    tone: opts?.tone || cfg.tone,
                    pattern: opts?.pattern || cfg.pattern,
                    subdivision: opts?.subdivision || cfg.subdivision,
                    volumeDb: opts?.volumeDb ?? cfg.volumeDb ?? 0,
                    chordStr: firstRealChord,
                    bpm: activeSong.bpm,
                  });
                } else {
                  const cfg = targetSec.drums || DEFAULT_SECTION_DRUMS;
                  void synthEngineRef.current?.previewSectionLayer({
                    layer: 'drums',
                    tone: opts?.tone || cfg.kit || 'Acoustic Pop Kit',
                    pattern: opts?.pattern || cfg.pattern || 'Straight 8th Pop',
                    volumeDb: opts?.volumeDb ?? cfg.volumeDb ?? 0,
                    fillStyle: opts?.fillStyle || cfg.fillStyle || 'Tom Fill Cascade',
                    previewFill: Boolean(opts?.previewFill),
                    meter: activeSong.timeSignature,
                    chordStr: firstRealChord,
                    bpm: activeSong.bpm,
                  });
                }
              }}
              onClose={() => setSectionLayerModal(null)}
            />
          );
        })()}
    </div>
  );
}
