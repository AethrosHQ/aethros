# Keeper image. Build from the repository root so deployments/ is in the context
# (on Railway: RAILWAY_DOCKERFILE_PATH=keeper/Dockerfile, root directory empty):
#   docker build -f keeper/Dockerfile .
FROM node:22-alpine

WORKDIR /app

# The keeper reads ../../deployments/<NETWORK>.json relative to keeper/src.
COPY deployments ./deployments

COPY keeper/package.json keeper/package-lock.json ./keeper/
RUN cd keeper && npm ci --no-audit --no-fund

COPY keeper/src ./keeper/src
COPY keeper/tsconfig.json ./keeper/

WORKDIR /app/keeper
ENV NODE_ENV=production
CMD ["npm", "start"]
