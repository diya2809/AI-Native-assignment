import type { SVGProps } from "react";

/** The few toolbar icons we need, drawn inline; not worth an icon-library dependency. */
function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export const UndoIcon = () => (
  <Icon>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </Icon>
);

export const RedoIcon = () => (
  <Icon>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </Icon>
);

export const BoldIcon = () => (
  <Icon>
    <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7z" />
    <path d="M7 12h7a3.5 3.5 0 0 1 0 7H7z" />
  </Icon>
);

export const ItalicIcon = () => (
  <Icon>
    <path d="M19 4h-9M14 20H5M15 4 9 20" />
  </Icon>
);

export const UnderlineIcon = () => (
  <Icon>
    <path d="M6 4v6a6 6 0 0 0 12 0V4M4 20h16" />
  </Icon>
);

export const StrikeIcon = () => (
  <Icon>
    <path d="M16 6.5C15.3 5 13.8 4 12 4c-2.5 0-4 1.4-4 3.2 0 1.2.6 2.1 1.8 2.8M4 12h16M15.6 14.5c.3.5.4 1 .4 1.5 0 2.2-1.8 4-4.5 4-2 0-3.7-1-4.5-2.5" />
  </Icon>
);

export const BulletListIcon = () => (
  <Icon>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <circle cx={4.5} cy={6} r={0.6} fill="currentColor" />
    <circle cx={4.5} cy={12} r={0.6} fill="currentColor" />
    <circle cx={4.5} cy={18} r={0.6} fill="currentColor" />
  </Icon>
);

export const OrderedListIcon = () => (
  <Icon>
    <path d="M10 6h10M10 12h10M10 18h10" />
    <path d="M4 4h1v4M4 8h2" strokeWidth={1.6} />
    <path d="M4 14.5c0-.8.6-1.5 1.3-1.5s1.2.5 1.2 1.1c0 .9-2.5 2-2.5 3.4h2.6" strokeWidth={1.6} />
  </Icon>
);

export const QuoteIcon = () => (
  <Icon>
    <path d="M10 7H6a2 2 0 0 0-2 2v3h5v-1M10 7v6a4 4 0 0 1-4 4" />
    <path d="M20 7h-4a2 2 0 0 0-2 2v3h5v-1M20 7v6a4 4 0 0 1-4 4" />
  </Icon>
);

export const LinkIcon = () => (
  <Icon>
    <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
    <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
  </Icon>
);
