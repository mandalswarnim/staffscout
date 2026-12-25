import type { MetadataRoute } from "next";

// Lets members add StaffScout to their home screen, which iPhones need before they allow notifications.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/dashboard",
    name: "StaffScout",
    short_name: "StaffScout",
    description: "London venues that may need staff, and who to follow up with.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    lang: "en-GB",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
