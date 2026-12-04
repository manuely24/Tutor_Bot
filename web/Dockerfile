FROM node:22-alpine

WORKDIR /app
COPY web/server.mjs ./server.mjs
COPY web/index.html ./index.html
COPY web/css ./css
COPY web/js ./js

ENV PORT=8080
EXPOSE 8080

USER node
CMD ["node", "server.mjs"]
