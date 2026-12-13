FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY sandbox/ ./sandbox/
COPY companion/ ./companion/
USER node
ENV HOME=/tmp CI=1
ENTRYPOINT ["node","sandbox/run.cjs"]
