/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ['imapflow', 'mailparser', 'bcryptjs'],
  },
};

module.exports = nextConfig;
