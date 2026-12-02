import json, threading, http.server
from unittest import mock
from django.test import SimpleTestCase, override_settings
from django.core.mail import EmailMultiAlternatives
from config import email_backends

class EmailBackendTests(SimpleTestCase):
    def _capture(self, backend_cls, key):
        captured = {}
        class FakeRes:
            status = 201
            def __enter__(s): return s
            def __exit__(s, *a): return False
        def fake_urlopen(req, timeout=0):
            captured['url'] = req.full_url; captured['headers'] = dict(req.header_items()); captured['body'] = json.loads(req.data)
            return FakeRes()
        with override_settings(EMAIL_API_KEY=key), mock.patch.object(email_backends.urllib.request, 'urlopen', fake_urlopen):
            m = EmailMultiAlternatives('Hi', 'plain', 'Smart Study <me@gmail.com>', ['a@b.kz'])
            m.attach_alternative('<b>html</b>', 'text/html')
            n = backend_cls().send_messages([m])
        return n, captured

    def test_brevo(self):
        n, c = self._capture(email_backends.BrevoBackend, 'xkeysib-1')
        self.assertEqual(n, 1)
        self.assertEqual(c['url'], 'https://api.brevo.com/v3/smtp/email')
        self.assertEqual(c['headers'].get('Api-key'), 'xkeysib-1')
        self.assertEqual(c['body']['sender'], {'name': 'Smart Study', 'email': 'me@gmail.com'})
        self.assertEqual(c['body']['htmlContent'], '<b>html</b>')

    def test_resend(self):
        n, c = self._capture(email_backends.ResendBackend, 're_1')
        self.assertEqual(c['headers'].get('Authorization'), 'Bearer re_1')
        self.assertEqual(c['body']['from'], 'Smart Study <me@gmail.com>')
        self.assertEqual(c['body']['to'], ['a@b.kz'])
