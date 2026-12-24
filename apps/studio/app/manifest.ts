import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "WiserFiles Research Studio — Online LaTeX Editor",
    short_name: "Research Studio",
    description:
      "Write, compile, and collaborate on LaTeX, Python, and C++ projects with live PDF preview, version history, and AI assistance.",
    start_url: "/research-studio",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f766e",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
