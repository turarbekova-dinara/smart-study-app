# Smart Study-ді интернетке шығару (тест режимі)

## ⚡ Ең оңай жол: тек Vercel (demo режимі)

Сервер керек емес. `frontend/src/environments/environment.ts` ішінде `demoMode: true` тұр: барлық аккаунт пен деректер
қолданушының **өз браузерінде** сақталады.

1. https://vercel.com → GitHub арқылы кіріңіз → **Add New → Project** → `smart-study-app` → **Import**.
2. **Root Directory** → **Edit** → `frontend` таңдаңыз.
3. **Deploy** басыңыз. 1–2 минуттан кейін `https://smart-study-....vercel.app` дайын.

Шектеулері: басқа телефон/браузерде деректер көрінбейді, email арқылы құпиясөзді қалпына келтіру жоқ,
браузер деректерін тазаласа бәрі өшеді. Көрсету, қорғау, портфолио үшін жеткілікті.
Әр `git push` жасаған сайын Vercel сайтты өзі жаңартады.

---

## Толық нұсқа: Railway (backend) + Vercel (frontend)

Нәтижесінде екі мекенжай болады:
- **Frontend** (сайттың өзі): `https://smart-study-....vercel.app`, **Vercel**-де тегін.
- **Backend** (API + база): `https://....up.railway.app`, **Railway**-де (Hobby жоспары, айына $5).

Шамамен 40–60 минут кетеді. Қадамдарды ретімен орындаңыз 👇

> ⚠️ Бұл **тест** нұсқасы: топтастарға, ұстазға көрсету үшін. Шынайы қолданушыларға ресми ашу алдында Құпиялылық саясаты мен Пайдалану шарттарын қосып, деректерді Қазақстандағы серверде сақтау талабын тексеру керек.

---

## 0. GitHub-ты дайындау

1. Жаңа кодты репозиторийге салыңыз (`turarbekova-dinara/smart-study-app`).
2. Ескі `backend/venv` папкасы GitHub-та қалып қойған. Оны бір рет өшіріңіз:
   ```bash
   git rm -r --cached backend/venv backend/db.sqlite3
   git add .
   git commit -m "Production-ready Smart Study"
   git push
   ```
   Бұл командалар файлдарды тек GitHub-тан өшіреді, компьютеріңіздегі көшірмелер орнында қалады.

---

## 1. Email: Brevo (құпиясөзді қалпына келтіру хаттары үшін)

Railway-дің арзан жоспарлары SMTP-ны жауып тастайды, сондықтан хаттарды Brevo-ның HTTPS API-і арқылы жібереміз. Тегін жоспарда күніне 300 хат жіберуге болады.

1. https://www.brevo.com сайтына тіркеліңіз (тегін, карта керек емес).
2. **Senders, Domains & Dedicated IPs → Senders → Add a sender**. Өз email-іңізді жазып, растау кодын енгізіңіз. Хаттар осы мекенжайдан кетеді.
3. **SMTP & API → API Keys → Generate a new API key**. Пайда болған `xkeysib-...` кілтін көшіріп сақтап қойыңыз.

💡 Gmail мекенжайынан жіберілген хаттар кейде **Spam** қалтасына түседі. Тест кезінде бұл қалыпты жағдай. Кейін домен сатып алсаңыз, сол доменді Brevo-да растап, `no-reply@домен` мекенжайынан жібересіз.

---

## 2. Backend → Railway

1. https://railway.com сайтына GitHub арқылы кіріп, **Hobby** жоспарын қосыңыз.
2. **New Project → Deploy from GitHub repo →** `smart-study-app` таңдаңыз.
3. Пайда болған сервисті ашып, **Settings** бөліміне өтіңіз:
   - **Root Directory**: `backend`
   - **Custom Start Command**:
     ```
     python manage.py migrate --noinput && python manage.py collectstatic --noinput && gunicorn config.wsgi --bind 0.0.0.0:$PORT --workers 2 --timeout 60
     ```
   - **Networking → Generate Domain**. Шыққан мекенжайды сақтаңыз (мысалы, `smart-study-api.up.railway.app`).
