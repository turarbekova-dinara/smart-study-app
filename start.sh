#!/bin/bash
# Smart Study: starts the Django backend and the Angular frontend together.
# Usage:  ./start.sh        (Ctrl+C stops both)

set -e
cd "$(dirname "$0")"
# free the ports if an old run is still alive
lsof -ti:8000,4200 | xargs kill 2>/dev/null || true

echo "☕ Starting the backend…"
cd backend

# first run: create the virtual environment
if [ ! -d venv ]; then
  python3 -m venv venv
fi
source venv/bin/activate

# install packages only when requirements.txt changed
if [ requirements.txt -nt venv/.installed ]; then
  pip install -q -r requirements.txt
  touch venv/.installed
fi

FIRST_RUN=false
[ -f db.sqlite3 ] || FIRST_RUN=true
python manage.py migrate --noinput -v 0
# demo data only on the very first run (so your own data is never reset)
if [ "$FIRST_RUN" = true ]; then
  python manage.py seed_demo
fi

python manage.py runserver 127.0.0.1:8000 &
BACKEND_PID=$!
trap 'echo; echo "👋 Stopping…"; kill $BACKEND_PID 2>/dev/null' EXIT

echo "🎨 Starting the frontend…"
cd ../frontend
[ -d node_modules ] || npm install
npm start -- --open
