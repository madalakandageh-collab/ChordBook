import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, Loader2, Printer, X } from 'lucide-react';
import type { Bar, Section, Song } from '../types';
import {
  formatBarPrintChords,
  formatLastBarCuePassPrintBadge,
  splitSlashChord,
  transposeKey,
} from '../utils/chords';
import { downloadSongChordSheetPdf } from '../utils/pdfExport';

interface PrintableChordSheetModalProps {
  song: Song;
  onClose: () => void;
}

function chunkBars(bars: Bar[] | undefined | null, size = 4): Bar[][] {
  const safeBars = Array.isArray(bars) ? bars.filter(Boolean) : [];
  const rows: Bar[][] = [];
  for (let i = 0; i < safeBars.length; i += size) {
    rows.push(safeBars.slice(i, i + size));
  }
  return rows;
}

function getPrintChordSizeClass(
  text: string,
  tokenCount: number,
  hasRepeatSuffix: boolean
): string {
  const len = text.length + (hasRepeatSuffix ? 3 : 0);
  if (tokenCount >= 4) {
    return len > 16 ? 'text-[6.8px] tracking-tighter' : 'text-[7.5px] tracking-tighter';
  }
  if (tokenCount === 3) {
    if (len > 14) return 'text-[7.2px] tracking-tighter';
    if (len > 11) return 'text-[8px] tracking-tighter';
    return 'text-[8.5px] tracking-tighter';
  }
  if (tokenCount === 2) {
    if (len > 12) return 'text-[7.5px] tracking-tighter';
    if (len > 9) return 'text-[8.5px] tracking-tighter';
    if (len > 6) return 'text-[9.5px] tracking-tight';
    return 'text-[10.5px] tracking-tight';
  }
  if (len > 7) return 'text-[8.5px] tracking-tighter';
  if (len > 5) return 'text-[9.5px] tracking-tight';
  if (len > 3) return 'text-[11px] tracking-tight';
  return 'text-[12.5px]';
}

interface PrintableChordTextProps {
  tokens: string[];
  text: string;
  isSplit: boolean;
  barRepeat: number;
}