4. Проект бетінде **+ New → Database → PostgreSQL** басыңыз.
5. Backend сервисінде **Variables → Raw Editor** ашып, мына мәндерді қойыңыз (өз мәндеріңізбен):
   ```
   DJANGO_DEBUG=0
   DJANGO_SECRET_KEY=<төмендегі командамен жасалған ұзын жол>
   DJANGO_ALLOWED_HOSTS=smart-study-api.up.railway.app
   FRONTEND_URL=https://smart-study.vercel.app
   DATABASE_URL=${{Postgres.DATABASE_URL}}
   EMAIL_PROVIDER=brevo
   EMAIL_API_KEY=xkeysib-...
   DEFAULT_FROM_EMAIL=Smart Study <сіздің.email@gmail.com>
   ```
   `DJANGO_SECRET_KEY` жасау үшін терминалда:
   ```bash
   python3 -c "import secrets; print(secrets.token_urlsafe(50))"
   ```
   `FRONTEND_URL` мәнін 3-қадамнан кейін нақты Vercel мекенжайына ауыстырасыз.
6. **Deploy** басыңыз. `https://smart-study-api.up.railway.app/` ашқанда `{"status": "ok", ...}` шығуы керек ✅
7. Админ жасау: Railway сервисінде **⋯ → Shell** (немесе компьютерде `railway run`):
   ```bash
   python manage.py createsuperuser
   ```

---

## 3. Frontend → Vercel

1. `frontend/src/environments/environment.ts` файлын ашып, demo режимін өшіріп, `apiUrl` мәнін Railway мекенжайыңызға ауыстырыңыз:
   ```ts
   demoMode: false,
   apiUrl: 'https://smart-study-api.up.railway.app/api',
   showDemoLogin: false,
   ```
   Commit + push жасаңыз.
2. https://vercel.com → **Add New → Project →** `smart-study-app` таңдаңыз.
3. **Root Directory**: `frontend`. Қалған баптауларды `vercel.json` өзі береді, сондықтан **Deploy** басыңыз.
4. Шыққан мекенжайды (мысалы, `https://smart-study.vercel.app`) көшіріп, Railway-дегі `FRONTEND_URL` айнымалысына қойыңыз. Railway өзі қайта deploy жасайды.

---

## 4. Тексеру парағы ✅

- [ ] Vercel сайты ашылады, жаңа аккаунт тіркеледі.
- [ ] Тапсырма, жазба және оқиға қосылады, бетті жаңартқанда сақталып тұрады.
- [ ] **Forgot your password?** арқылы email-ге хат келеді (Spam қалтасын да қараңыз), сілтеме арқылы жаңа құпиясөз қойылады.
- [ ] Телефонда Chrome-да ашып: **⋮ → Add to Home screen** (қосымша ретінде орнатылады).
- [ ] `https://...railway.app/admin/` арқылы админге кіруге болады.

## Бірдеңе жұмыс істемесе

| Белгі | Себебі |
|---|---|
| Сайтта «Can’t reach the server» | `environment.ts`-тегі `apiUrl` қате, немесе Railway сервисі құлаған (**Deployments → Logs** қараңыз) |
| Браузер консолінде CORS қатесі | Railway-дегі `FRONTEND_URL` Vercel мекенжайымен **дәл** сәйкес келмейді (соңында `/` болмауы керек) |
| Railway-де `Bad Request (400)` | `DJANGO_ALLOWED_HOSTS` Railway доменімен сәйкес келмейді |
| Хат келмейді | Railway Logs-та `Email API ... answered 401/400` жазуын іздеңіз: кілт қате немесе sender Brevo-да расталмаған |
| `Set DJANGO_SECRET_KEY in production` | `DJANGO_SECRET_KEY` айнымалысы қойылмаған |

## Кейін, ресми іске қосу алдында
- Құпиялылық саясаты + Пайдалану шарттары + тіркелу кезінде келісім белгісі
- Жеке деректерді Қазақстанда сақтау талабын тексеру (заңгермен ақылдасу)
- Өз домені (хаттар Spam-ға түспеуі үшін де керек)
- Базаның күнделікті резервтік көшірмесі (Railway Postgres → Backups)
