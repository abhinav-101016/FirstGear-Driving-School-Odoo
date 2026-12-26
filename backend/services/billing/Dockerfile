FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --no-save pg
COPY src ./src
COPY migrations ./migrations
EXPOSE 3004
CMD ["npm", "start"]
