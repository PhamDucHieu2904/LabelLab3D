"use client";

import { memo } from "react";
import {
  Download,
  FileCode2,
  Layers,
  RotateCcw,
  Ruler,
  Sparkles,
  Waves,
} from "lucide-react";
import type {
  DrapeStyle,
  GarmentFitPreset,
  GarmentGender,
  GarmentMeasurementsCm,
  GarmentParams,
  GarmentPartGroup,
  SolvedGarmentPattern,
  StandardSizeCode,
} from "@/lib/apparel/types";
import {
  detectMatchingSizeCode,
  formatGarmentMeasure,
  GARMENT_FIT_PRESETS,
  GARMENT_MEASUREMENT_RANGES,
  resolveSizeAndFitMeasurements,
  STANDARD_SIZE_ORDER,
} from "@/lib/apparel/grading";
import {
  FABRIC_PRESETS,
  GARMENT_COLOR_SWATCHES,
} from "@/lib/apparel/fabric-presets";
import { useLocale } from "../LocaleProvider";
import styles from "./ApparelStudio.module.css";

export type ApparelInspectorSection = "size" | "drape" | "fabric" | "pattern";

interface Props {
  params: GarmentParams;
  solved: SolvedGarmentPattern;
  activeSection: ApparelInspectorSection;
  tone: "studio" | "pink" | "white" | "dark";
  disabled?: boolean;
  onChange: (patch: Partial<GarmentParams>, interactive?: boolean) => void;
  onReset: () => void;
  onHoverPart: (part: GarmentPartGroup | null) => void;
  onDownloadPattern: (format: "svg" | "pdf" | "dxf") => void;
  onOpen2DView: () => void;
}

const SLIDER_SPECS: ReadonlyArray<{
  key: keyof GarmentMeasurementsCm;
  labelVi: string;
  labelEn: string;
  partGroup: GarmentPartGroup;
  section: "primary" | "collar";
}> = [
  { key: "chestWidthCm", labelVi: "Rộng ngực (1/2 vòng ngực)", labelEn: "Chest Width (Half)", partGroup: "chest", section: "primary" },
  { key: "bodyLengthCm", labelVi: "Chiều dài áo (HPS)", labelEn: "Body Length (HPS)", partGroup: "length", section: "primary" },
  { key: "shoulderWidthCm", labelVi: "Rộng vai (Shoulder)", labelEn: "Shoulder Width", partGroup: "shoulder", section: "primary" },
  { key: "sleeveLengthCm", labelVi: "Dài tay áo", labelEn: "Sleeve Length", partGroup: "sleeve", section: "primary" },
  { key: "sleeveOpeningCm", labelVi: "Rộng ống tay (Cửa tay)", labelEn: "Sleeve Opening (Cuff)", partGroup: "sleeve", section: "primary" },
  { key: "hemWidthCm", labelVi: "Rộng lai / Eo áo", labelEn: "Hem / Waist Width", partGroup: "hem", section: "primary" },
  { key: "armholeDepthCm", labelVi: "Sâu vòng nách", labelEn: "Armhole Depth", partGroup: "sleeve", section: "primary" },
  { key: "neckWidthCm", labelVi: "Rộng cổ áo", labelEn: "Neck Width", partGroup: "collar", section: "collar" },
  { key: "frontNeckDropCm", labelVi: "Độ sâu cổ trước", labelEn: "Front Neck Drop", partGroup: "collar", section: "collar" },
  { key: "collarRibWidthCm", labelVi: "Bản bo cổ (Rib)", labelEn: "Collar Rib Height", partGroup: "collar", section: "collar" },
];

