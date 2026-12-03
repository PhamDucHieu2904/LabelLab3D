"use client";

import { memo, useState, type CSSProperties, type ReactNode } from "react";
import { Check, ChevronDown, Circle, Droplets, Flower, ImagePlus, Layers3, RectangleHorizontal, RotateCcw, Sticker, Trash2, Type } from "lucide-react";
import { getModelMaterialDefaults, type LabModel } from "@/lib/labellab/catalog";
import { getLiquidPresetSettings, getLiquidType, LIQUID_TYPES } from "@/lib/labellab/liquid-presets";
import { BOTTOM_DATE_INK_SWATCHES, formatQuickDatePreset } from "@/lib/labellab/bottom-date-canvas";
import type { BottomDateFont, ScenePreferences } from "@/lib/labellab/preferences";
import { supportsBottomPrint, supportsCapTopPrint } from "@/lib/viewer/surface-decals";
import { useLocale } from "./LocaleProvider";
import styles from "./PropertiesPanel.module.css";

export type PropertiesPart = "liquid" | "cap" | "bottom" | "body" | "label" | "sleeve";
interface Props {
  model: LabModel;
  settings: ScenePreferences;
  onChange: (patch: Partial<ScenePreferences>) => void;
  artwork?: ReactNode;
  sleeveArtwork?: ReactNode;
  capTopArtwork?: ReactNode;
  bottomArtwork?: ReactNode;
  /** Controlled active part when driven by the split left sidebar rail. */
  activePart?: PropertiesPart;
  /** Keep ArtworkLibrary mounted for 3D click-to-edit while another sibling panel (e.g. Cup Size) is visible. */
  hidden?: boolean;
}

/** Native sliders share bounded settings with optional direct numeric entry. */
function PropertyNumber({ id, label, value, onChange, min = 0, max = 1, step = 0.01, scale = 100, unit = "%", hint, showInput = true }: {
  id: string; label: string; value: number; onChange: (value: number) => void;
  min?: number; max?: number; step?: number; scale?: number; unit?: string; hint?: string; showInput?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const displayed = Number((value * scale).toFixed(3));
  const commit = (text: string) => {
    const parsed = text.trim() === "" ? NaN : Number(text) / scale;
    if (Number.isFinite(parsed)) onChange(Math.max(min, Math.min(max, parsed)));
    setEditing(false);
  };
  return <div className={styles.numberField} title={hint}>
    <div className={styles.numberHeading}>
      <label htmlFor={id}>{label}</label>
      {showInput && <span className={styles.numberBox}>
        <input id={id} type="number" inputMode="decimal" min={min * scale} max={max * scale} step={Number((step * scale).toFixed(3))}
          value={editing ? draft : displayed}
          onFocus={() => { setDraft(String(displayed)); setEditing(true); }}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            const parsed = text === "" ? NaN : Number(text) / scale;
            if (Number.isFinite(parsed) && parsed >= min && parsed <= max) onChange(parsed);
          }}
          onBlur={(event) => commit(event.currentTarget.value)}
          onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
        {unit && <span aria-hidden="true">{unit}</span>}
      </span>}
    </div>
    <input id={showInput ? `${id}-slider` : id} className={styles.slider} type="range" aria-label={`${label} slider`} aria-valuetext={`${displayed}${unit}`} min={min} max={max} step={step} value={value}
      style={{ "--property-fill": `${(value - min) / (max - min) * 100}%` } as CSSProperties}
      onChange={(event) => onChange(Number(event.target.value))} />
  </div>;
}

