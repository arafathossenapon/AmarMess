import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "AmarMess", short_name: "AmarMess", start_url: "/", scope: "/",
    display: "standalone", background_color: "#f4f4ed", theme_color: "#214b3b",
    icons: [192, 512].map(size => ({ src: "/amarmess-" + size + ".png", sizes: size + "x" + size, type: "image/png" })),
  };
}
