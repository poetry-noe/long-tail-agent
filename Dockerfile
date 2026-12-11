# Long Tail Agent — container image (Koyeb free tier / Hugging Face Spaces Docker SDK).
# No secrets are baked in: the CoinGecko key comes from the host's env vars
# (Koyeb dashboard / HF Space secrets), never from a .env file in the image.
FROM node:24-slim
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY public ./public
COPY data ./data

# The app listens on $PORT (default 3000). 7860 is exposed because Hugging
# Face Spaces expects the app on that port; Koyeb sets PORT itself, so the
# EXPOSE value is only a hint there.
EXPOSE 7860
ENV NODE_ENV=production
CMD ["npm", "start"]