function ApparelInspector({
  params,
  solved,
  activeSection,
  tone,
  disabled = false,
  onChange,
  onReset,
  onHoverPart,
  onDownloadPattern,
  onOpen2DView,
}: Props) {
  const { locale } = useLocale();
  const isVi = locale === "vi";
  const unit = params.unit;

  const applyGender = (gender: GarmentGender) => {
    const baseSize: StandardSizeCode =
      params.sizeCode === "custom" ? "M" : params.sizeCode;
    const m = resolveSizeAndFitMeasurements(baseSize, params.fitPreset, gender);
    onChange({ gender, sizeCode: baseSize, ...m }, false);
  };

  const applySize = (size: StandardSizeCode) => {
    const m = resolveSizeAndFitMeasurements(size, params.fitPreset, params.gender);
    onChange({ sizeCode: size, ...m }, false);
  };

  const applyFit = (fitPreset: GarmentFitPreset) => {
    const baseSize: StandardSizeCode =
      params.sizeCode === "custom" ? "M" : params.sizeCode;
    const m = resolveSizeAndFitMeasurements(baseSize, fitPreset, params.gender);
    const fitSpec = GARMENT_FIT_PRESETS.find((f) => f.id === fitPreset);
    const recommendedFabricPresetId =
      fitPreset === "oversized" || fitPreset === "boxy"
        ? "heavy-cotton-280"
        : fitPreset === "slim"
          ? "light-jersey-160"
          : "cotton-200";
    onChange(
      {
        fitPreset,
        sizeCode: baseSize,
        ...m,
        fabricPresetId: recommendedFabricPresetId,
        ...(fitSpec ? { fabricGsm: fitSpec.recommendedGsm } : {}),
      },
      false,
    );
  };

  const handleSliderInput = (
    key: keyof GarmentMeasurementsCm,
    valueCm: number,
    interactive: boolean,
  ) => {
    const nextMeasures: GarmentMeasurementsCm = {
      chestWidthCm: params.chestWidthCm,
      bodyLengthCm: params.bodyLengthCm,
      shoulderWidthCm: params.shoulderWidthCm,
      sleeveLengthCm: params.sleeveLengthCm,
      sleeveOpeningCm: params.sleeveOpeningCm,
      hemWidthCm: params.hemWidthCm,
      neckWidthCm: params.neckWidthCm,
      frontNeckDropCm: params.frontNeckDropCm,
      backNeckDropCm: params.backNeckDropCm,
      collarRibWidthCm: params.collarRibWidthCm,
      armholeDepthCm: params.armholeDepthCm,
      [key]: valueCm,
    };
    const matchedSize = detectMatchingSizeCode(nextMeasures, params.fitPreset, params.gender);
    onChange({ [key]: valueCm, sizeCode: matchedSize }, interactive);
  };

  return (
    <div className={styles.root} data-tone={tone}>
      {/* ================================================================= */}
      {/* SECTION 1: SIZE GRADING, FIT PRESETS & PARAMETRIC SLIDERS          */}
      {/* ================================================================= */}
      {activeSection === "size" && (
        <>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                <Ruler size={14} />
                {isVi ? "Giới tính & Size chuẩn" : "Gender & Standard Sizes"}
              </span>
              <div className={styles.segmented} role="group" aria-label="Unit">
                <button
                  type="button"
                  aria-pressed={unit === "cm"}
                  onClick={() => onChange({ unit: "cm" })}
                >
                  cm
                </button>
                <button
                  type="button"
                  aria-pressed={unit === "mm"}
                  onClick={() => onChange({ unit: "mm" })}
                >
                  mm
                </button>
              </div>
            </div>

            <div className={styles.pillGrid2} role="group" aria-label={isVi ? "Chọn giới tính" : "Garment gender"}>
              <button
                type="button"
                className={styles.optionBtn}
                aria-pressed={params.gender === "male"}
                disabled={disabled}
                onClick={() => applyGender("male")}
              >
                <span className={styles.optionTitle}>
                  {isVi ? "Nam (Men)" : "Men"}
                </span>
                <span className={styles.optionSub}>
                  {isVi ? "Form vai rộng, thân suông" : "Broader shoulders, straight torso"}
                </span>
              </button>
              <button
                type="button"
                className={styles.optionBtn}
                aria-pressed={params.gender === "female"}
                disabled={disabled}
                onClick={() => applyGender("female")}
              >
                <span className={styles.optionTitle}>
                  {isVi ? "Nữ (Women)" : "Women"}
                </span>
                <span className={styles.optionSub}>
                  {isVi ? "Form gọn, có dáng ngực & chiết eo" : "Tailored bust, waist & hip curve"}
                </span>
              </button>
            </div>

            <div className={styles.sizeGrid} role="group" aria-label="Garment sizes">
              {STANDARD_SIZE_ORDER.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={styles.sizeBtn}
                  aria-pressed={params.sizeCode === sz}
                  disabled={disabled}
                  onClick={() => applySize(sz)}
                >
                  {sz}
                </button>
              ))}
              <button
                type="button"
                className={styles.sizeBtn}
                aria-pressed={params.sizeCode === "custom"}
                disabled={disabled}
                onClick={onReset}
                title={isVi ? "Khôi phục Size M mặc định" : "Reset to default Size M"}
              >
                {params.sizeCode === "custom" ? (isVi ? "Tùy chỉnh" : "Custom") : "Reset"}
              </button>
            </div>

            <div className={styles.pillGrid2} role="group" aria-label="Fit silhouette">
              {GARMENT_FIT_PRESETS.map((fit) => (
                <button
                  key={fit.id}
                  type="button"
                  className={styles.optionBtn}
                  aria-pressed={params.fitPreset === fit.id}
                  disabled={disabled}
                  onClick={() => applyFit(fit.id)}
                >
                  <span className={styles.optionTitle}>
                    {isVi ? fit.labelVi : fit.label}
                  </span>
                  <span className={styles.optionSub}>
                    {isVi ? fit.descriptionVi : fit.description}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                {isVi ? "Thông số thân & tay áo" : "Body & Sleeve Sliders"}
              </span>
              <span className={styles.badge}>
                {params.sizeCode === "custom" ? "CUSTOM" : `SIZE ${params.sizeCode}`}
              </span>
            </div>
            <div className={styles.sliderList}>
              {SLIDER_SPECS.filter((s) => s.section === "primary").map((spec) => {
                const range = GARMENT_MEASUREMENT_RANGES[spec.key];
                const val = params[spec.key];
                return (
                  <div
                    key={spec.key}
                    className={styles.sliderRow}
                    onMouseEnter={() => onHoverPart(spec.partGroup)}
                    onMouseLeave={() => onHoverPart(null)}
                  >
                    <div className={styles.sliderHead}>
                      <span>{isVi ? spec.labelVi : spec.labelEn}</span>
                      <span className={styles.sliderValue}>
                        {formatGarmentMeasure(val, unit)}
                      </span>
                    </div>
                    <input
                      type="range"
                      className={styles.rangeInput}
                      min={range.min}
                      max={range.max}
                      step={range.step}
                      value={val}
                      disabled={disabled}
                      onChange={(e) => handleSliderInput(spec.key, Number(e.target.value), true)}
                      onPointerUp={(e) =>
                        handleSliderInput(spec.key, Number((e.target as HTMLInputElement).value), false)
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                {isVi ? "Thông số cổ áo & bo cổ" : "Neckline & Collar Rib"}
              </span>
            </div>
            <div className={styles.sliderList}>
              {SLIDER_SPECS.filter((s) => s.section === "collar").map((spec) => {
                const range = GARMENT_MEASUREMENT_RANGES[spec.key];
                const val = params[spec.key];
                return (
                  <div
                    key={spec.key}
                    className={styles.sliderRow}
                    onMouseEnter={() => onHoverPart(spec.partGroup)}
                    onMouseLeave={() => onHoverPart(null)}
                  >
                    <div className={styles.sliderHead}>
                      <span>{isVi ? spec.labelVi : spec.labelEn}</span>
                      <span className={styles.sliderValue}>
                        {formatGarmentMeasure(val, unit)}
                      </span>
                    </div>
                    <input
                      type="range"
                      className={styles.rangeInput}
                      min={range.min}
                      max={range.max}
                      step={range.step}
                      value={val}
                      disabled={disabled}
                      onChange={(e) => handleSliderInput(spec.key, Number(e.target.value), true)}
                      onPointerUp={(e) =>
                        handleSliderInput(spec.key, Number((e.target as HTMLInputElement).value), false)
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* SECTION 2: REALISM — SMOOTH VS NATURAL WRINKLED DRAPE             */}
      {/* ================================================================= */}
      {activeSection === "drape" && (
        <>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                <Waves size={14} />
                {isVi ? "Bề mặt mô hình vải" : "Garment Surface Realism"}
              </span>
            </div>
            <p className={styles.muted}>
              {isVi
                ? "Chuyển đổi tức thì giữa áo đã ủi phẳng gọn gàng (không nếp nhăn) và áo có gợn nếp vải mềm mại như khi mặc trên người thật."
                : "Switch instantly between a clean steamed look (wrinkle-free) and soft natural worn fabric folds."}
            </p>
            <div className={styles.pillGrid2} role="group" aria-label="Wrinkle mode">
              <button
                type="button"
                className={styles.optionBtn}
                aria-pressed={params.wrinkleMode === "smooth"}
                disabled={disabled}
                onClick={() => onChange({ wrinkleMode: "smooth" }, false)}
              >
                <span className={styles.optionTitle}>
                  <Sparkles size={13} />
                  {isVi ? "Không nếp nhăn" : "Smooth / Steamed"}
                </span>
                <span className={styles.optionSub}>
                  {isVi ? "Phẳng phiu, rõ thiết kế in" : "Crisp steamed studio form"}
                </span>
              </button>
              <button
                type="button"
                className={styles.optionBtn}
                aria-pressed={params.wrinkleMode === "wrinkled"}
                disabled={disabled}
                onClick={() => onChange({ wrinkleMode: "wrinkled" }, false)}
              >
                <span className={styles.optionTitle}>
                  <Waves size={13} />
                  {isVi ? "Có nếp nhăn tự nhiên" : "Natural Wrinkled"}
                </span>
                <span className={styles.optionSub}>
                  {isVi ? "Gợn mềm như đang mặc thật" : "Soft worn drape & folds"}
                </span>
              </button>
            </div>

            {params.wrinkleMode === "wrinkled" && (
              <>
                <div className={styles.sliderRow}>
                  <div className={styles.sliderHead}>
                    <span>{isVi ? "Độ sâu nếp nhăn & gợn vải" : "Wrinkle & Drape Intensity"}</span>
                    <span className={styles.sliderValue}>
                      {Math.round(params.wrinkleIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    className={styles.rangeInput}
                    min={0.1}
                    max={1}
                    step={0.02}
                    value={params.wrinkleIntensity}
                    disabled={disabled}
                    onChange={(e) =>
                      onChange({ wrinkleIntensity: Number(e.target.value) }, true)
                    }
                    onPointerUp={(e) =>
                      onChange(
                        { wrinkleIntensity: Number((e.target as HTMLInputElement).value) },
                        false,
                      )
                    }
                  />
                </div>

                <div className={styles.pillGrid3} role="group" aria-label="Drape style">
                  {(
                    [
                      {
                        id: "natural-worn" as DrapeStyle,
                        vi: "Mặc tự nhiên",
                        en: "Natural",
                        subVi: "Cân đối nách & eo",
                        subEn: "Balanced worn",
                      },
                      {
                        id: "soft-gravity" as DrapeStyle,
                        vi: "Rũ mềm nhẹ",
                        en: "Soft Hang",
                        subVi: "Gợn sóng dọc lai",
                        subEn: "Flowing drape",
                      },
                      {
                        id: "heavy-sculpted" as DrapeStyle,
                        vi: "Gợn sâu dày",
                        en: "Sculpted",
                        subVi: "Đứng form vải dày",
                        subEn: "Deep heavy folds",
                      },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      className={styles.optionBtn}
                      aria-pressed={params.drapeStyle === st.id}
                      disabled={disabled}
                      onClick={() => onChange({ drapeStyle: st.id }, false)}
                    >
                      <span className={styles.optionTitle}>{isVi ? st.vi : st.en}</span>
                      <span className={styles.optionSub}>{isVi ? st.subVi : st.subEn}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                {isVi ? "Chi tiết may chân thực" : "Garment Construction Details"}
              </span>
            </div>
            {params.templateId !== "studio-tshirt" && (
              <label className={styles.toggleRow}>
                <span>{isVi ? "Đường chỉ may 2 kim (lai áo & tay)" : "Double-needle coverstitching"}</span>
                <input
                  type="checkbox"
                  checked={params.showStitching}
                  disabled={disabled}
                  onChange={(e) => onChange({ showStitching: e.target.checked }, false)}
                />
              </label>
            )}
            <label className={styles.toggleRow}>
              <span>{isVi ? "Nhãn cổ dệt bên trong (Size + GSM)" : "Interior woven size neck tag"}</span>
              <input
                type="checkbox"
                checked={params.showNeckLabel}
                disabled={disabled}
                onChange={(e) => onChange({ showNeckLabel: e.target.checked }, false)}
              />
            </label>
            <label className={styles.toggleRow}>
              <span>{isVi ? "Hiển thị thước đo 3D" : "Show 3D measurement rulers"}</span>
              <input
                type="checkbox"
                checked={params.showDimensions}
                disabled={disabled}
                onChange={(e) => onChange({ showDimensions: e.target.checked }, false)}
              />
            </label>
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* SECTION 3: FABRIC PRESETS & GARMENT COLORS                        */}
      {/* ================================================================= */}
      {activeSection === "fabric" && (
        <>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                <Layers size={14} />
                {isVi ? "Chất liệu & định lượng vải (GSM)" : "Fabric & Weight (GSM)"}
              </span>
              <span className={styles.badge}>{params.fabricGsm} GSM</span>
            </div>

            <div className={styles.fabricList}>
              {FABRIC_PRESETS.map((fab) => (
                <button
                  key={fab.id}
                  type="button"
                  className={styles.fabricBtn}
                  aria-pressed={params.fabricPresetId === fab.id}
                  disabled={disabled}
                  onClick={() =>
                    onChange({ fabricPresetId: fab.id, fabricGsm: fab.gsm }, false)
                  }
                >
                  <div className={styles.fabricHead}>
                    <span>{isVi ? fab.nameVi : fab.name}</span>
                    <span className={styles.badge}>{fab.gsm}g</span>
                  </div>
                  <span className={styles.muted}>
                    {isVi ? fab.descriptionVi : fab.description}
                  </span>
                </button>
              ))}
            </div>

            <div className={styles.sliderRow}>
              <div className={styles.sliderHead}>
                <span>{isVi ? "Tùy chỉnh định lượng vải" : "Custom Fabric Weight"}</span>
                <span className={styles.sliderValue}>{params.fabricGsm} GSM</span>
              </div>
              <input
                type="range"
                className={styles.rangeInput}
                min={140}
                max={380}
                step={10}
                value={params.fabricGsm}
                disabled={disabled}
                onChange={(e) => onChange({ fabricGsm: Number(e.target.value) }, true)}
                onPointerUp={(e) =>
                  onChange({ fabricGsm: Number((e.target as HTMLInputElement).value) }, false)
                }
              />
            </div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                {isVi ? "Màu vải áo" : "Garment Fabric Color"}
              </span>
              <span className={styles.muted}>{params.baseColor.toUpperCase()}</span>
            </div>
            <div className={styles.swatchGrid}>
              {GARMENT_COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  className={styles.swatchBtn}
                  style={{ background: sw.hex }}
                  aria-label={isVi ? sw.nameVi : sw.name}
                  title={isVi ? sw.nameVi : sw.name}
                  aria-pressed={params.baseColor.toLowerCase() === sw.hex.toLowerCase()}
                  disabled={disabled}
                  onClick={() => onChange({ baseColor: sw.hex }, false)}
                />
              ))}
            </div>

            <div className={styles.colorPickerRow}>
              <span className={styles.muted}>
                {isVi ? "Chọn màu tùy ý" : "Custom Hex Color"}
              </span>
              <input
                type="color"
                className={styles.colorPickerInput}
                value={params.baseColor}
                disabled={disabled}
                onChange={(e) => onChange({ baseColor: e.target.value }, false)}
              />
            </div>

            <label className={styles.toggleRow}>
              <span>{isVi ? "Phối màu bo cổ riêng (Ringer Tee)" : "Contrast Collar Rib Color"}</span>
              <input
                type="checkbox"
                checked={params.contrastCollar}
                disabled={disabled}
                onChange={(e) => onChange({ contrastCollar: e.target.checked }, false)}
              />
            </label>

            {params.contrastCollar && (
              <div className={styles.colorPickerRow}>
                <span className={styles.muted}>{isVi ? "Màu bo cổ" : "Collar Rib Hex"}</span>
                <input
                  type="color"
                  className={styles.colorPickerInput}
                  value={params.collarColor}
                  disabled={disabled}
                  onChange={(e) => onChange({ collarColor: e.target.value }, false)}
                />
              </div>
            )}
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* SECTION 4: 2D SEWING PATTERN / DIELINE PRO & TECH PACK EXPORT     */}
      {/* ================================================================= */}
      {activeSection === "pattern" && (
        <>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                <FileCode2 size={14} />
                {isVi ? "Thông số rập may (Dieline)" : "Sewing Pattern Spec"}
              </span>
              <button
                type="button"
                className={styles.actionBtn}
                style={{ height: 26, fontSize: 10.5 }}
                onClick={onOpen2DView}
              >
                {isVi ? "Mở rập 2D" : "Open 2D"}
              </button>
            </div>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <span>{isVi ? "Đường chừa may (Seam Allowance)" : "Seam Allowance"}</span>
                  <span className={styles.sliderValue}>
                    {formatGarmentMeasure(params.seamAllowanceCm, unit)}
                  </span>
                </div>
                <input
                  type="range"
                  className={styles.rangeInput}
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={params.seamAllowanceCm}
                  disabled={disabled}
                  onChange={(e) => onChange({ seamAllowanceCm: Number(e.target.value) }, false)}
                />
              </div>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <span>{isVi ? "Chừa gấu / Lai áo (Hem Allowance)" : "Hem Turn-Up Allowance"}</span>
                  <span className={styles.sliderValue}>
                    {formatGarmentMeasure(params.hemAllowanceCm, unit)}
                  </span>
                </div>
                <input
                  type="range"
                  className={styles.rangeInput}
                  min={1.2}
                  max={4.0}
                  step={0.1}
                  value={params.hemAllowanceCm}
                  disabled={disabled}
                  onChange={(e) => onChange({ hemAllowanceCm: Number(e.target.value) }, false)}
                />
              </div>
            </div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                {isVi ? "Bảng thông số kỹ thuật (Tech Pack)" : "Tech Pack Pattern Metrics"}
              </span>
            </div>
            <div className={styles.specTable}>
              <span className={styles.specKey}>{isVi ? "Số chi tiết rập" : "Pattern Pieces"}</span>
              <span className={styles.specVal}>{solved.pieces.length} pcs</span>

              <span className={styles.specKey}>{isVi ? "Tổng vòng nách" : "Armhole Circumference"}</span>
              <span className={styles.specVal}>
                {formatGarmentMeasure(solved.metrics.armholeCircumferenceCm, unit)}
              </span>

              <span className={styles.specKey}>{isVi ? "Vòng đầu tay (+độ cầm)" : "Sleeve Cap (+Ease)"}</span>
              <span className={styles.specVal}>
                {formatGarmentMeasure(solved.metrics.sleeveCapArcCm, unit)} (+{solved.metrics.sleeveEasePct}%)
              </span>

              <span className={styles.specKey}>{isVi ? "Chu vi vòng cổ" : "Neckline Circumference"}</span>
              <span className={styles.specVal}>
                {formatGarmentMeasure(solved.metrics.neckCircumferenceCm, unit)}
              </span>

              <span className={styles.specKey}>{isVi ? "Chiều dài cắt bo cổ (84%)" : "Neck Rib Cut Length"}</span>
              <span className={styles.specVal}>
                {formatGarmentMeasure(solved.metrics.neckRibCutLengthCm, unit)}
              </span>

              <span className={styles.specKey}>{isVi ? "Định mức diện tích vải" : "Total Fabric Area"}</span>
              <span className={styles.specVal}>{solved.metrics.totalFabricAreaSqM} m²</span>

              <span className={styles.specKey}>{isVi ? "Khối lượng áo ước tính" : "Est. Garment Weight"}</span>
              <span className={styles.specVal}>~{solved.metrics.estimatedWeightGrams} g</span>
            </div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                <Download size={14} />
                {isVi ? "Xuất rập may 1:1 chuẩn xưởng" : "Export 1:1 Sewing Pattern"}
              </span>
            </div>
            <div className={styles.actionRow}>
              <button
                type="button"
                className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
                disabled={disabled}
                onClick={() => onDownloadPattern("svg")}
              >
                <Download size={12} /> SVG
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                disabled={disabled}
                onClick={() => onDownloadPattern("pdf")}
              >
                <Download size={12} /> PDF
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                disabled={disabled}
                onClick={() => onDownloadPattern("dxf")}
              >
                <Download size={12} /> DXF
              </button>
            </div>
            <button
              type="button"
              className={styles.actionBtn}
              disabled={disabled}
              onClick={onReset}
            >
              <RotateCcw size={12} />
              {isVi ? "Khôi phục thông số mặc định" : "Restore Default Specs"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export default memo(ApparelInspector);
