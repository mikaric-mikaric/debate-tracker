FROM node:24-slim
WORKDIR /app
COPY requirements.txt ./
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv libgomp1 \
  && python3 -m venv venv && venv/bin/pip install --no-cache-dir -r requirements.txt \
  && rm -rf /var/lib/apt/lists/*
COPY package.json app.js db.js server.js create-admin.js directory.js mail.js reminders.js remind.js transcribe.py ./
COPY public ./public
RUN mkdir data && chown node:node data
USER node
ENV HOST=0.0.0.0
CMD ["node", "server.js"]
