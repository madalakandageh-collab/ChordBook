import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  FileAudio,
  FileText,
  FolderDown,
  ListOrdered,
  Lock,
  MoreVertical,
  Play,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Bar,
  BarMeter,
  LastBarCuePassRule,
  LyricSection,
  MetronomeSettings,
  Section,
  Song,
  SynthBackingSettings,
  TimeSignature,
} from '../types';
import type { BarEditorMode } from './BarEditorModal';
import { ArrangeSectionsModal } from './ArrangeSectionsModal';
import { PrintableChordSheetModal } from './PrintableChordSheetModal';
import {
  SectionLayerDotsCluster,
  type SectionLayerType,
} from './SectionMultiPadModal';
import { SynthBackingTab } from './SynthBackingTab';
import { ChordDisplay } from './ChordDisplay';
import {
  copyTextToClipboard,
  createSongJsonTemplate,
  formatBarChordsSummary,
  formatCustomCuePassBadge,
  formatLastBarCuePassPrintBadge,
  formatPassOrdinal,
  getSongTotalBars,
  hasBeatSplits,
  isMinorKey,
  MAJOR_KEYS,
  MINOR_KEYS,
  parseMeterBeats,
  transposeKey,
} from '../utils/chords';

interface ChordSheetScreenProps {
  song: Song;
  isLocked: boolean;
  hasUnsavedChanges: boolean;
  isPlaying: boolean;
  activeBarId: string | null;
  activeSectionId: string | null;
  activeDisplayBarNumber: number | null;
  barEditorMode: BarEditorMode;
  onBack: () => void;
  onSaveSong: () => void;
  onOpenExportAudio: () => void;
  onChangeKey: (targetKey: string, labelOnly?: boolean) => void;
  onBpmChange: (bpm: number) => void;
  onTransposeChange: (delta: number) => void;
  onTimeSignatureChange: (ts: TimeSignature) => void;
  onOpenBarEditor: (sectionId: string, barId: string) => void;
  onAddBarToSection: (sectionId: string) => void;
  onPlaySection: (sectionId: string) => void;
  onAddSection: (name: string) => void;
  onRenameSection: (sectionId: string, newName: string) => void;
  onDeleteSection: (sectionId: string) => void;
  onUpdateSectionRepeat: (
    sectionId: string,
    patch: {
      repeat?: boolean;
      repeatCount?: number;
      lastBarCuePassRule?: LastBarCuePassRule;
      voiceCuePassRule?: LastBarCuePassRule;
    }
  ) => void;
  onUpdateSectionTempoMeter: (
    sectionId: string,
    patch: {
      bpm?: number;
      meter?: BarMeter;
    }
  ) => void;
  onMoveSection: (index: number, direction: -1 | 1) => void;
  onDuplicateSection: (sectionId: string) => void;
  onCopyReferenceSection: (sectionId: string) => void;
  onExportSongProject: () => void;
  onUpdateSongMeta: (title: string, artist: string, key: string) => void;
  onUpdateLyrics: (lyrics: LyricSection[]) => void;
  onDeleteSong: () => void;
  metronomeSettings: MetronomeSettings;
  synthSettings: SynthBackingSettings;
  onUpdateSynthSettings: (next: SynthBackingSettings) => void;
  onSeekToBarId: (sectionId: string, barId: string) => void;
  onOpenSectionLayer: (sectionId: string, layer: SectionLayerType) => void;
  isPro: boolean;
  onRequirePro: (reason: string) => void;
}

