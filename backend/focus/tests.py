import re

from django.contrib.auth.models import User
from django.core import mail
from django.core.cache import cache
from rest_framework.test import APITestCase

PW = 'Study-desk-42'


class SmartStudyAPITests(APITestCase):
    def setUp(self):
        cache.clear()  # reset rate limits between tests

    def register(self, username='alice', password=PW, email=None):
        res = self.client.post('/api/auth/register/', {
            'username': username, 'password': password, 'email': email or f'{username}@example.kz'}, format='json')
        self.assertEqual(res.status_code, 201, res.data)
        return res.data['token']

    def auth(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {token}')

    def test_register_login_logout(self):
        self.register()
        bad = self.client.post('/api/auth/login/', {'username': 'alice', 'password': 'nope'}, format='json')
        self.assertEqual(bad.status_code, 400)
        ok = self.client.post('/api/auth/login/', {'username': 'alice', 'password': PW}, format='json')
        self.assertIn('token', ok.data)
        by_email = self.client.post('/api/auth/login/', {'username': 'ALICE@example.kz', 'password': PW}, format='json')
        self.assertEqual(by_email.status_code, 200)
        self.auth(ok.data['token'])
        self.assertEqual(self.client.get('/api/auth/me/').data['username'], 'alice')
        self.client.post('/api/auth/logout/')
        self.assertEqual(self.client.get('/api/auth/me/').status_code, 401)

    def test_register_validation(self):
        self.register()
        dup = self.client.post('/api/auth/register/', {'username': 'Alice', 'password': PW, 'email': 'x@y.kz'}, format='json')
        self.assertEqual(dup.status_code, 400)
        dup_email = self.client.post('/api/auth/register/', {'username': 'bob', 'password': PW, 'email': 'alice@example.kz'}, format='json')
        self.assertIn('email', dup_email.data)
        weak = self.client.post('/api/auth/register/', {'username': 'carl', 'password': 'password', 'email': 'c@y.kz'}, format='json')
        self.assertEqual(weak.status_code, 400)
        no_email = self.client.post('/api/auth/register/', {'username': 'dana', 'password': PW}, format='json')
        self.assertIn('email', no_email.data)

    def test_login_is_rate_limited(self):
        codes = [self.client.post('/api/auth/login/', {'username': 'x', 'password': 'y'}, format='json').status_code
                 for _ in range(12)]
        self.assertIn(429, codes)

    def test_password_reset_flow(self):
        self.register()
        res = self.client.post('/api/auth/password-reset/', {'email': 'alice@example.kz'}, format='json')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        link = re.search(r'uid=([\w-]+)&token=([\w-]+)', mail.outbox[0].body)
        uid, token = link.group(1), link.group(2)
        # unknown email gets the same answer and no email
        same = self.client.post('/api/auth/password-reset/', {'email': 'nobody@example.kz'}, format='json')
        self.assertEqual(same.data, res.data)
        self.assertEqual(len(mail.outbox), 1)

        bad = self.client.post('/api/auth/password-reset/confirm/', {'uid': uid, 'token': 'nope', 'new_password': 'New-pass-2026'}, format='json')
        self.assertEqual(bad.status_code, 400)
        ok = self.client.post('/api/auth/password-reset/confirm/', {'uid': uid, 'token': token, 'new_password': 'New-pass-2026'}, format='json')
        self.assertEqual(ok.status_code, 200)
        self.assertIn('token', ok.data)
        reused = self.client.post('/api/auth/password-reset/confirm/', {'uid': uid, 'token': token, 'new_password': 'Other-pass-2026'}, format='json')
        self.assertEqual(reused.status_code, 400)  # link works once
        self.assertTrue(User.objects.get(username='alice').check_password('New-pass-2026'))

    def test_export_and_delete_account(self):
        self.auth(self.register())
        self.client.post('/api/tasks/', {'title': 'HW'}, format='json')
        export = self.client.get('/api/auth/me/export/')
        self.assertEqual(export.data['tasks'][0]['title'], 'HW')
        wrong = self.client.post('/api/auth/me/delete/', {'password': 'nope'}, format='json')
        self.assertEqual(wrong.status_code, 400)
        gone = self.client.post('/api/auth/me/delete/', {'password': PW}, format='json')
        self.assertEqual(gone.status_code, 204)
        self.assertFalse(User.objects.filter(username='alice').exists())

    def test_requires_auth(self):
        for url in ['/api/tasks/', '/api/notes/', '/api/events/', '/api/stats/', '/api/subjects/', '/api/auth/me/export/']:
            self.assertEqual(self.client.get(url).status_code, 401, url)

    def test_task_crud_and_isolation(self):
        self.auth(self.register())
        subj = self.client.post('/api/subjects/', {'name': 'Math'}, format='json').data
        t = self.client.post('/api/tasks/', {'title': 'HW', 'subject': subj['id'], 'priority': 'high'}, format='json').data
        self.assertEqual(t['subject_name'], 'Math')
        done = self.client.patch(f"/api/tasks/{t['id']}/", {'completed': True}, format='json').data
        self.assertIsNotNone(done['completed_at'])
        undone = self.client.patch(f"/api/tasks/{t['id']}/", {'completed': False}, format='json').data
        self.assertIsNone(undone['completed_at'])
        self.assertEqual(len(self.client.get('/api/tasks/?status=active').data), 1)

        self.auth(self.register('bob'))
        self.assertEqual(self.client.get('/api/tasks/').data, [])
        self.assertEqual(self.client.get(f"/api/tasks/{t['id']}/").status_code, 404)
        res = self.client.post('/api/tasks/', {'title': 'x', 'subject': subj['id']}, format='json')
        self.assertEqual(res.status_code, 400)

    def test_notes_events_sessions_stats(self):
        self.auth(self.register())
        n = self.client.post('/api/notes/', {'title': 'N', 'content': 'hello', 'pinned': True}, format='json')
        self.assertEqual(n.status_code, 201)
        self.assertEqual(self.client.patch(f"/api/notes/{n.data['id']}/", {'title': 'N2'}, format='json').data['title'], 'N2')
        self.assertEqual(len(self.client.get('/api/notes/?search=hell').data), 1)
        self.assertEqual(self.client.delete(f"/api/notes/{n.data['id']}/").status_code, 204)

        bad = self.client.post('/api/events/', {'title': 'E', 'date': '2026-12-10',
                                               'start_time': '10:00', 'end_time': '09:00'}, format='json')
        self.assertEqual(bad.status_code, 400)
        self.client.post('/api/events/', {'title': 'E', 'date': '2099-01-01'}, format='json')

        self.client.post('/api/sessions/', {'minutes': 25}, format='json')
        self.client.post('/api/sessions/', {'minutes': 25}, format='json')
        s = self.client.get('/api/stats/').data
        self.assertEqual(s['today_minutes'], 50)
        self.assertEqual(s['streak'], 1)
        self.assertEqual(len(s['week']), 7)
        self.assertEqual(len(s['upcoming_events']), 1)
        self.assertEqual(s['by_subject'][0]['minutes'], 50)
        self.assertIsNone(s['next_exam'])

    def test_analytics(self):
        from datetime import timedelta
        from django.utils import timezone
        from focus.models import StudySession
        self.auth(self.register())
        math = self.client.post('/api/subjects/', {'name': 'Math'}, format='json').data['id']
        self.client.post('/api/sessions/', {'minutes': 25, 'subject': math}, format='json')
        self.client.post('/api/sessions/', {'minutes': 50}, format='json')
        old = self.client.post('/api/sessions/', {'minutes': 30, 'subject': math}, format='json').data['id']
        StudySession.objects.filter(pk=old).update(created_at=timezone.now() - timedelta(days=8))

        week = self.client.get('/api/analytics/?range=week').data
        self.assertEqual(len(week['series']), 7)
        self.assertEqual(week['total_minutes'], 75)
        self.assertEqual(week['previous_total'], 30)
        self.assertEqual({b['name']: b['minutes'] for b in week['by_subject']}, {'Math': 25, 'No subject': 50})

        self.assertEqual(self.client.get(f'/api/analytics/?range=week&subject={math}').data['total_minutes'], 25)
        self.assertEqual(self.client.get('/api/analytics/?range=week&subject=none').data['total_minutes'], 50)
        self.assertEqual(len(self.client.get('/api/analytics/?range=day').data['series']), 24)
        self.assertEqual(len(self.client.get('/api/analytics/?range=month').data['series']), 30)
        self.assertEqual(len(self.client.get('/api/analytics/?range=year').data['series']), 12)
        everything = self.client.get('/api/analytics/?range=all').data
        self.assertEqual(everything['total_minutes'], 105)
        self.assertIsNone(everything['previous_total'])

    def test_profile_update(self):
        self.auth(self.register())
        res = self.client.patch('/api/auth/me/', {'theme': 'light', 'palette': 'plum', 'daily_goal_minutes': 90, 'email': 'a@b.kz'}, format='json')
        self.assertEqual(res.data['theme'], 'light')
        self.assertEqual(User.objects.get(username='alice').email, 'a@b.kz')
