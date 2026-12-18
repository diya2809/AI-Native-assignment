export const ink = "#2a222b";
export const paper = "#faf9fb";
export const muted = "#6e6470";

export function Mark({ size, radius = size * 0.22 }: { size: number; radius?: number }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: ink,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <svg width={size} height={size} viewBox="0 0 32 32">
        <path d="M10 6.5h8.5l5 5V24.5a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1v-17a1 1 0 0 1 1-1z" fill={paper} />
        <path d="M18.5 6.5v4a1 1 0 0 0 1 1h4z" fill="#d4ced5" />
        <rect x="12" y="15" width="8" height="1.75" rx="0.875" fill={ink} />
        <rect x="12" y="19" width="5.5" height="1.75" rx="0.875" fill={ink} />
      </svg>
    </div>
  );
}
