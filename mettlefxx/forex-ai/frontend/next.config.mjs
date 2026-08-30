/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Allow the sandbox preview proxy (dynamic *.e2b.app host) + local dev origins
  allowedDevOrigins: ["*.e2b.app", "localhost:3000", "127.0.0.1:3000"],
};

if (process.env.NODE_ENV === "development") {
  // Local dev only: proxy /api to the local FastAPI server.
  nextConfig.rewrites = async () => [
    {
      source: "/api/:path*",
      destination: "http://127.0.0.1:8000/api/:path*",
    },
  ];
} else {
  // Production build: static export. The FastAPI backend serves these files,
  // and the frontend calls same-origin /api (or NEXT_PUBLIC_API_URL).
  nextConfig.output = "export";
}

export default nextConfig;
