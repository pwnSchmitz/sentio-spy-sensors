FROM node:20-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund
COPY . .

# The browser talks to the services directly (defaults can be overridden).
ENV VITE_API_URL=http://localhost:8080
ENV VITE_WS_URL=ws://localhost:8081

EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "3000"]
