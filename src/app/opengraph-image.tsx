import { ImageResponse } from "next/og";
import { Mark, ink, muted, paper } from "./_brand/mark";

export const alt = "DocFlow — write, share and import documents together";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 88,
          background: paper,
          color: ink,
        }}
      >
        <Mark size={96} />
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 150, lineHeight: 1, letterSpacing: -6 }}>DocFlow</div>
          <div style={{ fontSize: 42, color: muted }}>Write, share and import documents together.</div>
        </div>
      </div>
    ),
    { ...size },
  );
}
