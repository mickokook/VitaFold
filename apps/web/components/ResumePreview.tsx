import { useLayoutEffect, useRef, useState } from "react";
import { ResumeDocumentView, resumeCss } from "@vitafold/template-renderer";
import type { ResumeDocument } from "@vitafold/resume-schema";

export function ResumePreview({ document, selectedSectionId, onSelectSection, onSelectProfile }: {
  document: ResumeDocument;
  selectedSectionId?: string;
  onSelectSection?: (id: string) => void;
  onSelectProfile?: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.7);
  const [pageHeight, setPageHeight] = useState(1123);
  const [measurement, setMeasurement] = useState({ percent: 0, fits: true, pageCount: 1 });
  const baseWidth = document.pageSize === "Letter" ? 816 : 794;
  const baseHeight = document.pageSize === "Letter" ? 1056 : 1123;

  useLayoutEffect(() => {
    const updateScale = () => {
      if (viewport.current) setScale(Math.min(0.82, Math.max(0.25, (viewport.current.clientWidth - 28) / baseWidth)));
    };
    updateScale();
    const observer = new ResizeObserver(updateScale);
    if (viewport.current) observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [baseWidth]);

  useLayoutEffect(() => {
    const page = sheet.current?.querySelector<HTMLElement>("#resume-sheet");
    const content = sheet.current?.querySelector<HTMLElement>("#resume-content");
    if (!page || !content) return;
    const contentTop = (content.getBoundingClientRect().top - page.getBoundingClientRect().top) / scale;
    const bottomPadding = Number.parseFloat(getComputedStyle(page).paddingBottom) || 0;
    const available = Math.max(1, baseHeight - contentTop - bottomPadding);
    const used = content.scrollHeight;
    const fits = used <= available + 2;
    setPageHeight(Math.ceil(Math.max(baseHeight, contentTop + used + bottomPadding + (fits ? 0 : 35))));
    setMeasurement({ percent: Math.round((used / available) * 100), fits, pageCount: Math.max(1, Math.ceil(used / available)) });
  }, [document, scale, baseHeight]);

  return <div className="preview-wrap">
    <div className="preview-status"><span className="live-dot" />点击模块即可在右侧编辑<span className={measurement.fits ? "status-ok" : "status-bad"}>{measurement.fits ? `一页范围内 · ${measurement.percent}%` : `预计 ${measurement.pageCount} 页 · 完整显示溢出内容`}</span></div>
    <div className="preview-viewport" ref={viewport}>
      <div className="preview-scaler" style={{ width: baseWidth * scale, height: pageHeight * scale }}>
        <div className="preview-sheet" ref={sheet} style={{ transform: `scale(${scale})`, height: pageHeight }}>
          <style>{resumeCss}</style>
          <ResumeDocumentView document={document} selectedSectionId={selectedSectionId} onSelectSection={onSelectSection} onSelectProfile={onSelectProfile} flowMode="preview" previewOverflow={!measurement.fits} />
        </div>
      </div>
    </div>
  </div>;
}
