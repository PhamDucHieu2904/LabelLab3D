"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import ArtworkEditor, { type ArtworkEditorResult } from "./ArtworkEditor";
import { renderArtworkCrop } from "@/lib/labellab/artwork-canvas";
import { getArtworkDieline } from "@/lib/labellab/artwork-transform";
import { getArtworkEditorInitial } from "@/lib/labellab/artwork-editor-state";
import {
  bottleArtworkScope,
  deleteArtwork,
  getArtworkById,
  getArtworkSelection,
  listArtworks,
  saveArtwork,
  setArtworkSelection,
  type StoredArtwork,
} from "@/lib/labellab/artwork-store";
import { useLocale } from "./LocaleProvider";
import styles from "./ArtworkLibrary.module.css";

type Props = {
  modelId: string;
  modelName?: string;
  disabled: boolean;
  resetSignal: number;
  openSignal?: number;
  backgroundColor?: string | "transparent";
  previewTintColor?: string;
  titleSuffix?: string;
  editorSubtitle?: string;
  buttonLabel?: string;
  clearLabel?: string;
  onApply: (blob: Blob, name: string, artworkId?: string, isAutoRestore?: boolean) => void;
  onClear: () => void;
  onEditorStateChange?: (open: boolean) => void;
};

async function decodeSourceImage(blob: Blob): Promise<{ image: HTMLImageElement; revoke: () => void }> {
  return await new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => resolve({ image, revoke: () => URL.revokeObjectURL(url) });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Saved artwork source could not be decoded."));
    };
    image.src = url;
  });
}

async function ensurePreviewBackground(
  record: StoredArtwork,
  backgroundColor: string | "transparent",
): Promise<StoredArtwork> {
  const currentBg = record.background ?? "white";
  if (currentBg === backgroundColor || !record.source) return record;
  try {
    const { image, revoke } = await decodeSourceImage(record.source);
    try {
      const preview = await renderArtworkCrop(image, record.transform, record.dieline, 4096, backgroundColor);
      const updated: StoredArtwork = { ...record, preview, background: backgroundColor };
      void saveArtwork(updated).catch(() => {});
      return updated;
    } finally {
      revoke();
    }
  } catch {
    return record;
  }
}

