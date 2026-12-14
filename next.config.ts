import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  redirects() {
    return [{ source: "/dashboard/admin", destination: "/dashboard/admin/users", permanent: false }];
  },
  logging: {
    // OAuth callbacks and account search URLs can contain sensitive query values.
    incomingRequests: {
      ignore: [/^\/api\/auth\/callback\/google\/?(?:\?|$)/, /^\/api\/admin\/users\/?\?.*\bq=/],
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
