#!/bin/bash
# Démarre le serveur Intrusion en arrière-plan (même méthode que snake-server).
cd "$(dirname "$0")"
PORT="${PORT:-4001}"
LOG_DIR="${LOG_DIR:-$(pwd)/logs}"
mkdir -p "$LOG_DIR"
if pgrep -f "$(pwd)/server.js" > /dev/null || pgrep -f "PORT=$PORT node server.js" > /dev/null; then
  echo "Déjà lancé."
  exit 0
fi
nohup bash -c "PORT=$PORT node server.js" > "$LOG_DIR"/intrusion-server.log 2>&1 &
sleep 1
if curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$PORT/ranking | grep -q 200; then
  echo "intrusion-server lancé sur 127.0.0.1:$PORT (log : $LOG_DIR/intrusion-server.log)"
else
  echo "Échec du démarrage, voir $LOG_DIR/intrusion-server.log"
  tail -5 "$LOG_DIR"/intrusion-server.log
  exit 1
fi