export default function ArtworkLibrary({
  modelId,
  modelName,
  disabled,
  resetSignal,
  openSignal = 0,
  backgroundColor = "white",
  previewTintColor,
  titleSuffix,
  editorSubtitle,
  buttonLabel,
  clearLabel,
  onApply,
  onClear,
  onEditorStateChange,
}: Props) {
  const { t } = useLocale();
  const [records, setRecords] = useState<StoredArtwork[]>([]);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [selection, setSelection] = useState<string>();
  const [editor, setEditor] = useState<{ initial?: StoredArtwork; revision: number }>();
  const editorOpen = editor !== undefined;
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const callbacks = useRef({ onApply, onClear, onEditorStateChange });
  const mounted = useRef(true);
  const previousReset = useRef(resetSignal);
  const previousOpen = useRef(openSignal);
  const dieline = useMemo(() => getArtworkDieline(modelId), [modelId]);
  const scope = useMemo(() => bottleArtworkScope(modelId), [modelId]);
  const displayName = modelName || modelId;
  useEffect(() => { callbacks.current = { onApply, onClear, onEditorStateChange }; }, [onApply, onClear, onEditorStateChange]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    onEditorStateChange?.(editorOpen);
    return () => { if (editorOpen) onEditorStateChange?.(false); };
  }, [editorOpen, onEditorStateChange]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listArtworks(scope), getArtworkSelection(modelId)]).then(async ([items, id]) => {
      if (cancelled) return;
      let merged = items;
      let selected = items.find(item => item.id === id);
      if (id && !selected) {
        // Gracefully resolve any legacy pre-scope selection belonging to this model.
        const legacy = await getArtworkById(id).catch(() => undefined);
        if (cancelled) return;
        if (legacy && legacy.scope === undefined) {
          selected = legacy;
          merged = [legacy, ...items];
        } else {
          await setArtworkSelection(modelId);
        }
      }
      if (cancelled) return;
      if (selected) {
        selected = await ensurePreviewBackground(selected, backgroundColor);
        if (cancelled) return;
        merged = merged.map(item => (item.id === selected!.id ? selected! : item));
      }
      setRecords(merged);
      setSelection(selected?.id);
      if (selected) callbacks.current.onApply(selected.preview, selected.name, selected.id, true);
      setError("");
    }).catch(reason => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "Saved artworks could not be loaded.");
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [modelId, scope, backgroundColor]);

  useEffect(() => {
    if (previousOpen.current === openSignal) return;
    previousOpen.current = openSignal;
    if (disabled || busy || loading) return;
    const initial = getArtworkEditorInitial(records, selection);
    const frame = requestAnimationFrame(() => {
      setEditor(previous => ({ initial, revision: (previous?.revision ?? 0) + 1 }));
    });
    return () => cancelAnimationFrame(frame);
  }, [openSignal, disabled, busy, loading, records, selection]);

  useEffect(() => {
    const urls = Object.fromEntries(records.map(record => [record.id, URL.createObjectURL(record.preview)]));
    // Blob URLs are display-only and never enter persisted scene settings.
    const frame = requestAnimationFrame(() => setThumbnails(urls));
    return () => {
      cancelAnimationFrame(frame);
      Object.values(urls).forEach(url => URL.revokeObjectURL(url));
    };
  }, [records]);

  useEffect(() => {
    if (previousReset.current === resetSignal) return;
    previousReset.current = resetSignal;
    void setArtworkSelection(modelId).then(() => setSelection(undefined)).catch(reason => {
      setError(reason instanceof Error ? reason.message : "The saved selection could not be cleared.");
    });
  }, [modelId, resetSignal]);

  const closeEditor = () => {
    setEditor(undefined);
  };

  const openEditorWith = (initial?: StoredArtwork) => {
    setEditor(previous => ({ initial, revision: (previous?.revision ?? 0) + 1 }));
  };

  const confirm = async (result: ArtworkEditorResult) => {
    const now = Date.now();
    const editingSameSource =
      Boolean(editor?.initial) &&
      editor?.initial?.scope === scope &&
      result.source === editor.initial.source;
    const record: StoredArtwork = {
      ...result,
      id: editingSameSource ? editor!.initial!.id : crypto.randomUUID(),
      scope,
      background: backgroundColor,
      createdAt: editingSameSource ? editor!.initial!.createdAt : now,
      updatedAt: now,
    };
    await saveArtwork(record);
    await setArtworkSelection(modelId, record.id);
    if (!mounted.current) return;
    setRecords(items => [record, ...items.filter(item => item.id !== record.id)]);
    setSelection(record.id);
    callbacks.current.onApply(record.preview, record.name, record.id);
    setError("");
    closeEditor();
  };

  const removeCurrent = async () => {
    setBusy(true);
    try {
      await setArtworkSelection(modelId);
      if (!mounted.current) return;
      setSelection(undefined);
      callbacks.current.onClear();
      closeEditor();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Artwork could not be cleared.");
    } finally {
      setBusy(false);
    }
  };

  const removeRecord = async (record: StoredArtwork) => {
    setBusy(true);
    try {
      await deleteArtwork(record.id);
      if (!mounted.current) return;
      setRecords(items => items.filter(item => item.id !== record.id));
      if (editor?.initial?.id === record.id) openEditorWith();
      if (selection === record.id) { setSelection(undefined); callbacks.current.onClear(); }
      setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Artwork could not be deleted."); }
    finally { setBusy(false); }
  };

  const openEditor = () => {
    openEditorWith(getArtworkEditorInitial(records, selection));
  };

  const resolvedSuffix = titleSuffix || t.studio.rail.label;
  return <div className={styles.library}>
    <button className={styles.choose} type="button" disabled={disabled || busy || loading} onClick={openEditor}
      aria-haspopup="dialog" aria-expanded={editorOpen}>
      <Upload size={16} aria-hidden="true" /> {buttonLabel || t.studio.properties.addArtwork}
    </button>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {editor && <ArtworkEditor
      initial={editor.initial}
      editorRevision={editor.revision}
      dieline={dieline}
      title={`${displayName} · ${resolvedSuffix}`}
      subtitle={editorSubtitle || t.studio.properties.artworkEditorSubtitle}
      badge={dieline.unit === "mm" ? `${dieline.width} × ${dieline.height} mm` : resolvedSuffix}
      backgroundColor={backgroundColor}
      previewTintColor={previewTintColor}
      savedHeading={t.studio.properties.savedLabelHistory}
      savedSubheading={t.studio.properties.savedSubheading(displayName)}
      savedEmptyText={t.studio.properties.savedEmptyText(displayName)}
      canRemove={Boolean(selection)}
      removeLabel={clearLabel || t.studio.properties.clearLabel}
      onRemoveCurrent={() => void removeCurrent()}
      savedArtworks={records}
      savedThumbnails={thumbnails}
      selectedArtworkId={editor.initial?.id}
      savedLoading={loading}
      savedBusy={busy}
      savedError={error}
      onSelectSaved={record => openEditorWith(record)}
      onEditSaved={record => openEditorWith(record)}
      onDeleteSaved={record => void removeRecord(record)}
      onConfirm={confirm}
      onClose={closeEditor}
    />}
  </div>;
}