const PrintableChordText: React.FC<PrintableChordTextProps> = ({
  tokens,
  text,
  isSplit,
  barRepeat,
}) => {
  const hasRepeat = barRepeat > 1;
  const sizeClass = getPrintChordSizeClass(text, tokens.length, hasRepeat);

  if (!isSplit) {
    const single = tokens[0] ?? '-';
    const { main, bass } = splitSlashChord(single);
    return (
      <span
        className={`inline-flex items-center justify-center flex-nowrap whitespace-nowrap leading-none font-bold text-[#111827] ${sizeClass}`}
      >
        {bass ? (
          <span className="inline-flex items-center whitespace-nowrap">
            <span>{main}</span>
            <span className="print-bass-badge inline-flex items-center justify-center rounded-full bg-[#FACC15] text-[#111827] font-sans font-bold leading-none h-[13px] min-w-[13px] px-[3px] text-[8px] -mt-1 ml-[1px] shrink-0">
              {bass}
            </span>
          </span>
        ) : (
          <span>{main}</span>
        )}
        {hasRepeat && (
          <span className="text-[8px] font-semibold text-slate-600 tabular-nums ml-[2px] shrink-0">
            ×{barRepeat}
          </span>
        )}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center flex-nowrap whitespace-nowrap leading-none font-bold text-[#111827] ${sizeClass}`}
    >
      {tokens.map((tok, idx) => (
        <React.Fragment key={`${tok}-${idx}`}>
          {idx > 0 && (
            <span aria-hidden="true" className="text-slate-500 font-semibold mx-[1.5px]">
              /
            </span>
          )}
          <span>{tok}</span>
        </React.Fragment>
      ))}
      {hasRepeat && (
        <span className="text-[7.5px] font-semibold text-slate-600 tabular-nums ml-[2px] shrink-0">
          ×{barRepeat}
        </span>
      )}
    </span>
  );
};

export const PrintableChordSheetModal: React.FC<PrintableChordSheetModalProps> = ({
  song,
  onClose,
}) => {
  const [includeLyrics, setIncludeLyrics] = useState(true);
  const [includeCues, setIncludeCues] = useState(true);
  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    document.body.classList.add('printing-chord-sheet');
    return () => {
      document.body.classList.remove('printing-chord-sheet');
    };
  }, []);

  const handleSavePdf = async () => {
    if (isSavingPdf) return;
    setIsSavingPdf(true);
    setPdfError(null);
    setPdfNotice(null);
    try {
      const filename = await downloadSongChordSheetPdf(song, {
        includeCues,
        includeLyrics,
      });
      setPdfNotice(`Saved ${filename}`);
      setTimeout(() => setPdfNotice((cur) => (cur === `Saved ${filename}` ? null : cur)), 3500);
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : 'Unable to generate PDF file on this device.'
      );
    } finally {
      setIsSavingPdf(false);
    }
  };

  const handlePrintSheet = () => {
    setPdfError(null);
    try {
      window.print();
    } catch {
      setPdfError('Direct print is unavailable here — use Save PDF instead.');
    }
  };

  const safeSections = Array.isArray(song?.sections) ? song.sections : [];
  const safeLyrics = Array.isArray(song?.lyrics) ? song.lyrics : [];
  const safeTitle = song?.title || 'Untitled Song';
  const safeArtist = song?.artist || 'Unknown Artist';
  const safeKey = song?.key || 'C';
  const safeBpm = song?.bpm || 92;
  const safeTimeSignature = song?.timeSignature || '4/4';
  const safeTranspose = song?.transpose ?? 0;

  const displayKey = transposeKey(safeKey, safeTranspose);

  const hasAnySubLabel = safeSections.some(
    (sec) =>
      sec &&
      !sec.isReference &&
      Array.isArray(sec.bars) &&
      sec.bars.some(
        (b) =>
          Boolean(b) &&
          ((includeCues && Boolean(b.cue || b.voiceCountLocked)) || Boolean(b.lyrics?.trim()))
      )
  );
  const barHeightClass = hasAnySubLabel ? 'h-[46px]' : 'h-[38px]';

  return createPortal(
    <div className="print-modal-wrapper fixed inset-0 z-50 bg-black/80 backdrop-blur-xs overflow-y-auto p-3 sm:p-6">
      {/* Non-printed Action Toolbar */}
      <div className="no-print max-w-[210mm] mx-auto mb-4 rounded-2xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] px-4 py-3 shadow-xl space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PDF print sheet"
              className="w-9 h-9 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Printable A4 Chord Sheet
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Two-column classic band chart · Download .PDF offline or print directly
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIncludeCues((v) => !v)}
              className={`px-3 py-1.5 rounded-full border text-xs font-medium transition ${
                includeCues
                  ? 'bg-[var(--accent-amber-tint)] border-[#E5A958] text-[var(--accent-amber-text)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)]'
              }`}
            >
              {includeCues ? 'Cues: Shown' : 'Cues: Hidden'}
            </button>

            {safeLyrics.length > 0 && (
              <button
                type="button"
                onClick={() => setIncludeLyrics((v) => !v)}
                className={`px-3 py-1.5 rounded-full border text-xs font-medium transition ${
                  includeLyrics
                    ? 'bg-[var(--accent-amber-tint)] border-[#E5A958] text-[var(--accent-amber-text)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {includeLyrics ? 'Lyrics: Shown' : 'Lyrics: Hidden'}
              </button>
            )}

            <button
              type="button"
              onClick={handlePrintSheet}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold text-xs transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>

            <button
              type="button"
              disabled={isSavingPdf}
              onClick={() => void handleSavePdf()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#E5A958] hover:bg-[#ecb66c] disabled:opacity-60 text-[#121212] font-semibold text-xs shadow-md transition"
            >
              {isSavingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{isSavingPdf ? 'Saving PDF...' : 'Save PDF'}</span>
            </button>
          </div>
        </div>

        {pdfNotice && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs font-medium text-emerald-400">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{pdfNotice}</span>
          </div>
        )}

        {pdfError && (
          <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs font-medium text-red-400">
            {pdfError}
          </div>
        )}
      </div>

      {/* White A4 Paper Sheet */}
      <div className="print-sheet-paper max-w-[210mm] min-h-[297mm] mx-auto bg-white text-[#111827] rounded-2xl shadow-2xl border border-slate-200 p-6 sm:p-10 font-sinhala">
        {/* Centered Song Title with Highlighter Underline Effect */}
        <header className="text-center pb-5 mb-5 border-b border-slate-300">
          <h1 className="font-serif-display font-sinhala text-[28px] sm:text-[32px] font-bold tracking-tight text-[#111827] leading-tight">
            <span className="pdf-title-highlight">{safeTitle}</span>
          </h1>
          <p className="mt-2 text-xs sm:text-[13px] text-slate-600 font-medium tabular-nums">
            {safeArtist} &nbsp;·&nbsp; Key {displayKey} &nbsp;·&nbsp; {safeBpm} BPM &nbsp;·&nbsp;{' '}
            {safeTimeSignature}
          </p>
        </header>

        {/* Two-Column Classic Band Chord Grid */}
        <div className="pdf-two-column-flow">
          {safeSections.map((section: Section) => {
            if (!section) return null;
            const sectionName = section.name || 'Section';
            if (section.isReference) {
              return (
                <div key={section.id} className="pdf-section-block pt-1 pb-2">
                  <div className="inline-block font-serif-display font-sinhala text-[14px] font-bold text-[#111827] border border-slate-300 rounded px-2.5 py-1 bg-slate-50">
                    ({sectionName})
                  </div>
                </div>
              );
            }

            const rows = chunkBars(section.bars, 4);
            const secTranspose = safeTranspose + (section.transpose || 0);
            const isRepeat = Boolean(section.repeat);
            const repeatCount = Math.max(2, section.repeatCount ?? 2);
            const passBadge = isRepeat
              ? formatLastBarCuePassPrintBadge(section.lastBarCuePassRule, repeatCount)
              : null;

            return (
              <div key={section.id} className="pdf-section-block">
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <h2 className="font-serif-display font-sinhala text-[15px] font-bold text-[#111827]">
                    {sectionName}
                  </h2>
                  {isRepeat && (
                    <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                      ×{repeatCount}
                      {passBadge ? ` ${passBadge}` : ''}
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  {rows.map((rowBars, rowIdx) => {
                    const isFirstRow = rowIdx === 0;
                    const isLastRow = rowIdx === rows.length - 1;
                    const showOpenRepeat = isFirstRow && isRepeat;
                    const showCloseRepeat = isLastRow && isRepeat;

                    return (
                      <div
                        key={rowIdx}
                        className="grid w-full min-w-0 items-stretch grid-cols-[12px_minmax(0,1fr)_12px]"
                      >
                        {/* Left Bar Line / Crisp Vector Repeat Open ||: */}
                        <div
                          aria-hidden="true"
                          className={`pdf-barline-cell ${
                            showOpenRepeat ? 'pdf-repeat-open' : 'pdf-barline-single-left'
                          }`}
                        />

                        {/* Strict equal 1fr 4-bars-per-line Grid */}
                        <div className="grid grid-cols-4 w-full min-w-0 border-y border-slate-400 bg-white">
                          {[0, 1, 2, 3].map((colIdx) => {
                            const bar = rowBars[colIdx];
                            const hasRightSeparator = colIdx < 3;
                            if (!bar) {
                              return (
                                <div
                                  key={colIdx}
                                  className={`min-w-0 px-0.5 ${barHeightClass} ${
                                    hasRightSeparator ? 'border-r border-slate-300' : ''
                                  }`}
                                />
                              );
                            }

                            const printChord = formatBarPrintChords(
                              bar,
                              secTranspose,
                              displayKey
                            );
                            const barRepeat = bar.repeat && bar.repeat > 1 ? bar.repeat : 1;

                            return (
                              <div
                                key={bar.id}
                                className={`min-w-0 px-0.5 py-0.5 ${barHeightClass} flex flex-col items-center justify-center text-center ${
                                  hasRightSeparator ? 'border-r border-slate-400' : ''
                                }`}
                              >
                                <div className="flex items-center justify-center w-full min-w-0">
                                  <PrintableChordText
                                    tokens={printChord.tokens}
                                    text={printChord.text}
                                    isSplit={printChord.isSplit}
                                    barRepeat={barRepeat}
                                  />
                                </div>

                                {includeCues && (bar.cue || bar.voiceCountLocked) && (
                                  <span className="text-[7.5px] font-medium text-amber-800 leading-tight truncate max-w-full mt-0.5">
                                    {bar.cue ? bar.cue : 'count'}
                                  </span>
                                )}

                                {bar.lyrics && (
                                  <span className="text-[7.5px] font-sinhala text-slate-700 leading-tight truncate max-w-full mt-[1px]">
                                    {bar.lyrics}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Right Bar Line / Crisp Vector Repeat Close :|| */}
                        <div
                          aria-hidden="true"
                          className={`pdf-barline-cell ${
                            showCloseRepeat ? 'pdf-repeat-close' : 'pdf-barline-single-right'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Optional Lyrics Section with full Sinhala Unicode support */}
        {includeLyrics && safeLyrics.length > 0 && (
          <div className="mt-6 pt-5 border-t border-slate-300">
            <h3 className="text-[11px] font-bold tracking-[0.2em] uppercase text-slate-500 mb-3">
              Lyrics
            </h3>
            <div className="pdf-two-column-flow">
              {safeLyrics.map((lyr, lyrIdx) => (
                <div key={lyr?.id || lyrIdx} className="pdf-section-block">
                  <p className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1 font-sinhala">
                    {lyr?.label || `Section ${lyrIdx + 1}`}
                  </p>
                  <div className="font-sinhala text-[13px] leading-[1.65] text-[#111827] space-y-0.5">
                    {(Array.isArray(lyr?.lines) ? lyr.lines : []).map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
