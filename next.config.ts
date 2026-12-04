import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  logging: {
    // Callback URLs carry a Google authorization code and OAuth state.
    incomingRequests: { ignore: [/^\/api\/auth\/callback\/google\/?(?:\?|$)/] },
  },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