export const ChordSheetScreen: React.FC<ChordSheetScreenProps> = ({
  song,
  isLocked,
  hasUnsavedChanges,
  isPlaying,
  activeBarId,
  activeSectionId,
  barEditorMode,
  onBack,
  onSaveSong,
  onOpenExportAudio,
  onChangeKey,
  onBpmChange,
  onTransposeChange,
  onTimeSignatureChange,
  onOpenBarEditor,
  onAddBarToSection,
  onPlaySection,
  onAddSection,
  onRenameSection,
  onDeleteSection,
  onUpdateSectionRepeat,
  onUpdateSectionTempoMeter,
  onMoveSection,
  onDuplicateSection,
  onCopyReferenceSection,
  onExportSongProject,
  onUpdateSongMeta,
  onUpdateLyrics,
  onDeleteSong,
  metronomeSettings,
  synthSettings,
  onUpdateSynthSettings,
  onSeekToBarId,
  onOpenSectionLayer,
  isPro,
  onRequirePro,
}) => {
  const [tab, setTab] = useState<'chords' | 'synth' | 'lyrics'>('chords');
  const [showSongMenu, setShowSongMenu] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activeSectionMenuId, setActiveSectionMenuId] = useState<string | null>(null);
  const [showAddSectionModal, setShowAddSectionModal] = useState(false);
  const [showArrangeModal, setShowArrangeModal] = useState(false);
  const [showPrintSheetModal, setShowPrintSheetModal] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [renamingSection, setRenamingSection] = useState<{ id: string; name: string } | null>(null);
  const [editingSectionTiming, setEditingSectionTiming] = useState<{
    id: string;
    name: string;
    bpm: number;
    meter: BarMeter;
    hasCustomBpm: boolean;
    hasCustomMeter: boolean;
  } | null>(null);
  const [showEditMetaModal, setShowEditMetaModal] = useState(false);
  const safeSections = Array.isArray(song?.sections) ? song.sections : [];
  const safeLyrics = Array.isArray(song?.lyrics) ? song.lyrics : [];
  const safeTitle = song?.title || 'Untitled Song';
  const safeArtist = song?.artist || 'Unknown Artist';
  const safeKey = song?.key || 'C';
  const safeBpm = Number.isFinite(song?.bpm) && song.bpm > 0 ? song.bpm : 92;
  const safeTimeSignature = song?.timeSignature || '4/4';
  const safeTranspose = Number.isFinite(song?.transpose) ? song.transpose : 0;

  const [editTitle, setEditTitle] = useState(safeTitle);
  const [editArtist, setEditArtist] = useState(safeArtist);
  const [editKey, setEditKey] = useState(safeKey);
  const [showLyricsEditor, setShowLyricsEditor] = useState(false);
  const [lyricsDraftText, setLyricsDraftText] = useState('');
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [showKeyPickerModal, setShowKeyPickerModal] = useState(false);
  const [keyLabelOnly, setKeyLabelOnly] = useState(false);
  const [keyLabelQuality, setKeyLabelQuality] = useState<'major' | 'minor'>(() =>
    isMinorKey(transposeKey(safeKey, safeTranspose)) ? 'minor' : 'major'
  );
  const [showBpmPickerModal, setShowBpmPickerModal] = useState(false);
  const [draftSongBpm, setDraftSongBpm] = useState(safeBpm);
  const [showMeterPickerModal, setShowMeterPickerModal] = useState(false);
  const [customMeterBeats, setCustomMeterBeats] = useState(() => parseMeterBeats(safeTimeSignature));
  const [customMeterUnit, setCustomMeterUnit] = useState<'2' | '4' | '8' | '16'>(() => {
    const parts = safeTimeSignature.split('/');
    const unit = parts[1];
    return unit === '2' || unit === '4' || unit === '8' || unit === '16' ? unit : '4';
  });

  const handleExportAudioClick = () => {
    setShowSongMenu(false);
    onOpenExportAudio();
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage((cur) => (cur === msg ? null : cur)), 2600);
  };

  const handleCopyJsonTemplate = async () => {
    const ok = await copyTextToClipboard(createSongJsonTemplate());
    showToast(
      ok
        ? 'Song JSON Template copied to clipboard'
        : 'Clipboard blocked by browser — try HTTPS'
    );
  };

  const activeBarRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (isPlaying && activeBarRef.current) {
      activeBarRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [isPlaying, activeBarId]);

  const totalBars = getSongTotalBars(song);
  const displayKey = transposeKey(safeKey, safeTranspose);
  const isSettingsCardOpen = barEditorMode === 'cues';
  const playableSections = safeSections.filter((s) => s && !s.isReference);
  const allSectionsCollapsed =
    playableSections.length > 0 &&
    playableSections.every((s) => Boolean(collapsedSections[s.id]));

  let runningBarNum = 0;

  const openLyricsModal = () => {
    const serialized = safeLyrics
      .map((sec) => `[${sec?.label || 'Section'}]\n${(Array.isArray(sec?.lines) ? sec.lines : []).join('\n')}`)
      .join('\n\n');
    setLyricsDraftText(serialized);
    setShowLyricsEditor(true);
  };

  const handleSaveLyricsText = (e: React.FormEvent) => {
    e.preventDefault();
    const blocks = lyricsDraftText.split(/\n\s*\n/).filter((b) => b.trim());
    const parsed: LyricSection[] = blocks.map((block, idx) => {
      const lines = block.split('\n').map((l) => l.trimEnd());
      const firstLine = lines[0]?.trim() || '';
      const headerMatch = firstLine.match(/^\[(.+)\]$/);
      if (headerMatch) {
        return {
          id: `lyr-${idx}-${Date.now()}`,
          label: headerMatch[1].trim(),
          lines: lines.slice(1).filter((l) => l.length > 0),
        };
      }
      return {
        id: `lyr-${idx}-${Date.now()}`,
        label: `Section ${idx + 1}`,
        lines: lines.filter((l) => l.length > 0),
      };
    });
    onUpdateLyrics(parsed.length ? parsed : [{ id: `lyr-0`, label: 'Chorus', lines: [''] }]);
    setShowLyricsEditor(false);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 pt-4 pb-10">
      {/* Back Button */}
      <button
        type="button"
        onClick={onBack}
        aria-label="Back to Your sheets"
        className="w-10 h-10 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] flex items-center justify-center transition shadow-xs"
      >
        <ArrowLeft className="w-4 h-4" />
      </button>

      {/* Song Header */}
      <div className="mt-4 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium tracking-[0.24em] text-[var(--text-muted)] uppercase">
            CHORD SHEET
          </p>
          <h1 className="font-serif-display text-[32px] leading-[1.12] font-bold text-[var(--text-primary)] mt-1 truncate">
            {safeTitle}
          </h1>
          <p className="text-[15px] text-[var(--text-muted)] mt-1 truncate">{safeArtist}</p>
        </div>

        <div className="flex items-center gap-2 pt-3 shrink-0 relative">
          <button
            type="button"
            onClick={onSaveSong}
            className={`px-4 py-2 rounded-full text-[13px] font-semibold transition whitespace-nowrap shadow-xs ${
              hasUnsavedChanges
                ? 'bg-[#E5A958] text-[#121212] hover:bg-[#ecb66c]'
                : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            Save Song
          </button>

          <button
            type="button"
            onClick={() => setShowSongMenu((v) => !v)}
            aria-label="Song options"
            className="w-10 h-10 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] flex items-center justify-center transition shadow-xs"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {showSongMenu && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setShowSongMenu(false)} />
              <div className="absolute right-0 top-14 z-40 w-72 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-2xl py-1.5 text-sm">
                <button
                  type="button"
                  onClick={handleExportAudioClick}
                  className="w-full px-4 py-2.5 text-left hover:bg-[var(--bg-elevated)] text-[var(--accent-amber-text)] font-medium flex items-center gap-2"
                >
                  <FileAudio className="w-4 h-4 shrink-0" />
                  <span className="truncate">Export Audio Track (WAV / MP3)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSongMenu(false);
                    void handleCopyJsonTemplate();
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center gap-2"
                >
                  <Copy className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>Copy Song JSON Template</span>
                </button>
                <div className="my-1 border-t border-[var(--border-subtle)]" />
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => {
                    setShowSongMenu(false);
                    setEditTitle(safeTitle);
                    setEditArtist(safeArtist);
                    setEditKey(safeKey);
                    setShowEditMetaModal(true);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[var(--bg-elevated)] disabled:opacity-40 text-[var(--text-primary)]"
                >
                  Edit song info
                </button>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => {
                    setShowSongMenu(false);
                    setShowAddSectionModal(true);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[var(--bg-elevated)] disabled:opacity-40 text-[var(--text-primary)]"
                >
                  Add section
                </button>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => {
                    setShowSongMenu(false);
                    openLyricsModal();
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[var(--bg-elevated)] disabled:opacity-40 text-[var(--text-primary)]"
                >
                  Edit lyrics
                </button>
                <div className="my-1 border-t border-[var(--border-subtle)]" />
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => {
                    setShowSongMenu(false);
                    onDeleteSong();
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-red-500/10 disabled:opacity-40 text-red-500"
                >
                  Delete song
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {toastMessage && (
        <div className="mt-3 px-4 py-2 rounded-xl bg-[var(--accent-amber-tint)] border border-[#E5A958]/50 text-xs text-[var(--accent-amber-text)] flex items-center gap-2">
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Interactive Metadata Badges */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={isLocked}
          onClick={() => {
            if (isLocked) return;
            setKeyLabelOnly(false);
            setKeyLabelQuality(isMinorKey(displayKey) ? 'minor' : 'major');
            setShowKeyPickerModal(true);
          }}
          title={isLocked ? 'Unlock screen to change key' : 'Tap to change key & auto-transpose all chords'}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] hover:border-[#E5A958]/70 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed border border-[var(--border-subtle)] text-[13px] font-medium text-[var(--text-primary)] tabular-nums shadow-xs transition"
        >
          <span>Key {displayKey}</span>
          {!isLocked && <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />}
        </button>

        <button
          type="button"
          disabled={isLocked}
          onClick={() => {
            if (isLocked) return;
            setDraftSongBpm(Math.max(30, Math.min(300, Math.round(safeBpm))));
            setShowBpmPickerModal(true);
          }}
          title={isLocked ? 'Unlock screen to change BPM' : 'Tap to edit song BPM'}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] hover:border-[#E5A958]/70 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed border border-[var(--border-subtle)] text-[13px] font-medium text-[var(--text-primary)] tabular-nums shadow-xs transition"
        >
          <span>{safeBpm} bpm</span>
          {!isLocked && <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />}
        </button>

        <button
          type="button"
          disabled={isLocked}
          onClick={() => {
            if (isLocked) return;
            setCustomMeterBeats(Math.max(1, Math.min(16, parseMeterBeats(safeTimeSignature))));
            const parts = safeTimeSignature.split('/');
            const unit = parts[1];
            setCustomMeterUnit(
              unit === '2' || unit === '4' || unit === '8' || unit === '16' ? unit : '4'
            );
            setShowMeterPickerModal(true);
          }}
          title={isLocked ? 'Unlock screen to change time signature' : 'Tap to change time signature'}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] hover:border-[#E5A958]/70 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed border border-[var(--border-subtle)] text-[13px] font-medium text-[var(--text-primary)] tabular-nums shadow-xs transition"
        >
          <span>{safeTimeSignature}</span>
          {!isLocked && <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />}
        </button>

        <span className="text-[13px] text-[var(--text-muted)] pl-1 tabular-nums">{totalBars} bars</span>
      </div>

      {/* Collapsible Transpose & Time Signature Card (tied to Cues & Settings toggle) */}
      <div
        aria-hidden={!isSettingsCardOpen}
        className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-in-out ${
          isSettingsCardOpen
            ? 'grid-rows-[1fr] opacity-100 mt-5'
            : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="rounded-3xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium tracking-[0.2em] text-[var(--text-muted)] uppercase">
                  FULL SONG TRANSPOSE
                </p>
                <div className="flex items-baseline gap-2.5 mt-1">
                  <span className="font-serif-display text-[26px] font-bold text-[var(--text-primary)]">
                    {displayKey}
                  </span>
                  <span className="text-[14px] text-[var(--text-muted)]">every chord</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="text-[11px] tracking-[0.18em] text-[var(--text-muted)] uppercase mr-1">
                  ALL
                </span>
                <button
                  type="button"
                  disabled={isLocked}
                  tabIndex={isSettingsCardOpen ? undefined : -1}
                  onClick={() => onTransposeChange(-1)}
                  aria-label="Transpose down one semitone"
                  className="w-9 h-9 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] disabled:opacity-40 border border-[var(--border-subtle)] text-[var(--text-primary)] text-lg flex items-center justify-center transition"
                >
                  −
                </button>
                <span className="w-6 text-center text-[15px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {safeTranspose > 0 ? `+${safeTranspose}` : safeTranspose}
                </span>
                <button
                  type="button"
                  disabled={isLocked}
                  tabIndex={isSettingsCardOpen ? undefined : -1}
                  onClick={() => onTransposeChange(1)}
                  aria-label="Transpose up one semitone"
                  className="w-9 h-9 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] disabled:opacity-40 border border-[var(--border-subtle)] text-[var(--text-primary)] text-lg flex items-center justify-center transition"
                >
                  +
                </button>
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)]" />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium tracking-[0.2em] text-[var(--text-muted)] uppercase">
                  TIME SIGNATURE
                </p>
                <p className="text-[13px] text-[var(--text-muted)] mt-1">
                  Whole song · drives the metronome
                </p>
              </div>

              <div className="flex items-center gap-2">
                {(['4/4', '3/4', '6/8'] as TimeSignature[]).map((ts) => {
                  const active = safeTimeSignature === ts;
                  return (
                    <button
                      key={ts}
                      type="button"
                      disabled={isLocked}
                      tabIndex={isSettingsCardOpen ? undefined : -1}
                      onClick={() => onTimeSignatureChange(ts)}
                      className={`px-3.5 py-2 rounded-full text-[13px] font-semibold tabular-nums transition ${
                        active
                          ? 'bg-[var(--accent-amber-tint)] border border-[#E5A958] text-[var(--accent-amber-text)]'
                          : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      } disabled:opacity-50`}
                    >
                      {ts}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Screen Lock Banner */}
      {isLocked && (
        <div className="mt-4 rounded-2xl bg-[var(--accent-amber-banner)] border border-[#E5A958]/50 px-4 py-3 text-[13px] leading-relaxed text-[var(--accent-amber-text)]">
          Screen lock is on — chord editing, transpose and tempo are frozen. Scrolling and playback still work.
        </div>
      )}

      {/* Chord Sheet | Synth & Backing | Lyrics Switcher */}
      <div className="mt-5 p-1 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] grid grid-cols-3 gap-1 shadow-xs">
        <button
          type="button"
          onClick={() => setTab('chords')}
          className={`py-2.5 px-2 rounded-full text-[11px] sm:text-[13px] font-bold tracking-[0.08em] sm:tracking-[0.12em] uppercase transition whitespace-nowrap truncate ${
            tab === 'chords'
              ? 'bg-[#E5A958] text-[#121212]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          Chord Sheet
        </button>
        <button
          type="button"
          onClick={() => {
            if (!isPro) {
              onRequirePro('Synth & Backing is a Chordbook Pro feature. Upgrade to unlock backing instruments.');
              return;
            }
            setTab('synth');
          }}
          className={`py-2.5 px-2 rounded-full text-[11px] sm:text-[13px] font-bold tracking-[0.06em] sm:tracking-[0.1em] uppercase transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap truncate ${
            tab === 'synth' && isPro
              ? 'bg-[#E5A958] text-[#121212]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          {isPro ? (
            <span
              aria-label={synthSettings.masterEnabled ? 'Synth active' : 'Synth off'}
              className={`w-2.5 h-2.5 rounded-full shrink-0 transition-all ${
                synthSettings.masterEnabled
                  ? tab === 'synth'
                    ? 'bg-emerald-300 ring-1 ring-emerald-950/35 shadow-[0_0_10px_rgba(16,185,129,0.95)]'
                    : 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)] ring-2 ring-emerald-400/30'
                  : tab === 'synth'
                  ? 'bg-[#121212]/35'
                  : 'bg-zinc-500/45'
              }`}
            />
          ) : (
            <Lock className="w-3 h-3 text-[var(--accent-amber-text)] shrink-0" />
          )}
          <span className="truncate">Synth &amp; Backing</span>
          {!isPro && (
            <span className="px-1 py-0.2 rounded bg-[var(--accent-amber-tint-strong)] border border-[#E5A958]/40 text-[9px] font-extrabold text-[var(--accent-amber-text)] shrink-0">
              PRO
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('lyrics')}
          className={`py-2.5 px-2 rounded-full text-[11px] sm:text-[13px] font-bold tracking-[0.08em] sm:tracking-[0.12em] uppercase transition whitespace-nowrap truncate ${
            tab === 'lyrics'
              ? 'bg-[#E5A958] text-[#121212]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          Lyrics
        </button>
      </div>

      {/* CHORD SHEET TAB */}
      {tab === 'chords' ? (
        <div className="mt-5 space-y-4">
          {playableSections.length > 0 && (
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-[11px] font-semibold tracking-[0.18em] uppercase text-[var(--text-muted)]">
                Sections ({playableSections.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  if (allSectionsCollapsed) {
                    setCollapsedSections({});
                  } else {
                    const next: Record<string, boolean> = {};
                    playableSections.forEach((s) => {
                      next[s.id] = true;
                    });
                    setCollapsedSections(next);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-primary)] transition shadow-xs"
              >
                {allSectionsCollapsed ? (
                  <>
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--accent-amber-text)]" />
                    <span>Expand All</span>
                  </>
                ) : (
                  <>
                    <ChevronUp className="w-3.5 h-3.5 text-[var(--accent-amber-text)]" />
                    <span>Collapse All</span>
                  </>
                )}
              </button>
            </div>
          )}

          {safeSections.map((section: Section) => {
            if (!section) return null;
            const sectionName = section.name || 'Section';
            const sectionBars = Array.isArray(section.bars) ? section.bars.filter(Boolean) : [];
            if (section.isReference) {
              const targetSection = safeSections.find(
                (s) =>
                  s &&
                  !s.isReference &&
                  (s.id === section.referenceTargetId ||
                    (s.name || '').toLowerCase() === sectionName.toLowerCase())
              );
              return (
                <section
                  key={section.id}
                  className="rounded-3xl bg-[var(--bg-panel)] border border-dashed border-[var(--border-subtle)] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 shadow-xs"
                >
                  <div className="min-w-0">
                    <h2 className="font-serif-display text-[19px] font-bold text-[var(--text-primary)] truncate">
                      ({sectionName})
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Reference block · plays without duplicating bars
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {targetSection && (
                      <button
                        type="button"
                        onClick={() => onPlaySection(targetSection.id)}
                        aria-label={`Play ${sectionName}`}
                        className="w-9 h-9 rounded-full hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--accent-amber-text)] flex items-center justify-center transition"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => onDeleteSection(section.id)}
                      aria-label={`Delete reference ${sectionName}`}
                      className="w-9 h-9 rounded-full hover:bg-red-500/10 disabled:opacity-35 text-red-500 flex items-center justify-center transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </section>
              );
            }

            const secBarCount = sectionBars.reduce(
              (acc, b) => acc + (b?.repeat && b.repeat > 1 ? b.repeat : 1),
              0
            );
            const sectionStartBarNum = runningBarNum;
            runningBarNum += secBarCount;
            let localRunningBarNum = sectionStartBarNum;

            const isCollapsed = Boolean(collapsedSections[section.id]);
            const secTranspose = safeTranspose + (section.transpose || 0);
            const isRepeatOn = Boolean(section.repeat);
            const repeatCount = Math.max(2, section.repeatCount ?? 2);
            const passRule = section.lastBarCuePassRule ?? 'all';
            const passPrintBadge = isRepeatOn
              ? formatLastBarCuePassPrintBadge(passRule, repeatCount)
              : null;

            const selectRuleValue =
              passRule === 'all'
                ? 'all'
                : passRule === 'first' || passRule === 1
                ? 'first'
                : passRule === 'last' || passRule === repeatCount
                ? 'last'
                : String(passRule);

            const voiceCuePassRule = section.voiceCuePassRule ?? 'all';
            const voiceCueSelectValue =
              voiceCuePassRule === 'all'
                ? 'all'
                : voiceCuePassRule === 'first' || voiceCuePassRule === 1
                ? 'first'
                : voiceCuePassRule === 'last' || voiceCuePassRule === repeatCount
                ? 'last'
                : String(voiceCuePassRule);

            const sectionEffectiveBpm =
              Number.isFinite(Number(section.bpm)) && Number(section.bpm) > 0
                ? Number(section.bpm)
                : safeBpm;
            const sectionEffectiveMeter = (section.meter || safeTimeSignature) as BarMeter;
            const hasCustomSectionTiming =
              section.bpm !== undefined || section.meter !== undefined;

            return (
              <section
                key={section.id}
                className="rounded-3xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-3.5 sm:p-5 relative shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-serif-display text-[18px] sm:text-[22px] font-bold text-[var(--text-primary)] whitespace-nowrap truncate leading-snug">
                      {sectionName}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <SectionLayerDotsCluster
                        section={section}
                        disabled={isLocked}
                        onOpen={(layer) => onOpenSectionLayer(section.id, layer)}
                      />
                      {isRepeatOn && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--accent-amber-tint)] border border-[#E5A958]/60 text-[10px] sm:text-[11px] font-bold text-[var(--accent-amber-text)] tabular-nums">
                          ||: :|| ×{repeatCount}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        setEditingSectionTiming({
                          id: section.id,
                          name: sectionName,
                          bpm: sectionEffectiveBpm,
                          meter: sectionEffectiveMeter,
                          hasCustomBpm: section.bpm !== undefined,
                          hasCustomMeter: section.meter !== undefined,
                        })
                      }
                      title={isLocked ? undefined : 'Tap to edit section tempo & time signature'}
                      className={`mt-1 text-[12px] sm:text-[13px] tabular-nums truncate max-w-full inline-flex items-center gap-1.5 transition ${
                        hasCustomSectionTiming
                          ? 'text-[var(--accent-amber-text)] font-medium'
                          : 'text-[var(--text-muted)]'
                      } hover:text-[var(--accent-amber-text)] disabled:cursor-default disabled:hover:text-[var(--text-muted)]`}
                    >
                      <span>
                        {sectionEffectiveBpm} bpm · {sectionEffectiveMeter} · {secBarCount}{' '}
                        {secBarCount === 1 ? 'bar' : 'bars'}
                      </span>
                      {!isLocked && <Edit3 className="w-3 h-3 opacity-60 shrink-0" />}
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5 sm:gap-1 relative shrink-0">
                    <button
                      type="button"
                      onClick={() => onPlaySection(section.id)}
                      aria-label={`Play ${section.name}`}
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-full hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--accent-amber-text)] flex items-center justify-center transition"
                    >
                      <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => onAddBarToSection(section.id)}
                      aria-label={`Add bar to ${section.name}`}
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-full hover:bg-[var(--bg-elevated)] disabled:opacity-35 text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center transition"
                    >
                      <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        setActiveSectionMenuId((prev) =>
                          prev === section.id ? null : section.id
                        )
                      }
                      aria-label={`Options for ${section.name}`}
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-full hover:bg-[var(--bg-elevated)] disabled:opacity-35 text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center transition"
                    >
                      <MoreVertical className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedSections((prev) => ({
                          ...prev,
                          [section.id]: !prev[section.id],
                        }))
                      }
                      aria-expanded={!isCollapsed}
                      aria-label={
                        isCollapsed ? `Expand ${section.name}` : `Collapse ${section.name}`
                      }
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[var(--bg-recessed)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center transition"
                    >
                      {isCollapsed ? (
                        <ChevronDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      ) : (
                        <ChevronUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      )}
                    </button>

                    {activeSectionMenuId === section.id && (
                      <>
                        <div
                          className="fixed inset-0 z-30"
                          onClick={() => setActiveSectionMenuId(null)}
                        />
                        <div className="absolute right-0 top-10 z-40 w-44 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-xl py-1.5 text-sm">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSectionMenuId(null);
                              setRenamingSection({ id: section.id, name: section.name });
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                          >
                            Rename section
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSectionMenuId(null);
                              setEditingSectionTiming({
                                id: section.id,
                                name: sectionName,
                                bpm: sectionEffectiveBpm,
                                meter: sectionEffectiveMeter,
                                hasCustomBpm: section.bpm !== undefined,
                                hasCustomMeter: section.meter !== undefined,
                              });
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                          >
                            Edit Section Tempo/Beats
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSectionMenuId(null);
                              onDuplicateSection(section.id);
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                          >
                            Duplicate section
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSectionMenuId(null);
                              onCopyReferenceSection(section.id);
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                          >
                            Copy reference
                          </button>
                          <div className="my-1 border-t border-[var(--border-subtle)]" />
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSectionMenuId(null);
                              onDeleteSection(section.id);
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-red-500/10 text-red-500"
                          >
                            Delete section
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Collapsible Section Body (4-column Bar Grid + Repeat Control) */}
                <div
                  aria-hidden={isCollapsed}
                  className={`grid transition-[grid-template-rows,opacity] duration-250 ease-in-out ${
                    isCollapsed
                      ? 'grid-rows-[0fr] opacity-0 pointer-events-none'
                      : 'grid-rows-[1fr] opacity-100'
                  }`}
                >
                  <div className="min-h-0 overflow-hidden">
                    {/* 4-column Bar Grid */}
                    <div className="mt-4 grid grid-cols-4 gap-2.5">
                      {sectionBars.map((bar: Bar, barIdx: number) => {
                        const barNum = localRunningBarNum + 1;
                        const repeats = bar.repeat && bar.repeat > 1 ? bar.repeat : 1;
                        localRunningBarNum += repeats;

                        const isFirstInRepeat = isRepeatOn && barIdx === 0;
                        const isLastInRepeat = isRepeatOn && barIdx === sectionBars.length - 1;

                        const isBarActive = isPlaying && activeBarId === bar.id;
                        const isSplit = hasBeatSplits(bar);
                        const displayChord = formatBarChordsSummary(bar, secTranspose, displayKey);

                        return (
                          <button
                            key={bar.id}
                            ref={isBarActive && !isCollapsed ? activeBarRef : undefined}
                            type="button"
                            disabled={isLocked}
                            tabIndex={isCollapsed ? -1 : undefined}
                            onClick={() => onOpenBarEditor(section.id, bar.id)}
                            className={`relative min-h-[82px] rounded-2xl border p-2.5 flex flex-col items-center justify-center transition text-center overflow-hidden ${
                              isBarActive
                                ? 'bg-[var(--accent-amber-tint-strong)] border-[#E5A958] ring-2 ring-[#E5A958]/35'
                                : 'bg-[var(--bg-recessed)] hover:bg-[var(--bg-bar-hover)] border-[var(--border-subtle)]'
                            } disabled:cursor-default`}
                          >
                            <span className="absolute top-2 left-2.5 flex items-center gap-1 text-[11px] font-medium text-[var(--text-subtle)] tabular-nums">
                              <span>{barNum}</span>
                              {isFirstInRepeat && (
                                <span className="font-mono text-[11px] font-bold text-[var(--accent-amber-text)]">
                                  ||:
                                </span>
                              )}
                            </span>

                            {(repeats > 1 || isLastInRepeat) && (
                              <span className="absolute top-2 right-2 flex items-center gap-1 text-[10px] font-semibold text-[var(--accent-amber-text)] tabular-nums">
                                {repeats > 1 && <span>×{repeats}</span>}
                                {isLastInRepeat && (
                                  <span className="font-mono text-[11px] font-bold">
                                    :||
                                  </span>
                                )}
                              </span>
                            )}

                            <ChordDisplay
                              chordText={displayChord}
                              size="sm"
                              className={`font-serif-display ${
                                isSplit ? 'text-[14px] sm:text-[16px]' : 'text-[18px] sm:text-[20px]'
                              } font-semibold mt-1 leading-tight max-w-full ${
                                isBarActive ? 'text-[var(--accent-amber-text)]' : 'text-[var(--text-primary)]'
                              }`}
                            />

                            {bar.lyrics && (
                              <span className="text-[10px] font-sinhala text-[var(--text-muted)] mt-1 truncate max-w-full">
                                {bar.lyrics}
                              </span>
                            )}

                            {(bar.cue || bar.voiceCountLocked) && (
                              <span className="text-[10px] text-[var(--accent-amber-text)] mt-0.5 truncate max-w-full">
                                {bar.cue ? bar.cue : 'count'}
                                {bar.customCueId && bar.customCuePassRule
                                  ? formatCustomCuePassBadge(bar.customCuePassRule)
                                    ? ` ${formatCustomCuePassBadge(bar.customCuePassRule)}`
                                    : ''
                                  : isLastInRepeat && passPrintBadge
                                  ? ` ${passPrintBadge}`
                                  : ''}
                              </span>
                            )}

                            {((bar.meter && bar.meter !== sectionEffectiveMeter) ||
                              (bar.tempo !== undefined && bar.tempo !== sectionEffectiveBpm)) && (
                              <span className="text-[9px] text-[var(--accent-amber-text)] mt-0.5 tabular-nums">
                                {bar.meter && bar.meter !== sectionEffectiveMeter
                                  ? `${parseMeterBeats(bar.meter)}b`
                                  : ''}
                                {bar.meter &&
                                bar.meter !== sectionEffectiveMeter &&
                                bar.tempo !== undefined &&
                                bar.tempo !== sectionEffectiveBpm
                                  ? ' · '
                                  : ''}
                                {bar.tempo !== undefined && bar.tempo !== sectionEffectiveBpm
                                  ? `${bar.tempo}`
                                  : ''}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Per-Section Repeat ||: :|| Control & Last-Bar Voice Count Selector */}
                    <div className="mt-3.5 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isLocked}
                          tabIndex={isCollapsed ? -1 : undefined}
                          onClick={() =>
                            onUpdateSectionRepeat(section.id, {
                              repeat: !isRepeatOn,
                              repeatCount: !isRepeatOn
                                ? Math.max(2, section.repeatCount ?? 2)
                                : section.repeatCount,
                              lastBarCuePassRule: section.lastBarCuePassRule ?? 'all',
                            })
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition disabled:opacity-40 ${
                            isRepeatOn
                              ? 'bg-[var(--accent-amber-tint)] border-[#E5A958] text-[var(--accent-amber-text)]'
                              : 'bg-[var(--bg-recessed)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Repeat className="w-3.5 h-3.5" />
                          <span>Repeat ||: :||</span>
                        </button>

                        {isRepeatOn && (
                          <div className="inline-flex items-center gap-1 px-1.5 py-1 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)]">
                            <button
                              type="button"
                              disabled={isLocked || repeatCount <= 2}
                              tabIndex={isCollapsed ? -1 : undefined}
                              onClick={() => {
                                const next = Math.max(2, repeatCount - 1);
                                const nextRule =
                                  typeof passRule === 'number' && passRule > next ? 'last' : passRule;
                                const nextVoiceRule =
                                  typeof voiceCuePassRule === 'number' && voiceCuePassRule > next
                                    ? 'last'
                                    : voiceCuePassRule;
                                onUpdateSectionRepeat(section.id, {
                                  repeatCount: next,
                                  lastBarCuePassRule: nextRule,
                                  voiceCuePassRule: nextVoiceRule,
                                });
                              }}
                              aria-label="Decrease section repeats"
                              className="w-6 h-6 rounded-lg hover:bg-[var(--bg-elevated)] disabled:opacity-35 text-[var(--text-primary)] text-xs font-bold flex items-center justify-center"
                            >
                              −
                            </button>
                            <span className="px-1.5 text-xs font-bold text-[var(--accent-amber-text)] tabular-nums">
                              ×{repeatCount}
                            </span>
                            <button
                              type="button"
                              disabled={isLocked || repeatCount >= 8}
                              tabIndex={isCollapsed ? -1 : undefined}
                              onClick={() =>
                                onUpdateSectionRepeat(section.id, {
                                  repeatCount: Math.min(8, repeatCount + 1),
                                })
                              }
                              aria-label="Increase section repeats"
                              className="w-6 h-6 rounded-lg hover:bg-[var(--bg-elevated)] disabled:opacity-35 text-[var(--text-primary)] text-xs font-bold flex items-center justify-center"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </div>

                      {isRepeatOn && (
                        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                          <div className="flex items-center gap-2 min-w-0 max-w-full">
                            <label
                              htmlFor={`pass-rule-${section.id}`}
                              className="text-[10px] font-medium tracking-[0.14em] uppercase text-[var(--text-muted)] whitespace-nowrap"
                            >
                              Last-bar cue
                            </label>
                            <select
                              id={`pass-rule-${section.id}`}
                              disabled={isLocked}
                              tabIndex={isCollapsed ? -1 : undefined}
                              value={selectRuleValue}
                              onChange={(e) => {
                                const val = e.target.value;
                                const nextRule: LastBarCuePassRule =
                                  val === 'all' || val === 'first' || val === 'last'
                                    ? val
                                    : Number(val);
                                onUpdateSectionRepeat(section.id, {
                                  lastBarCuePassRule: nextRule,
                                });
                              }}
                              className="h-8 px-2.5 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] focus:border-[#E5A958] focus:outline-none disabled:opacity-45"
                            >
                              <option value="all">All times</option>
                              <option value="first">1st time only</option>
                              <option value="last">
                                {repeatCount === 2
                                  ? '2nd time only (Last time)'
                                  : `${formatPassOrdinal(repeatCount)} time only (Last time)`}
                              </option>
                              {repeatCount > 2 &&
                                Array.from({ length: repeatCount }, (_, i) => i + 1)
                                  .filter((p) => p > 1 && p < repeatCount)
                                  .map((passNum) => (
                                    <option key={passNum} value={String(passNum)}>
                                      {formatPassOrdinal(passNum)} pass only
                                    </option>
                                  ))}
                            </select>
                          </div>

                          <div className="flex items-center gap-2 min-w-0 max-w-full">
                            <label
                              htmlFor={`voice-cue-pass-${section.id}`}
                              className="text-[10px] font-medium tracking-[0.14em] uppercase text-[var(--text-muted)] whitespace-nowrap"
                            >
                              Voice cue pass
                            </label>
                            <select
                              id={`voice-cue-pass-${section.id}`}
                              disabled={isLocked}
                              tabIndex={isCollapsed ? -1 : undefined}
                              value={voiceCueSelectValue}
                              onChange={(e) => {
                                const val = e.target.value;
                                const nextRule: LastBarCuePassRule =
                                  val === 'all' || val === 'first' || val === 'last'
                                    ? val
                                    : Number(val);
                                onUpdateSectionRepeat(section.id, {
                                  voiceCuePassRule: nextRule,
                                });
                              }}
                              className="h-8 px-2.5 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] focus:border-[#E5A958] focus:outline-none disabled:opacity-45"
                            >
                              <option value="all">All times</option>
                              <option value="first">1st pass only</option>
                              {repeatCount > 2 &&
                                Array.from({ length: repeatCount }, (_, i) => i + 1)
                                  .filter((p) => p > 1 && p < repeatCount)
                                  .map((passNum) => (
                                    <option key={passNum} value={String(passNum)}>
                                      Pass {passNum}
                                    </option>
                                  ))}
                              <option value="last">
                                {repeatCount === 2
                                  ? '2nd pass (Repeat)'
                                  : `Final pass (Pass ${repeatCount})`}
                              </option>
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            );
          })}

          {/* Bottom Controls UI (2-column Add section + Arrange (N), then 3-column PDF / Audio / Project) */}
          <div className="pt-1 space-y-2.5">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isLocked}
                onClick={() => setShowAddSectionModal(true)}
                className="h-12 px-4 rounded-2xl border border-dashed border-[var(--border-subtle)] hover:border-[#E5A958]/70 disabled:opacity-40 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--accent-amber-text)] flex items-center justify-center gap-2 transition"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">Add section</span>
              </button>

              <button
                type="button"
                onClick={() => setShowArrangeModal(true)}
                className="h-12 px-4 rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] flex items-center justify-center gap-2 transition shadow-xs"
              >
                <ListOrdered className="w-4 h-4 text-[var(--accent-amber-text)] shrink-0" />
                <span className="whitespace-nowrap tabular-nums">
                  Arrange ({safeSections.length})
                </span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setShowPrintSheetModal(true)}
                className="h-12 px-3 rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] flex items-center justify-center gap-2 transition shadow-xs"
              >
                <FileText className="w-4 h-4 text-[#E5A958] shrink-0" />
                <span className="whitespace-nowrap">PDF sheet</span>
              </button>

              <button
                type="button"
                onClick={onOpenExportAudio}
                className="h-12 px-3 rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] flex items-center justify-center gap-2 transition shadow-xs"
              >
                <FileAudio className="w-4 h-4 text-[#E5A958] shrink-0" />
                <span className="whitespace-nowrap">Audio track</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onExportSongProject();
                  showToast('Song Project JSON exported');
                }}
                className="h-12 px-3 rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] flex items-center justify-center gap-2 transition shadow-xs"
              >
                <FolderDown className="w-4 h-4 text-[#E5A958] shrink-0" />
                <span className="whitespace-nowrap">Project</span>
              </button>
            </div>
          </div>
        </div>
      ) : tab === 'synth' ? (
        <SynthBackingTab
          song={song}
          isPlaying={isPlaying}
          activeBarId={activeBarId}
          metronomeSettings={metronomeSettings}
          synthSettings={synthSettings}
          onUpdateSynthSettings={onUpdateSynthSettings}
          onSeekToBarId={onSeekToBarId}
          onOpenSectionLayer={onOpenSectionLayer}
          onOpenExportAudio={onOpenExportAudio}
        />
      ) : (
        /* LYRICS TAB */
        <div className="mt-5 rounded-3xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-6 space-y-6 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium tracking-[0.2em] text-[var(--text-muted)] uppercase">
              SONG LYRICS
            </span>
            {!isLocked && (
              <button
                type="button"
                onClick={openLyricsModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--accent-amber-text)]"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit lyrics</span>
              </button>
            )}
          </div>

          {safeLyrics.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No lyrics added yet.</p>
          ) : (
            safeLyrics.map((lyr, lyrIdx) => {
              const currentPlayingSection = safeSections.find((s) => s?.id === activeSectionId);
              const lyrLabel = lyr?.label || `Section ${lyrIdx + 1}`;
              const lyrLines = Array.isArray(lyr?.lines) ? lyr.lines : [];
              const isHighlighted =
                isPlaying &&
                currentPlayingSection &&
                (currentPlayingSection.name || '').toLowerCase().includes(lyrLabel.toLowerCase());

              return (
                <div
                  key={lyr?.id || lyrIdx}
                  className={`rounded-2xl transition ${
                    isHighlighted ? 'bg-[var(--accent-amber-tint)] p-4 border border-[#E5A958]/50' : ''
                  }`}
                >
                  <h3 className="text-[16px] font-medium text-[var(--text-muted)] mb-2.5">
                    {lyrLabel}
                  </h3>
                  <div className="font-sinhala space-y-1.5 text-[18px] leading-[1.7] text-[var(--text-primary)]">
                    {lyrLines.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Add Section Modal */}
      {showAddSectionModal && (
        <div
          style={{ backgroundColor: 'var(--bg-backdrop)' }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newSectionName.trim()) return;
              onAddSection(newSectionName.trim());
              setNewSectionName('');
              setShowAddSectionModal(false);
            }}
            className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-xl font-bold text-[var(--text-primary)]">Add section</h3>
              <button
                type="button"
                onClick={() => setShowAddSectionModal(false)}
                className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={newSectionName}
              onChange={(e) => setNewSectionName(e.target.value)}
              placeholder="e.g. Verse 3, Bridge, Interlude"
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:border-[#E5A958] focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {['Intro', 'Chorus', 'Verse 1', 'Inter 1', 'Bridge', 'Solo', 'Outro'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNewSectionName(preset)}
                  className="px-3 py-1 rounded-full bg-[var(--bg-elevated)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  {preset}
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="w-full h-11 rounded-full bg-[#E5A958] text-[#121212] font-semibold text-sm"
            >
              Add section
            </button>
          </form>
        </div>
      )}

      {/* Rename Section Modal */}
      {renamingSection && (
        <div
          style={{ backgroundColor: 'var(--bg-backdrop)' }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!renamingSection.name.trim()) return;
              onRenameSection(renamingSection.id, renamingSection.name.trim());
              setRenamingSection(null);
            }}
            className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-xl font-bold text-[var(--text-primary)]">Rename section</h3>
              <button
                type="button"
                onClick={() => setRenamingSection(null)}
                className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={renamingSection.name}
              onChange={(e) => setRenamingSection({ ...renamingSection, name: e.target.value })}
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:border-[#E5A958] focus:outline-none"
            />
            <button
              type="submit"
              className="w-full h-11 rounded-full bg-[#E5A958] text-[#121212] font-semibold text-sm"
            >
              Save name
            </button>
          </form>
        </div>
      )}

      {/* Edit Section Tempo / Beats Modal */}
      {editingSectionTiming && (
        <div
          style={{ backgroundColor: 'var(--bg-backdrop)' }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clampedBpm = Math.max(
                20,
                Math.min(300, Math.round(Number(editingSectionTiming.bpm) || safeBpm))
              );
              onUpdateSectionTempoMeter(editingSectionTiming.id, {
                bpm: clampedBpm,
                meter: editingSectionTiming.meter,
              });
              setEditingSectionTiming(null);
            }}
            className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-serif-display text-xl font-bold text-[var(--text-primary)] truncate">
                  Section Tempo &amp; Beats
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                  {editingSectionTiming.name} · applies to all bars
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSectionTiming(null)}
                aria-label="Close section tempo editor"
                className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tempo (BPM) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="section-tempo-bpm-input"
                  className="text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase"
                >
                  Tempo (BPM)
                </label>
                <span className="text-xs text-[var(--text-subtle)] tabular-nums">
                  Song: {safeBpm} bpm
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEditingSectionTiming((prev) =>
                      prev ? { ...prev, bpm: Math.max(20, prev.bpm - 1) } : null
                    )
                  }
                  aria-label="Decrease section BPM"
                  className="w-10 h-10 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-lg font-semibold hover:border-[#E5A958] transition"
                >
                  −
                </button>
                <input
                  id="section-tempo-bpm-input"
                  type="number"
                  min={20}
                  max={300}
                  value={editingSectionTiming.bpm}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setEditingSectionTiming((prev) =>
                      prev ? { ...prev, bpm: Number.isFinite(val) ? val : prev.bpm } : null
                    );
                  }}
                  className="flex-1 h-10 px-3 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-center text-base font-bold text-[var(--accent-amber-text)] tabular-nums focus:border-[#E5A958] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setEditingSectionTiming((prev) =>
                      prev ? { ...prev, bpm: Math.min(300, prev.bpm + 1) } : null
                    )
                  }
                  aria-label="Increase section BPM"
                  className="w-10 h-10 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-lg font-semibold hover:border-[#E5A958] transition"
                >
                  +
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[70, 80, 90, 100, 110, 120, 130, 140].map((presetBpm) => (
                  <button
                    key={presetBpm}
                    type="button"
                    onClick={() =>
                      setEditingSectionTiming((prev) => (prev ? { ...prev, bpm: presetBpm } : null))
                    }
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-medium tabular-nums transition ${
                      editingSectionTiming.bpm === presetBpm
                        ? 'bg-[var(--accent-amber-tint)] border-[#E5A958] text-[var(--accent-amber-text)]'
                        : 'bg-[var(--bg-recessed)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {presetBpm}
                  </button>
                ))}
              </div>
            </div>

            {/* Time Signature (Beats) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                  Time Signature (Beats)
                </span>
                <span className="text-xs text-[var(--text-subtle)] tabular-nums">
                  Song: {safeTimeSignature}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(['4/4', '3/4', '2/4', '6/8', '5/4', '7/8', '9/8', '12/8'] as BarMeter[]).map(
                  (meterOpt) => {
                    const active = editingSectionTiming.meter === meterOpt;
                    return (
                      <button
                        key={meterOpt}
                        type="button"
                        onClick={() =>
                          setEditingSectionTiming((prev) =>
                            prev ? { ...prev, meter: meterOpt } : null
                          )
                        }
                        className={`h-9 rounded-xl border text-xs font-semibold tabular-nums transition ${
                          active
                            ? 'bg-[var(--accent-amber-tint)] border-[#E5A958] text-[var(--accent-amber-text)]'
                            : 'bg-[var(--bg-recessed)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                        }`}
                      >
                        {meterOpt}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Updates all bars in this section at once. You can still tap any individual bar to override its tempo or beats.
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateSectionTempoMeter(editingSectionTiming.id, {
                    bpm: undefined,
                    meter: undefined,
                  });
                  setEditingSectionTiming(null);
                }}
                className="px-3.5 h-11 rounded-full bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition shrink-0"
              >
                Reset
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-full bg-[#E5A958] text-[#121212] font-semibold text-sm hover:bg-[#ecb66c] transition"
              >
                Apply to Section
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Key Picker & Auto-Transpose Modal */}
      {showKeyPickerModal && (() => {
        const currentIsMinor = isMinorKey(displayKey);
        const visibleQuality: 'major' | 'minor' = keyLabelOnly
          ? keyLabelQuality
          : currentIsMinor
          ? 'minor'
          : 'major';
        const keysToDisplay = visibleQuality === 'minor' ? MINOR_KEYS : MAJOR_KEYS;

        return (
          <div
            style={{ backgroundColor: 'var(--bg-backdrop)' }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowKeyPickerModal(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-5 shadow-2xl max-h-[85vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium tracking-[0.2em] text-[var(--accent-amber-text)] uppercase">
                    {keyLabelOnly ? 'Fix Key Label Only' : 'Auto-Transpose Song'}
                  </p>
                  <h3 className="font-serif-display text-xl font-bold text-[var(--text-primary)] mt-0.5">
                    {visibleQuality === 'minor' ? 'Select Minor Key' : 'Select Major Key'}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Currently <span className="font-semibold text-[var(--text-primary)]">Key {displayKey}</span> ·{' '}
                    {keyLabelOnly
                      ? 'Changes only the displayed key label without altering chords.'
                      : visibleQuality === 'minor'
                      ? 'Minor-to-Minor transpose keeps every chord quality intact.'
                      : 'Major-to-Major transpose keeps every chord quality intact.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowKeyPickerModal(false)}
                  aria-label="Close key selector"
                  className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                  {visibleQuality === 'minor' ? 'Minor Keys' : 'Major Keys'}
                </p>
                <div
                  className={`grid gap-2 ${
                    visibleQuality === 'minor'
                      ? 'grid-cols-4 sm:grid-cols-6'
                      : 'grid-cols-5 sm:grid-cols-7'
                  }`}
                >
                  {keysToDisplay.map((k) => {
                    const active = displayKey === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => {
                          onChangeKey(k, keyLabelOnly);
                          setShowKeyPickerModal(false);
                          showToast(
                            keyLabelOnly
                              ? `Key label changed to Key ${k} (chords unchanged)`
                              : `Transposed all chords to Key ${k}`
                          );
                        }}
                        className={`h-10 rounded-xl border text-sm font-semibold transition active:scale-95 ${
                          active
                            ? 'bg-[var(--accent-amber-tint)] border-[#E5A958] text-[var(--accent-amber-text)]'
                            : 'bg-[var(--bg-recessed)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[#E5A958]/70 hover:bg-[var(--bg-elevated)]'
                        }`}
                      >
                        {k}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Label-Only Fix Toggle & Major/Minor Switch */}
              <div className="pt-3.5 border-t border-[var(--border-subtle)] space-y-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={keyLabelOnly}
                  onClick={() => {
                    setKeyLabelOnly((prev) => {
                      const next = !prev;
                      if (next) {
                        setKeyLabelQuality(currentIsMinor ? 'minor' : 'major');
                      }
                      return next;
                    });
                  }}
                  className="w-full flex items-center justify-between gap-3 text-left"
                >
                  <span className="text-xs font-medium text-[var(--text-primary)] leading-snug">
                    Change key label only (don&apos;t transpose chords)
                  </span>
                  <span
                    className={`w-9 h-5 rounded-full p-0.5 transition flex items-center shrink-0 ${
                      keyLabelOnly ? 'bg-[#E5A958]' : 'bg-[var(--border-subtle)]'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full bg-[var(--switch-knob)] shadow-xs transition-transform ${
                        keyLabelOnly ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>

                {keyLabelOnly && (
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() => setKeyLabelQuality('major')}
                      className={`h-8 rounded-lg text-xs font-semibold transition ${
                        keyLabelQuality === 'major'
                          ? 'bg-[var(--accent-amber-tint)] border border-[#E5A958] text-[var(--accent-amber-text)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Major
                    </button>
                    <button
                      type="button"
                      onClick={() => setKeyLabelQuality('minor')}
                      className={`h-8 rounded-lg text-xs font-semibold transition ${
                        keyLabelQuality === 'minor'
                          ? 'bg-[var(--accent-amber-tint)] border border-[#E5A958] text-[var(--accent-amber-text)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Minor
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Song Tempo (BPM) Editor Modal */}
      {showBpmPickerModal && (
        <div
          style={{ backgroundColor: 'var(--bg-backdrop)' }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowBpmPickerModal(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const clamped = Math.max(30, Math.min(300, Math.round(Number(draftSongBpm) || safeBpm)));
              onBpmChange(clamped);
              setShowBpmPickerModal(false);
              showToast(`Song tempo set to ${clamped} BPM`);
            }}
            className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium tracking-[0.2em] text-[var(--accent-amber-text)] uppercase">
                  Global Song Tempo
                </p>
                <h3 className="font-serif-display text-xl font-bold text-[var(--text-primary)] mt-0.5">
                  Edit BPM
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBpmPickerModal(false)}
                aria-label="Close BPM editor"
                className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDraftSongBpm((prev) => Math.max(30, (Number(prev) || 92) - 1))}
                aria-label="Decrease song BPM"
                className="w-11 h-11 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xl font-semibold hover:border-[#E5A958] transition shrink-0"
              >
                −
              </button>
              <input
                type="number"
                min={30}
                max={300}
                value={draftSongBpm}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setDraftSongBpm(Number.isFinite(val) ? val : 30);
                }}
                aria-label="Song BPM value"
                className="flex-1 h-11 px-3 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-center text-xl font-bold text-[var(--accent-amber-text)] tabular-nums focus:border-[#E5A958] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setDraftSongBpm((prev) => Math.min(300, (Number(prev) || 92) + 1))}
                aria-label="Increase song BPM"
                className="w-11 h-11 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xl font-semibold hover:border-[#E5A958] transition shrink-0"
              >
                +
              </button>
            </div>

            <div className="space-y-1.5">
              <input
                type="range"
                min={30}
                max={300}
                step={1}
                value={Math.max(30, Math.min(300, Math.round(Number(draftSongBpm) || 92)))}
                onChange={(e) => setDraftSongBpm(Number(e.target.value))}
                aria-label="Song BPM slider"
                className="amber-slider"
              />
              <div className="flex justify-between text-[11px] text-[var(--text-subtle)] tabular-nums">
                <span>30 BPM</span>
                <span>300 BPM</span>
              </div>
            </div>

            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Updates the bottom player bar and all sections inheriting the song tempo. Custom section BPM overrides are preserved.
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowBpmPickerModal(false)}
                className="px-4 h-11 rounded-full bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-full bg-[#E5A958] text-[#121212] font-semibold text-sm hover:bg-[#ecb66c] transition"
              >
                Apply BPM
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Song Time Signature Selector Modal */}
      {showMeterPickerModal && (
        <div
          style={{ backgroundColor: 'var(--bg-backdrop)' }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowMeterPickerModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium tracking-[0.2em] text-[var(--accent-amber-text)] uppercase">
                  Global Time Signature
                </p>
                <h3 className="font-serif-display text-xl font-bold text-[var(--text-primary)] mt-0.5">
                  Select Beats per Bar
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMeterPickerModal(false)}
                aria-label="Close time signature selector"
                className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {(['4/4', '3/4', '6/8', '2/4', '5/4', '7/8', '12/8'] as TimeSignature[]).map((ts) => {
                const active = safeTimeSignature === ts;
                return (
                  <button
                    key={ts}
                    type="button"
                    onClick={() => {
                      onTimeSignatureChange(ts);
                      setShowMeterPickerModal(false);
                      showToast(`Time signature set to ${ts}`);
                    }}
                    className={`h-11 rounded-xl border text-sm font-semibold tabular-nums transition active:scale-95 ${
                      active
                        ? 'bg-[var(--accent-amber-tint)] border-[#E5A958] text-[var(--accent-amber-text)]'
                        : 'bg-[var(--bg-recessed)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[#E5A958]/70 hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    {ts}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
              <p className="text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                Custom Beats per Bar
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCustomMeterBeats((b) => Math.max(1, b - 1))}
                  aria-label="Decrease custom beats"
                  className="w-10 h-10 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-lg font-semibold hover:border-[#E5A958] transition shrink-0"
                >
                  −
                </button>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={customMeterBeats}
                  onChange={(e) => {
                    const val = Math.round(Number(e.target.value));
                    if (Number.isFinite(val)) setCustomMeterBeats(Math.max(1, Math.min(16, val)));
                  }}
                  aria-label="Custom beats per bar"
                  className="w-16 h-10 px-2 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-center text-base font-bold text-[var(--accent-amber-text)] tabular-nums focus:border-[#E5A958] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setCustomMeterBeats((b) => Math.min(16, b + 1))}
                  aria-label="Increase custom beats"
                  className="w-10 h-10 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-lg font-semibold hover:border-[#E5A958] transition shrink-0"
                >
                  +
                </button>
                <select
                  value={customMeterUnit}
                  onChange={(e) =>
                    setCustomMeterUnit(e.target.value as '2' | '4' | '8' | '16')
                  }
                  aria-label="Custom beat unit"
                  className="h-10 px-2.5 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] tabular-nums focus:border-[#E5A958] focus:outline-none"
                >
                  <option value="2">/2</option>
                  <option value="4">/4</option>
                  <option value="8">/8</option>
                  <option value="16">/16</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const safeBeats = Math.max(1, Math.min(16, Math.round(customMeterBeats) || 4));
                    const nextTs = `${safeBeats}/${customMeterUnit}` as TimeSignature;
                    onTimeSignatureChange(nextTs);
                    setShowMeterPickerModal(false);
                    showToast(`Time signature set to ${nextTs}`);
                  }}
                  className="flex-1 h-10 px-3 rounded-xl bg-[#E5A958] text-[#121212] font-semibold text-xs hover:bg-[#ecb66c] transition whitespace-nowrap"
                >
                  Apply {customMeterBeats}/{customMeterUnit}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Updates the bottom player bar and sections inheriting the default time signature. Custom section overrides are preserved.
            </p>
          </div>
        </div>
      )}

      {/* Edit Song Meta Modal */}
      {showEditMetaModal && (
        <div
          style={{ backgroundColor: 'var(--bg-backdrop)' }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onUpdateSongMeta(editTitle.trim() || safeTitle, editArtist.trim() || safeArtist, editKey || safeKey);
              setShowEditMetaModal(false);
            }}
            className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-xl font-bold text-[var(--text-primary)]">Edit song info</h3>
              <button
                type="button"
                onClick={() => setShowEditMetaModal(false)}
                className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider text-[var(--text-muted)] mb-1">Title</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider text-[var(--text-muted)] mb-1">Artist</label>
              <input
                type="text"
                value={editArtist}
                onChange={(e) => setEditArtist(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider text-[var(--text-muted)] mb-1">Base Key</label>
              <select
                value={editKey}
                onChange={(e) => setEditKey(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                {['C', 'Cm', 'D', 'Dm', 'Eb', 'E', 'Em', 'F', 'Fm', 'G', 'Gm', 'Ab', 'A', 'Am', 'Bb', 'Bm', 'B'].map(
                  (k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  )
                )}
              </select>
            </div>
            <button
              type="submit"
              className="w-full h-11 rounded-full bg-[#E5A958] text-[#121212] font-semibold text-sm"
            >
              Update info
            </button>
          </form>
        </div>
      )}

      {/* Lyrics Editor Modal */}
      {showLyricsEditor && (
        <div
          style={{ backgroundColor: 'var(--bg-backdrop)' }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <form
            onSubmit={handleSaveLyricsText}
            className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-xl font-bold text-[var(--text-primary)]">Edit lyrics</h3>
              <button
                type="button"
                onClick={() => setShowLyricsEditor(false)}
                className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Use [Chorus] or [Verse 1] headings separated by a blank line. Sinhala &amp; English supported.
            </p>
            <textarea
              rows={10}
              value={lyricsDraftText}
              onChange={(e) => setLyricsDraftText(e.target.value)}
              className="w-full p-3.5 rounded-2xl bg-[var(--bg-recessed)] border border-[var(--border-subtle)] text-sm font-sinhala text-[var(--text-primary)] leading-relaxed focus:border-[#E5A958] focus:outline-none"
            />
            <button
              type="submit"
              className="w-full h-11 rounded-full bg-[#E5A958] text-[#121212] font-semibold text-sm"
            >
              Save lyrics
            </button>
          </form>
        </div>
      )}
      {/* Arrange Sections Modal / Drawer */}
      {showArrangeModal && (
        <ArrangeSectionsModal
          songTitle={safeTitle}
          sections={safeSections}
          isLocked={isLocked}
          onMoveSection={onMoveSection}
          onDuplicateSection={onDuplicateSection}
          onCopyReferenceSection={onCopyReferenceSection}
          onUpdateSectionRepeat={onUpdateSectionRepeat}
          onDeleteSection={onDeleteSection}
          onClose={() => setShowArrangeModal(false)}
        />
      )}

      {/* Printable / PDF Chord Sheet Modal */}
      {showPrintSheetModal && (
        <PrintableChordSheetModal
          song={song}
          onClose={() => setShowPrintSheetModal(false)}
        />
      )}
    </div>
  );
};
