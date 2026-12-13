FROM node:24-bookworm-slim
WORKDIR /srv
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY server.mjs forums.mjs ./
COPY public/ public/
USER node
CMD ["node","server.mjs"]
