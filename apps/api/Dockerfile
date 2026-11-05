FROM oven/bun:1.4.4-alpine
WORKDIR /app
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
WORKDIR /app/apps/api
RUN mkdir -p node_modules/@voxbazaar && ln -s ../../../../packages/shared node_modules/@voxbazaar/shared
ENV NODE_ENV=production PORT=4000
EXPOSE 4000
CMD ["bun", "src/index.ts"]
