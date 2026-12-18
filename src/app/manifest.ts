import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DocFlow",
    short_name: "DocFlow",
    description: "Write, share and import documents together.",
    start_url: "/",
    display: "standalone",
    background_color: "#faf9fb",
    theme_color: "#faf9fb",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