function PropertyColor({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <div className={styles.colorRow}>
    <label htmlFor={id}>{label}</label>
    <div className={styles.colorBox}>
      <input id={`${id}-hex`} type="text" aria-label={`${label} hex`} spellCheck={false} maxLength={7}
        value={draft ?? value.toUpperCase()}
        onFocus={() => setDraft(value.toUpperCase())}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          if (/^#[0-9a-f]{6}$/i.test(text)) onChange(text);
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      <input id={id} type="color" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  </div>;
}

function PropertiesPanel({ model, settings, onChange, artwork, sleeveArtwork, capTopArtwork, bottomArtwork, activePart: controlledPart, hidden = false }: Props) {
  const { t } = useLocale();
  const p = t.studio.properties;
  const hasLiquid = Boolean(model.asset.materialSlots?.liquid?.length);
  const hasCap = Boolean(model.asset.materialSlots?.cap?.length || model.asset.materialSlots?.tab?.length);
  const hasBody = Boolean(model.asset.materialSlots?.body?.length);
  const hasLabel = Boolean(model.asset.materialSlots?.label?.length);
  const hasSleeve = Boolean(model.asset.materialSlots?.sleeve?.length);
  const hasCapTop = supportsCapTopPrint(model.asset);
  const hasBottom = supportsBottomPrint(model.asset);
  const [internalPart, setInternalPart] = useState<PropertiesPart>(hasLiquid ? "liquid" : "body");
  const isControlled = controlledPart !== undefined;
  const parts = [
    { id: "label" as const, label: t.studio.rail.label, icon: Sticker, available: hasLabel },
    { id: "sleeve" as const, label: t.studio.rail.cupSleeve, icon: RectangleHorizontal, available: hasSleeve },
    { id: "cap" as const, label: model.category === "can" ? t.studio.rail.top : model.category === "cup" ? t.studio.rail.cupLid : t.studio.rail.cap, icon: Circle, available: hasCap },
    { id: "body" as const, label: model.category === "can" ? t.studio.rail.body : model.category === "cup" ? t.studio.rail.cupBody : t.studio.rail.bottle, icon: Layers3, available: hasBody },
    { id: "liquid" as const, label: t.studio.rail.liquid, icon: Droplets, available: hasLiquid },
    { id: "bottom" as const, label: t.studio.rail.bottomPrint, icon: Flower, available: hasBottom },
  ].filter((item) => item.available);
  const requestedPart = controlledPart ?? internalPart;
  const activePart = parts.find((item) => item.id === requestedPart) ?? parts[0];
  const selected = activePart?.id;
  const liquid = getLiquidType(settings.liquidType);
  const defaults = getModelMaterialDefaults(model.id);
  const preset = liquid.presets.find((item) => item.color.toLowerCase() === settings.liquidColor.toLowerCase());
  const changeLiquid = (patch: Partial<ScenePreferences>) => onChange({ ...patch, liquidCustomized: true });
  const reset = () => {
    if (selected === "liquid") onChange({
      liquidType: defaults.liquidType, liquidColor: defaults.liquidColor,
      liquidClarity: defaults.liquidClarity, liquidDensity: defaults.liquidDensity,
      liquidTurbidity: defaults.liquidTurbidity, liquidBrightness: defaults.liquidBrightness,
      liquidScattering: defaults.liquidScattering, liquidRoughness: defaults.liquidRoughness,
      liquidIor: defaults.liquidIor, liquidCustomized: defaults.liquidCustomized,
      liquidSparkling: defaults.liquidSparkling,
    });
    if (selected === "cap") onChange({
      capColor: defaults.capColor,
      capMetalness: defaults.capMetalness,
      capRoughness: defaults.capRoughness,
      ...(model.category === "can"
        ? {
            tabColor: defaults.tabColor,
            tabMetalness: defaults.tabMetalness,
            tabRoughness: defaults.tabRoughness,
          }
        : {}),
      ...(hasCapTop ? { capTopMetalness: defaults.capTopMetalness, capTopRoughness: defaults.capTopRoughness } : {}),
      ...(model.category === "cup" ? { cupLidVisible: defaults.cupLidVisible, cupLidHoleSize: defaults.cupLidHoleSize } : {}),
    });
    if (selected === "sleeve") onChange({ sleeveVisible: defaults.sleeveVisible, sleeveColor: defaults.sleeveColor, sleeveMetalness: defaults.sleeveMetalness, sleeveRoughness: defaults.sleeveRoughness });
    if (selected === "bottom") onChange({
      bottomMetalness: defaults.bottomMetalness,
      bottomRoughness: defaults.bottomRoughness,
      ...(settings.bottomPrintMode === "date"
        ? {
            bottomDateText: defaults.bottomDateText,
            bottomDateFont: defaults.bottomDateFont,
            bottomDateColor: defaults.bottomDateColor,
            bottomDateScale: defaults.bottomDateScale,
            bottomDateRotation: defaults.bottomDateRotation,
          }
        : {}),
    });
    if (selected === "body") onChange({ bodyColor: defaults.bodyColor, bodyMetalness: defaults.bodyMetalness, bodyRoughness: defaults.bodyRoughness });
    if (selected === "label") onChange({ labelOffset: defaults.labelOffset, roughness: defaults.roughness, metalness: defaults.metalness, ...(model.category === "pouch" || model.category === "carton" ? { bodyColor: defaults.bodyColor } : {}) });
  };
  // Keep ArtworkLibrary instances mounted in the tree even when another part is active so direct 3D
  // clicks on labels, cup sleeves, cap tops, or bottom dates always trigger the editor modal seamlessly.
  const showArtworkInline = !isControlled || selected === "label";
  const showSleeveArtworkInline = hasSleeve && selected === "sleeve" && settings.sleeveVisible;
  const showCapTopArtworkInline = hasCapTop && selected === "cap";
  const showBottomArtworkInline = hasBottom && selected === "bottom" && settings.bottomPrintMode === "artwork";
  return <section className={styles.root} data-tool-section="materials" data-theme={settings.sceneMode === "studio" ? "studio" : settings.style} style={hidden ? { display: "none" } : undefined}>
    <div style={showArtworkInline ? undefined : { display: "none" }}>
      {artwork}
      {hasLabel && <div className={styles.artworkOffset}>
        <PropertyNumber id="artwork-offset" label={p.artworkOffset} min={-100} max={100} step={0.1} scale={1}
          value={settings.labelOffset} hint={p.artworkOffsetHint}
          onChange={(labelOffset) => onChange({ labelOffset })} />
      </div>}
    </div>
    {!isControlled && (
      <div className={styles.parts} role="group" aria-label="Edit properties for">
        {parts.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-pressed={selected === id} onClick={() => setInternalPart(id)}>
          <Icon size={15} aria-hidden="true" /><span>{label}</span>
        </button>)}
      </div>
    )}
    <div className={`${styles.sectionHeading} ${isControlled && selected !== "label" ? styles.sectionHeadingFlush : ""}`}>
      <div><h3>{selected === "liquid" ? p.liquidAppearance : selected === "cap" ? model.category === "can" ? p.topAndTab : p.capFinish : selected === "bottom" ? p.bottomPrintFinish : selected === "sleeve" ? p.sleeveFinish : selected === "body" ? p.surfaceFinish : p.labelFinish}</h3>
        {selected !== "liquid" && <p>{selected === "label" || selected === "bottom" ? p.textureReflection : p.fineTuneLight}</p>}</div>
      <button type="button" className={styles.reset} onClick={reset} aria-label={p.restoreModelDefaults} title={p.restoreModelDefaults}><RotateCcw size={14} aria-hidden="true" /></button>
    </div>
    {selected === "bottom" && (
      <div className={styles.modeSwitch} role="group" aria-label={p.bottomPrintFinish}>
        <button
          type="button"
          aria-pressed={settings.bottomPrintMode === "date"}
          onClick={() => onChange({ bottomPrintMode: "date" })}
        >
          <Type size={13} aria-hidden="true" />
          <span>{p.bottomModeDate}</span>
        </button>
        <button
          type="button"
          aria-pressed={settings.bottomPrintMode === "artwork"}
          onClick={() => onChange({ bottomPrintMode: "artwork" })}
        >
          <ImagePlus size={13} aria-hidden="true" />
          <span>{p.bottomModeArtwork}</span>
        </button>
      </div>
    )}
    {hasBottom && (
      <div style={showBottomArtworkInline ? { marginBottom: 14 } : { display: "none" }}>
        {bottomArtwork}
      </div>
    )}
    {selected === "bottom" && settings.bottomPrintMode === "date" && <>
      <div className={styles.dateField}>
        <div className={styles.dateFieldHeader}>
          <label htmlFor="bottom-date-input">{p.bottomDateLabel}</label>
          <span className={styles.dateFieldCount}>{settings.bottomDateText.length}/120</span>
        </div>
        <textarea
          id="bottom-date-input"
          className={styles.dateTextarea}
          rows={3}
          maxLength={120}
          spellCheck={false}
          placeholder={p.bottomDatePlaceholder}
          value={settings.bottomDateText}
          onChange={(event) => {
            const raw = event.target.value.replace(/\r\n?/g, "\n");
            const clamped = raw.split("\n").slice(0, 4).join("\n").slice(0, 120);
            onChange({ bottomDateText: clamped });
          }}
        />
      </div>
      <div className={styles.quickChips}>
        <button
          type="button"
          onClick={() => onChange({ bottomDateText: formatQuickDatePreset("vn") })}
        >
          {p.bottomDateQuickVn}
        </button>
        <button
          type="button"
          onClick={() => onChange({ bottomDateText: formatQuickDatePreset("intl") })}
        >
          {p.bottomDateQuickIntl}
        </button>
        <button
          type="button"
          className={styles.quickChipDanger}
          disabled={!settings.bottomDateText.trim()}
          onClick={() => onChange({ bottomDateText: "" })}
        >
          <Trash2 size={11} aria-hidden="true" />
          <span>{p.bottomDateClear}</span>
        </button>
      </div>
      <div className={styles.fontGroup}>
        <span>{p.bottomDateFontLabel}</span>
        <div className={styles.fontSwitch} role="group" aria-label={p.bottomDateFontLabel}>
          {([
            { id: "dot-matrix" as BottomDateFont, label: p.bottomDateFontDot },
            { id: "dot-bold" as BottomDateFont, label: p.bottomDateFontDotBold },
            { id: "laser" as BottomDateFont, label: p.bottomDateFontLaser },
          ]).map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={settings.bottomDateFont === opt.id}
              onClick={() => onChange({ bottomDateFont: opt.id })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.inkSwatchRow}>
        <span>{p.colorPresets}</span>
        <div className={styles.inkSwatches} role="group" aria-label={p.bottomDateColor}>
          {BOTTOM_DATE_INK_SWATCHES.map((sw) => {
            const active = settings.bottomDateColor.toLowerCase() === sw.hex.toLowerCase();
            const isLight = sw.id === "white" || sw.id === "silver";
            return (
              <button
                key={sw.id}
                type="button"
                className={styles.inkSwatchBtn}
                style={{ backgroundColor: sw.hex, color: isLight ? "#111827" : "#ffffff" }}
                title={p.bottomDateSwatches[sw.id]}
                aria-label={p.bottomDateSwatches[sw.id]}
                aria-pressed={active}
                onClick={() => onChange({ bottomDateColor: sw.hex })}
              >
                {active && <Check size={12} strokeWidth={2.75} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
      <PropertyColor
        id="bottom-date-color"
        label={p.bottomDateColor}
        value={settings.bottomDateColor}
        onChange={(bottomDateColor) => onChange({ bottomDateColor })}
      />
      <div className={styles.controlGrid}>
        <PropertyNumber
          id="bottom-date-scale"
          label={p.bottomDateScale}
          min={0.5}
          max={1.5}
          step={0.05}
          scale={100}
          unit="%"
          value={settings.bottomDateScale}
          onChange={(bottomDateScale) => onChange({ bottomDateScale })}
        />
        <PropertyNumber
          id="bottom-date-rotation"
          label={p.bottomDateRotation}
          min={0}
          max={360}
          step={5}
          scale={1}
          unit="°"
          value={settings.bottomDateRotation}
          onChange={(bottomDateRotation) => onChange({ bottomDateRotation })}
        />
      </div>
      <div className={styles.divider} />
    </>}
    {selected === "bottom" && <>
      <div className={styles.controlGrid}>
        <PropertyNumber id="bottom-metalness" label={p.metallic} value={settings.bottomMetalness} onChange={(bottomMetalness) => onChange({ bottomMetalness })} />
        <PropertyNumber id="bottom-roughness" label={p.roughness} value={settings.bottomRoughness} onChange={(bottomRoughness) => onChange({ bottomRoughness })} />
      </div>
      <p className={styles.help}>
        {settings.bottomPrintMode === "date" ? p.helpBottomDate : p.helpBottomPrint}
      </p>
    </>}
    {selected === "sleeve" && (
      <label className={styles.checkboxRow} htmlFor="cup-sleeve-visible">
        <span className={styles.checkboxControl}>
          <input
            id="cup-sleeve-visible"
            type="checkbox"
            checked={settings.sleeveVisible}
            onChange={(event) => onChange({ sleeveVisible: event.target.checked })}
          />
          <span className={styles.checkboxBox} aria-hidden="true">
            {settings.sleeveVisible && <Check size={12} strokeWidth={3} />}
          </span>
        </span>
        <span className={styles.checkboxLabel}>{p.showCupSleeve}</span>
      </label>
    )}
    {hasSleeve && (
      <div style={showSleeveArtworkInline ? { marginBottom: 14 } : { display: "none" }}>
        {sleeveArtwork}
      </div>
    )}
    {selected === "sleeve" && (
      !settings.sleeveVisible ? (
        <p className={styles.help}>{p.cupSleeveHiddenHint}</p>
      ) : <>
        <div className={styles.divider} />
        <PropertyColor id="sleeve-color" label={p.sleeveColor} value={settings.sleeveColor} onChange={(sleeveColor) => onChange({ sleeveColor })} />
        <div className={styles.controlGrid}>
          <PropertyNumber id="sleeve-metalness" label={p.metallic} value={settings.sleeveMetalness} onChange={(sleeveMetalness) => onChange({ sleeveMetalness })} />
          <PropertyNumber id="sleeve-roughness" label={p.roughness} value={settings.sleeveRoughness} onChange={(sleeveRoughness) => onChange({ sleeveRoughness })} />
        </div>
        <p className={styles.help}>{p.helpSleeve}</p>
      </>
    )}
    {selected === "liquid" && <>
      <label className={styles.typeField} htmlFor="liquid-type"><span>{p.liquidType}</span>
        <span className={styles.selectWrap}><Droplets size={15} aria-hidden="true" /><select id="liquid-type" value={liquid.id} onChange={(event) => onChange(getLiquidPresetSettings(event.target.value))}>
          {LIQUID_TYPES.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
        </select><ChevronDown size={14} aria-hidden="true" /></span>
      </label>
      <p className={styles.typeDescription}>{liquid.description}</p>
      <div className={styles.presetHeading}><span>{p.colorPresets}</span><span>{preset?.name ?? p.custom}</span></div>
      <div className={styles.presets} role="group" aria-label={p.colorPresets}>
        {liquid.presets.map((item) => <button key={item.id} type="button" title={`${item.name} · ${item.color.toUpperCase()}`}
          aria-label={item.name} aria-pressed={preset?.id === item.id}
          onClick={() => onChange(getLiquidPresetSettings(liquid.id, item.id))}>
          <span className={styles.presetColor} style={{ backgroundColor: item.color }}>{preset?.id === item.id && <Check size={13} aria-hidden="true" />}</span>
          <span>{item.name}</span>
        </button>)}
      </div>
      <PropertyColor id="liquid-color" label={p.liquidColor} value={settings.liquidColor} onChange={(liquidColor) => onChange({ liquidColor })} />
      <div className={styles.divider} />
      <div className={styles.controlGrid}>
        <PropertyNumber id="liquid-clarity" label={p.clarity} showInput={false} value={settings.liquidClarity} onChange={(liquidClarity) => changeLiquid({ liquidClarity })} />
        <PropertyNumber id="liquid-density" label={p.density} showInput={false} value={settings.liquidDensity} onChange={(liquidDensity) => changeLiquid({ liquidDensity })} />
        <PropertyNumber id="liquid-turbidity" label={p.turbidity} showInput={false} value={settings.liquidTurbidity} onChange={(liquidTurbidity) => changeLiquid({ liquidTurbidity })} />
        <PropertyNumber id="liquid-brightness" label={p.brightness} showInput={false} max={2} value={settings.liquidBrightness} onChange={(liquidBrightness) => changeLiquid({ liquidBrightness })} />
      </div>
      {model.asset.sparkling && <PropertyNumber id="liquid-sparkling" label={p.sparkling} step={.001} value={settings.liquidSparkling}
        onChange={(liquidSparkling) => onChange({ liquidSparkling })} />}
      <details className={styles.advanced} key={liquid.id}>
        <summary><span>{p.fineTune(liquid.name)}</span><ChevronDown size={14} aria-hidden="true" /></summary>
        <div className={styles.advancedFields}>
          {liquid.controls.includes("ior") && <PropertyNumber id="liquid-ior" label={p.ior} min={1} max={1.6} step={0.001} scale={1} unit="" value={settings.liquidIor} onChange={(liquidIor) => changeLiquid({ liquidIor })} />}
          {liquid.controls.includes("scattering") && <PropertyNumber id="liquid-scattering" label={p.scattering} value={settings.liquidScattering} onChange={(liquidScattering) => changeLiquid({ liquidScattering })} />}
          {liquid.controls.includes("roughness") && <PropertyNumber id="liquid-roughness" label={p.liquidRoughness} value={settings.liquidRoughness} onChange={(liquidRoughness) => changeLiquid({ liquidRoughness })} />}
        </div>
      </details>
    </>}
    {selected === "cap" && <>
      {model.category === "cup" && (
        <label className={styles.checkboxRow} htmlFor="cup-lid-visible">
          <span className={styles.checkboxControl}>
            <input
              id="cup-lid-visible"
              type="checkbox"
              checked={settings.cupLidVisible}
              onChange={(event) => onChange({ cupLidVisible: event.target.checked })}
            />
            <span className={styles.checkboxBox} aria-hidden="true">
              {settings.cupLidVisible && <Check size={12} strokeWidth={3} />}
            </span>
          </span>
          <span className={styles.checkboxLabel}>{p.showCupLid}</span>
        </label>
      )}
      {model.category === "cup" && !settings.cupLidVisible ? (
        <p className={styles.help}>{p.cupLidHiddenHint}</p>
      ) : model.category === "can" ? <>
        <h4 className={styles.subSectionTitle}>{p.canLidHeading}</h4>
        <PropertyColor id="cap-color" label={p.canLidColor} value={settings.capColor} onChange={(capColor) => onChange({ capColor })} />
        <div className={styles.controlGrid}>
          <PropertyNumber id="cap-metalness" label={p.metallic} value={settings.capMetalness} onChange={(capMetalness) => onChange({ capMetalness })} />
          <PropertyNumber id="cap-roughness" label={p.roughness} value={settings.capRoughness} onChange={(capRoughness) => onChange({ capRoughness })} />
        </div>
        <div className={styles.divider} />
        <h4 className={styles.subSectionTitle}>{p.canTabHeading}</h4>
        <PropertyColor id="tab-color" label={p.canTabColor} value={settings.tabColor} onChange={(tabColor) => onChange({ tabColor })} />
        <div className={styles.controlGrid}>
          <PropertyNumber id="tab-metalness" label={p.metallic} value={settings.tabMetalness} onChange={(tabMetalness) => onChange({ tabMetalness })} />
          <PropertyNumber id="tab-roughness" label={p.roughness} value={settings.tabRoughness} onChange={(tabRoughness) => onChange({ tabRoughness })} />
        </div>
        <p className={styles.help}>{p.helpCanTopTab}</p>
      </> : <>
        <PropertyColor id="cap-color" label={p.capColor} value={settings.capColor} onChange={(capColor) => onChange({ capColor })} />
        <div className={styles.controlGrid}>
          <PropertyNumber id="cap-metalness" label={p.metallic} value={settings.capMetalness} onChange={(capMetalness) => onChange({ capMetalness })} />
          <PropertyNumber id="cap-roughness" label={p.roughness} value={settings.capRoughness} onChange={(capRoughness) => onChange({ capRoughness })} />
        </div>
        {model.category === "cup" && <>
          <div className={styles.divider} />
          <PropertyNumber
            id="cup-lid-hole-size"
            label={p.lidHoleSize}
            hint={p.lidHoleSizeHint}
            min={0.15}
            max={1.4}
            step={0.01}
            scale={100}
            unit="%"
            value={settings.cupLidHoleSize}
            onChange={(cupLidHoleSize) => onChange({ cupLidHoleSize })}
          />
        </>}
        <p className={styles.help}>{p.helpCap}</p>
      </>}
    </>}
    {hasCapTop && (
      <div style={showCapTopArtworkInline ? undefined : { display: "none" }}>
        <div className={styles.divider} />
        <div className={styles.sectionHeading}>
          <div>
            <h3>{p.capTopFinish}</h3>
            <p>{p.textureReflection}</p>
          </div>
        </div>
        <div style={{ marginBottom: 14 }}>
          {capTopArtwork}
        </div>
        <div className={styles.controlGrid}>
          <PropertyNumber id="cap-top-metalness" label={p.metallic} value={settings.capTopMetalness} onChange={(capTopMetalness) => onChange({ capTopMetalness })} />
          <PropertyNumber id="cap-top-roughness" label={p.roughness} value={settings.capTopRoughness} onChange={(capTopRoughness) => onChange({ capTopRoughness })} />
        </div>
        <p className={styles.help}>{p.helpCapTop}</p>
      </div>
    )}
    {selected === "body" && <>
      <PropertyColor id="body-color" label={p.bodyColor} value={settings.bodyColor} onChange={(bodyColor) => onChange({ bodyColor })} />
      <div className={styles.controlGrid}>
        <PropertyNumber id="body-metalness" label={p.metallic} value={settings.bodyMetalness} onChange={(bodyMetalness) => onChange({ bodyMetalness })} />
        <PropertyNumber id="body-roughness" label={p.roughness} value={settings.bodyRoughness} onChange={(bodyRoughness) => onChange({ bodyRoughness })} />
      </div>
      <p className={styles.help}>{p.helpBody}</p>
    </>}
    {selected === "label" && <>
      {(model.category === "pouch" || model.category === "carton") && (
        <PropertyColor
          id={model.category === "carton" ? "carton-color" : "pouch-color"}
          label={model.category === "carton" ? p.cartonColor : p.pouchColor}
          value={settings.bodyColor}
          onChange={(bodyColor) => onChange({ bodyColor })}
        />
      )}
      <div className={styles.controlGrid}>
        <PropertyNumber id="label-metalness" label={p.metallic} value={settings.metalness} onChange={(metalness) => onChange({ metalness })} />
        <PropertyNumber id="label-roughness" label={p.roughness} value={settings.roughness} onChange={(roughness) => onChange({ roughness })} />
      </div>
      <p className={styles.help}>{p.helpLabel}</p>
    </>}
  </section>;
}

export default memo(PropertiesPanel);
